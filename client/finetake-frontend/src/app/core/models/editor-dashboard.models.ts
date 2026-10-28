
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
  