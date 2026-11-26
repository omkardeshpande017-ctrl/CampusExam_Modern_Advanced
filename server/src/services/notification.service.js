import Notification from "../models/Notification.js";
export const notifyUser = (payload) => Notification.create({ ...payload, readAt: null });
export const notifyMany = (recipients, payload) =>
  recipients?.length
    ? Notification.insertMany(recipients.map((recipient) => ({ ...payload, recipient, readAt: null })))
    : Promise.resolve([]);
