import { NextRequest, NextResponse } from "next/server";
import { checkCredentials, createSessionToken, COOKIE_NAME } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

function clientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

export async function POST(req: NextRequest) {
  let body: { username?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const ip = clientIp(req);
  const now = new Date();

  // Check existing lockout (best-effort; if the DB is unreachable we still allow login).
  let rec: { fails: number; lockedUntil: Date | null } | null = null;
  try {
    rec = await prisma.loginAttempt.findUnique({
      where: { ip },
      select: { fails: true, lockedUntil: true },
    });
  } catch {
    rec = null;
  }

  if (rec?.lockedUntil && rec.lockedUntil > now) {
    const mins = Math.max(1, Math.ceil((+rec.lockedUntil - +now) / 60000));
    return NextResponse.json(
      {
        error: `Too many attempts. Try again in ${mins} minute(s).`,
        lockedUntil: rec.lockedUntil.toISOString(),
      },
      { status: 429 }
    );
  }

  const username = (body.username ?? "").trim();
  const password = body.password ?? "";
  const ok = checkCredentials(username, password);

  if (!ok) {
    const fails = (rec?.fails ?? 0) + 1;
    const locked = fails >= MAX_FAILS;
    const lockedUntil = locked
      ? new Date(+now + LOCK_MINUTES * 60000)
      : null;
    try {
      await prisma.loginAttempt.upsert({
        where: { ip },
        update: { fails: locked ? 0 : fails, lockedUntil },
        create: { ip, fails: locked ? 0 : fails, lockedUntil },
      });
    } catch {
      /* ignore throttle persistence failures */
    }
    if (locked) {
      return NextResponse.json(
        {
          error: `Too many attempts. Locked for ${LOCK_MINUTES} minutes.`,
          lockedUntil: (lockedUntil ?? new Date(+now + LOCK_MINUTES * 60000)).toISOString(),
        },
        { status: 429 }
      );
    }
    const left = MAX_FAILS - fails;
    return NextResponse.json(
      {
        error: `Incorrect username or password.${
          left <= 2 ? ` ${left} attempt(s) left.` : ""
        }`,
      },
      { status: 401 }
    );
  }

  // Success — clear any throttle record.
  try {
    await prisma.loginAttempt.deleteMany({ where: { ip } });
  } catch {
    /* ignore */
  }

  const token = await createSessionToken(username);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
