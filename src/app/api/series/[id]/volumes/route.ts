import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeVolumeNumber, serializeSeries } from "@/lib/volumes";
import type { ToggleVolumeRequest } from "@/lib/types";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const seriesRecord = await prisma.userSeries.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });

    if (!seriesRecord) {
      return NextResponse.json({ error: "Series not found" }, { status: 404 });
    }

    const body = (await request.json().catch(() => null)) as Partial<ToggleVolumeRequest> | null;
    const notes = typeof body?.notes === "string" ? body.notes.trim() || null : undefined;

    if (Array.isArray(body?.volumeNumbers)) {
      if (body.volumeNumbers.length === 0 || body.volumeNumbers.length > 500) {
        return NextResponse.json(
          { error: "volumeNumbers must be a non-empty array with at most 500 items" },
          { status: 400 }
        );
      }

      const mode = body.mode ?? "add";
      if (mode !== "add" && mode !== "remove") {
        return NextResponse.json(
          { error: "Batch volumeNumbers only supports mode \"add\" or \"remove\"" },
          { status: 400 }
        );
      }

      const normalizedList = Array.from(
        new Set(
          body.volumeNumbers
            .filter((v): v is string => typeof v === "string")
            .map((v) => normalizeVolumeNumber(v))
            .filter((v) => v.length > 0 && v.length <= 32)
        )
      );

      if (normalizedList.length === 0) {
        return NextResponse.json(
          { error: "volumeNumbers contained no valid volume strings" },
          { status: 400 }
        );
      }

      let action: "added" | "removed";
      if (mode === "remove") {
        await prisma.userOwnedVolume.deleteMany({
          where: {
            userSeriesId: seriesRecord.id,
            volumeNumber: { in: normalizedList },
          },
        });
        action = "removed";
      } else {
        const existing = await prisma.userOwnedVolume.findMany({
          where: {
            userSeriesId: seriesRecord.id,
            volumeNumber: { in: normalizedList },
          },
          select: { volumeNumber: true },
        });
        const existingSet = new Set(existing.map((e) => e.volumeNumber));
        const toInsert = normalizedList.filter((v) => !existingSet.has(v));

        if (toInsert.length > 0) {
          await prisma.userOwnedVolume.createMany({
            data: toInsert.map((volumeNumber) => ({
              userSeriesId: seriesRecord.id,
              volumeNumber,
              notes: notes ?? null,
            })),
          });
        }
        action = "added";
      }

      const updated = await prisma.userSeries.findUniqueOrThrow({
        where: { id: seriesRecord.id },
        include: { ownedVolumes: true },
      });

      return NextResponse.json({
        series: serializeSeries(updated),
        action,
        volumeNumbers: normalizedList,
      });
    }

    const volumeNumber =
      typeof body?.volumeNumber === "string"
        ? normalizeVolumeNumber(body.volumeNumber)
        : "";

    if (!volumeNumber || volumeNumber.length > 32) {
      return NextResponse.json(
        { error: "volumeNumber must be a non-empty string (max 32 chars)" },
        { status: 400 }
      );
    }

    const mode = body?.mode ?? "toggle";

    const existingVolume = await prisma.userOwnedVolume.findUnique({
      where: {
        userSeriesId_volumeNumber: {
          userSeriesId: seriesRecord.id,
          volumeNumber,
        },
      },
    });

    let action: "added" | "removed";

    if (mode === "remove" || (mode === "toggle" && existingVolume)) {
      if (existingVolume) {
        await prisma.userOwnedVolume.delete({
          where: { id: existingVolume.id },
        });
      }
      action = "removed";
    } else {
      await prisma.userOwnedVolume.upsert({
        where: {
          userSeriesId_volumeNumber: {
            userSeriesId: seriesRecord.id,
            volumeNumber,
          },
        },
        update: notes !== undefined ? { notes } : {},
        create: {
          userSeriesId: seriesRecord.id,
          volumeNumber,
          notes: notes ?? null,
        },
      });
      action = "added";
    }

    const updated = await prisma.userSeries.findUniqueOrThrow({
      where: { id: seriesRecord.id },
      include: { ownedVolumes: true },
    });

    return NextResponse.json({
      series: serializeSeries(updated),
      action,
      volumeNumber,
    });
  } catch (error) {
    console.error("POST /api/series/[id]/volumes error:", error);
    return NextResponse.json(
      { error: "Failed to update volume" },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const seriesRecord = await prisma.userSeries.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });

    if (!seriesRecord) {
      return NextResponse.json({ error: "Series not found" }, { status: 404 });
    }

    await prisma.userOwnedVolume.deleteMany({
      where: { userSeriesId: seriesRecord.id },
    });

    const updated = await prisma.userSeries.findUniqueOrThrow({
      where: { id: seriesRecord.id },
      include: { ownedVolumes: true },
    });

    return NextResponse.json({
      series: serializeSeries(updated),
    });
  } catch (error) {
    console.error("DELETE /api/series/[id]/volumes error:", error);
    return NextResponse.json(
      { error: "Failed to clear volumes" },
      { status: 500 }
    );
  }
}
