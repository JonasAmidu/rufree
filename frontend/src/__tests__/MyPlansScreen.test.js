import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { updateDoc, runTransaction } from '@firebase/firestore';
import MyPlansScreen from '../screens/MyPlansScreen';

jest.mock('@firebase/firestore', () => ({
  doc: (_, path, id) => path + '/' + id, updateDoc: jest.fn(), serverTimestamp: () => 'server-time',
  arrayRemove: id => ({ remove: id }), increment: n => n, runTransaction: jest.fn()
}));

const tennis = {
  id: 'one', activity: 'Tennis', location: { name: 'Court 1', latitude: 50, longitude: -1 },
  creatorId: 'host', creatorName: 'Asha', guestLimit: 1, interestedUsers: ['ben'],
  skillLevel: 'Beginner', details: 'Bring a racket', isUrgent: true,
  startTime: new Date(), availableUntil: new Date(Date.now() + 3600000)
};
const show = (uid, plans, open) => render(
  <MyPlansScreen user={{ uid }} plans={plans} db={{}}
    allUsers={[{ uid: 'ben', displayName: 'Ben' }]} onOpenThread={open} />
);
beforeEach(() => jest.clearAllMocks());

it('organises full plans by role and separates cancelled or past plans from upcoming plans', () => {
  const screen = show('host', [
    tennis,
    { ...tennis, id: 'two', creatorId: 'other', interestedUsers: ['host'], activity: 'Coffee' },
    { ...tennis, id: 'three', activity: 'Hiking', cancelledAt: new Date() },
    { ...tennis, id: 'four', activity: 'Brunch', availableUntil: new Date(0) }
  ]);
  expect(screen.getByText('Tennis')).toBeVisible();
  expect(screen.getByText('Coffee')).toBeVisible();
  expect(screen.queryByText('Hiking')).toBeNull();
  fireEvent.press(screen.getByText('Hosting'));
  expect(screen.queryByText('Coffee')).toBeNull();
  expect(screen.getByText('Message Ben')).toBeVisible();
  expect(screen.getByText('Edit plan')).toBeVisible();
  fireEvent.press(screen.getByText('Joined'));
  expect(screen.getByText('Message host')).toBeVisible();
  expect(screen.queryByText('Edit plan')).toBeNull();
  expect(screen.queryByText('Tennis')).toBeNull();
  fireEvent.press(screen.getByText('Previous'));
  expect(screen.getByText('Hiking')).toBeVisible();
  expect(screen.getByText('Cancelled')).toBeVisible();
  expect(screen.getByText('Brunch')).toBeVisible();
  expect(screen.queryByText('Cancel plan')).toBeNull();
});

it.each([['host', 'Cancel plan', 'Confirm cancellation', { cancelledAt: 'server-time' }],
         ['ben', 'Leave plan', 'Confirm leave', { interestedUsers: { remove: 'ben' }, interestedCount: -1 }]])(
  '%s can back out before confirming a change to attendance', async (uid, action, confirm, update) => {
    const screen = show(uid, [tennis]);
    fireEvent.press(screen.getByText(action));
    expect(updateDoc).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText('Keep plan'));
    expect(screen.queryByText(confirm)).toBeNull();
    fireEvent.press(screen.getByText(action));
    fireEvent.press(screen.getByText(confirm));
    expect(updateDoc).toHaveBeenCalledWith('posts/one', update);
    expect(await screen.findByText(uid === 'host' ? 'Plan cancelled' : 'You left this plan')).toBeVisible();
  }
);

it('preserves the schedule and protects existing places when a host changes the court', async () => {
  const screen = show('host', [{ ...tennis, guestLimit: 2, interestedUsers: ['ben', 'cleo'] }]);
  fireEvent.press(screen.getByText('Edit plan'));
  expect(screen.getByLabelText('Skill level')).toHaveDisplayValue('Beginner');
  fireEvent.changeText(screen.getByTestId('location-name-input'), 'Court 2');
  fireEvent.changeText(screen.getByLabelText('Guest places'), '1');
  fireEvent.press(screen.getByText('Save changes'));
  expect(updateDoc).not.toHaveBeenCalled();
  expect(screen.getByText('You already have 2 confirmed guests.')).toBeVisible();
  fireEvent.changeText(screen.getByLabelText('Guest places'), '3');
  fireEvent.press(screen.getByText('Save changes'));
  expect(await screen.findByText('Plan updated')).toBeVisible();
  expect(updateDoc).toHaveBeenCalledWith('posts/one', {
    activity: 'Tennis', tags: ['tennis'], guestLimit: 3, skillLevel: 'Beginner', details: 'Bring a racket',
    isUrgent: true, startTime: tennis.startTime, availableUntil: tennis.availableUntil,
    location: { ...tennis.location, name: 'Court 2' }
  });
});

it.each([['host', 'Message Ben', 'Ben'], ['ben', 'Message host', 'Asha']])(
  'opens the same private conversation from My Plans for %s', async (uid, button, name) => {
    const open = jest.fn();
    runTransaction.mockResolvedValueOnce('plan_one_ben');
    const screen = show(uid, [tennis], open);
    fireEvent.press(screen.getByText(button));
    await waitFor(() => expect(open).toHaveBeenCalledWith(expect.objectContaining({
      conversationId: 'plan_one_ben', guestId: 'ben', activityId: 'one', name
    })));
  }
);

it('keeps plan controls within reach for large groups and reveals more private chats on demand', () => {
  const guests = Array.from({ length: 200 }, (_, index) => 'guest-' + index);
  const screen = show('host', [{ ...tennis, interestedUsers: guests, guestLimit: 200 }]);
  expect(screen.getByText('Message guest 1')).toBeVisible();
  expect(screen.queryByText('Message guest 5')).toBeNull();
  fireEvent.press(screen.getByText('Show more guests'));
  expect(screen.getByText('Message guest 5')).toBeVisible();
  expect(screen.queryByText('Message guest 200')).toBeNull();
});
