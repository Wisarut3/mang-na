export interface UserDTO {
  id: string;
  username: string;
  createdAt: string;
}

export type MangaSortOption = "POPULARITY_DESC" | "SCORE_DESC" | "SEARCH_MATCH";

export interface MangaSearchResult {
  id: number;
  title: string;
  titleRomaji?: string | null;
  titleEnglish?: string | null;
  coverUrl: string | null;
  volumes: number | null;
  status: string | null;
  format: string | null;
  averageScore: number | null;
  popularity: number | null;
  isAdult: boolean;
  genres: string[];
  tags: string[];
}

export interface OwnedVolumeDTO {
  id: string;
  volumeNumber: string;
  purchasedAt: string;
  notes: string | null;
}

export interface SeriesWithVolumesDTO {
  id: string;
  anilistId: number;
  title: string;
  coverUrl: string | null;
  totalVolumes: number | null;
  status: string;
  createdAt: string;
  ownedVolumes: OwnedVolumeDTO[];
  missingVolumes: string[];
  ownedCount: number;
  displayTotal: number;
}

export interface ApiErrorResponse {
  error: string;
}

export interface AuthMeResponse {
  user: UserDTO | null;
}

export interface AuthLoginRequest {
  username: string;
  password?: string;
  demo?: boolean;
}

export interface AuthLoginResponse {
  user: UserDTO;
}

export interface MangaSearchResponse {
  results: MangaSearchResult[];
}

export interface SeriesListResponse {
  series: SeriesWithVolumesDTO[];
}

export interface CreateSeriesRequest {
  anilistId: number;
  title: string;
  coverUrl?: string | null;
  totalVolumes?: number | null;
  status?: string | null;
}

export interface SeriesDetailResponse {
  series: SeriesWithVolumesDTO;
}

export interface ToggleVolumeRequest {
  volumeNumber?: string;
  volumeNumbers?: string[];
  notes?: string | null;
  mode?: "toggle" | "add" | "remove";
}

export interface ToggleVolumeResponse {
  series: SeriesWithVolumesDTO;
  action: "added" | "removed";
  volumeNumber?: string;
  volumeNumbers?: string[];
}

export interface ShareCollectionResponse {
  username: string;
  series: SeriesWithVolumesDTO[];
}
