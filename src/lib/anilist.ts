import type { MangaSearchResult, MangaSortOption } from "@/lib/types";

const ANILIST_GRAPHQL_URL = "https://graphql.anilist.co";

const SEARCH_MANGA_QUERY = `
  query SearchManga(
    $search: String!
    $sort: [MediaSort]
    $isAdult: Boolean
    $genreNotIn: [String]
  ) {
    Page(page: 1, perPage: 20) {
      media(
        search: $search
        type: MANGA
        sort: $sort
        isAdult: $isAdult
        genre_not_in: $genreNotIn
      ) {
        id
        title {
          romaji
          english
          native
        }
        coverImage {
          large
          medium
        }
        volumes
        status
        format
        averageScore
        popularity
        isAdult
        genres
        tags {
          name
          isAdult
          isMediaSpoiler
        }
      }
    }
  }
`;

interface AniListTag {
  name: string;
  isAdult: boolean | null;
  isMediaSpoiler: boolean | null;
}

interface AniListMedia {
  id: number;
  title: {
    romaji: string | null;
    english: string | null;
    native: string | null;
  } | null;
  coverImage: {
    large: string | null;
    medium: string | null;
  } | null;
  volumes: number | null;
  status: string | null;
  format: string | null;
  averageScore: number | null;
  popularity: number | null;
  isAdult: boolean | null;
  genres: string[] | null;
  tags: AniListTag[] | null;
}

interface AniListSearchResponse {
  data?: {
    Page?: {
      media?: AniListMedia[];
    };
  };
  errors?: Array<{ message: string }>;
}

export interface SearchMangaOptions {
  sort?: MangaSortOption;
  excludeNsfw?: boolean;
}

export async function searchManga(
  query: string,
  options: SearchMangaOptions = {}
): Promise<MangaSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const sort: MangaSortOption = options.sort ?? "POPULARITY_DESC";
  const excludeNsfw = options.excludeNsfw ?? true;

  const variables: Record<string, unknown> = {
    search: trimmed,
    sort: [sort],
  };

  if (excludeNsfw) {
    variables.isAdult = false;
    variables.genreNotIn = ["Hentai", "Ecchi"];
  }

  const res = await fetch(ANILIST_GRAPHQL_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      query: SEARCH_MANGA_QUERY,
      variables,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`AniList API request failed with status ${res.status}`);
  }

  const json = (await res.json()) as AniListSearchResponse;
  if (json.errors && json.errors.length > 0) {
    throw new Error(json.errors[0].message || "AniList GraphQL error");
  }

  const rawMediaList = json.data?.Page?.media ?? [];
  const filteredMedia = excludeNsfw
    ? rawMediaList.filter(
        (m) =>
          m.isAdult !== true &&
          !(m.genres ?? []).some((g) => g === "Hentai" || g === "Ecchi")
      )
    : rawMediaList;

  return filteredMedia.map((m) => {
    const tags = (m.tags ?? [])
      .filter((t) => {
        if (t.isMediaSpoiler === true) return false;
        if (excludeNsfw && t.isAdult === true) return false;
        return Boolean(t.name);
      })
      .slice(0, 5)
      .map((t) => t.name);

    return {
      id: m.id,
      title:
        m.title?.english || m.title?.romaji || m.title?.native || `Manga #${m.id}`,
      titleRomaji: m.title?.romaji ?? null,
      titleEnglish: m.title?.english ?? null,
      coverUrl: m.coverImage?.large || m.coverImage?.medium || null,
      volumes: typeof m.volumes === "number" ? m.volumes : null,
      status: m.status ?? null,
      format: m.format ?? null,
      averageScore: typeof m.averageScore === "number" ? m.averageScore : null,
      popularity: typeof m.popularity === "number" ? m.popularity : null,
      isAdult: Boolean(m.isAdult),
      genres: m.genres ?? [],
      tags,
    };
  });
}
