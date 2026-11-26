export const formatDate = (value) =>
  value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value)) : "—";
export const formatDateTime = (value) =>
  value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value))
    : "—";
export const isPast = (value) => Boolean(value) && new Date(value).getTime() < Date.now();
export const minutesBetween = (start, end) =>
  Math.max(0, Math.round((new Date(end) - new Date(start)) / 60000));
