const linear = (base, brackets, minute) =>
  brackets.reduce((sum, { fromMinute, toMinute, perMinute }) =>
    sum + perMinute * Math.max(0, Math.min(minute, toMinute ?? Infinity) - fromMinute + 1), base);

const activeAt = (m) => ({ fromMinute, toMinute }) => m >= fromMinute && m <= (toMinute ?? Infinity);

const step = (brackets) => (value, m) => {
  const active = brackets.filter(activeAt(m));
  const added = active.reduce((v, b) => ("perMinute" in b ? v + b.perMinute : v), value);
  return Math.trunc(+active.reduce((v, b) => ("factor" in b ? v * b.factor : v), added).toFixed(6));
};

export const valueAt = (base, brackets, minute) =>
  brackets.some((b) => "factor" in b)
    ? Array.from({ length: minute + 1 }, (_, m) => m).reduce(step(brackets), Math.trunc(base))
    : linear(base, brackets, minute);
