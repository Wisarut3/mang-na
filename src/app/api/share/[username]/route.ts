import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeSeries } from "@/lib/volumes";

type RouteContext = {
  params: Promise<{ username: string }>;
};

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { username } = await context.params;
    const trimmed = username.trim();

    if (!trimmed) {
      return NextResponse.json(
        { error: "Username is required" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username: trimmed },
      select: { id: true, username: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const records = await prisma.userSeries.findMany({
      where: { userId: user.id },
      include: { ownedVolumes: true },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      username: user.username,
      series: records.map(serializeSeries),
    });
  } catch (error) {
    console.error("GET /api/share/[username] error:", error);
    return NextResponse.json(
      { error: "Failed to load shared collection" },
      { status: 500 }
    );
  }
}
