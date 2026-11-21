export const valueAt = (base, brackets, minute) =>
  brackets.reduce((sum, { fromMinute, toMinute, perMinute }) =>
    sum + perMinute * Math.max(0, Math.min(minute, toMinute ?? Infinity) - fromMinute + 1), base);
