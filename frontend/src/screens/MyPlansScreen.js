import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { doc, onSnapshot, serverTimestamp, updateDoc } from '@firebase/firestore';
import AppBackground from '../components/AppBackground';
import EditPlanModal from '../components/activity/EditPlanModal';
import { buildMyPlansQuery, guestLimitFor, isPreviousPlan, leaveActivity, toDate } from '../utils/activityFeed';
import usePlanTime from '../utils/usePlanTime';
import { openPlanThread } from '../utils/messaging';

const filters = ['Upcoming', 'Hosting', 'Joined', 'Previous'];
const PAGE_SIZE = 50;

export function PlansTab({ db, user, ...props }) {
  const [plans, setPlans] = useState([]);
  const [count, setCount] = useState(PAGE_SIZE);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('loading');
  const [more, setMore] = useState(false);

  useEffect(() => onSnapshot(buildMyPlansQuery(db, user.uid, count + 1), snapshot => {
    setPlans(snapshot.docs.slice(0, count).map(item => ({ ...item.data(), id: item.id })));
    setMore(snapshot.docs.length > count);
    setStatus('ready');
  }, () => setStatus('error')), [db, user.uid, count, attempt]);

  return <MyPlansScreen {...props} db={db} user={user} status={status} plans={plans}
    onRetry={() => setAttempt(n => n + 1)}
    onLoadMore={more ? () => setCount(n => n + PAGE_SIZE) : null} />;
}

const Action = ({ label, onPress, primary, disabled, destructive }) => (
  <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled}
    style={[styles.action, primary && styles.primary, disabled && styles.disabled]}>
    <Text style={[styles.buttonLabel, primary && styles.white, destructive && styles.danger]}>{label}</Text>
  </Pressable>
);

const GuestChats = ({ guests, names, busy, onMessage }) => {
  const [count, setCount] = useState(4);
  return (
    <View style={styles.row}>
      {guests.slice(0, count).map((id, i) => {
        const name = names.get(id) || 'guest ' + (i + 1);
        return <Action key={id} primary disabled={busy} label={'Message ' + name}
          onPress={() => onMessage(id, name)} />;
      })}
      {count < guests.length && <Action label="Show more guests" onPress={() => setCount(n => n + 10)} />}
      {count > 4 && <Action label="Show fewer guests" onPress={() => setCount(4)} />}
    </View>
  );
};

