import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { sendPasswordResetEmail, signOut } from '@firebase/auth';
import { collection, limit, onSnapshot, query } from '@firebase/firestore';
import { auth, db } from '../firebase/config';
import HomeScreen from '../screens/HomeScreen';
import { PlansTab } from '../screens/MyPlansScreen';
import CreateActivityScreen from '../screens/CreateActivityScreen';
import EditProfileScreen from '../screens/EditProfileScreen';
import { PlanInbox } from '../screens/MessagesScreen';
import ProfileScreen from '../screens/ProfileScreen';
import SettingsScreen from '../screens/SettingsScreen';
import { calculateDistanceKm, subscribeToActivities } from '../utils/activityFeed';
import ChatScreen from '../screens/ChatScreen';

const Tab = createBottomTabNavigator();
const PROFILE_RADIUS_KM = 10;

const TAB_ICONS = {
  Home: ['home-outline', 'home'],
  'My Plans': ['calendar-outline', 'calendar'],
  Create: ['add-circle', 'add-circle'],
  Messages: ['chatbubble-ellipses-outline', 'chatbubble-ellipses'],
  Profile: ['person-circle-outline', 'person-circle']
};

const AppTabs = ({ user, userProfile }) => {
  const [feedStatus, setFeedStatus] = useState('loading');
  const [feedAttempt, setFeedAttempt] = useState(0);
  const retryFeed = useCallback(() => setFeedAttempt(value => value + 1), []);
  const [activities, setActivities] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [activeThread, setActiveThread] = useState(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setFeedStatus('loading');
    return subscribeToActivities(db, posts => {
      setActivities(posts);
      setFeedStatus('ready');
    }, () => setFeedStatus('error'));
  }, [user.uid, feedAttempt]);

  useEffect(() => {
    return onSnapshot(
      query(collection(db, 'users'), limit(100)),
      (snapshot) => {
        setAllUsers(
          snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data()
          }))
        );
      },
      (error) => {
        console.error('Tab user subscription error', error);
      }
    );
  }, [user.uid]);

  const nearbyCount = useMemo(() => {
    if (!userProfile?.location) {
      return 0;
    }

    return allUsers.filter((person) => {
      if (!person?.uid || person.uid === user.uid) {
        return false;
      }

      const distanceKm = calculateDistanceKm(userProfile.location, person.location);
      return typeof distanceKm === 'number' && distanceKm <= PROFILE_RADIUS_KM;
    }).length;
  }, [allUsers, user.uid, userProfile?.location]);

  const handleSignOut = async () => {
    setSigningOut(true);

    try {
      await signOut(auth);
    } catch (error) {
      console.error('Profile tab sign out error', error);
      Alert.alert('Sign out failed', error.message || 'Please try again.');
      setSigningOut(false);
    }
  };

  const handleResetPassword = async () => {
    if (!user?.email) {
      Alert.alert('Email unavailable', 'Sign in again before requesting a password reset.');
      return;
    }

    try {
      await sendPasswordResetEmail(auth, user.email);
      Alert.alert('Reset email sent', 'Check your inbox for the Firebase password reset link.');
    } catch (error) {
      console.error('Password reset error', error);
      Alert.alert('Reset failed', error.message || 'Please try again.');
    }
  };

  const showPolicyNotice = (title) => {
    Alert.alert(title, 'Release policy copy is tracked in the RuFree release board and must be approved before public launch.');
  };

  return (
    <>
      <Tab.Navigator
        initialRouteName="Home"
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarTestID: 'tab-' + route.name,
          tabBarShowLabel: true,
          tabBarActiveTintColor: '#17D6C5',
          tabBarInactiveTintColor: '#7A8B95',
          tabBarStyle: {
            backgroundColor: '#08161D',
            borderTopColor: '#14313C',
            height: 74,
            paddingBottom: 10,
            paddingTop: 10
          },
          tabBarLabelStyle: {
            fontSize: 12,
            fontWeight: '700'
          },
          tabBarIcon: ({ color, focused, size }) => {
            const [outlineName, filledName] = TAB_ICONS[route.name];
            return (
              <Ionicons
                color={route.name === 'Create' ? '#17D6C5' : color}
                name={focused ? filledName : outlineName}
                size={route.name === 'Create' ? 34 : size}
              />
            );
          }
        })}
      >
        <Tab.Screen name="Home">
          {() => <HomeScreen
            user={user}
            userProfile={userProfile}
            activities={activities}
            allUsers={allUsers}
            feedStatus={feedStatus}
            onRetryFeed={retryFeed}
            onOpenThread={setActiveThread}
          />}
        </Tab.Screen>
        <Tab.Screen name="My Plans">
          {({ navigation }) => (
            <PlansTab db={db} user={user} userProfile={userProfile} allUsers={allUsers}
              onOpenThread={setActiveThread} onCreate={() => navigation.navigate('Create')}
              onDiscover={() => navigation.navigate('Home')} />
          )}
        </Tab.Screen>
        <Tab.Screen name="Create">
          {({ navigation }) => (
            <CreateActivityScreen
              onCancel={() => navigation.navigate('Home')}
              creatorProfile={userProfile}
              currentLocation={userProfile?.location || null}
              user={user}
            />
          )}
        </Tab.Screen>
        <Tab.Screen name="Messages">
          {({ navigation }) => (
            <PlanInbox
              db={db}
              userProfile={userProfile}
              onFindPeople={() => navigation.navigate('Home')}
              onOpenThread={setActiveThread}
              activities={activities}
              allUsers={allUsers}
              user={user}
            />
          )}
        </Tab.Screen>
        <Tab.Screen name="Profile">
          {() => (
            <ProfileScreen
              activities={activities}
              nearbyCount={nearbyCount}
              onEditProfile={() => setShowEditProfileModal(true)}
              onSettings={() => setShowSettings(true)}
              onSignOut={handleSignOut}
              signingOut={signingOut}
              user={user}
              userProfile={userProfile}
            />
          )}
        </Tab.Screen>
      </Tab.Navigator>

      {showSettings && (
        <Modal animationType="slide" onRequestClose={() => setShowSettings(false)}>
            <SettingsScreen
              onClose={() => setShowSettings(false)}
              onAbout={() => Alert.alert('About RuFree', 'RuFree helps nearby people turn free time into real plans.')}
              onContactUs={() => Alert.alert('Contact RuFree', 'Support contact details are pending final release copy.')}
              onHelp={() => Alert.alert('Help', 'Use reports, blocks, and sign out if something feels wrong.')}
              onLogout={handleSignOut}
              onPrivacyPolicy={() => showPolicyNotice('Privacy Policy')}
              onResetPassword={handleResetPassword}
              onTerms={() => showPolicyNotice('Terms & Conditions')}
            />
        </Modal>
      )}

      <Modal animationType="slide" visible={showEditProfileModal}>
        <EditProfileScreen
          initialProfile={userProfile}
          onCancel={() => setShowEditProfileModal(false)}
          onProfileSaved={() => setShowEditProfileModal(false)}
          user={user}
        />
      </Modal>

      {activeThread && (
        <Modal animationType="slide" onRequestClose={() => setActiveThread(null)}>
          <ChatScreen
            db={db}
            activeThread={activeThread}
            user={user}
            userProfile={userProfile}
            onClose={() => setActiveThread(null)}
          />
        </Modal>
      )}
    </>
  );
};

export default AppTabs;
