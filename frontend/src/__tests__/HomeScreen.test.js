import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import HomeScreen from '../screens/HomeScreen';

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: () => new Promise(() => {})
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../firebase/config', () => ({ db: {}, auth: {} }));
jest.mock('@firebase/auth', () => ({}));
jest.mock('@firebase/firestore', () => ({
  addDoc: jest.fn(), serverTimestamp: () => 'timestamp', collection: (_, path) => path, query: jest.fn(), orderBy: jest.fn(), limit: jest.fn(),
  runTransaction: jest.fn(), onSnapshot: () => () => {}
}));

const tennis = {
  id: 'tennis', activity: 'Tennis match', location: { name: 'Court 1' },
  creatorName: 'Asha', creatorId: 'host', isUrgent: true,
  guestLimit: 1, interestedUsers: []
};
const home = (activity = tennis, uid = 'guest', onOpenThread) => (
  <HomeScreen user={{ uid }} userProfile={{ displayName: 'Ben', favoriteActivities: ['Tennis'] }}
    activities={[activity]} allUsers={[]} feedStatus="ready" onOpenThread={onOpenThread} />
);

it('lets someone browse and search loaded plans before location permission resolves', () => {
  const screen = render(home());
  expect(screen.getByText('Tennis match')).toBeVisible();
  fireEvent.changeText(screen.getByPlaceholderText(/Search coffee/), 'coffee');
  expect(screen.queryByText('Tennis match')).toBeNull();
});

it('hides full, past and cancelled plans from discovery, reopening when someone leaves', () => {
  const screen = render(home());
  expect(screen.getByText('1 place left')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Join now' })).toBeEnabled();
  const full = { ...tennis, interestedUsers: ['rival'] };
  screen.rerender(home(full));
  expect(screen.queryByText('Tennis match')).toBeNull();
  expect(screen.queryByText('AVAILABLE NOW')).toBeNull();
  screen.rerender(home(full, 'rival'));
  expect(screen.queryByText('Tennis match')).toBeNull();
  screen.rerender(home(full, 'host'));
  expect(screen.queryByText('Tennis match')).toBeNull();
  screen.rerender(home({ ...tennis, cancelledAt: null }));
  expect(screen.queryByText('Tennis match')).toBeNull();
  screen.rerender(home({ ...tennis, availableUntil: new Date(1) }));
  expect(screen.queryByText('Tennis match')).toBeNull();
  screen.rerender(home(tennis, 'host'));
  expect(screen.getByText('Hosting')).toBeVisible();
  expect(screen.queryByText('Join now')).toBeNull();
});

it('posts tennis from Home with the selected limit and reports success on screen', async () => {
  const { addDoc } = require('@firebase/firestore');
  addDoc.mockResolvedValue({ id: 'plan1' });
  const screen = render(home());
  fireEvent.press(screen.getByText('+'));
  fireEvent.press(screen.getByTestId('activity-preset-Tennis'));
  fireEvent.changeText(screen.getByLabelText('Guest places'), '2');
  fireEvent.changeText(screen.getByTestId('location-name-input'), 'Court 2');
  fireEvent.press(screen.getByText('Post activity'));
  expect(addDoc).toHaveBeenCalledWith('posts', expect.objectContaining({
    guestLimit: 2, tags: ['tennis'], creatorPhotoUrl: ''
  }));
  expect(await screen.findByText('Activity posted')).toBeVisible();
});

it('shows a busy state then explains a lost race, without claiming a place', async () => {
  const { runTransaction } = require('@firebase/firestore');
  let rejectJoin;
  runTransaction.mockReturnValueOnce(new Promise((_, reject) => { rejectJoin = reject; }));
  const screen = render(home());
  fireEvent.press(screen.getByText('Join now'));
  expect(screen.getByRole('button', { name: 'Joining…' })).toBeDisabled();
  rejectJoin({ code: 'plan/full' });
  expect(await screen.findByText('Someone took the last place.')).toBeVisible();
  expect(screen.queryByText('Leave plan')).toBeNull();
  screen.rerender(home({ ...tennis, interestedUsers: ['other'] }));
  expect(screen.getByText('Someone took the last place.')).toBeVisible();
  expect(screen.queryByText('Tennis match')).toBeNull();
  screen.rerender(home({ ...tennis, interestedUsers: [] }));
  expect(screen.queryAllByText('Someone took the last place.').length).toBe(0);
  expect(screen.getByText('1 place left')).toBeVisible();
});

it('confirms the last place and offers the guest their own host chat after the card disappears', async () => {
  const { runTransaction } = require('@firebase/firestore');
  runTransaction.mockResolvedValueOnce('private-id');
  const open = jest.fn();
  const plan = { ...tennis, skillLevel: 'Intermediate', details: 'Bring a racket.' };
  const screen = render(home(plan, 'guest', open));
  expect(screen.getByText('Intermediate')).toBeVisible();
  expect(screen.getByText('Bring a racket.')).toBeVisible();
  fireEvent.press(screen.getByText('Join now'));
  expect(await screen.findByText('You’re in!')).toBeVisible();
  screen.rerender(home({ ...plan, interestedUsers: ['guest'] }, 'guest', open));
  expect(open).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText('Message host'));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({
    conversationId: 'private-id', guestId: 'guest', activityId: 'tennis', name: 'Asha'
  }));
  expect(screen.queryByText('You’re in!')).toBeNull();
});
