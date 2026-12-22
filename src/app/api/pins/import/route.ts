import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizePin } from "@/lib/pins";

export const runtime = "nodejs";
export const maxDuration = 60;

type IncomingRow = { pin?: string; checked?: boolean; notes?: string };

export async function POST(req: NextRequest) {
  let body: { rows?: IncomingRow[]; mode?: "merge" | "replace" };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const rows = Array.isArray(body.rows) ? body.rows : [];
  if (rows.length === 0) {
    return NextResponse.json(
      { error: "No rows to import." },
      { status: 400 }
    );
  }
  const mode = body.mode === "replace" ? "replace" : "merge";

  // Normalise & de-duplicate.
  const map = new Map<string, { checked: boolean; notes: string }>();
  for (const r of rows) {
    const pin = normalizePin(String(r.pin ?? ""));
    if (!pin) continue;
    map.set(pin, {
      checked: Boolean(r.checked),
      notes: typeof r.notes === "string" ? r.notes.slice(0, 500) : "",
    });
  }

  if (map.size === 0) {
    return NextResponse.json(
      { error: "No valid PINs found in file." },
      { status: 400 }
    );
  }

  const now = new Date();

  if (mode === "replace") {
    await prisma.pin.deleteMany({});
  }

  // Only persist meaningful rows (checked or with notes) to keep the table lean.
  const ops = [];
  for (const [pin, v] of map) {
    if (!v.checked && !v.notes) {
      if (mode === "merge") {
        // In merge mode an explicit "unchecked, no notes" clears any prior row.
        ops.push(prisma.pin.deleteMany({ where: { pin } }));
      }
      continue;
    }
    ops.push(
      prisma.pin.upsert({
        where: { pin },
        update: { checked: v.checked, notes: v.notes, checkedAt: v.checked ? now : null },
        create: { pin, checked: v.checked, notes: v.notes, checkedAt: v.checked ? now : null },
      })
    );
  }

  // Run in batches to stay within serverless limits.
  const BATCH = 100;
  let done = 0;
  for (let i = 0; i < ops.length; i += BATCH) {
    await prisma.$transaction(ops.slice(i, i + BATCH));
    done += Math.min(BATCH, ops.length - i);
  }

  const checked = await prisma.pin.count({ where: { checked: true } });
  return NextResponse.json({
    ok: true,
    imported: map.size,
    persisted: done,
    checked,
  });
}