const MyPlansScreen = ({
  db, user, userProfile, plans, allUsers = [], status = 'ready', onLoadMore, onRetry, onDiscover, onCreate, onOpenThread
}) => {
  const [filter, setFilter] = useState('Upcoming');
  const [editingId, setEditingId] = useState(null);
  const editing = plans.find(plan => plan.id === editingId && !('cancelledAt' in plan));
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const message = async (plan, guestId, name) => {
    setNotice('Opening chat…');
    setBusy(true);
    try {
      onOpenThread(await openPlanThread(db, { plan, guestId, name }, user, userProfile));
      setNotice('');
    } catch {
      setNotice('Couldn’t open chat. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  const confirmChange = async plan => {
    setBusy(true);
    setConfirming(null);
    setNotice('Saving…');
    try {
      if (plan.creatorId === user.uid) {
        await updateDoc(doc(db, 'posts', plan.id), { cancelledAt: serverTimestamp() });
        setNotice('Plan cancelled');
      } else {
        await leaveActivity(db, plan.id, user.uid);
        setNotice('You left this plan');
      }
    } catch {
      setNotice('Couldn’t update the plan. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const now = usePlanTime();
  const names = useMemo(() => new Map(allUsers.map(person => [person.uid, person.displayName])), [allUsers]);
  const visiblePlans = useMemo(() => {
    const selected = plans.filter(plan => {
      const hosting = plan.creatorId === user.uid;
      if (!hosting && !plan.interestedUsers?.includes(user.uid)) return false;
      if (isPreviousPlan(plan, now)) return filter === 'Previous';
      return filter === 'Upcoming' || filter === (hosting ? 'Hosting' : 'Joined');
    });
    return filter === 'Previous' ? selected : selected.sort((a, b) => toDate(a.startTime) - toDate(b.startTime));
  }, [plans, user.uid, filter, now]);

  const renderPlan = ({ item: plan }) => {
    const hosting = plan.creatorId === user.uid;
    const guests = plan.interestedUsers || [];
    const capacity = guestLimitFor(plan);
    const previous = isPreviousPlan(plan, now);
    const cancelled = 'cancelledAt' in plan;
    const date = toDate(plan.startTime);
    return (
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.badge}>{hosting ? 'YOU’RE HOSTING' : 'YOU JOINED'}</Text>
          {cancelled ? <Text style={styles.danger}>Cancelled</Text> :
            !previous && guests.length >= capacity && <Text style={styles.badge}>Full</Text>}
        </View>
        <Text style={styles.name}>{plan.activity}</Text>
        <Text style={styles.when}>{date?.toLocaleString(undefined, {
          weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
        })}</Text>
        <Text style={styles.body}>{plan.location?.name}{hosting ? '' : ' · Hosted by ' + plan.creatorName}</Text>
        {!!plan.skillLevel && <Text style={styles.when}>{plan.skillLevel}</Text>}
        {!!plan.details && <Text style={styles.body}>{plan.details}</Text>}
        <Text style={styles.count}>{guests.length} of {capacity} {capacity === 1 ? 'guest place' : 'guest places'} filled</Text>
        {!previous && <>
          {hosting ? guests.length > 0 && (
            <GuestChats guests={guests} names={names} busy={busy} onMessage={(id, name) => message(plan, id, name)} />
          ) : <Action primary disabled={busy} label="Message host" onPress={() => message(plan, user.uid, plan.creatorName)} />}
          {confirming === plan.id ? <>
            <Text style={styles.body}>{hosting ? 'Cancel for everyone? All chats will become read-only.' :
              'Give up your place? Your chat will become read-only.'}</Text>
            <View style={styles.row}>
              <Action label="Keep plan" onPress={() => setConfirming(null)} />
              <Action destructive label={hosting ? 'Confirm cancellation' : 'Confirm leave'}
                onPress={() => confirmChange(plan)} />
            </View>
          </> : (
            <View style={styles.row}>
              {hosting && <Action label="Edit plan" disabled={busy} onPress={() => setEditingId(plan.id)} />}
              <Action destructive label={hosting ? 'Cancel plan' : 'Leave plan'} disabled={busy}
                onPress={() => { setNotice(''); setConfirming(plan.id); }} />
            </View>
          )}
        </>}
      </View>
    );
  };

  return (
    <AppBackground>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>My Plans</Text>
        <View style={styles.filters}>
          {filters.map(label => (
            <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: filter === label }}
              style={[styles.filter, filter === label && styles.primary]}
              onPress={() => { setFilter(label); setConfirming(null); setNotice(''); }}>
              <Text style={[styles.filterLabel, filter === label && styles.white]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {status === 'error' && <Action label="Couldn’t load plans. Tap to retry." onPress={onRetry} />}
        {!!notice && <Text accessibilityRole="alert" style={styles.when}>{notice}</Text>}
      </View>
      <FlatList data={visiblePlans} keyExtractor={plan => plan.id} renderItem={renderPlan}
        contentContainerStyle={styles.list} initialNumToRender={5} windowSize={5}
        ListEmptyComponent={status !== 'error' && (
          <View style={styles.card}>
            <Text style={styles.name}>{status === 'loading' ? 'Loading plans…' : 'No ' + filter.toLowerCase() + ' plans here yet'}</Text>
            {status === 'ready' && !onLoadMore && filter !== 'Previous' &&
              (filter === 'Hosting' ? <Action label="Create a plan" onPress={onCreate} primary /> :
                <Action label="Find a plan" onPress={onDiscover} primary />)}
          </View>
        )}
        ListFooterComponent={onLoadMore && <Action label="Load more plans" onPress={onLoadMore} />}
      />
      {editing && <EditPlanModal db={db} plan={editing} onClose={() => setEditingId(null)}
        onSaved={() => { setEditingId(null); setNotice('Plan updated'); }} />}
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 32, gap: 18 },
  title: { fontSize: 32, fontWeight: '900', color: '#0D2B3D' },
  filters: { flexDirection: 'row', backgroundColor: '#FFFDF9', padding: 4, borderRadius: 24 },
  filter: { paddingVertical: 13, borderRadius: 22, flex: 1, alignItems: 'center' },
  filterLabel: { color: '#154452', fontWeight: '700', fontSize: 13 },
  list: { padding: 16, gap: 16 },
  card: { padding: 20, borderRadius: 24, backgroundColor: '#FFFDF9', gap: 10 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  name: { fontSize: 24, fontWeight: '800', color: '#0D2B3D' },
  body: { color: '#405A64', lineHeight: 21, fontSize: 15 },
  when: { color: '#173F49', fontSize: 16, fontWeight: '700' },
  badge: { color: '#075A53', backgroundColor: '#D7F8EF', paddingVertical: 6, paddingHorizontal: 12,
    fontWeight: '800', fontSize: 12, borderRadius: 15, overflow: 'hidden' },
  count: { borderTopWidth: 1, borderColor: '#DAE9E9', paddingTop: 12, fontWeight: '600', color: '#365A61' },
  action: { backgroundColor: '#EDF4F5', borderRadius: 16, padding: 14, alignItems: 'center',
    flexGrow: 1, maxWidth: '100%' },
  primary: { backgroundColor: '#0B4850' },
  buttonLabel: { color: '#143F49', fontWeight: '700', fontSize: 15 },
  white: { color: '#FFFFFF' },
  danger: { color: '#A03124', fontWeight: '700' },
  disabled: { opacity: 0.6 }
});

export default MyPlansScreen;
