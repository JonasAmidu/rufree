jest.mock('@firebase/firestore', () => ({ doc: jest.fn(), serverTimestamp: jest.fn(), runTransaction: jest.fn() }));
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import MessagesScreen, {
  buildThreadsFromConversations,
  buildThreadsFromActivities,
  buildMessageMetrics,
  DEFAULT_MESSAGE_THREADS
} from '../screens/MessagesScreen';

describe('MessagesScreen', () => {
  it('summarises thread metrics for the hero card', () => {
    expect(buildMessageMetrics(DEFAULT_MESSAGE_THREADS)).toEqual({
      unreadCount: 3,
      availableNowCount: 2,
      activityMatches: 3
    });
  });

  it('renders conversation previews for active threads', () => {
    const onOpenThread = jest.fn();
    const { getByText, getByTestId } = render(
      <MessagesScreen onOpenThread={onOpenThread} threads={DEFAULT_MESSAGE_THREADS} />
    );

    expect(getByText('Your plans')).toBeTruthy();
    expect(getByText('Maya')).toBeTruthy();
    expect(getByText('Chats start from real plans.')).toBeTruthy();

    fireEvent.press(getByTestId('message-thread-coffee-maya'));
    expect(onOpenThread).toHaveBeenCalledWith(DEFAULT_MESSAGE_THREADS[0]);
  });

  it('builds message threads from joined and hosted activities', () => {
    const threads = buildThreadsFromActivities(
      [
        {
          id: 'post-hosted',
          activity: 'Coffee Chats',
          creatorId: 'user-1',
          creatorName: 'Host User',
          interestedUsers: ['user-2'],
          isUrgent: true
        },
        {
          id: 'post-joined',
          activity: 'Tennis',
          creatorId: 'user-3',
          creatorName: 'Maya',
          interestedUsers: ['user-1']
        },
        {
          id: 'post-unrelated',
          activity: 'Cinema',
          creatorId: 'user-4',
          interestedUsers: []
        }
      ],
      { uid: 'user-1' }
    );

    expect(threads).toHaveLength(2);
    expect(threads[0]).toMatchObject({
      id: 'plan_post-hosted_user-2',
      activity: 'Coffee Chats',
      guestId: 'user-2'
    });
    expect(threads[1]).toMatchObject({
      id: 'plan_post-joined_user-1',
      name: 'Maya',
      activity: 'Tennis'
    });
  });

  it('builds message threads from persisted conversations', () => {
    const threads = buildThreadsFromConversations(
      [
        {
          id: 'conversation-1',
          activity: 'Coffee Chats',
          participantNames: {
            'user-1': 'Host User',
            'user-2': 'Maya'
          },
          lastMessage: 'See you at 6.',
          lastMessageAt: new Date('2026-06-12T18:00:00.000Z')
        }
      ],
      { uid: 'user-1' }
    );

    expect(threads).toEqual([
      expect.objectContaining({
        id: 'conversation-1',
        name: 'Maya',
        activity: 'Coffee Chats',
        lastMessage: 'See you at 6.'
      })
    ]);
  });

  it('shows an empty state when no threads exist', () => {
    const onFindPeople = jest.fn();
    const { getByTestId, getByText } = render(
      <MessagesScreen onFindPeople={onFindPeople} threads={[]} />
    );

    expect(getByTestId('messages-empty-state')).toBeTruthy();
    fireEvent.press(getByText('Find people available now'));
    expect(onFindPeople).toHaveBeenCalledTimes(1);
  });
});

it('offers one chat per confirmed guest even if only one chat exists yet', () => {
  const user = { uid: 'host' };
  const activity = { id: 'p1', activity: 'Tennis', creatorId: 'host', interestedUsers: ['g1', 'g2'] };
  const screen = render(
    <MessagesScreen user={user} activities={[activity, { ...activity, id: 'empty', interestedUsers: [] }]}
      allUsers={[{ uid: 'g2', displayName: 'Rory' }]}
      conversations={[{
        id: 'plan_p1_g1', activityId: 'p1', activity: 'Tennis', participantIds: ['host', 'g1'],
        participantNames: { host: 'Asha', g1: 'Ben' }, lastMessage: 'Bring a racket'
      }]} />
  );
  expect(screen.getByText('Bring a racket')).toBeVisible();
  expect(screen.getByText('Rory')).toBeVisible();
  expect(screen.getAllByTestId(/^message-thread-/)).toHaveLength(2);
  expect(screen.queryByText('Available now')).toBeNull();
  expect(screen.queryByText('0 unread')).toBeNull();
});

it('lets a host retry opening a missing guest chat without asking the guest to rejoin', async () => {
  const { runTransaction } = require('@firebase/firestore');
  runTransaction.mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce('plan_tennis_g1');
  const onOpenThread = jest.fn();
  const screen = render(<MessagesScreen db={{}} user={{ uid: 'host' }}
    onOpenThread={onOpenThread} allUsers={[{uid: 'g1', displayName: 'Rory'}]}
    activities={[{ id: 'tennis', creatorId: 'host', interestedUsers: ['g1'] }]} />);
  fireEvent.press(screen.getByText('Rory'));
  expect(await screen.findByText('Couldn’t open chat. Tap the conversation to retry.')).toBeVisible();
  fireEvent.press(screen.getByText('Rory'));
  await waitFor(() =>
    expect(onOpenThread).toHaveBeenCalledWith(expect.objectContaining({ conversationId: 'plan_tennis_g1' }))
  );
});

it('shows a retryable inbox error instead of a misleading empty state', () => {
  const retry = jest.fn();
  const screen = render(<MessagesScreen inboxStatus="error" onRetry={retry} />);
  expect(screen.queryByTestId('messages-empty-state')).toBeNull();
  fireEvent.press(screen.getByText('Couldn’t load chats. Tap to retry.'));
  expect(retry).toHaveBeenCalled();
});

it('offers older conversations before labelling missing previews as new', () => {
  const more = jest.fn();
  const screen = render(<MessagesScreen user={{ uid: 'host' }} onLoadMore={more}
    conversations={[{ id: 'saved', activityId: 'p', participantIds: ['host','g'], lastMessage: 'Newest' }]}
    activities={[{ id: 'older', creatorId: 'host', interestedUsers: ['old'] }]} />);
  expect(screen.getByText('Newest')).toBeVisible();
  expect(screen.queryAllByText('Start a private chat about this plan.').length).toBe(0);
  fireEvent.press(screen.getByText('Load earlier chats'));
  expect(more).toHaveBeenCalled();
});

it('keeps saved chat history without offering to start a new chat for a cancelled plan', () => {
  const plan = { id: 'old', creatorId: 'host', interestedUsers: ['guest'], cancelledAt: new Date() };
  expect(buildThreadsFromActivities([plan], { uid: 'host' })).toEqual([]);
  const screen = render(<MessagesScreen activities={[plan]} user={{ uid: 'host' }}
    conversations={[{ id: 'saved', participantIds: ['host', 'guest'], activityId: 'old', lastMessage: 'Old reply' }]} />);
  expect(screen.getByText('Old reply')).toBeVisible();
});
