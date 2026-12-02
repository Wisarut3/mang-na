"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { CoverImage } from "@/components/CoverImage";
import type {
  ApiErrorResponse,
  MangaSearchResponse,
  MangaSearchResult,
  MangaSortOption,
  SeriesDetailResponse,
  SeriesListResponse,
} from "@/lib/types";

function formatPopularity(n: number): string {
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return String(n);
}

export default function SearchPage() {
  const { user, setAuthModalOpen } = useAuth();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<MangaSortOption>("POPULARITY_DESC");
  const [excludeNsfw, setExcludeNsfw] = useState(true);
  const [results, setResults] = useState<MangaSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Map anilistId -> series.id for items already on user's shelf
  const [shelfMap, setShelfMap] = useState<Record<number, string>>({});
  const [bookmarkingId, setBookmarkingId] = useState<number | null>(null);

  const loadShelfMap = useCallback(async () => {
    if (!user) {
      setShelfMap({});
      return;
    }
    try {
      const res = await fetch("/api/series", { cache: "no-store" });
      if (!res.ok) return;
      const data: SeriesListResponse = await res.json();
      const map: Record<number, string> = {};
      for (const s of data.series) {
        map[s.anilistId] = s.id;
      }
      setShelfMap(map);
    } catch {
      // Non-fatal
    }
  }, [user]);

  useEffect(() => {
    loadShelfMap();
  }, [loadShelfMap]);

  const runSearch = useCallback(
    async (q: string, sortVal: MangaSortOption, excludeNsfwVal: boolean) => {
      const trimmed = q.trim();
      if (!trimmed) return;

      setSearching(true);
      setError(null);
      setHasSearched(true);

      try {
        const params = new URLSearchParams({
          q: trimmed,
          sort: sortVal,
          excludeNsfw: String(excludeNsfwVal),
        });
        const res = await fetch(`/api/manga/search?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          const err: ApiErrorResponse = await res.json().catch(() => ({
            error: "Search failed",
          }));
          throw new Error(err.error || "Search failed");
        }
        const data: MangaSearchResponse = await res.json();
        setResults(data.results);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to search AniList"
        );
        setResults([]);
      } finally {
        setSearching(false);
      }
    },
    []
  );

  useEffect(() => {
    if (hasSearched && query.trim()) {
      runSearch(query, sort, excludeNsfw);
    }
    // Re-run search automatically when sort or NSFW filter changes after a search
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort, excludeNsfw]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSearch(query, sort, excludeNsfw);
  };

  const handleBookmark = async (item: MangaSearchResult) => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }

    setBookmarkingId(item.id);
    setError(null);
    try {
      const res = await fetch("/api/series", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anilistId: item.id,
          title: item.title,
          coverUrl: item.coverUrl,
          totalVolumes: item.volumes,
          status: item.status,
        }),
      });

      if (!res.ok) {
        const err: ApiErrorResponse = await res.json().catch(() => ({
          error: "Could not bookmark series",
        }));
        throw new Error(err.error || "Could not bookmark series");
      }

      const data: SeriesDetailResponse = await res.json();
      setShelfMap((prev) => ({
        ...prev,
        [item.id]: data.series.id,
      }));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not bookmark series"
      );
    } finally {
      setBookmarkingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="border-b border-slate-200 pb-6 dark:border-zinc-800">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          Search Manga
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Search AniList by title and bookmark series to your shelf.
        </p>

        <form
          onSubmit={handleSearch}
          className="mt-5 flex flex-col gap-3 sm:flex-row"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search manga title (e.g. Chainsaw Man, Berserk, One Piece)..."
            className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-500 disabled:opacity-50"
          >
            {searching ? "Searching..." : "Search"}
          </button>
        </form>

        <div className="mt-3.5 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-zinc-300">
            <span>Sort by</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as MangaSortOption)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="POPULARITY_DESC">Most Popular</option>
              <option value="SCORE_DESC">Highest Rated</option>
              <option value="SEARCH_MATCH">Best Match</option>
            </select>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={excludeNsfw}
              onChange={(e) => setExcludeNsfw(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
            <span>Exclude NSFW &amp; Ecchi</span>
          </label>
        </div>
      </div>

      {error && (
        <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {searching ? (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
            />
          ))}
        </div>
      ) : hasSearched && results.length === 0 && !error ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-zinc-700 dark:bg-zinc-900/60">
          <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
            No manga found for &ldquo;{query}&rdquo;.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Try another title or spelling.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((item) => {
            const existingSeriesId = shelfMap[item.id];
            const isBookmarking = bookmarkingId === item.id;

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition-shadow hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex gap-4">
                  <div className="h-32 w-22 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-zinc-800">
                    <CoverImage src={item.coverUrl} alt={item.title} />
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col">
                    <h2 className="line-clamp-2 text-base font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </h2>
                    {item.titleRomaji && item.titleRomaji !== item.title && (
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-zinc-400">
                        {item.titleRomaji}
                      </p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                        {item.volumes !== null
                          ? `${item.volumes} ${item.volumes === 1 ? "Volume" : "Volumes"}`
                          : "Ongoing"}
                      </span>
                      {item.averageScore != null && (
                        <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                          ★ {item.averageScore}%
                        </span>
                      )}
                      {item.popularity != null && (
                        <span
                          className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-zinc-800 dark:text-zinc-300"
                          title={`${item.popularity.toLocaleString()} AniList readers`}
                        >
                          {formatPopularity(item.popularity)} readers
                        </span>
                      )}
                      {(item.isAdult || item.genres.includes("Ecchi")) && (
                        <span className="rounded-md bg-rose-50 px-2 py-0.5 font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                          {item.isAdult ? "18+" : "Ecchi"}
                        </span>
                      )}
                      {item.status && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                          {item.status}
                        </span>
                      )}
                      {item.format && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                          {item.format}
                        </span>
                      )}
                    </div>

                    {(item.genres.length > 0 || item.tags.length > 0) && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {item.genres.slice(0, 3).map((g) => (
                          <span
                            key={`genre-${g}`}
                            className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-zinc-800/80 dark:text-zinc-300"
                          >
                            {g}
                          </span>
                        ))}
                        {item.tags.slice(0, 2).map((t) => (
                          <span
                            key={`tag-${t}`}
                            className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-500 dark:border-zinc-700 dark:text-zinc-400"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3 dark:border-zinc-800">
                  {existingSeriesId ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        ✓ On Your Shelf
                      </span>
                      <Link
                        href={`/series/${existingSeriesId}`}
                        className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-600 dark:bg-zinc-800 dark:hover:bg-indigo-600"
                      >
                        Open Checklist →
                      </Link>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleBookmark(item)}
                      disabled={isBookmarking}
                      className="w-full rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
                    >
                      {isBookmarking
                        ? "Bookmarking..."
                        : user
                        ? "+ Bookmark to Shelf"
                        : "Sign In to Bookmark"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
