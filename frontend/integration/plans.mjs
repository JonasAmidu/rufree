import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from '@firebase/app';
import {
  connectFirestoreEmulator, doc, getDocs, getFirestore, serverTimestamp, setLogLevel, updateDoc
} from '@firebase/firestore';
import { createActivity, fetchActivities, joinActivity, leaveActivity } from '../src/utils/activityFeed.js';
import {
  buildInboxQuery, buildMessagesQuery, ensureActivityConversation, sendConversationMessage
} from '../src/utils/messaging.js';

const endpoint = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endpoint ?? '', /^(127\.0\.0\.1|localhost):\d+$/, 'Start a local Firestore emulator first');
const [hostname, port] = endpoint.split(':');
setLogLevel('silent');
const clients = [];
function client(uid) {
  const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-rufree' }, uid);
  clients.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, hostname, Number(port), { mockUserToken: { sub: uid } });
  return db;
}
after(() => Promise.all(clients.map(deleteApp)));

const host = client('host');
const guest = client('guest');
const rival = client('rival');
const messages = async (db, id) => (await getDocs(buildMessagesQuery(db, id))).docs.map(d => d.data().text);
const inbox = async (db, uid) => (await getDocs(buildInboxQuery(db, uid))).docs;
const tennis = (guestLimit = 1) => createActivity(host, {
  activity: 'Tennis', location: { name: 'Court 1' },
  creatorId: 'host', creatorName: 'Asha', creatorPhotoUrl: '', tags: ['tennis'],
  isUrgent: true, startTime: new Date(), createdAt: serverTimestamp(), guestLimit
});

test('guests discover a tennis plan with the number of places the host offered', async () => {
  const id = await tennis(3);
  const plan = (await fetchActivities(guest)).find(item => item.id === id);
  assert.equal(plan.guestLimit, 3);
});

test('two guests race for one place, only one joins and leaving reopens the place', async () => {
  const id = await tennis();
  const candidates = [[guest, 'guest'], [rival, 'rival']];
  const results = await Promise.allSettled(candidates.map(([db, uid]) => joinActivity(db, id, uid)));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const winner = results.findIndex(r => r.status === 'fulfilled');
  const [db, uid] = candidates[winner];
  const [otherDb, otherUid] = candidates[1 - winner];
  const read = async () => (await fetchActivities(host)).find(item => item.id === id);
  assert.deepEqual((await read()).interestedUsers, [uid]);
  // An older client can bypass the transaction, but cannot bypass the capacity rule.
  await assert.rejects(updateDoc(doc(otherDb, 'posts', id), {
    interestedUsers: [uid, otherUid], interestedCount: 2
  }), { code: 'permission-denied' });
  await leaveActivity(db, id, uid);
  await joinActivity(otherDb, id, otherUid);
  assert.deepEqual((await read()).interestedUsers, [otherUid]);
  assert.equal((await read()).interestedCount, 1);
});

test('places belong to distinct guests and cannot be claimed by a host or a like', async () => {
  const id = await tennis(2);
  const denied = { code: 'permission-denied' };
  await assert.rejects(updateDoc(doc(host, 'posts', id), {
    interestedUsers: ['host'], interestedCount: 1
  }), denied);
  await assert.rejects(updateDoc(doc(guest, 'posts', id), {
    interestedUsers: ['guest', 'guest'], interestedCount: 2
  }), denied);
  await assert.rejects(updateDoc(doc(guest, 'posts', id), {
    likedBy: ['guest'], likesCount: 1, interestedUsers: ['rival'], interestedCount: 1
  }), denied);
  for (const invalid of [0, 201, 1.5, '2']) await assert.rejects(tennis(invalid), denied);
});

