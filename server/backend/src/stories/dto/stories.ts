
export interface StoryMedia {
    id: string;
    url: string | null;
    mime: string | null;
    resourceType: string | null;
    width: number | null;
    height: number | null;
    bytes: number | null;
  }
  
  export interface StoryResponse {
    id: string;
    authorId: string;
    author: {
      id: string;
    };
    caption: string | null;
    createdAt: Date;
    expiresAt: Date;
    media: StoryMedia | null;
    viewCount: number;
    viewed: boolean;
  }
  
  export interface StoryFeedGroup {
    author: {
      id: string;
    };
    stories: StoryResponse[];
    latestStoryAt: Date;
  }
  
  export interface StoryCleanupResult {
    scanned: number;
    removed: number;
  }
  