export interface AdminDashboardPage<T> {
    data: T[];
    nextCursor: string | null;
    hasMore: boolean;
  }
  
  export interface AdminOverview {
    statistics: {
      users: number;
      posts: number;
      payments: number;
      revenueKes: number;
    };
    generatedAt: string;
  }
  
  export interface AdminUser {
    id: string;
    handle: string;
    displayName: string;
    email: string;
    role: 'CUSTOMER' | 'PHOTOGRAPHER' | 'EDITOR' | 'STUDIO' | 'SUPER_ADMIN';
    status: string;
    verified?: boolean;
    createdAt: string;
  }
  
  export interface AdminPost {
    id: string;
    caption: string;
    type: string;
    createdAt: string;
    author?: {
      id: string;
      handle: string;
      displayName: string;
      role?: string;
    } | null;
    _count?: {
      likes: number;
      comments: number;
      saves: number;
    };
  }
  
  export interface AdminPayment {
    id: string;
    amountKes: number;
    platformFeeKes: number;
    creatorEarningKes: number;
    status: string;
    createdAt: string;
    completedAt: string | null;
    user?: {
      id: string;
      handle: string;
      displayName: string;
    } | null;
  }
  
  export interface AdminAuditLog {
    id: string;
    createdAt: string;
    action?: string;
    event?: string;
    entity?: string;
    entityId?: string;
    userId?: string;
    actorId?: string;
    metadata?: unknown;
  }