test('a first join opens private chat and both inboxes show the latest reply', async () => {
  const id = await tennis();
  const activity = (await fetchActivities(guest)).find(item => item.id === id);
  const guestInfo = { user: { uid: 'guest', displayName: 'Ben' } };
  await joinActivity(guest, id, 'guest');
  const thread = await ensureActivityConversation(guest, { activity, ...guestInfo });
  await sendConversationMessage(guest, thread, { ...guestInfo, text: ' Court 1? ' });
  assert.equal((await inbox(host, 'host'))[0].id, thread);
  assert.deepEqual(await messages(host, thread), ['Court 1?']);
  await sendConversationMessage(host, thread, { user: { uid: 'host' }, text: 'Yes!' });
  assert.deepEqual(await messages(guest, thread), ['Court 1?', 'Yes!']);
  assert.equal((await inbox(guest, 'guest'))[0].data().lastMessage, 'Yes!');
  await assert.rejects(messages(rival, thread), { code: 'permission-denied' });
});

test('only current host and guest can start or send, leaving preserves read-only history', async () => {
  const id = await tennis();
  const activity = (await fetchActivities(guest)).find(item => item.id === id);
  const user = { uid: 'guest', displayName: 'Ben' };
  const open = () => ensureActivityConversation(guest, { activity, user });
  const denied = { code: 'permission-denied' };
  await assert.rejects(open(), denied);
  await joinActivity(guest, id, user.uid);
  const thread = await open();
  await sendConversationMessage(guest, thread, { user, text: 'Hello' });
  await leaveActivity(guest, id, user.uid);
  for (const [db, uid] of [[host, 'host'], [guest, 'guest'], [rival, 'rival']]) {
    await assert.rejects(sendConversationMessage(db, thread, { user: { uid }, text: 'Late' }), denied);
  }
  assert.deepEqual(await messages(guest, thread), ['Hello']);
  await joinActivity(guest, id, user.uid);
  assert.equal(await open(), thread);
  await sendConversationMessage(guest, thread, { user, text: 'Back' });
  assert.deepEqual(await messages(host, thread), ['Hello', 'Back']);
});

test('joining once creates chat immediately, a repeated join returns it with no extra place', async () => {
  const id = await tennis();
  const thread = await joinActivity(guest, id, 'guest', { displayName: 'Ben' });
  assert.equal(thread, 'plan_' + id + '_guest');
  assert.equal((await inbox(host, 'host'))[0].data().participantNames.guest, 'Ben');
  assert.equal(await joinActivity(guest, id, 'guest'), thread);
  await assert.rejects(joinActivity(rival, id, 'rival'), { code: 'plan/full' });
  assert.equal((await fetchActivities(host)).find(item => item.id === id).interestedCount, 1);
  assert.ok(!(await inbox(rival, 'rival')).some(d => d.data().activityId === id));
});

test('a guest with punctuation in their account ID can join and privately receive messages', async () => {
  const db = client('user.2');
  const id = await tennis();
  const thread = await joinActivity(db, id, 'user.2');
  await sendConversationMessage(host, thread, { user: { uid: 'host' }, text: 'Court 1' });
  assert.deepEqual(await messages(db, thread), ['Court 1']);
});

test('the host can repair an old join without sharing that chat with the other guest', async () => {
  const id = await tennis(2);
  // Simulate the old client committing attendance before it could create chat.
  await updateDoc(doc(guest, 'posts', id), { interestedUsers: ['guest'], interestedCount: 1 });
  const activity = (await fetchActivities(host)).find(item => item.id === id);
  const repaired = await ensureActivityConversation(host, {
    activity, user: { uid: 'guest', displayName: 'Ben' }
  });
  const other = await joinActivity(rival, id, 'rival');
  assert.notEqual(other, repaired);
  await sendConversationMessage(host, repaired, { user: { uid: 'host' }, text: 'Only Ben' });
  assert.deepEqual(await messages(guest, repaired), ['Only Ben']);
  await assert.rejects(messages(rival, repaired), { code: 'permission-denied' });
  assert.deepEqual(await messages(rival, other), []);
});

test('the inbox can retrieve the 51st chat without losing its preview', async () => {
  const ids = [];
  for (let i = 0; i < 51; i += 6) {
    const group = await Promise.all(Array.from({ length: Math.min(6, 51 - i) }, async () => {
      const id = await tennis();
      return joinActivity(guest, id, 'guest');
    }));
    ids.push(...group);
  }
  const first = await inbox(guest, 'guest');
  assert.equal(first.length, 50);
  const missing = ids.find(id => !first.some(d => d.id === id));
  const more = await getDocs(buildInboxQuery(guest, 'guest', 100));
  assert.equal(more.docs.find(d => d.id === missing)?.data().lastMessage,
    'Plan chat opened. Confirm the meetup details here.');
});

