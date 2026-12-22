
export interface DashboardPage<T> {
    data: T[];
    nextCursor: string | null;
    hasMore: boolean;
  }
  
  export interface PhotographerOverview {
    profile: {
      id: string;
      handle: string;
      displayName: string;
      email?: string;
      bio?: string | null;
      location?: string | null;
      verified: boolean;
      createdAt: string;
    };
    statistics: {
      posts: number;
      followers: number;
      following: number;
      galleries: number;
      photos: number;
    };
    recentPosts: Array<{
      id: string;
      caption: string;
      location: string | null;
      type: string;
      createdAt: string;
      _count: {
        likes: number;
        comments: number;
        saves: number;
      };
    }>;
    generatedAt: string;
  }
  
  export interface PhotographerGallery {
    id: string;
    title: string;
    description: string | null;
    location: string | null;
    eventDate: string | null;
    priceKes: number;
    isPublished: boolean;
    createdAt: string;
    _count: {
      photos: number;
    };
  }
  
  export interface PhotographerPhoto {
    id: string;
    galleryId: string;
    priceKes: number;
    status: 'PROCESSING' | 'ACTIVE' | 'HIDDEN';
    sortOrder: number;
    createdAt: string;
  }
  
  export interface PhotographerPost {
    id: string;
    caption: string;
    location: string | null;
    type: string;
    cta: string;
    galleryId: string | null;
    createdAt: string;
    _count: {
      likes: number;
      comments: number;
      saves: number;
    };
  }
  
  export interface PhotographerTransaction {
    id: string;
    amountKes: number;
    platformFeeKes: number;
    creatorEarningKes: number;
    status:
      | 'INITIATED'
      | 'PENDING'
      | 'SUCCESS'
      | 'FAILED'
      | 'CANCELLED'
      | 'EXPIRED';
    createdAt: string;
    completedAt: string | null;
  }
  