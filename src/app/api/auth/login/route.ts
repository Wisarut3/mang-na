import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  attachSessionCookie,
  hashPassword,
  toUserDTO,
  verifyPassword,
} from "@/lib/auth";
import type { AuthLoginRequest } from "@/lib/types";

const USERNAME_REGEX = /^[a-zA-Z0-9_-]{2,32}$/;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as Partial<AuthLoginRequest>;
    const isDemo = body.demo === true;
    const rawUsername = isDemo ? "demo" : (body.username ?? "").trim();

    if (!rawUsername) {
      return NextResponse.json(
        { error: "Username is required" },
        { status: 400 }
      );
    }

    if (!USERNAME_REGEX.test(rawUsername)) {
      return NextResponse.json(
        {
          error:
            "Username must be 2-32 characters and contain only letters, numbers, underscores, or hyphens",
        },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({
      where: { username: rawUsername },
    });

    let user = existing;

    if (!user) {
      const passwordHash =
        !isDemo && body.password && body.password.length > 0
          ? hashPassword(body.password)
          : null;

      user = await prisma.user.create({
        data: {
          username: rawUsername,
          passwordHash,
        },
      });
    } else if (!isDemo && user.passwordHash) {
      if (!body.password || !verifyPassword(body.password, user.passwordHash)) {
        return NextResponse.json(
          { error: "Invalid username or password" },
          { status: 401 }
        );
      }
    }

    const response = NextResponse.json({ user: toUserDTO(user) });
    attachSessionCookie(response, user);
    return response;
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json(
      { error: "Failed to log in" },
      { status: 500 }
    );
  }
}
