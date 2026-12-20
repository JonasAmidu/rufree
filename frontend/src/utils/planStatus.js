export const toDate = (value) => {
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

// Existing plans were published under the original 200-person rule.
export const guestLimitFor = activity => activity.guestLimit ?? 200;

export const isPreviousPlan = (plan, now = Date.now()) => {
  // A pending server timestamp is null until the cancellation is acknowledged.
  if ('cancelledAt' in plan) return true;
  const until = toDate(plan.availableUntil);
  if (until) return until.getTime() <= now;
  const start = toDate(plan.startTime);
  return Boolean(start && start.getTime() + 2 * 60 * 60 * 1000 <= now);
};

export const hasOpenPlaces = (plan, now) =>
  !isPreviousPlan(plan, now) && (plan.interestedUsers?.length ?? 0) < guestLimitFor(plan);
