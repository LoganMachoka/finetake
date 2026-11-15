
export interface EditorOverview {
    profile: {
      id: string;
      handle: string;
      displayName: string;
      bio: string | null;
      location: string | null;
      verified: boolean;
      createdAt: string;
    };
    statistics: {
      posts: number;
      followers: number;
      following: number;
    };
    recentPosts: EditorPost[];
    generatedAt: string;
  }
  
  export interface EditorPost {
    id: string;
    caption: string;
    location: string | null;
    type: string;
    createdAt: string;
    cta?: string;
    galleryId?: string | null;
    _count: {
      likes: number;
      comments: number;
      saves: number;
    };
  }
  
  export interface EditorDashboardPage<T> {
    data: T[];
    nextCursor: string | null;
    hasMore: boolean;
  }
  

  export type CreatorPayoutStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'SUCCESS'
  | 'FAILED'
  | 'REVERSED';

export interface PhotographerPayoutBalance {
  currency: 'KES';
  totalEarnedKes: number;
  reservedKes: number;
  availableKes: number;
  totalPaidOutKes: number;
}

export interface PhotographerPayout {
  id: string;
  amountKes: number;
  phone: string;
  status: CreatorPayoutStatus;
  createdAt: string;
  submittedAt: string | null;
  completedAt: string | null;
  mpesaReceipt?: string | null;
  resultDesc?: string | null;
}

export interface PhotographerPayoutHistory {
  items: PhotographerPayout[];
  nextCursor: string | null;
  hasMore: boolean;
}