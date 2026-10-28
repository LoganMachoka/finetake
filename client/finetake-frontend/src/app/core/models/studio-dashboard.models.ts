export interface StudioDashboardPage<T> {
    data: T[];
    nextCursor: string | null;
    hasMore: boolean;
  }
  
  export interface StudioOverview {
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
      galleries: number;
    };
    recentPosts: StudioPost[];
    generatedAt: string;
  }
  
  export interface StudioPost {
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
  
  export interface StudioGallery {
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