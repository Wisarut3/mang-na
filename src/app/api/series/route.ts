import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeSeries } from "@/lib/volumes";
import type { CreateSeriesRequest } from "@/lib/types";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const records = await prisma.userSeries.findMany({
      where: { userId: user.id },
      include: { ownedVolumes: true },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      series: records.map(serializeSeries),
    });
  } catch (error) {
    console.error("GET /api/series error:", error);
    return NextResponse.json(
      { error: "Failed to fetch series" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json().catch(() => null)) as Partial<CreateSeriesRequest> | null;
    if (
      !body ||
      typeof body.anilistId !== "number" ||
      !Number.isInteger(body.anilistId) ||
      typeof body.title !== "string" ||
      !body.title.trim()
    ) {
      return NextResponse.json(
        { error: "anilistId (integer) and title (string) are required" },
        { status: 400 }
      );
    }

    const totalVolumes =
      typeof body.totalVolumes === "number" && body.totalVolumes > 0
        ? Math.floor(body.totalVolumes)
        : null;

    const record = await prisma.userSeries.upsert({
      where: {
        userId_anilistId: {
          userId: user.id,
          anilistId: body.anilistId,
        },
      },
      update: {
        title: body.title.trim(),
        coverUrl: body.coverUrl ?? null,
        totalVolumes,
        status: body.status?.trim() || "RELEASING",
      },
      create: {
        userId: user.id,
        anilistId: body.anilistId,
        title: body.title.trim(),
        coverUrl: body.coverUrl ?? null,
        totalVolumes,
        status: body.status?.trim() || "RELEASING",
      },
      include: { ownedVolumes: true },
    });

    return NextResponse.json(
      { series: serializeSeries(record) },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/series error:", error);
    return NextResponse.json(
      { error: "Failed to bookmark series" },
      { status: 500 }
    );
  }
}
