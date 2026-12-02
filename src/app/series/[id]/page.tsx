"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { CoverImage } from "@/components/CoverImage";
import {
  compareVolumeNumbers,
  getMaxOwnedNumeric,
  normalizeVolumeNumber,
} from "@/lib/volumes";
import type {
  ApiErrorResponse,
  SeriesDetailResponse,
  SeriesWithVolumesDTO,
  ToggleVolumeResponse,
} from "@/lib/types";

type StatusFilter = "all" | "owned" | "gaps" | "unowned";

interface UndoAction {
  label: string;
  mode: "add" | "remove";
  volumeNumbers: string[];
}

interface ChunkInfo {
  index: number;
  start: number;
  end: number;
  label: string;
  ownedCount: number;
  totalCount: number;
}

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

function getNumericAnchor(raw: string): number {
  const trimmed = raw.trim();
  const rangeMatch = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/.exec(trimmed);
  if (rangeMatch) return Number(rangeMatch[1]);
  const leadMatch = /^(\d+(?:\.\d+)?)/.exec(trimmed);
  if (leadMatch) return Number(leadMatch[1]);
  return 1;
}

function parseCustomMaxNumber(raw: string): number | null {
  const trimmed = raw.trim();
  const rangeMatch = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/.exec(trimmed);
  if (rangeMatch) {
    const n = Number(rangeMatch[2]);
    return Number.isFinite(n) ? n : null;
  }
  const numMatch = /^(\d+(?:\.\d+)?)$/.exec(trimmed);
  if (numMatch) {
    const n = Number(numMatch[1]);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function confirmLargeVolumeIfNeeded(
  val: number | null,
  totalVolumes: number | null
): boolean {
  if (val === null || !Number.isFinite(val)) return true;
  if (totalVolumes !== null && val > totalVolumes + 20) {
    return window.confirm(
      `Volume ${val} is more than 20 volumes past this series' total (${totalVolumes}). Are you sure you want to save it?`
    );
  }
  if (val > 200) {
    return window.confirm(
      `Volume ${val} is quite high (> 200). Confirm this isn't a typo?`
    );
  }
  return true;
}

function SeriesDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const seriesId = params?.id ?? "";
  const { user, loading: authLoading, loginDemo, setAuthModalOpen } = useAuth();

  const [series, setSeries] = useState<SeriesWithVolumesDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [togglingVolumes, setTogglingVolumes] = useState<
    Record<string, boolean>
  >({});
  const [batchBusy, setBatchBusy] = useState(false);
  const [customVolume, setCustomVolume] = useState("");
  const [submittingCustom, setSubmittingCustom] = useState(false);

  const [rangeFrom, setRangeFrom] = useState("");
  const [rangeTo, setRangeTo] = useState("");

  const [activeChunk, setActiveChunk] = useState<number | "all">(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const initializedChunkForSeriesId = useRef<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [undoAction, setUndoAction] = useState<UndoAction | null>(null);
  const [undoing, setUndoing] = useState(false);

  const [removingSeries, setRemovingSeries] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const fetchSeries = useCallback(async () => {
    if (!user || !seriesId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const res = await fetch(`/api/series/${encodeURIComponent(seriesId)}`, {
        cache: "no-store",
      });
      if (res.status === 404) {
        setNotFound(true);
        setSeries(null);
        return;
      }
      if (!res.ok) {
        const err: ApiErrorResponse = await res.json().catch(() => ({
          error: "Failed to load series",
        }));
        throw new Error(err.error || "Failed to load series");
      }
      const data: SeriesDetailResponse = await res.json();
      setSeries(data.series);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load series");
    } finally {
      setLoading(false);
    }
  }, [user, seriesId]);

  useEffect(() => {
    if (!authLoading) {
      fetchSeries();
    }
  }, [authLoading, fetchSeries]);

  const computeUndoFromDiff = (
    prevOwned: string[],
    nextOwned: string[]
  ): UndoAction | null => {
    const prevSet = new Set(prevOwned);
    const nextSet = new Set(nextOwned);
    const added = nextOwned.filter((v) => !prevSet.has(v));
    const removed = prevOwned.filter((v) => !nextSet.has(v));

    if (added.length > 0 && removed.length === 0) {
      return {
        label: `Undo add (${added.length})`,
        mode: "remove",
        volumeNumbers: added,
      };
    }
    if (removed.length > 0 && added.length === 0) {
      return {
        label: `Undo remove (${removed.length})`,
        mode: "add",
        volumeNumbers: removed,
      };
    }
    return null;
  };

  const toggleVolume = async (
    volumeNumber: string,
    mode: "toggle" | "add" | "remove" = "toggle"
  ) => {
    const trimmed = volumeNumber.trim();
    if (!trimmed || !series) return;

    const prevOwned = series.ownedVolumes.map((v) => v.volumeNumber);
    setTogglingVolumes((prev) => ({ ...prev, [trimmed]: true }));
    setFeedback(null);
    setUndoAction(null);

    try {
      const res = await fetch(
        `/api/series/${encodeURIComponent(series.id)}/volumes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ volumeNumber: trimmed, mode }),
        }
      );

      if (!res.ok) {
        const err: ApiErrorResponse = await res.json().catch(() => ({
          error: "Failed to update volume",
        }));
        throw new Error(err.error || "Failed to update volume");
      }

      const data: ToggleVolumeResponse = await res.json();
      setSeries(data.series);
      const nextOwned = data.series.ownedVolumes.map((v) => v.volumeNumber);
      setUndoAction(computeUndoFromDiff(prevOwned, nextOwned));
      setFeedback({
        type: "success",
        text:
          data.action === "added"
            ? `Added Vol. ${data.volumeNumber ?? trimmed} to your shelf.`
            : `Removed Vol. ${data.volumeNumber ?? trimmed} from your shelf.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update volume",
      });
    } finally {
      setTogglingVolumes((prev) => {
        const next = { ...prev };
        delete next[trimmed];
        return next;
      });
    }
  };

  const runBatchVolumes = async (
    volumeNumbers: string[],
    mode: "add" | "remove",
    successLabel: string
  ) => {
    if (!series || volumeNumbers.length === 0) return;
    const prevOwned = series.ownedVolumes.map((v) => v.volumeNumber);
    setBatchBusy(true);
    setFeedback(null);
    setUndoAction(null);

    try {
      const res = await fetch(
        `/api/series/${encodeURIComponent(series.id)}/volumes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ volumeNumbers, mode }),
        }
      );

      if (!res.ok) {
        const err: ApiErrorResponse = await res.json().catch(() => ({
          error: "Failed to update volumes",
        }));
        throw new Error(err.error || "Failed to update volumes");
      }

      const data: ToggleVolumeResponse = await res.json();
      setSeries(data.series);
      const nextOwned = data.series.ownedVolumes.map((v) => v.volumeNumber);
      setUndoAction(computeUndoFromDiff(prevOwned, nextOwned));
      setFeedback({
        type: "success",
        text: successLabel,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update volumes",
      });
    } finally {
      setBatchBusy(false);
    }
  };

  const handleClearAll = async () => {
    if (!series || series.ownedVolumes.length === 0) return;
    if (
      !window.confirm(
        `Clear all ${series.ownedVolumes.length} owned volumes for "${series.title}"? The series will remain on your shelf.`
      )
    ) {
      return;
    }

    const prevOwned = series.ownedVolumes.map((v) => v.volumeNumber);
    setBatchBusy(true);
    setFeedback(null);
    setUndoAction(null);

    try {
      const res = await fetch(
        `/api/series/${encodeURIComponent(series.id)}/volumes`,
        {
          method: "DELETE",
        }
      );
      if (!res.ok) {
        const err: ApiErrorResponse = await res.json().catch(() => ({
          error: "Failed to clear volumes",
        }));
        throw new Error(err.error || "Failed to clear volumes");
      }
      const data: SeriesDetailResponse = await res.json();
      setSeries(data.series);
      if (prevOwned.length > 0) {
        setUndoAction({
          label: `Restore ${prevOwned.length} volumes`,
          mode: "add",
          volumeNumbers: prevOwned,
        });
      }
      setFeedback({
        type: "success",
        text: `Cleared all owned volumes for "${series.title}".`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to clear volumes",
      });
    } finally {
      setBatchBusy(false);
    }
  };

  const handleUndo = async () => {
    if (!series || !undoAction) return;
    const actionToRun = undoAction;
    setUndoing(true);
    setUndoAction(null);

    try {
      const res = await fetch(
        `/api/series/${encodeURIComponent(series.id)}/volumes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            volumeNumbers: actionToRun.volumeNumbers,
            mode: actionToRun.mode,
          }),
        }
      );
      if (!res.ok) {
        const err: ApiErrorResponse = await res.json().catch(() => ({
          error: "Failed to undo",
        }));
        throw new Error(err.error || "Failed to undo");
      }
      const data: ToggleVolumeResponse = await res.json();
      setSeries(data.series);
      setFeedback({
        type: "success",
        text: "Change undone.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to undo",
      });
    } finally {
      setUndoing(false);
    }
  };

  const handleCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeVolumeNumber(customVolume);
    if (!normalized || !series) return;

    const maxNum = parseCustomMaxNumber(normalized);
    if (!confirmLargeVolumeIfNeeded(maxNum, series.totalVolumes)) {
      return;
    }

    setSubmittingCustom(true);
    await toggleVolume(normalized, "toggle");
    setCustomVolume("");
    setSubmittingCustom(false);
  };

  const handleBulkRange = async (mode: "add" | "remove") => {
    if (!series) return;
    const fromNum = Number.parseInt(rangeFrom.trim(), 10);
    const toNum = Number.parseInt(rangeTo.trim(), 10);

    if (
      !Number.isFinite(fromNum) ||
      !Number.isFinite(toNum) ||
      fromNum < 1 ||
      toNum < fromNum
    ) {
      setFeedback({
        type: "error",
        text: "Enter a valid range (From >= 1 and To >= From).",
      });
      setUndoAction(null);
      return;
    }

    const count = toNum - fromNum + 1;
    if (count > 500) {
      setFeedback({
        type: "error",
        text: "Bulk range is limited to 500 volumes at a time.",
      });
      setUndoAction(null);
      return;
    }

    if (
      mode === "add" &&
      !confirmLargeVolumeIfNeeded(toNum, series.totalVolumes)
    ) {
      return;
    }

    const volumeNumbers = Array.from({ length: count }, (_, idx) =>
      String(fromNum + idx)
    );
    await runBatchVolumes(
      volumeNumbers,
      mode,
      mode === "add"
        ? `Marked Vol. ${fromNum}–${toNum} as owned.`
        : `Cleared Vol. ${fromNum}–${toNum} from your shelf.`
    );
  };

  const handleRemoveSeries = async () => {
    if (!series) return;
    if (
      !window.confirm(
        `Remove "${series.title}" and all its tracked volumes from your shelf?`
      )
    ) {
      return;
    }
    setRemovingSeries(true);
    try {
      const res = await fetch(`/api/series/${encodeURIComponent(series.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err: ApiErrorResponse = await res.json().catch(() => ({
          error: "Failed to remove series",
        }));
        throw new Error(err.error || "Failed to remove series");
      }
      router.push("/");
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to remove series",
      });
      setRemovingSeries(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!user) return;
    const url = `${window.location.origin}/u/${encodeURIComponent(user.username)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      window.prompt("Copy your public share link:", url);
    }
  };

  const ownedStrings = useMemo(
    () => series?.ownedVolumes.map((v) => v.volumeNumber) ?? [],
    [series]
  );

  const maxOwnedNumeric = useMemo(
    () => getMaxOwnedNumeric(ownedStrings),
    [ownedStrings]
  );

  const currentMaxInt = Math.floor(maxOwnedNumeric);

  const customOwnedVolumes = useMemo(() => {
    if (!series) return [];
    return series.ownedVolumes.filter((v) => {
      const match = /^(\d+)$/.exec(v.volumeNumber.trim());
      if (!match) return true;
      const n = Number.parseInt(match[1], 10);
      return n < 1 || n > series.displayTotal;
    });
  }, [series]);

  const useChunks = Boolean(series && series.displayTotal > 20);

  const chunks = useMemo<ChunkInfo[]>(() => {
    if (!series || series.displayTotal <= 20) return [];
    const total = series.displayTotal;
    const result: ChunkInfo[] = [];
    for (let start = 1, idx = 0; start <= total; start += 20, idx++) {
      const end = Math.min(total, start + 19);
      let ownedInChunk = 0;
      for (let n = start; n <= end; n++) {
        if (isTileOwned(n, ownedStrings)) ownedInChunk++;
      }
      result.push({
        index: idx,
        start,
        end,
        label: `${start}–${end}`,
        ownedCount: ownedInChunk,
        totalCount: end - start + 1,
      });
    }
    return result;
  }, [series, ownedStrings]);

  // Auto-select the first incomplete chunk when a >20-volume series first loads
  useEffect(() => {
    if (!series || chunks.length === 0) return;
    if (initializedChunkForSeriesId.current === series.id) return;
    initializedChunkForSeriesId.current = series.id;

    const firstIncomplete = chunks.find((c) => c.ownedCount < c.totalCount);
    setActiveChunk(firstIncomplete ? firstIncomplete.index : 0);
  }, [series, chunks]);

  const gridTiles = useMemo(() => {
    if (!series) return [];
    const total = Math.max(1, series.displayTotal);
    const chunkObj =
      useChunks && activeChunk !== "all" ? chunks[activeChunk] ?? null : null;

    const startInt = chunkObj ? chunkObj.start : 1;
    const endInt = chunkObj ? chunkObj.end : total;

    const items: Array<
      | { kind: "int"; num: number; volStr: string; key: string }
      | { kind: "custom"; volStr: string; key: string }
    > = [];

    for (let num = startInt; num <= endInt; num++) {
      const volStr = String(num);
      items.push({ kind: "int", num, volStr, key: `int-${volStr}` });
    }

    for (const vol of customOwnedVolumes) {
      if (chunkObj) {
        const anchor = Math.max(1, Math.floor(getNumericAnchor(vol.volumeNumber)));
        const targetChunkIdx = Math.min(
          chunks.length - 1,
          Math.floor((anchor - 1) / 20)
        );
        if (targetChunkIdx !== chunkObj.index) continue;
      }
      items.push({
        kind: "custom",
        volStr: vol.volumeNumber,
        key: `custom-${vol.id}`,
      });
    }

    items.sort((a, b) => compareVolumeNumbers(a.volStr, b.volStr));

    if (statusFilter === "all") return items;

    return items.filter((tile) => {
      if (tile.kind === "custom") {
        return statusFilter === "owned";
      }
      const owned = isTileOwned(tile.num, ownedStrings);
      const isGap = !owned && tile.num < maxOwnedNumeric;
      if (statusFilter === "owned") return owned;
      if (statusFilter === "gaps") return isGap;
      return !owned; // "unowned"
    });
  }, [
    series,
    useChunks,
    activeChunk,
    chunks,
    customOwnedVolumes,
    statusFilter,
    ownedStrings,
    maxOwnedNumeric,
  ]);

  const currentChunkInfo =
    useChunks && activeChunk !== "all" ? chunks[activeChunk] ?? null : null;

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="h-5 w-36 animate-pulse rounded bg-slate-200 dark:bg-zinc-800" />
        <div className="mt-6 h-48 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
        <div className="mt-6 grid grid-cols-5 gap-3 sm:grid-cols-10">
          {Array.from({ length: 20 }, (_, i) => (
            <div
              key={i}
              className="h-12 animate-pulse rounded-xl bg-slate-200 dark:bg-zinc-800"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Sign in to manage this series
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-zinc-400">
            Volume checklists are tied to your shelf account. Sign in or try the
            demo account to view and edit volumes.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={loginDemo}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              Try Demo Account (@demo)
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Sign In
            </button>
            <Link
              href="/"
              className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (notFound || (!series && !error)) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Series not found
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-zinc-400">
            This series is not on @{user.username}&apos;s shelf or may have been
            removed.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            ← Back to My Shelf
          </Link>
        </div>
      </div>
    );
  }

  if (error || !series) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Link
          href="/"
          className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
        >
          ← Back to My Shelf
        </Link>
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          {error || "Could not load series"}
        </div>
      </div>
    );
  }

  const pct =
    series.displayTotal > 0
      ? Math.min(100, Math.round((series.ownedCount / series.displayTotal) * 100))
      : 0;

  const missingInMiddle = series.missingVolumes.filter((v) => {
    const n = Number(v);
    return Number.isFinite(n) && n < maxOwnedNumeric;
  });

  const handleQuickStep = async (delta: number) => {
    if (delta > 0) {
      const endVal = currentMaxInt + delta;
      if (!confirmLargeVolumeIfNeeded(endVal, series.totalVolumes)) return;
      const vols = Array.from({ length: delta }, (_, i) =>
        String(currentMaxInt + i + 1)
      );
      await runBatchVolumes(
        vols,
        "add",
        delta === 1
          ? `Added Vol. ${currentMaxInt + 1}.`
          : `Added Vol. ${currentMaxInt + 1}–${endVal}.`
      );
    } else if (delta < 0 && currentMaxInt > 0) {
      const count = Math.min(currentMaxInt, Math.abs(delta));
      const start = Math.max(1, currentMaxInt - count + 1);
      const vols = Array.from({ length: count }, (_, i) => String(start + i));
      await runBatchVolumes(
        vols,
        "remove",
        count === 1
          ? `Removed Vol. ${currentMaxInt}.`
          : `Removed Vol. ${start}–${currentMaxInt}.`
      );
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-5 flex items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-indigo-600 dark:text-zinc-400 dark:hover:text-indigo-400"
        >
          ← Back to My Shelf
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyShareLink}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {copiedShare ? "✓ Share Link Copied" : "Copy Share Link"}
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            disabled={batchBusy || series.ownedVolumes.length === 0}
            className="rounded-xl border border-amber-200 bg-white px-3.5 py-1.5 text-xs font-medium text-amber-700 transition-colors hover:bg-amber-50 disabled:opacity-50 dark:border-amber-900/60 dark:bg-zinc-900 dark:text-amber-400 dark:hover:bg-amber-950/40"
          >
            Clear All
          </button>
          <button
            type="button"
            onClick={handleRemoveSeries}
            disabled={removingSeries}
            className="rounded-xl border border-rose-200 bg-white px-3.5 py-1.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/60 dark:bg-zinc-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
          >
            {removingSeries ? "Removing..." : "Remove Series"}
          </button>
        </div>
      </div>

      {/* Series Overview Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-5 sm:flex-row">
          <div className="h-44 w-30 shrink-0 self-start overflow-hidden rounded-xl bg-slate-100 dark:bg-zinc-800">
            <CoverImage src={series.coverUrl} alt={series.title} />
          </div>

          <div className="flex flex-1 flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {series.status || "UNKNOWN"}
                </span>
                <span className="rounded-md bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                  {series.totalVolumes !== null
                    ? `${series.totalVolumes} Total Volumes`
                    : `Ongoing (showing 1–${series.displayTotal})`}
                </span>
              </div>

              <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                {series.title}
              </h1>
            </div>

            <div className="mt-5">
              <div className="flex items-center justify-between text-sm font-semibold">
                <span className="text-slate-700 dark:text-zinc-200">
                  {series.ownedCount} / {series.displayTotal}
                  {series.totalVolumes === null ? "+" : ""} volumes owned
                </span>
                <span className="text-indigo-600 dark:text-indigo-400">
                  {pct}%
                </span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="mt-4">
                {missingInMiddle.length > 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
                    <span className="font-bold">Gaps in the middle:</span> Vol.{" "}
                    {missingInMiddle.slice(0, 15).join(", ")}
                    {missingInMiddle.length > 15
                      ? ` (+${missingInMiddle.length - 15} more)`
                      : ""}
                  </div>
                ) : series.missingVolumes.length > 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                    No gaps in the middle. {series.missingVolumes.length}{" "}
                    remaining tracked{" "}
                    {series.missingVolumes.length === 1 ? "volume" : "volumes"}{" "}
                    (Vol. {series.missingVolumes.slice(0, 8).join(", ")}
                    {series.missingVolumes.length > 8
                      ? `, +${series.missingVolumes.length - 8} more`
                      : ""}
                    ).
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                    ✓ All {series.displayTotal} tracked volumes owned!
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Banner with 1-Click Undo */}
      {feedback && (
        <div
          className={`mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
          }`}
        >
          <span>{feedback.text}</span>
          {undoAction && (
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoing || batchBusy}
              className="rounded-lg border border-current/30 bg-white/80 px-2.5 py-1 text-xs font-semibold transition-colors hover:bg-white disabled:opacity-50 dark:bg-zinc-900/80 dark:hover:bg-zinc-900"
            >
              {undoing ? "Undoing..." : `↩ ${undoAction.label}`}
            </button>
          )}
        </div>
      )}

      {/* Volume Checklist Grid */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Volume Checklist
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Click any volume tile to mark it as owned or unowned.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
              <span className="h-3 w-3 rounded border border-emerald-500 bg-emerald-500/20" />
              Owned
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
              <span className="h-3 w-3 rounded border border-amber-400 bg-amber-400/20" />
              Missing Gap
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
              <span className="h-3 w-3 rounded border border-slate-300 bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800" />
              Not Owned
            </span>
          </div>
        </div>

        {/* Quick Step & Bulk Range Controls */}
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-slate-600 dark:text-zinc-300">
                Quick Step (max: {currentMaxInt}):
              </span>
              <button
                type="button"
                disabled={batchBusy || currentMaxInt <= 0}
                onClick={() => handleQuickStep(-5)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                -5
              </button>
              <button
                type="button"
                disabled={batchBusy || currentMaxInt <= 0}
                onClick={() => handleQuickStep(-1)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                -1
              </button>
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => handleQuickStep(1)}
                className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-40"
              >
                +1
              </button>
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => handleQuickStep(5)}
                className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-40"
              >
                +5
              </button>
            </div>

            {currentChunkInfo && (
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => {
                  const vols = Array.from(
                    { length: currentChunkInfo.totalCount },
                    (_, i) => String(currentChunkInfo.start + i)
                  );
                  runBatchVolumes(
                    vols,
                    "add",
                    `Marked Vol. ${currentChunkInfo.label} as owned.`
                  );
                }}
                className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
              >
                Mark {currentChunkInfo.label}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 dark:border-zinc-800">
            <span className="text-xs font-semibold text-slate-600 dark:text-zinc-300">
              Bulk Range:
            </span>
            <input
              type="number"
              min={1}
              value={rangeFrom}
              onChange={(e) => setRangeFrom(e.target.value)}
              placeholder="From"
              aria-label="Range start volume"
              className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="number"
              min={1}
              value={rangeTo}
              onChange={(e) => setRangeTo(e.target.value)}
              placeholder="To"
              aria-label="Range end volume"
              className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
            <button
              type="button"
              disabled={batchBusy || !rangeFrom.trim() || !rangeTo.trim()}
              onClick={() => handleBulkRange("add")}
              className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
            >
              Mark Owned
            </button>
            <button
              type="button"
              disabled={batchBusy || !rangeFrom.trim() || !rangeTo.trim()}
              onClick={() => handleBulkRange("remove")}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Clear
            </button>
          </div>
        </div>

        {/* 20-Volume Chunk Tabs (only when displayTotal > 20) */}
        {useChunks && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {chunks.map((chunk) => {
              const isSelected = activeChunk === chunk.index;
              const complete = chunk.ownedCount >= chunk.totalCount;
              return (
                <button
                  key={chunk.label}
                  type="button"
                  onClick={() => setActiveChunk(chunk.index)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    isSelected
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : complete
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  {chunk.label}{" "}
                  <span className="opacity-80">
                    ({chunk.ownedCount}/{chunk.totalCount})
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setActiveChunk("all")}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                activeChunk === "all"
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              }`}
            >
              All ({series.displayTotal})
            </button>
          </div>
        )}

        {/* Status Filter Pills */}
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "All" },
              { id: "owned", label: "Owned" },
              { id: "gaps", label: "Missing Gaps" },
              { id: "unowned", label: "Unowned" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                statusFilter === f.id
                  ? "bg-slate-900 text-white dark:bg-white dark:text-zinc-900"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Tiles Grid */}
        {gridTiles.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
            No volumes match the selected filter in this view.
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-4 gap-2.5 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10">
            {gridTiles.map((tile) => {
              const busy = Boolean(togglingVolumes[tile.volStr]) || batchBusy;

              if (tile.kind === "custom") {
                return (
                  <button
                    key={tile.key}
                    type="button"
                    disabled={busy}
                    onClick={() => toggleVolume(tile.volStr, "toggle")}
                    aria-pressed={true}
                    title={`Vol. ${tile.volStr} (Owned special/fractional — click to remove)`}
                    className="relative flex h-12 flex-col items-center justify-center rounded-xl border border-indigo-500 bg-indigo-50 px-1 text-sm font-semibold text-indigo-800 shadow-2xs transition-all hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                  >
                    <span className="max-w-full truncate">{tile.volStr}</span>
                    <span className="text-[10px] leading-none text-indigo-600 dark:text-indigo-400">
                      ✓
                    </span>
                  </button>
                );
              }

              const owned = isTileOwned(tile.num, ownedStrings);
              const isGap = !owned && tile.num < maxOwnedNumeric;

              return (
                <button
                  key={tile.key}
                  type="button"
                  disabled={busy}
                  onClick={() => toggleVolume(tile.volStr, "toggle")}
                  aria-pressed={owned}
                  title={
                    owned
                      ? `Vol. ${tile.volStr} (Owned — click to toggle)`
                      : isGap
                      ? `Vol. ${tile.volStr} (Missing in middle — click to mark owned)`
                      : `Vol. ${tile.volStr} (Click to mark owned)`
                  }
                  className={`relative flex h-12 flex-col items-center justify-center rounded-xl border text-sm font-semibold transition-all disabled:opacity-50 ${
                    owned
                      ? "border-emerald-500 bg-emerald-50 text-emerald-800 shadow-2xs hover:bg-emerald-100 dark:border-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                      : isGap
                      ? "border-amber-400 bg-amber-50/80 text-amber-800 hover:bg-amber-100 dark:border-amber-600/80 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:border-indigo-700 dark:hover:text-indigo-300"
                  }`}
                >
                  <span>{tile.volStr}</span>
                  {owned && (
                    <span className="text-[10px] leading-none text-emerald-600 dark:text-emerald-400">
                      ✓
                    </span>
                  )}
                  {isGap && (
                    <span className="text-[9px] font-bold uppercase leading-none text-amber-600 dark:text-amber-400">
                      miss
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Custom Volume Input */}
        <div className="mt-8 border-t border-slate-100 pt-6 dark:border-zinc-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Add or Toggle Custom Volume
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
            Enter any volume number, decimal/fractional release, prequel, or
            omnibus range (e.g. &ldquo;8.5&rdquo;, &ldquo;10.5&rdquo;,
            &ldquo;0&rdquo;, &ldquo;1-3&rdquo;).
          </p>

          <form
            onSubmit={handleCustomSubmit}
            className="mt-3 flex flex-col gap-2.5 sm:flex-row"
          >
            <input
              type="text"
              value={customVolume}
              onChange={(e) => setCustomVolume(e.target.value)}
              placeholder='e.g. "8.5", "10.5", "0", "1-3"'
              maxLength={32}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
            />
            <button
              type="submit"
              disabled={submittingCustom || batchBusy || !customVolume.trim()}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
            >
              {submittingCustom ? "Saving..." : "Add / Toggle Volume"}
            </button>
          </form>

          {customOwnedVolumes.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-semibold text-slate-600 dark:text-zinc-300">
                Special / Extra Owned Volumes:
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {customOwnedVolumes.map((vol) => {
                  const busy = Boolean(togglingVolumes[vol.volumeNumber]);
                  return (
                    <button
                      key={vol.id}
                      type="button"
                      disabled={busy || batchBusy}
                      onClick={() => toggleVolume(vol.volumeNumber, "remove")}
                      title={`Remove Vol. ${vol.volumeNumber}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/60 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:border-rose-800 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
                    >
                      <span>Vol. {vol.volumeNumber}</span>
                      <span aria-hidden="true">×</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export default function SeriesDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
          <div className="h-5 w-36 animate-pulse rounded bg-slate-200 dark:bg-zinc-800" />
          <div className="mt-6 h-48 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
        </div>
      }
    >
      <SeriesDetailContent />
    </Suspense>
  );
}
