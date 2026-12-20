import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { doc, onSnapshot } from '@firebase/firestore';
import { buildMessagesQuery, sendConversationMessage } from '../utils/messaging';

const ChatScreen = ({ db, activeThread, user, userProfile, onClose }) => {
  const list = useRef(null);
  const lastVisible = useRef(null);
  const [count, setCount] = useState(50);
  const [hasEarlier, setHasEarlier] = useState(false);
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [activeMessages, setActiveMessages] = useState([]);
  const [sendError, setSendError] = useState(false);
  const [messageDraft, setMessageDraft] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [participation, setParticipation] = useState('loading');
  const [title, setTitle] = useState(activeThread.activity);

  useEffect(() => onSnapshot(
    doc(db, 'posts', activeThread.activityId),
    snapshot => {
      const plan = snapshot.data();
      if (plan?.activity) setTitle(plan.activity);
      if (plan && 'cancelledAt' in plan) setParticipation('cancelled');
      else setParticipation(plan?.interestedUsers?.includes(activeThread.guestId) ? 'active' : 'closed');
    },
    () => setParticipation('error')
  ), [db, activeThread.activityId, activeThread.guestId, attempt]);

  useEffect(() => {
    // One extra record tells us whether there is more history.
    return onSnapshot(buildMessagesQuery(db, activeThread.conversationId, count + 1),
      snapshot => {
        setStatus('ready');
        setHasEarlier(snapshot.docs.length > count);
        setActiveMessages(snapshot.docs.slice(-count).map(item => ({ ...item.data(), id: item.id })));
      },
      () => setStatus('error')
    );
  }, [db, activeThread.conversationId, count, attempt]);

  const handleSendMessage = async () => {
    if (!activeThread?.conversationId) {
      return;
    }

    setSendingMessage(true);
    setSendError(false);

    try {
      await sendConversationMessage(db, activeThread.conversationId, {
        text: messageDraft,
        user,
        userProfile
      });
      setMessageDraft(current => current === messageDraft ? '' : current);
    } catch {
      setSendError(true);
    } finally {
      setSendingMessage(false);
    }
  };

  const bubbles = useMemo(() => activeMessages.map((message) => {
    const mine = message.senderId === user.uid;

    return (
      <View
        key={message.id}
        style={[styles.messageBubble, mine && styles.messageBubbleMine]}
      >
        <Text style={[styles.messageSender, mine && styles.messageSenderMine]}>
          {mine ? 'You' : message.senderName || 'RuFree user'}
        </Text>
        <Text style={[styles.messageText, mine && styles.messageTextMine]}>
          {message.text}
        </Text>
      </View>
    );
  }), [activeMessages, user.uid]);

  const scrollToLatest = () => {
    const latest = activeMessages[activeMessages.length - 1]?.id;
    if (latest && latest !== lastVisible.current) {
      list.current?.scrollToEnd({ animated: false });
      lastVisible.current = latest;
    }
  };

  return (
    <KeyboardAvoidingView style={styles.threadScreen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.threadHeader}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back to messages"
          onPress={onClose}
          style={styles.closeButton}
        >
          <Ionicons color="#0B2C34" name="chevron-back" size={24} />
        </TouchableOpacity>
        <View style={styles.threadTitleWrap}>
          <Text numberOfLines={1} style={styles.threadTitle}>
            {activeThread?.name || 'Conversation'}
          </Text>
          <Text numberOfLines={1} style={styles.threadSubtitle}>
            {title || 'RuFree plan'}
          </Text>
        </View>
      </View>

      <ScrollView ref={list} onContentSizeChange={scrollToLatest} contentContainerStyle={styles.messageList}>
        {hasEarlier && (
          <TouchableOpacity accessibilityRole="button" onPress={() => setCount(n => n + 50)}>
            <Text style={styles.emptyThreadBody}>Load earlier messages</Text>
          </TouchableOpacity>
        )}
        {status === 'error' ? (
          <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(n => n + 1)}>
            <Text style={styles.emptyThreadBody}>Couldn’t load messages. Tap to retry.</Text>
          </TouchableOpacity>
        ) : status === 'loading' ? (
          <Text style={styles.emptyThreadBody}>Loading messages…</Text>
        ) : activeMessages.length ? (
          bubbles
        ) : (
          <View style={styles.emptyThread}>
            <Text style={styles.emptyThreadTitle}>No messages yet</Text>
            <Text style={styles.emptyThreadBody}>
              Send the first note to confirm where and when to meet.
            </Text>
          </View>
        )}
      </ScrollView>

      {sendError && <Text accessibilityRole="alert" style={styles.emptyThreadBody}>
        Message not sent. Please try again.
      </Text>}
      {participation === 'error' ? (
        <TouchableOpacity style={styles.emptyThread} accessibilityRole="button" onPress={() => setAttempt(n => n + 1)}>
          <Text style={styles.emptyThreadBody}>Couldn’t check participation. Tap to retry.</Text>
        </TouchableOpacity>
      ) : participation !== 'active' ? (
        <Text style={styles.emptyThread}>
          {participation === 'loading' ? 'Checking participation…' :
            participation === 'cancelled' ? 'Plan cancelled. This chat is read-only.' : 'This plan chat is read-only.'}
        </Text>
      ) : (
        <View style={styles.composer}>
          <TextInput
            maxLength={500}
            multiline
            onChangeText={setMessageDraft}
            placeholder="Message this plan"
            placeholderTextColor="#6F838C"
            style={styles.messageInput}
            value={messageDraft}
          />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Send message"
            disabled={sendingMessage || !messageDraft.trim()}
            onPress={handleSendMessage}
            style={[
              styles.sendButton,
              (sendingMessage || !messageDraft.trim()) && styles.sendButtonDisabled
            ]}
          >
            <Ionicons color="#FFFFFF" name="send" size={20} />
          </TouchableOpacity>
        </View>
      )}
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  threadScreen: {
    backgroundColor: '#F5FBFC',
    flex: 1
  },
  threadHeader: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomColor: '#DCE8ED',
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 14,
    paddingTop: 52
  },
  closeButton: {
    alignItems: 'center',
    backgroundColor: '#EAF7F5',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40
  },
  threadTitleWrap: {
    flex: 1
  },
  threadTitle: {
    color: '#103141',
    fontSize: 20,
    fontWeight: '900'
  },
  threadSubtitle: {
    color: '#5F747D',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2
  },
  messageList: {
    flexGrow: 1,
    gap: 10,
    justifyContent: 'flex-end',
    padding: 16
  },
  messageBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderColor: '#DCE8ED',
    borderRadius: 18,
    borderWidth: 1,
    maxWidth: '86%',
    paddingHorizontal: 14,
    paddingVertical: 10
  },
  messageBubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: '#086E65',
    borderColor: '#086E65'
  },
  messageSender: {
    color: '#506670',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 4
  },
  messageSenderMine: {
    color: '#DDFCF7'
  },
  messageText: {
    color: '#14364B',
    fontSize: 15,
    lineHeight: 21
  },
  messageTextMine: {
    color: '#FFFFFF'
  },
  emptyThread: {
    alignItems: 'center',
    alignSelf: 'center',
    padding: 24
  },
  emptyThreadTitle: {
    color: '#123247',
    fontSize: 20,
    fontWeight: '900',
    marginBottom: 8
  },
  emptyThreadBody: {
    color: '#5A707B',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center'
  },
  composer: {
    alignItems: 'flex-end',
    backgroundColor: '#FFFFFF',
    borderTopColor: '#DCE8ED',
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 10,
    padding: 14
  },
  messageInput: {
    backgroundColor: '#EFF7F8',
    borderRadius: 18,
    color: '#103141',
    flex: 1,
    fontSize: 15,
    maxHeight: 110,
    minHeight: 46,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  sendButton: {
    alignItems: 'center',
    backgroundColor: '#086E65',
    borderRadius: 22,
    height: 44,
    justifyContent: 'center',
    width: 44
  },
  sendButtonDisabled: {
    backgroundColor: '#9DB2BA'
  }
});

export default ChatScreen;
