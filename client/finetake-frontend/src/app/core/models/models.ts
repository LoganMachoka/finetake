export type Role = 'CUSTOMER' | 'PHOTOGRAPHER' | 'EDITOR' | 'STUDIO' | 'SUPER_ADMIN';
export interface SessionUser { id: string; email: string; role: Role; handle: string; displayName: string; verified: boolean }
export interface Page<T> { items: T[]; nextCursor: string | null }

export interface PostAuthor { id: string; handle: string; displayName: string; role: Role; verified: boolean; avatarUrl: string | null }
export interface Post {
  id: string; type: string; caption: string; location: string | null; cta: Cta; createdAt: string;
  likeCount: number; commentCount: number; likedByMe: boolean; savedByMe: boolean;
  author: PostAuthor; media: { url: string; width: number; height: number }[];
  gallery: { id: string; title: string; photoCount: number } | null;
}
export type Cta = 'NONE' | 'VIEW_GALLERY' | 'BOOK_PHOTOGRAPHER' | 'HIRE_EDITOR' | 'BUY_PHOTO' | 'ORDER_PRINT';
export interface CommentItem { id: string; body: string; createdAt: string; author: Omit<PostAuthor, 'role'> }

export interface Creator {
  id: string; handle: string; displayName: string; role: Role; verified: boolean; bio: string | null; location: string | null;
  avatarUrl: string | null; followerCount: number; postCount: number; isFollowing?: boolean; followingCount?: number;
}
export interface GalleryRow { id: string; title: string; description: string | null; location: string | null; priceKes: number; isPublished: boolean; _count: { photos: number } }
export interface GalleryPhoto { id: string; thumbnailUrl: string; priceKes: number; unlocked: boolean }
export interface GalleryDetail {
  id: string; title: string; description: string | null; location: string | null; eventDate: string | null; priceKes: number; isPublished: boolean;
  owner: { handle: string; displayName: string; verified: boolean }; photos: GalleryPhoto[];
}
export type PaymentStatus = 'INITIATED' | 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'EXPIRED';
export interface PaymentView { id: string; status: PaymentStatus; amountKes: number; photoId: string; message: string | null; mpesaReceipt: string | null }
export interface MyPhoto {
  id: string; purchasedAt: string; photoId: string; thumbnailUrl: string; downloadUrl: string;
  gallery: { id: string; title: string }; photographer: { handle: string; displayName: string };
}

export interface ConversationParticipant {
  id: string;
  name: string;
  handle?: string;
  profileImage?: string | null;   // API returns null when there's no avatar
}


export interface Conversation {
  id: string;
  title?: string | null;
  isGroup: boolean;
  participants: ConversationParticipant[];
  createdAt?: string;             // getConversation() doesn't return these
  updatedAt?: string;
}
export interface ConversationMessage {
  id: string;
  conversationId: string;
  content: string;
  createdAt: string;
  senderId: string;
  sender?: { id: string; name: string; profileImage?: string };
  attachments?: MessageAttachment[] | null;
}

/** Request used to send a message over REST */
export interface SendMessageRequest {
  conversationId?: string;
  recipientId?: string; // optional convenience: backend can create one-on-one
  content: string;
  // attachments?: string[] | null;
  attachments?: MessageAttachment[] | null;
}

export interface MessageAttachment {
  url: string;
  type: string; // 'image', 'video', 'file', etc.
  name: string;
  progress?: number;
}

/** Request to start a 1:1 conversation (REST) */
export interface StartConversationRequest {
  participantIds: string[]; // backend expects participantIds or recipientId
  isGroup?: boolean;
  title?: string | null;
}

/** Conversation item as shown in conversation list */
// --- Conversation summary (for sidebar/list) ---
/** Item returned by GET /conversations */
export interface ConversationSummary {
  conversationId: string;         // was `id`
  title?: string | null;
  isGroup: boolean;
  participants: ConversationParticipant[];
  lastMessage: {
    id: string;
    content: string;
    type: string;
    createdAt: string;
    sender: { id: string; name: string; profileImage?: string | null };
  } | null;
  unreadCount: number;
}
/** WebSocket events */
export interface DmTypingEvent {
  conversationId: string;
  userId: string;
  typing: boolean;
}

/** WebSocket client -> server payload */
export interface DmSocketSendPayload {
  conversationId?: string;
  recipientId?: string;
  content: string;
  tempId?: string | null; // optional client temp id for local optimistic UI
  attachments?: MessageAttachment[];
}