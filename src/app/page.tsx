"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { CoverImage } from "@/components/CoverImage";
import type { SeriesListResponse, SeriesWithVolumesDTO } from "@/lib/types";

function formatMissingPreview(missing: string[], limit = 8) {
  if (missing.length === 0) return null;
  const shown = missing.slice(0, limit);
  const rest = missing.length - shown.length;
  return `Missing: Vol. ${shown.join(", ")}${rest > 0 ? ` (+${rest} more)` : ""}`;
}

export default function MyShelfPage() {
  const { user, loading: authLoading, loginDemo, setAuthModalOpen } = useAuth();
  const [series, setSeries] = useState<SeriesWithVolumesDTO[]>([]);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const fetchSeries = useCallback(async () => {
    if (!user) {
      setSeries([]);
      return;
    }
    setLoadingSeries(true);
    setError(null);
    try {
      const res = await fetch("/api/series", { cache: "no-store" });
      if (!res.ok) {
        throw new Error("Failed to load your shelf");
      }
      const data: SeriesListResponse = await res.json();
      setSeries(data.series);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load shelf");
    } finally {
      setLoadingSeries(false);
    }
  }, [user]);

  useEffect(() => {
    fetchSeries();
  }, [fetchSeries]);

  const handleCopyShareLink = async () => {
    if (!user) return;
    const url = `${window.location.origin}/u/${encodeURIComponent(user.username)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback if clipboard API is unavailable
      window.prompt("Copy your public share link:", url);
    }
  };

  const handleRemoveSeries = async (id: string, title: string) => {
    if (!window.confirm(`Remove "${title}" from your shelf?`)) return;
    setRemovingId(id);
    try {
      const res = await fetch(`/api/series/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSeries((prev) => prev.filter((item) => item.id !== id));
      }
    } finally {
      setRemovingId(null);
    }
  };

  if (authLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200 dark:bg-zinc-800" />
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-12 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-2xl font-bold text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            📚
          </div>
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Track Your Manga Volumes
          </h1>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
            Keep track of every volume on your shelf, spot skipped volumes in
            the middle before you buy duplicates, and share a read-only link
            with friends.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={loginDemo}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-500"
            >
              Try Demo Account (@demo)
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Sign In with Username
            </button>
            <Link
              href="/u/demo"
              className="rounded-xl px-4 py-2.5 text-sm font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
            >
              View Demo Share Page →
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            My Shelf
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            Signed in as <span className="font-semibold">@{user.username}</span>{" "}
            · {series.length} {series.length === 1 ? "series" : "series"} tracked
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyShareLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {copied ? "✓ Share Link Copied!" : "Copy Share Link"}
          </button>
          <Link
            href={`/u/${encodeURIComponent(user.username)}`}
            className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Preview Share
          </Link>
          <Link
            href="/search"
            className="inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-500"
          >
            + Add Manga
          </Link>
        </div>
      </div>

      {error && (
        <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {loadingSeries ? (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
            />
          ))}
        </div>
      ) : series.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-zinc-700 dark:bg-zinc-900/60">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Your shelf is empty
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-zinc-400">
            Search AniList for your favorite manga and bookmark it to start
            checking off volumes.
          </p>
          <Link
            href="/search"
            className="mt-5 inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-500"
          >
            Search Manga
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {series.map((item) => {
            const pct =
              item.displayTotal > 0
                ? Math.min(
                    100,
                    Math.round((item.ownedCount / item.displayTotal) * 100)
                  )
                : 0;
            const missingText = formatMissingPreview(item.missingVolumes);

            return (
              <div
                key={item.id}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition-all hover:border-indigo-300 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-indigo-700"
              >
                <div className="flex gap-4">
                  <Link
                    href={`/series/${item.id}`}
                    className="h-32 w-22 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-zinc-800"
                  >
                    <CoverImage
                      src={item.coverUrl}
                      alt={item.title}
                      className="transition-transform duration-300 group-hover:scale-105"
                    />
                  </Link>

                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/series/${item.id}`}
                        className="line-clamp-2 text-base font-bold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                      >
                        {item.title}
                      </Link>
                    </div>

                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {item.status || "UNKNOWN"}
                      </span>
                      <span>
                        {item.totalVolumes
                          ? `${item.totalVolumes} vols`
                          : "Ongoing"}
                      </span>
                    </div>

                    <div className="mt-3">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-slate-700 dark:text-zinc-200">
                          {item.ownedCount} / {item.displayTotal}
                          {item.totalVolumes === null ? "+" : ""} owned
                        </span>
                        <span className="text-indigo-600 dark:text-indigo-400">
                          {pct}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-3 border-t border-slate-100 pt-3 dark:border-zinc-800">
                  {missingText ? (
                    <div className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                      {missingText}
                    </div>
                  ) : (
                    <div className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                      All tracked volumes owned!
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/series/${item.id}`}
                      className="inline-flex flex-1 items-center justify-center rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-600 dark:bg-zinc-800 dark:hover:bg-indigo-600"
                    >
                      Manage Volumes
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleRemoveSeries(item.id, item.title)}
                      disabled={removingId === item.id}
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-rose-900 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      title="Remove from shelf"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
