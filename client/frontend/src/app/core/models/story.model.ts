export type StoryResourceType = 'image' | 'video' | 'raw';

export interface StoryMedia {
  id: string;
  url: string | null;
  mime: string | null;
  resourceType: StoryResourceType | string | null;
  width: number | null;
  height: number | null;
  bytes: number | null;
}

export interface StoryAuthor {
  id: string;
  handle?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
}

export interface Story {
  id: string;
  authorId: string;
  author: StoryAuthor;
  caption: string | null;
  createdAt: string; // ISO from JSON
  expiresAt: string;
  media: StoryMedia | null;
  viewCount: number;
  viewed: boolean;
}

export interface StoryFeedGroup {
  author: StoryAuthor;
  stories: Story[];
  latestStoryAt: string;
}

export interface CreateStoryDto {
  caption?: string;
  file: File;
}

export interface StoryView {
  id: string;
  viewedAt: string;
  viewerId: string;
}

export interface RecordViewResult {
  success: boolean;
  viewed: boolean;
  message?: string;
}

export interface DeleteStoryResult {
  success: boolean;
  message: string;
}