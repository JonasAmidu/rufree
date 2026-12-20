import {
  buildMessagesQuery,
  buildParticipantNames,
  buildPlanConversationId
} from '../utils/messaging';
import {
  collection,
  orderBy,
  query,
} from '@firebase/firestore';

jest.mock('@firebase/firestore', () => ({
  collection: jest.fn((...args) => args.join('/')),
  limitToLast: count => ({ last: count }),
  orderBy: jest.fn((field, direction) => ({ field, direction })),
  query: jest.fn((...args) => ({ queryArgs: args })),
}));

describe('messaging utilities', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const activity = {
    id: 'post/one',
    activity: 'Coffee Chats',
    creatorId: 'host-1',
    creatorName: 'Maya'
  };

  const user = {
    uid: 'user-2',
    email: 'user@example.com'
  };

  it('builds safe deterministic plan conversation ids', () => {
    expect(buildPlanConversationId('post/one', 'user.2')).toBe('plan_post_one_user.2');
  });

  it('builds participant names from host and signed-in profile', () => {
    expect(
      buildParticipantNames({
        activity,
        user,
        userProfile: { displayName: 'Guest User' }
      })
    ).toEqual({
      'host-1': 'Maya',
      'user-2': 'Guest User'
    });
  });

  it('builds an ordered message query', () => {
    expect(buildMessagesQuery('db', 'conversation-1')).toEqual({
      queryArgs: [
        'db/conversations/conversation-1/messages',
        { field: 'createdAt', direction: 'asc' },
        { last: 50 }
      ]
    });
    expect(collection).toHaveBeenCalledWith('db', 'conversations', 'conversation-1', 'messages');
    expect(orderBy).toHaveBeenCalledWith('createdAt', 'asc');
    expect(query).toHaveBeenCalled();
  });

});
