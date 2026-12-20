import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import ActivityComposer, {
  buildStartTime,
  validateActivityValues
} from '../components/activity/ActivityComposer';

describe('ActivityComposer', () => {
  it('keeps an invalid number of guest places out of published plans', () => {
    const { getByLabelText, getByText, getByTestId } = render(
      <ActivityComposer initialValues={{ activity: 'Tennis', locationName: 'Court 1' }} />
    );
    for (const value of ['', '0', '-1', '1.5', '201', '1e2']) {
      fireEvent.changeText(getByLabelText('Guest places'), value);
      fireEvent.press(getByTestId('submit-activity-button'));
      expect(getByText('Enter a whole number from 1 to 200 for guest places.')).toBeVisible();
    }
  });

  it('validates missing core fields', () => {
    expect(
      validateActivityValues({
        activity: '',
        locationName: '',
        date: '',
        time: '',
        isUrgent: true
      })
    ).toContain('Add an activity');
  });

  it('requires date and time when not urgent', () => {
    expect(
      validateActivityValues({
        activity: 'Coffee Chats',
        locationName: 'Soho Coffee House',
        date: '',
        time: '',
        isUrgent: false
      })
    ).toContain('Pick a date and time');
  });

  it('submits trimmed values and a computed startTime', () => {
    const onSubmit = jest.fn();
    const { getByTestId } = render(<ActivityComposer onSubmit={onSubmit} />);

    fireEvent.changeText(getByTestId('activity-name-input'), ' Coffee Chats ');
    fireEvent.changeText(getByTestId('location-name-input'), ' Soho Coffee House ');
    fireEvent.changeText(getByTestId('activity-date-input'), '2099-05-08');
    fireEvent.changeText(getByTestId('activity-time-input'), '18:30');
    fireEvent(getByTestId('urgent-toggle'), 'valueChange', false);
    fireEvent.press(getByTestId('submit-activity-button'));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      activity: 'Coffee Chats',
      locationName: 'Soho Coffee House',
      isUrgent: false
    });
    expect(onSubmit.mock.calls[0][0].startTime).toBeInstanceOf(Date);
  });

  it('lets people use presets and cancel', () => {
    const onCancel = jest.fn();
    const { getByTestId } = render(<ActivityComposer onCancel={onCancel} />);

    fireEvent.press(getByTestId('activity-preset-Coffee Chats'));
    fireEvent.press(getByTestId('cancel-activity-button'));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('builds an immediate start time for urgent plans', () => {
    expect(
      buildStartTime({
        date: '',
        time: '',
        isUrgent: true
      })
    ).toBeInstanceOf(Date);
  });
});

it('schedules tomorrow at the chosen time and never silently posts it for now', () => {
  const onSubmit = jest.fn();
  const screen = render(<ActivityComposer initialValues={{ activity: 'Tennis', locationName: 'Court 1' }} onSubmit={onSubmit} />);
  fireEvent.press(screen.getByText('Tomorrow'));
  fireEvent.press(screen.getByText('Post activity'));
  expect(onSubmit).not.toHaveBeenCalled();
  fireEvent.changeText(screen.getByTestId('activity-time-input'), '17:00');
  fireEvent.press(screen.getByText('Post activity'));
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(17, 0, 0, 0);
  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ isUrgent: false, startTime: tomorrow }));
  fireEvent.press(screen.getByText('Now'));
  fireEvent.press(screen.getByText('Post activity'));
  expect(onSubmit.mock.calls[1][0].isUrgent).toBe(true);
});
