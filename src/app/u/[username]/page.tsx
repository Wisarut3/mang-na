"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CoverImage } from "@/components/CoverImage";
import {
  compareVolumeNumbers,
  formatVolumeRanges,
  getMaxOwnedNumeric,
} from "@/lib/volumes";
import type {
  ApiErrorResponse,
  SeriesWithVolumesDTO,
  ShareCollectionResponse,
} from "@/lib/types";

function isTileOwned(volNum: number, ownedVolumeNumbers: string[]): boolean {
  const target = String(volNum);
  for (const raw of ownedVolumeNumbers) {
    const trimmed = raw.trim();
    if (trimmed === target) return true;
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(trimmed);
    if (rangeMatch) {
      const start = Number.parseInt(rangeMatch[1], 10);
      const end = Number.parseInt(rangeMatch[2], 10);
      if (volNum >= start && volNum <= end) return true;
    }
  }
  return false;
}

function PublicShareContent() {
  const params = useParams<{ username: string }>();
  const usernameParam = decodeURIComponent(params?.username ?? "");

  const [data, setData] = useState<ShareCollectionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const loadShare = useCallback(async () => {
    if (!usernameParam) {
      setLoading(false);
      setNotFound(true);
      return;
    }
    setLoading(true);
    setError(null);
    setNotFound(false);

    try {
      const res = await fetch(
        `/api/share/${encodeURIComponent(usernameParam)}`,
        { cache: "no-store" }
      );
      if (res.status === 404) {
        setNotFound(true);
        setData(null);
        return;
      }
      if (!res.ok) {
        const err: ApiErrorResponse = await res.json().catch(() => ({
          error: "Failed to load shared shelf",
        }));
        throw new Error(err.error || "Failed to load shared shelf");
      }
      const json: ShareCollectionResponse = await res.json();
      setData(json);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load shared shelf"
      );
    } finally {
      setLoading(false);
    }
  }, [usernameParam]);

  useEffect(() => {
    loadShare();
  }, [loadShare]);

  const handleCopyUrl = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy share link:", url);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="h-10 w-64 animate-pulse rounded-lg bg-slate-200 dark:bg-zinc-800" />
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
            />
          ))}
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            User &ldquo;@{usernameParam}&rdquo; not found
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-zinc-400">
            Double-check the username in the share link, or view the demo shelf.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/u/demo"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              View @demo Shelf
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Go Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          {error || "Could not load shared collection"}
        </div>
      </div>
    );
  }

  const totalOwnedVolumes = data.series.reduce(
    (sum, item) => sum + item.ownedCount,
    0
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              @{data.username}&apos;s Manga Shelf
            </h1>
            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-300">
              Read-Only Share
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            {data.series.length} {data.series.length === 1 ? "series" : "series"} ·{" "}
            {totalOwnedVolumes}{" "}
            {totalOwnedVolumes === 1 ? "volume" : "volumes"} owned
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyUrl}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {copied ? "✓ Link Copied!" : "Copy Share Link"}
          </button>
          <Link
            href="/"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-500"
          >
            My Shelf
          </Link>
        </div>
      </div>

      {data.series.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-zinc-700 dark:bg-zinc-900/60">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            No series on @{data.username}&apos;s shelf yet
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-zinc-400">
            Check back later once they start tracking their manga volumes.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {data.series.map((item: SeriesWithVolumesDTO) => {
            const ownedStrings = item.ownedVolumes.map((v) => v.volumeNumber);
            const maxOwnedNumeric = getMaxOwnedNumeric(ownedStrings);
            const pct =
              item.displayTotal > 0
                ? Math.min(
                    100,
                    Math.round((item.ownedCount / item.displayTotal) * 100)
                  )
                : 0;

            const customOwned = item.ownedVolumes.filter((v) => {
              const match = /^(\d+)$/.exec(v.volumeNumber.trim());
              if (!match) return true;
              const n = Number.parseInt(match[1], 10);
              return n < 1 || n > item.displayTotal;
            });

            const gridTiles: Array<
              | { kind: "int"; num: number; volStr: string; key: string }
              | { kind: "custom"; volStr: string; key: string }
            > = Array.from({ length: Math.max(1, item.displayTotal) }, (_, idx) => {
              const num = idx + 1;
              const volStr = String(num);
              return { kind: "int", num, volStr, key: `int-${volStr}` };
            });

            for (const vol of customOwned) {
              gridTiles.push({
                kind: "custom",
                volStr: vol.volumeNumber,
                key: `custom-${vol.id}`,
              });
            }

            gridTiles.sort((a, b) => compareVolumeNumbers(a.volStr, b.volStr));

            const missingInMiddle = item.missingVolumes.filter((v) => {
              const n = Number(v);
              return Number.isFinite(n) && n < maxOwnedNumeric;
            });

            return (
              <div
                key={item.id}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex gap-4">
                  <div className="h-32 w-22 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-zinc-800">
                    <CoverImage src={item.coverUrl} alt={item.title} />
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col">
                    <h2 className="line-clamp-2 text-lg font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </h2>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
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
                          className="h-full rounded-full bg-indigo-600"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-4 dark:border-zinc-800">
                  {item.displayTotal > 20 && (
                    <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-zinc-950 dark:text-zinc-300">
                      <span className="font-semibold">Owned:</span>{" "}
                      {ownedStrings.length > 0
                        ? formatVolumeRanges(ownedStrings)
                        : "None"}
                    </div>
                  )}

                  {missingInMiddle.length > 0 ? (
                    <div className="mb-3 rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                      Missing in middle: Vol.{" "}
                      {missingInMiddle.slice(0, 12).join(", ")}
                      {missingInMiddle.length > 12
                        ? ` (+${missingInMiddle.length - 12} more)`
                        : ""}
                    </div>
                  ) : item.missingVolumes.length === 0 ? (
                    <div className="mb-3 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                      All {item.displayTotal} tracked volumes owned!
                    </div>
                  ) : null}

                  {item.displayTotal > 20 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIds((prev) => ({
                          ...prev,
                          [item.id]: !prev[item.id],
                        }))
                      }
                      className="mb-2 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      {expandedIds[item.id]
                        ? `Hide all ${item.displayTotal} volumes ▲`
                        : `Show all ${item.displayTotal} volumes ▼`}
                    </button>
                  )}

                  {(item.displayTotal <= 20 || expandedIds[item.id]) && (
                    <div className="flex flex-wrap gap-1.5">
                      {gridTiles.map((tile) => {
                        if (tile.kind === "custom") {
                          return (
                            <span
                              key={tile.key}
                              title={`Vol. ${tile.volStr} — Owned (special/fractional)`}
                              className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-indigo-500/70 bg-indigo-50 px-1.5 text-xs font-semibold text-indigo-800 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300"
                            >
                              {tile.volStr}
                            </span>
                          );
                        }

                        const owned = isTileOwned(tile.num, ownedStrings);
                        const isGap = !owned && tile.num < maxOwnedNumeric;
                        return (
                          <span
                            key={tile.key}
                            title={
                              owned
                                ? `Vol. ${tile.volStr} — Owned`
                                : isGap
                                ? `Vol. ${tile.volStr} — Missing`
                                : `Vol. ${tile.volStr} — Not owned`
                            }
                            className={`inline-flex h-7 min-w-7 items-center justify-center rounded-md border px-1.5 text-xs font-semibold ${
                              owned
                                ? "border-emerald-500/70 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : isGap
                                ? "border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-600/80 dark:bg-amber-950/40 dark:text-amber-300"
                                : "border-slate-200 bg-slate-50 text-slate-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-500"
                            }`}
                          >
                            {tile.volStr}
                          </span>
                        );
                      })}
                    </div>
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

export default function PublicSharePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <div className="h-10 w-64 animate-pulse rounded-lg bg-slate-200 dark:bg-zinc-800" />
        </div>
      }
    >
      <PublicShareContent />
    </Suspense>
  );
}
