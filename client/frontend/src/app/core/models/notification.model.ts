// src/app/models/notification.model.ts

export type NotificationType =
  | 'POST_LIKED'
  | 'POST_COMMENTED'
  | 'FOLLOWED'
  | 'MESSAGE_SENT'
  | 'INTENT_OVERLAP'
  | 'PROFILE_VIEWED'
  | (string & {}); // allow unknown future types without breaking

export interface NotificationActorProfile {
  userId: string;
  name: string;
  /** Backend currently sends avatarAssetId (UUID) here — resolve via media endpoint if needed. */
  profileImage: string | null;
  bio: string | null;
  /** Present only on some servers — kept optional. */
  handle?: string | null;
}

export interface NotificationActionMeta {
  postId?: string;
  chatWithUserId?: string;
  userId?: string;
  [key: string]: unknown;
}

export interface AppNotification {
  id: string;
  type: NotificationType;
  entityId: string | null;

  actorIds: string[];
  actorNames: string[];
  actorProfiles: NotificationActorProfile[];

  count: number;
  seen: boolean;
  createdAt: string; // ISO

  /** Server-formatted text. Do NOT reconstruct client-side. */
  message: string;

  actionUrl: string;
  actionMeta: NotificationActionMeta | null;
}

export interface NotificationPage {
  notifications: AppNotification[];
  unreadCount: number;
}

export interface UnreadCountResponse {
  count: number;
}