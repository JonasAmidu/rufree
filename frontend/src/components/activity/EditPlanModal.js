import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { doc, updateDoc } from '@firebase/firestore';
import ActivityComposer, { formatDateInput, formatTimeInput } from './ActivityComposer';
import AppBackground from '../AppBackground';
import { guestLimitFor, toDate } from '../../utils/activityFeed';
import { buildActivityFields } from '../../utils/activityOptions';

export default function EditPlanModal({ db, plan, onClose, onSaved }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const start = toDate(plan.startTime) || new Date();
  const initialValues = {
    activity: plan.activity,
    locationName: plan.location.name,
    guestLimit: guestLimitFor(plan),
    skillLevel: plan.skillLevel || '',
    details: plan.details || '',
    isUrgent: plan.isUrgent,
    date: formatDateInput(start),
    time: plan.isUrgent ? '' : formatTimeInput(start)
  };

  const save = async values => {
    setSaving(true);
    setError('');
    const fields = buildActivityFields(values, plan.location);
    // Changing the meetup spot must not restart the clock on a live plan.
    if (values.isUrgent === plan.isUrgent && values.date === initialValues.date && values.time === initialValues.time) {
      fields.startTime = plan.startTime;
      fields.availableUntil = plan.availableUntil ?? null;
    }
    try {
      await updateDoc(doc(db, 'posts', plan.id), fields);
      onSaved();
    } catch {
      setError('Couldn’t save changes. Check the guest count and try again.');
      setSaving(false);
    }
  };

  return (
    <Modal animationType="slide" onRequestClose={() => { if (!saving) onClose(); }}>
      <AppBackground>
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>Edit plan</Text>
            <ActivityComposer editing initialValues={initialValues} confirmed={plan.interestedUsers?.length}
              onCancel={onClose} onSubmit={save} submitting={saving} notice={error} />
          </ScrollView>
        </KeyboardAvoidingView>
      </AppBackground>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 24, paddingVertical: 48, gap: 16 },
  title: { fontSize: 30, fontWeight: '800', color: '#0D2B3D' }
});
