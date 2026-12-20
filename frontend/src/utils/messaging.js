import {
  collection,
  doc,
  runTransaction,
  orderBy,
  limitToLast,
  limit,
  where,
  query,
  serverTimestamp,
  writeBatch
} from '@firebase/firestore';

export const buildPlanConversationId = (activityId, userId) =>
  `plan_${activityId}_${userId}`.replaceAll('/', '_');

export const buildParticipantNames = ({ activity, user, userProfile }) => ({
  [activity.creatorId]: activity.creatorName || 'RuFree host',
  [user.uid]: userProfile?.displayName || user.displayName || 'RuFree user'
});

export const ensureActivityConversation = async (db, details, transaction) => {
  if (!transaction) {
    return runTransaction(db, tx => ensureActivityConversation(db, details, tx));
  }
  const { activity, user, userProfile } = details;
  if (!activity?.id || !activity?.creatorId || !user?.uid) {
    throw new Error('A host, activity, and signed-in user are required before opening chat.');
  }

  if (activity.creatorId === user.uid) {
    return null;
  }

  const conversationId = buildPlanConversationId(activity.id, user.uid);
  const conversationRef = doc(db, 'conversations', conversationId);
  const existing = await transaction.get(conversationRef);

  if (existing.exists()) {
    return conversationId;
  }

  transaction.set(conversationRef, {
    activityId: activity.id,
    activity: activity.activity || 'Nearby activity',
    participantIds: [activity.creatorId, user.uid],
    participantNames: buildParticipantNames({ activity, user, userProfile }),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastMessage: 'Plan chat opened. Confirm the meetup details here.',
    lastMessageAt: serverTimestamp()
  });

  return conversationId;
};

export const openPlanThread = async (db, { plan, guestId, name }, user, userProfile) => {
  const conversationId = await ensureActivityConversation(db, {
    activity: plan,
    user: { uid: guestId },
    userProfile: user.uid === guestId ? userProfile : { displayName: name }
  });
  return { conversationId, activityId: plan.id, activity: plan.activity, guestId, name };
};

export const buildInboxQuery = (db, uid, count = 50) =>
  query(collection(db, 'conversations'), where('participantIds', 'array-contains', uid),
    orderBy('lastMessageAt', 'desc'), limit(count));

export const buildMessagesQuery = (db, conversationId, count = 50) =>
  query(collection(db, 'conversations', conversationId, 'messages'),
    orderBy('createdAt', 'asc'), limitToLast(count));

export const sendConversationMessage = async (
  db,
  conversationId,
  { text, user, userProfile }
) => {
  const trimmed = text.trim();

  if (!conversationId || !user?.uid || !trimmed) {
    throw new Error('Choose a conversation and enter a message before sending.');
  }

  const senderName =
    userProfile?.displayName || user.displayName || 'RuFree user';

  const batch = writeBatch(db);
  const thread = doc(db, 'conversations', conversationId);
  batch.set(doc(collection(thread, 'messages')), {
    senderId: user.uid,
    senderName,
    text: trimmed,
    createdAt: serverTimestamp()
  });

  batch.update(thread, {
    updatedAt: serverTimestamp(),
    lastMessage: trimmed,
    lastMessageAt: serverTimestamp()
  });
  await batch.commit();
};
