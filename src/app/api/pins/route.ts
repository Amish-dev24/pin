import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  generateAllPins,
  matchesCategory,
  tagsFor,
  TOTAL_PINS,
  type StatusFilter,
  type CategoryFilter,
} from "@/lib/pins";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Row = {
  pin: string;
  checked: boolean;
  notes: string;
};

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const query = (sp.get("query") ?? "").trim();
  const status = (sp.get("status") ?? "all") as StatusFilter;
  const category = (sp.get("category") ?? "any") as CategoryFilter;
  const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(
    500,
    Math.max(10, parseInt(sp.get("pageSize") ?? "100", 10) || 100)
  );

  // Pull all interacted PINs (small set) and build lookup maps.
  const dbRows = await prisma.pin.findMany({
    select: { pin: true, checked: true, notes: true },
  });
  const checkedMap = new Map<string, Row>();
  let checkedCount = 0;
  for (const r of dbRows) {
    checkedMap.set(r.pin, r);
    if (r.checked) checkedCount++;
  }

  const all = generateAllPins();

  // Filter.
  const filtered: Row[] = [];
  for (const pin of all) {
    if (query && !pin.includes(query)) continue;
    if (!matchesCategory(pin, category)) continue;

    const existing = checkedMap.get(pin);
    const isChecked = existing?.checked ?? false;
    if (status === "checked" && !isChecked) continue;
    if (status === "unchecked" && isChecked) continue;

    filtered.push({
      pin,
      checked: isChecked,
      notes: existing?.notes ?? "",
    });
  }

  const totalMatches = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalMatches / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const slice = filtered.slice(start, start + pageSize).map((r) => ({
    ...r,
    tags: tagsFor(r.pin),
  }));

  return NextResponse.json({
    items: slice,
    page: safePage,
    pageSize,
    totalPages,
    totalMatches,
    stats: {
      total: TOTAL_PINS,
      checked: checkedCount,
      remaining: TOTAL_PINS - checkedCount,
    },
  });
}
