import React from 'react';
import { render, act, fireEvent } from '@testing-library/react-native';
import { onSnapshot } from '@firebase/firestore';
import ChatScreen from '../screens/ChatScreen';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@firebase/firestore', () => ({
  doc: (_, path) => path,
  collection: jest.fn(), query: (_, order, count) => count || 'messages', orderBy: jest.fn(), limitToLast: n => n,
  onSnapshot: jest.fn(), writeBatch: jest.fn(), serverTimestamp: jest.fn()
}));

const thread = { activityId: 'plan', conversationId: 'plan_plan_g', guestId: 'g', name: 'Ben' };
const open = () => render(<ChatScreen db={{}} activeThread={thread} user={{uid:'host'}} />);

it('makes both sides read-only after the guest leaves and keeps previous messages visible', () => {
  let updatePlan;
  onSnapshot.mockImplementation((ref, update) => {
    if (ref === 'posts') {
      updatePlan = guests => update({ exists: () => true, data: () => ({ interestedUsers: guests }) });
      updatePlan(['g']);
    } else {
      update({ docs: [{ id: 'one', data: () => ({ text: 'Meet at 7' }) }] });
    }
    return () => {};
  });
  const screen = open();
  expect(screen.getByPlaceholderText('Message this plan')).toBeVisible();
  act(() => updatePlan?.([]));
  expect(screen.getByText('Meet at 7')).toBeVisible();
  expect(screen.queryByPlaceholderText('Message this plan')).toBeNull();
  expect(screen.getByText(/read-only/i)).toBeVisible();
});

it('keeps the draft visible when sending fails, and preserves new text typed while retrying', async () => {
  const { writeBatch } = require('@firebase/firestore');
  let finish;
  const commit = jest.fn().mockRejectedValueOnce(new Error('Unavailable'))
    .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  writeBatch.mockReturnValue({ set: jest.fn(), update: jest.fn(), commit });
  onSnapshot.mockImplementation((ref, update) => {
    update(ref === 'posts' ? { data: () => ({ interestedUsers: ['g'] }) } : { docs: [] });
    return () => {};
  });
  const screen = open();
  const input = screen.getByPlaceholderText('Message this plan');
  fireEvent.changeText(input, 'Hello');
  fireEvent.press(screen.getByLabelText('Send message'));
  expect(await screen.findByText('Message not sent. Please try again.')).toBeVisible();
  expect(input).toHaveDisplayValue('Hello');
  fireEvent.press(screen.getByLabelText('Send message'));
  fireEvent.changeText(input, 'Next message');
  await act(async () => finish());
  expect(input).toHaveDisplayValue('Next message');
  expect(screen.queryByText('Message not sent. Please try again.')).toBeNull();
});

it('opens on the latest 50 messages and can reveal earlier messages', () => {
  const docs = Array.from({ length: 51 }, (_, i) => ({
    id: String(i), data: () => ({ text: 'Note ' + i })
  }));
  onSnapshot.mockImplementation((ref, update) => {
    update(ref === 'posts' ? { data: () => ({ interestedUsers: ['g'] }) } : { docs: docs.slice(-ref) });
    return () => {};
  });
  const screen = open();
  expect(screen.getByText('Note 50')).toBeVisible();
  expect(screen.queryByText('Note 0')).toBeNull();
  fireEvent.press(screen.getByText('Load earlier messages'));
  expect(screen.getByText('Note 0')).toBeVisible();
});

it('distinguishes a failed participation check from a closed chat and allows retry', () => {
  let available = false;
  onSnapshot.mockImplementation((ref, update, fail) => {
    if (ref !== 'posts') update({ docs: [] });
    else if (available) update({ data: () => ({ interestedUsers: ['g'] }) });
    else fail(new Error('Offline'));
    return () => {};
  });
  const screen = open();
  available = true;
  fireEvent.press(screen.getByText('Couldn’t check participation. Tap to retry.'));
  expect(screen.getByPlaceholderText('Message this plan')).toBeVisible();
});

it('shows a cancellation instead of accepting new drafts even when the guest is still listed', () => {
  onSnapshot.mockImplementation((ref, update) => {
    update(ref === 'posts' ? { data: () => ({ interestedUsers: ['g'], cancelledAt: null }) } :
      { docs: [{ id: 'old', data: () => ({ text: 'See you there' }) }] });
    return () => {};
  });
  const screen = open();
  expect(screen.getByText('See you there')).toBeVisible();
  expect(screen.queryByPlaceholderText('Message this plan')).toBeNull();
  expect(screen.getByText('Plan cancelled. This chat is read-only.')).toBeVisible();
});
