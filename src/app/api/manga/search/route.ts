import { NextRequest, NextResponse } from "next/server";
import { searchManga } from "@/lib/anilist";
import type { MangaSortOption } from "@/lib/types";

const ALLOWED_SORTS = new Set<MangaSortOption>([
  "POPULARITY_DESC",
  "SCORE_DESC",
  "SEARCH_MATCH",
]);

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const q = params.get("q")?.trim() ?? "";

  if (!q) {
    return NextResponse.json({ results: [] });
  }

  const rawSort = params.get("sort");
  const sort: MangaSortOption =
    rawSort && ALLOWED_SORTS.has(rawSort as MangaSortOption)
      ? (rawSort as MangaSortOption)
      : "POPULARITY_DESC";

  const excludeNsfw = params.get("excludeNsfw") !== "false";

  try {
    const results = await searchManga(q, { sort, excludeNsfw });
    return NextResponse.json({ results });
  } catch (error) {
    console.error("GET /api/manga/search error:", error);
    return NextResponse.json(
      { error: "Failed to search AniList manga" },
      { status: 502 }
    );
  }
}
