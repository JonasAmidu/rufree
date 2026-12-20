import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { serverTimestamp } from '@firebase/firestore';
import CreateActivityScreen, { buildCreateActivityPayload } from '../screens/CreateActivityScreen';

jest.mock('@firebase/firestore', () => ({
  serverTimestamp: jest.fn(() => 'server-timestamp')
}));

jest.mock('../firebase/config', () => ({
  auth: { currentUser: { uid: 'auth-user', email: 'auth@example.com' } },
  db: { name: 'db-instance' }
}));

jest.mock('../utils/activityFeed', () => ({
  createActivity: jest.fn()
}));

describe('CreateActivityScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
  });

  afterEach(() => {
    Alert.alert.mockRestore();
  });

  it('offers one place besides the host by default and lets a host post doubles tennis', () => {
    const onSubmit = jest.fn();
    const { getByText, getByLabelText, getByTestId } = render(
      <CreateActivityScreen user={{ uid: 'host' }} onSubmit={onSubmit} />
    );
    fireEvent.press(getByText('Tennis'));
    fireEvent.changeText(getByTestId('location-name-input'), 'Court 2');
    const places = getByLabelText('Guest places');
    expect(places).toHaveDisplayValue('1');
    fireEvent.changeText(places, '3');
    fireEvent.press(getByText('Post activity'));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      activity: 'Tennis', guestLimit: 3
    }));
  });

  it('builds a payload that matches the shared activity model', () => {
    const payload = buildCreateActivityPayload(
      {
        activity: 'Coffee Chats',
        locationName: 'Soho Coffee House',
        isUrgent: true,
        startTime: new Date('2026-05-08T18:30:00.000Z')
      },
      {
        currentLocation: { latitude: 51.5007, longitude: -0.1246 },
        creatorProfile: { displayName: 'Test User' },
        user: { uid: 'user-1', email: 'user@example.com' }
      }
    );

    expect(serverTimestamp).toHaveBeenCalled();
    expect(payload).toMatchObject({
      activity: 'Coffee Chats',
      creatorId: 'user-1',
      creatorName: 'Test User',
      createdAt: 'server-timestamp',
      isUrgent: true,
      startTime: new Date('2026-05-08T18:30:00.000Z'),
      location: {
        name: 'Soho Coffee House',
        latitude: 51.501,
        longitude: -0.125
      },
      tags: ['coffee chats']
    });
    expect(payload.availableUntil).toBeInstanceOf(Date);
  });

  it('calls the submit callback and shows success feedback', async () => {
    const onSubmit = jest.fn().mockResolvedValue();
    const { getByTestId } = render(
      <CreateActivityScreen
        user={{ uid: 'user-1', email: 'user@example.com' }}
        creatorProfile={{ displayName: 'Test User' }}
        currentLocation={{ latitude: 51.5, longitude: -0.12 }}
        onSubmit={onSubmit}
      />
    );

    fireEvent.press(getByTestId('activity-preset-Coffee Chats'));
    fireEvent.changeText(getByTestId('location-name-input'), 'Soho Coffee House');
    fireEvent.press(getByTestId('submit-activity-button'));

    expect(onSubmit).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Activity posted',
        'Your activity is live for nearby people right now.'
      );
    });
  });
});

it('publishes optional skill level and meetup details with the activity', () => {
  const onSubmit = jest.fn();
  const screen = render(<CreateActivityScreen user={{ uid: 'host' }} onSubmit={onSubmit} />);
  fireEvent.press(screen.getByText('Tennis'));
  fireEvent.changeText(screen.getByTestId('location-name-input'), 'Park');
  fireEvent.changeText(screen.getByLabelText('Skill level'), ' Intermediate ');
  fireEvent.changeText(screen.getByLabelText('Additional details'), ' Bring a racket. ');
  fireEvent.press(screen.getByText('Post activity'));
  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
    skillLevel: 'Intermediate', details: 'Bring a racket.'
  }));
});

it('clears the published form before the next plan to prevent accidental reposts', async () => {
  const post = jest.fn();
  const screen = render(<CreateActivityScreen user={{ uid: 'host' }} onSubmit={post} />);
  fireEvent.press(screen.getByText('Tennis'));
  fireEvent.changeText(screen.getByTestId('location-name-input'), 'Court 1');
  fireEvent.press(screen.getByText('Post activity'));
  await screen.findByText('Activity posted');
  expect(screen.getByTestId('activity-name-input')).toHaveDisplayValue('');
  fireEvent.press(screen.getByText('Post activity'));
  expect(post).toHaveBeenCalledTimes(1);
});
