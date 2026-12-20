import React, { useEffect, useMemo, useState } from 'react';
import { onSnapshot } from '@firebase/firestore';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AppBackground from '../components/AppBackground';
import { buildInboxQuery, buildPlanConversationId, openPlanThread } from '../utils/messaging';
import ConversationPreviewCard from '../components/messages/ConversationPreviewCard';
import EmptyMessagesState from '../components/messages/EmptyMessagesState';

export const DEFAULT_MESSAGE_THREADS = [
  {
    id: 'coffee-maya',
    name: 'Maya',
    activity: 'Coffee Hangout',
    availableNow: true,
    distanceLabel: '0.8 km',
    lastActiveLabel: '2m ago',
    lastMessage: 'I can be there in 15. Want to grab the table by the window?',
    nextWindow: '',
    unreadCount: 2
  },
  {
    id: 'walk-james',
    name: 'James',
    activity: 'Evening Walk',
    availableNow: true,
    distanceLabel: '1.3 km',
    lastActiveLabel: '5m ago',
    lastMessage: 'A couple of us are heading toward the riverside path now.',
    nextWindow: '',
    unreadCount: 0
  },
  {
    id: 'tennis-priya',
    name: 'Priya',
    activity: 'Tennis Match',
    availableNow: false,
    distanceLabel: '2.1 km',
    lastActiveLabel: '20m ago',
    lastMessage: 'Court 3 opened up. If you are free after work, join us there.',
    nextWindow: 'Tonight at 7:30',
    unreadCount: 1
  }
];

export const buildMessageMetrics = (threads = []) => ({
  unreadCount: threads.reduce((sum, thread) => sum + (thread.unreadCount || 0), 0),
  availableNowCount: threads.filter((thread) => thread.availableNow).length,
  activityMatches: new Set(threads.map((thread) => thread.activity).filter(Boolean)).size
});

