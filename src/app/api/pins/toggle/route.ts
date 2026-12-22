import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizePin } from "@/lib/pins";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let body: { pin?: string; checked?: boolean; notes?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const pin = normalizePin(body.pin ?? "");
  if (!pin) {
    return NextResponse.json(
      { error: "PIN must be 1-4 digits." },
      { status: 400 }
    );
  }

  const checked = typeof body.checked === "boolean" ? body.checked : undefined;
  const notes = typeof body.notes === "string" ? body.notes.slice(0, 500) : undefined;

  if (checked === undefined && notes === undefined) {
    return NextResponse.json(
      { error: "Nothing to update." },
      { status: 400 }
    );
  }

  const now = new Date();
  const saved = await prisma.pin.upsert({
    where: { pin },
    update: {
      ...(checked !== undefined
        ? { checked, checkedAt: checked ? now : null }
        : {}),
      ...(notes !== undefined ? { notes } : {}),
    },
    create: {
      pin,
      checked: checked ?? false,
      checkedAt: checked ? now : null,
      notes: notes ?? "",
    },
    select: { pin: true, checked: true, notes: true },
  });

  return NextResponse.json({ ok: true, pin: saved });
}
