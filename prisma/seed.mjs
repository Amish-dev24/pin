// Seeds the PINs that were already checked in the original PIN_Checklist.xlsx.
// Safe to run multiple times (idempotent upsert).
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Extracted from PIN_Checklist.xlsx (7 checked PINs, no notes).
const CHECKED = ["0000", "0001", "1457", "1647", "2040", "2406", "2580"];

async function main() {
  const now = new Date();
  for (const pin of CHECKED) {
    await prisma.pin.upsert({
      where: { pin },
      update: { checked: true, checkedAt: now },
      create: { pin, checked: true, checkedAt: now },
    });
  }
  const count = await prisma.pin.count({ where: { checked: true } });
  console.log(`Seed complete. ${count} checked PIN(s) in the database.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
