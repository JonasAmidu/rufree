import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { serverTimestamp } from '@firebase/firestore';
import AppBackground from '../components/AppBackground';
import ActivityComposer from '../components/activity/ActivityComposer';
import { auth, db } from '../firebase/config';
import { createActivity } from '../utils/activityFeed';
import { buildActivityFields } from '../utils/activityOptions';
import { toPublicLocation } from '../utils/privacy';

const getCreatorName = (user, creatorProfile) => {
  if (creatorProfile?.displayName) {
    return creatorProfile.displayName;
  }

  if (user?.displayName) {
    return user.displayName;
  }

  if (user?.email) {
    return user.email.split('@')[0];
  }

  return 'RuFree user';
};

export const buildCreateActivityPayload = (values, { currentLocation, creatorProfile, user }) => {
  const creatorId = user?.uid || auth.currentUser?.uid;
  const publicLocation = toPublicLocation(currentLocation || creatorProfile?.location);

  if (!creatorId) {
    throw new Error('Sign in again before posting an activity.');
  }

  return {
    ...buildActivityFields(values, publicLocation),
    creatorPhotoUrl: creatorProfile?.photoUrl || '',
    creatorId,
    creatorName: getCreatorName(user || auth.currentUser, creatorProfile),
    createdAt: serverTimestamp()
  };
};

const CreateActivityScreen = ({
  user = auth.currentUser,
  creatorProfile = null,
  currentLocation = null,
  onSubmit,
  onCancel
}) => {
  const [draft, setDraft] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const [notice, setNotice] = useState('');
  const handleSubmit = async (values) => {
    setNotice('');
    try {
      const payload = buildCreateActivityPayload(values, {
        currentLocation,
        creatorProfile,
        user
      });

      setSubmitting(true);
      if (onSubmit) {
        await onSubmit(payload);
      } else {
        await createActivity(db, payload);
      }

      setDraft(n => n + 1);
      setNotice('Activity posted');
      Alert.alert('Activity posted', values.isUrgent
        ? 'Your activity is live for nearby people right now.'
        : 'Find your scheduled activity in My Plans.');
    } catch (error) {
      setNotice('Could not post activity. Please try again.');
      Alert.alert('Could not post activity', error.message || 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppBackground>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.header}>
            <Text style={styles.title}>Create a plan</Text>
            <Text style={styles.subtitle}>Meet now or choose a time for later. You can edit the details in My Plans.</Text>
          </View>

          <ActivityComposer key={draft} notice={notice} onSubmit={handleSubmit} onCancel={onCancel} submitting={submitting} />
        </ScrollView>
      </KeyboardAvoidingView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1
  },
  container: {
    padding: 24,
    gap: 20
  },
  header: {
    gap: 10
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    color: '#0D2B3D'
  },
  subtitle: {
    color: '#496471',
    fontSize: 16,
    lineHeight: 24
  }
});

export default CreateActivityScreen;
