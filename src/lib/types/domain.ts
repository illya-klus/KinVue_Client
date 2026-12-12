/** Domain shapes as returned by the Gateway (checked against KinVue_Server dev). */

export type UserProfile = {
  userId?: string;
  id?: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  preferences?: {
    genres?: string[];
    languages?: string[];
    autoplay?: boolean;
  };
  createdAt?: string;
};

export type UserSearchHit = {
  userId: string;
  username: string;
  displayName: string;
};

export type UserSearchResponse = {
  items: UserSearchHit[];
  nextCursor?: string | null;
};

export type FriendRequestRow = {
  id: string;
  fromUserId: string;
  toUserId: string;
  status: string;
  otherUser?: { userId?: string; username?: string; displayName?: string };
};

export type FriendRow = {
  userId: string;
  username?: string;
  displayName?: string;
};

export type PublicationStatus = "DRAFT" | "SCHEDULED" | "PUBLISHED";
export type MediaStatus =
  | "NONE"
  | "UPLOADING"
  | "UPLOAD_FAILED"
  | "PROCESSING"
  | "PROCESSING_FAILED"
  | "READY"
  | "ABANDONED";

export type MovieSummary = {
  /** Search documents carry both `id` and `movieId`; catalog views carry `movieId`. */
  id?: string;
  movieId?: string;
  title: string;
  description?: string;
  genres?: string[];
  status?: string;
  posterKey?: string | null;
  durationSeconds?: number | null;
  publicationStatus?: PublicationStatus;
  mediaStatus?: MediaStatus | string;
  publishAt?: string | null;
};

export function movieIdOf(movie: Pick<MovieSummary, "id" | "movieId">): string | undefined {
  return movie.movieId ?? movie.id;
}

export type WatchlistItem = {
  posterKey?: string | null;
  movieId: string;
  title?: string;
  addedAt?: string;
};

export type PublicRoom = {
  id: string;
  movieId: string;
  visibility: string;
  memberCount?: number;
};

export type MediaAccessResponse = {
  url: string;
  expiresAt?: string;
};

export type UploadInitResponse = {
  uploadId: string;
  parts: { partNumber: number; url: string }[];
};
