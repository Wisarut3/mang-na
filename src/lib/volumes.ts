import type { OwnedVolumeDTO, SeriesWithVolumesDTO } from "@/lib/types";

interface ParsedVolumeKey {
  isNumeric: boolean;
  primary: number;
  secondary: number;
  raw: string;
}

function parseVolumeSortKey(raw: string): ParsedVolumeKey {
  const trimmed = raw.trim();
  const rangeMatch = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/.exec(trimmed);
  if (rangeMatch) {
    return {
      isNumeric: true,
      primary: Number(rangeMatch[1]),
      secondary: Number(rangeMatch[2]),
      raw: trimmed,
    };
  }

  const leadingNumMatch = /^(\d+(?:\.\d+)?)/.exec(trimmed);
  if (leadingNumMatch) {
    const primary = Number(leadingNumMatch[1]);
    const isExact = leadingNumMatch[0].length === trimmed.length;
    return {
      isNumeric: true,
      primary,
      secondary: isExact ? primary : primary + 0.0001,
      raw: trimmed,
    };
  }

  return {
    isNumeric: false,
    primary: Number.POSITIVE_INFINITY,
    secondary: Number.POSITIVE_INFINITY,
    raw: trimmed,
  };
}

export function compareVolumeNumbers(a: string, b: string): number {
  const ka = parseVolumeSortKey(a);
  const kb = parseVolumeSortKey(b);

  if (ka.isNumeric && kb.isNumeric) {
    if (ka.primary !== kb.primary) return ka.primary - kb.primary;
    if (ka.secondary !== kb.secondary) return ka.secondary - kb.secondary;
    return ka.raw.localeCompare(kb.raw);
  }
  if (ka.isNumeric !== kb.isNumeric) {
    return ka.isNumeric ? -1 : 1;
  }
  return ka.raw.localeCompare(kb.raw);
}

export function normalizeVolumeNumber(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return String(Number(trimmed));
  }
  const rangeMatch = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/.exec(trimmed);
  if (rangeMatch) {
    return `${Number(rangeMatch[1])}-${Number(rangeMatch[2])}`;
  }
  return trimmed;
}

export function sortVolumeStrings(volumes: string[]): string[] {
  return [...volumes].sort(compareVolumeNumbers);
}

export function formatVolumeRanges(volumes: string[]): string {
  if (volumes.length === 0) return "";
  const sorted = sortVolumeStrings(Array.from(new Set(volumes.map((v) => v.trim()).filter(Boolean))));
  const parts: string[] = [];
  let rangeStart: number | null = null;
  let rangeEnd: number | null = null;

  const flushRange = () => {
    if (rangeStart !== null && rangeEnd !== null) {
      parts.push(rangeStart === rangeEnd ? String(rangeStart) : `${rangeStart}–${rangeEnd}`);
      rangeStart = null;
      rangeEnd = null;
    }
  };

  for (const vol of sorted) {
    if (/^[1-9]\d*$/.test(vol)) {
      const n = Number.parseInt(vol, 10);
      if (rangeStart === null) {
        rangeStart = n;
        rangeEnd = n;
      } else if (n === (rangeEnd as number) + 1) {
        rangeEnd = n;
      } else {
        flushRange();
        rangeStart = n;
        rangeEnd = n;
      }
    } else {
      flushRange();
      parts.push(vol);
    }
  }
  flushRange();

  return parts.join(", ");
}

export function getMaxOwnedNumeric(ownedVolumes: string[]): number {
  let maxOwned = 0;
  for (const vol of ownedVolumes) {
    const trimmed = vol.trim();
    const rangeMatch = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/.exec(trimmed);
    if (rangeMatch) {
      const end = Number(rangeMatch[2]);
      if (Number.isFinite(end) && end > maxOwned) maxOwned = end;
      continue;
    }
    const numMatch = /^(\d+(?:\.\d+)?)$/.exec(trimmed);
    if (numMatch) {
      const n = Number(numMatch[1]);
      if (Number.isFinite(n) && n > maxOwned) maxOwned = n;
    }
  }
  return maxOwned;
}

function isVolumeCovered(volumeNumber: number, ownedVolumes: string[]): boolean {
  const target = String(volumeNumber);
  for (const vol of ownedVolumes) {
    const trimmed = vol.trim();
    if (trimmed === target) return true;
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(trimmed);
    if (rangeMatch) {
      const start = Number.parseInt(rangeMatch[1], 10);
      const end = Number.parseInt(rangeMatch[2], 10);
      if (volumeNumber >= start && volumeNumber <= end) return true;
    }
  }
  return false;
}

export function computeMissingVolumes(
  ownedVolumes: string[],
  totalVolumes: number | null
): { missingVolumes: string[]; displayTotal: number } {
  const maxOwned = getMaxOwnedNumeric(ownedVolumes);
  const ceilMaxOwned = Math.ceil(maxOwned);
  const displayTotal =
    totalVolumes !== null && totalVolumes > 0
      ? Math.max(totalVolumes, ceilMaxOwned)
      : Math.max(20, ceilMaxOwned);

  const missingVolumes: string[] = [];
  for (let i = 1; i <= displayTotal; i++) {
    if (!isVolumeCovered(i, ownedVolumes)) {
      missingVolumes.push(String(i));
    }
  }

  return { missingVolumes, displayTotal };
}

export interface SeriesRecordInput {
  id: string;
  anilistId: number;
  title: string;
  coverUrl: string | null;
  totalVolumes: number | null;
  status: string;
  createdAt: Date;
  ownedVolumes: Array<{
    id: string;
    volumeNumber: string;
    purchasedAt: Date;
    notes: string | null;
  }>;
}

export function serializeSeries(record: SeriesRecordInput): SeriesWithVolumesDTO {
  const sortedOwned: OwnedVolumeDTO[] = [...record.ownedVolumes]
    .sort((a, b) => compareVolumeNumbers(a.volumeNumber, b.volumeNumber))
    .map((v) => ({
      id: v.id,
      volumeNumber: v.volumeNumber,
      purchasedAt: v.purchasedAt.toISOString(),
      notes: v.notes ?? null,
    }));

  const ownedStrings = sortedOwned.map((v) => v.volumeNumber);
  const { missingVolumes, displayTotal } = computeMissingVolumes(
    ownedStrings,
    record.totalVolumes
  );

  return {
    id: record.id,
    anilistId: record.anilistId,
    title: record.title,
    coverUrl: record.coverUrl,
    totalVolumes: record.totalVolumes,
    status: record.status,
    createdAt: record.createdAt.toISOString(),
    ownedVolumes: sortedOwned,
    missingVolumes,
    ownedCount: sortedOwned.length,
    displayTotal,
  };
}
