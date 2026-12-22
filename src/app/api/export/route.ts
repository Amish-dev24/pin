import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { generateAllPins, TOTAL_PINS } from "@/lib/pins";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const dbRows = await prisma.pin.findMany({
    select: { pin: true, checked: true, notes: true },
  });
  const map = new Map(dbRows.map((r) => [r.pin, r]));
  const checkedCount = dbRows.filter((r) => r.checked).length;

  const all = generateAllPins();

  const aoa: (string | number)[][] = [];
  aoa.push(["Total PINs", TOTAL_PINS, "", "", "Next Check"]);
  aoa.push(["Checked", checkedCount]);
  aoa.push(["Remaining", TOTAL_PINS - checkedCount]);
  aoa.push([]);
  aoa.push(["#", "PIN", "Checked", "Notes"]);

  all.forEach((pin, i) => {
    const row = map.get(pin);
    aoa.push([i + 1, pin, row?.checked ? "\u2713" : "", row?.notes ?? ""]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [{ wch: 8 }, { wch: 8 }, { wch: 9 }, { wch: 40 }];
  // Keep PIN column as text so leading zeros survive.
  for (let r = 5; r < aoa.length; r++) {
    const addr = XLSX.utils.encode_cell({ r, c: 1 });
    if (ws[addr]) ws[addr].t = "s";
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "PIN Checklist");

  const buf: Buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const body = new Uint8Array(buf);
  const stamp = new Date().toISOString().slice(0, 10);

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="PIN_Checklist_${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