test('guests can read optional skill level and details on a published plan', async () => {
  const id = await createActivity(host, {
    activity: 'Tennis', location: { name: 'Park' }, guestLimit: 1, tags: ['tennis'],
    creatorId: 'host', creatorName: 'Asha', creatorPhotoUrl: '',
    isUrgent: false, startTime: new Date(Date.now() + 86400000), createdAt: serverTimestamp(),
    skillLevel: 'Intermediate', details: 'Bring a racket.'
  });
  const published = (await fetchActivities(guest)).find(plan => plan.id === id);
  assert.equal(published.skillLevel, 'Intermediate');
  assert.equal(published.details, 'Bring a racket.');
});

test('hosts can edit a plan without displacing a confirmed guest', async () => {
  const id = await tennis(2);
  await joinActivity(guest, id, 'guest');
  await joinActivity(rival, id, 'rival');
  const edits = { location: { name: 'Court 3' }, guestLimit: 3, skillLevel: 'Beginner', details: 'New court' };
  const denied = { code: 'permission-denied' };
  await assert.rejects(updateDoc(doc(guest, 'posts', id), edits), denied);
  await assert.rejects(updateDoc(doc(host, 'posts', id), { guestLimit: 1 }), denied);
  await assert.rejects(updateDoc(doc(host, 'posts', id), { creatorId: 'guest' }), denied);
  await assert.rejects(updateDoc(doc(host, 'posts', id), { details: 'a'.repeat(501) }), denied);
  await updateDoc(doc(host, 'posts', id), edits);
  const edited = (await fetchActivities(guest)).find(plan => plan.id === id);
  assert.equal(edited.location.name, 'Court 3');
  assert.equal(edited.guestLimit, 3);
  assert.deepEqual(edited.interestedUsers, ['guest', 'rival']);
});

test('cancelling preserves plan and chat history but closes joins and messages', async () => {
  const id = await tennis(2);
  const thread = await joinActivity(guest, id, 'guest');
  await sendConversationMessage(guest, thread, { user: { uid: 'guest' }, text: 'Hello' });
  const denied = { code: 'permission-denied' };
  await assert.rejects(updateDoc(doc(guest, 'posts', id), { cancelledAt: serverTimestamp() }), denied);
  await updateDoc(doc(host, 'posts', id), { cancelledAt: serverTimestamp() });
  assert.ok((await fetchActivities(guest)).find(plan => plan.id === id).cancelledAt);
  await assert.rejects(updateDoc(doc(host, 'posts', id), { guestLimit: 4 }), denied);
  await assert.rejects(updateDoc(doc(rival, 'posts', id), {
    interestedUsers: ['guest', 'rival'], interestedCount: 2
  }), denied);
  await assert.rejects(joinActivity(rival, id, 'rival'), { code: 'plan/cancelled' });
  await assert.rejects(sendConversationMessage(host, thread,
    { user: { uid: 'host' }, text: 'Late' }), denied);
  assert.deepEqual(await messages(guest, thread), ['Hello']);
});

test('My Plans includes hosted and joined plans independently of discovery', async () => {
  const id = await tennis();
  const unrelated = await tennis();
  await joinActivity(guest, id, 'guest');
  const { buildMyPlansQuery } = await import('../src/utils/activityFeed.js');
  const ids = async (db, uid, pageSize) =>
    (await getDocs(buildMyPlansQuery(db, uid, pageSize))).docs.map(item => item.id);
  assert.ok((await ids(host, 'host')).includes(id));
  assert.ok((await ids(guest, 'guest')).includes(id));
  assert.ok(!(await ids(guest, 'guest')).includes(unrelated));
  assert.equal((await ids(host, 'host', 1)).length, 1);
  await leaveActivity(guest, id, 'guest');
  assert.ok(!(await ids(guest, 'guest')).includes(id));
});