const toDate = (value) => {
  if (!value) {
    return null;
  }

  if (typeof value.toDate === 'function') {
    return value.toDate();
  }

  if (value instanceof Date) {
    return value;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatWindowLabel = (value) => {
  const date = toDate(value);
  return date ? date.toLocaleString() : '';
};

export const buildThreadsFromActivities = (activities = [], user, allUsers = []) => {
  const names = new Map(allUsers.map(person => [person.uid, person.displayName]));
  return activities.flatMap(plan => {
    if ('cancelledAt' in plan) return [];
    const hosting = plan.creatorId === user?.uid;
    const guests = new Set(plan.interestedUsers || []);
    guests.delete(plan.creatorId);
    return [...guests].filter(id => hosting || id === user?.uid).map(guestId => ({
      id: buildPlanConversationId(plan.id, guestId),
      source: 'activity',
      plan,
      guestId,
      name: (hosting ? names.get(guestId) : plan.creatorName) || 'RuFree user',
      activity: plan.activity || 'Nearby activity',
      lastActiveLabel: 'New',
      lastMessage: 'Start a private chat about this plan.'
    }));
  });
};

export const buildThreadsFromConversations = (conversations = [], user) =>
  conversations.map(conversation => {
    const [hostId, guestId] = conversation.participantIds || Object.keys(conversation.participantNames || {});
    const otherId = hostId === user?.uid ? guestId : hostId;
    return {
      id: conversation.id,
      conversationId: conversation.id,
      activityId: conversation.activityId,
      guestId,
      source: 'conversation',
      name: conversation.participantNames?.[otherId] || 'RuFree user',
      activity: conversation.activity || 'Nearby activity',
      lastActiveLabel: formatWindowLabel(conversation.lastMessageAt) || 'New',
      lastMessage: conversation.lastMessage || 'Start a private chat about this plan.'
    };
  });

export const PlanInbox = ({ db, user, ...props }) => {
  const [count, setCount] = useState(50);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('loading');
  const [conversations, setConversations] = useState([]);
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => onSnapshot(
    buildInboxQuery(db, user.uid, count + 1),
    snapshot => {
      setConversations(snapshot.docs.slice(0, count).map(item => ({ ...item.data(), id: item.id })));
      setHasMore(snapshot.docs.length > count);
      setStatus('ready');
    },
    () => setStatus('error')
  ), [db, user.uid, count, attempt]);

  return (
    <MessagesScreen
      {...props}
      db={db}
      user={user}
      conversations={conversations}
      inboxStatus={status}
      onRetry={() => setAttempt(n => n + 1)}
      onLoadMore={hasMore ? () => setCount(n => n + 50) : null}
    />
  );
};

const MessagesScreen = ({
  db, userProfile, inboxStatus, onRetry, onLoadMore, threads: suppliedThreads,
  activities, conversations, user, allUsers, onOpenThread, onFindPeople
}) => {
  const threads = useMemo(() => {
    if (suppliedThreads) return suppliedThreads;
    const titles = new Map(activities?.map(plan => [plan.id, plan.activity]));
    const saved = buildThreadsFromConversations(conversations, user).map(thread => ({
      ...thread, activity: titles.get(thread.activityId) || thread.activity
    }));
    // A chat outside the loaded page is not necessarily missing.
    if (onLoadMore) return saved;
    const known = new Set(saved.map(t => buildPlanConversationId(t.activityId, t.guestId)));
    const missing = buildThreadsFromActivities(activities, user, allUsers).filter(t => !known.has(t.id));
    return [...saved, ...missing];
  }, [suppliedThreads, conversations, activities, user, allUsers, onLoadMore]);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState(false);

  const openThread = async thread => {
    if (opening) return;
    setOpenError(false);
    if (!thread.plan) {
      onOpenThread?.(thread);
      return;
    }
    setOpening(true);
    try {
      onOpenThread({ ...thread, ...await openPlanThread(db, thread, user, userProfile) });
    } catch {
      setOpenError(true);
    } finally {
      setOpening(false);
    }
  };

  const header = (
    <View style={styles.header}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>Messages</Text>
        <Text style={styles.title}>Chats start from real plans.</Text>
        <Text style={styles.subtitle}>
          Each guest has a private chat with the host after joining.
        </Text>
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Your plans</Text>
        <Text style={styles.sectionCaption}>Fast replies for meetups happening nearby.</Text>
      </View>

      {opening && <Text style={styles.sectionCaption}>Opening chat…</Text>}
      {openError && <Text accessibilityRole="alert" style={styles.sectionTitle}>
        Couldn’t open chat. Tap the conversation to retry.
      </Text>}
    </View>
  );

  return (
    <AppBackground>
      <FlatList
        contentContainerStyle={styles.container}
        style={styles.screen}
        data={inboxStatus === 'error' || inboxStatus === 'loading' ? [] : threads}
        keyExtractor={thread => thread.id}
        renderItem={({ item }) => <ConversationPreviewCard onPress={openThread} thread={item} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          inboxStatus === 'error' ? (
            <TouchableOpacity accessibilityRole="button" onPress={onRetry}>
              <Text style={styles.sectionTitle}>Couldn’t load chats. Tap to retry.</Text>
            </TouchableOpacity>
          ) : inboxStatus === 'loading' ? (
            <Text style={styles.sectionCaption}>Loading conversations…</Text>
          ) : (
            <EmptyMessagesState onPrimaryAction={onFindPeople} />
          )
        }
        ListFooterComponent={onLoadMore && inboxStatus !== 'error' ? (
          <TouchableOpacity accessibilityRole="button" onPress={onLoadMore}>
            <Text style={styles.sectionTitle}>Load earlier chats</Text>
          </TouchableOpacity>
        ) : null}
      />
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1
  },
  container: {
    gap: 18,
    padding: 24
  },
  header: {
    gap: 10
  },
  eyebrow: {
    color: '#0CA999',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1
  },
  title: {
    color: '#0E2F43',
    fontSize: 32,
    fontWeight: '800',
    lineHeight: 38
  },
  subtitle: {
    color: '#4F6976',
    fontSize: 16,
    lineHeight: 24
  },
  sectionHeader: {
    gap: 4,
    marginTop: 4
  },
  sectionTitle: {
    color: '#13354A',
    fontSize: 19,
    fontWeight: '800'
  },
  sectionCaption: {
    color: '#637A86',
    fontSize: 14
  },
  threadList: {
    gap: 12
  },
  guidanceCard: {
    backgroundColor: '#FFF5E8',
    borderColor: '#FFD39D',
    borderRadius: 24,
    borderWidth: 1,
    gap: 8,
    padding: 20
  },
  guidanceTitle: {
    color: '#103141',
    fontSize: 18,
    fontWeight: '800'
  },
  guidanceBody: {
    color: '#596E78',
    lineHeight: 22
  }
});

export default MessagesScreen;
