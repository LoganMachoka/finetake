
/* eslint-disable prettier/prettier */
import { NotificationEventType } from '../events/notification-event.type';

export const ALWAYS_NOTIFY_EVENTS = [
  NotificationEventType.FOLLOWED,
  NotificationEventType.MESSAGE_SENT,
] as const;

export const AGGREGATABLE_EVENTS = [
  NotificationEventType.POST_LIKED,
  NotificationEventType.POST_COMMENTED,
  NotificationEventType.PROFILE_VIEWED,
] as const;
