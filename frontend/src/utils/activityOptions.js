export const ACTIVITY_OPTIONS = [
  'Coffee Chats',
  'Running',
  'Gym Sessions',
  'Hiking',
  'Study Sessions',
  'Brunch',
  'Live Music',
  'Tennis',
  'Football',
  'Board Games',
  'Cinema',
  'Dog Walks',
  'Co-working'
];

export const isProfileComplete = (profile) => {
  if (!profile) {
    return false;
  }

  const hasDisplayName =
    typeof profile.displayName === 'string' && profile.displayName.trim().length > 0;
  const hasActivities = Array.isArray(profile.favoriteActivities) && profile.favoriteActivities.length > 0;

  return hasDisplayName && hasActivities;
};

export const buildActivityFields = (values, publicLocation) => ({
  activity: values.activity,
  guestLimit: values.guestLimit ?? 1,
  skillLevel: values.skillLevel || '',
  details: values.details || '',
  isUrgent: values.isUrgent,
  availableUntil: values.isUrgent ? new Date(Date.now() + 60 * 60 * 1000) : null,
  location: {
    name: values.locationName,
    latitude: publicLocation?.latitude ?? null,
    longitude: publicLocation?.longitude ?? null
  },
  startTime: values.startTime || new Date(),
  tags: ACTIVITY_OPTIONS.map(option => option.toLowerCase())
    .filter(tag => tag === values.activity.trim().toLowerCase())
});
