// PIN generation and classification helpers (shared by server and client).

export const TOTAL_PINS = 10000;

/** Returns every 4-digit PIN "0000".."9999" in order. */
export function generateAllPins(): string[] {
  const out = new Array<string>(TOTAL_PINS);
  for (let i = 0; i < TOTAL_PINS; i++) {
    out[i] = i.toString().padStart(4, "0");
  }
  return out;
}

/** Validate & normalise a user-supplied PIN to a 4-digit string, or null. */
export function normalizePin(raw: string): string | null {
  const t = (raw ?? "").trim();
  if (!/^[0-9]{1,4}$/.test(t)) return null;
  return t.padStart(4, "0");
}

// Top common / weak PINs from published breach analyses.
export const COMMON_PINS = new Set([
  "1234", "1111", "0000", "1212", "7777", "1004", "2000", "4444",
  "2222", "6969", "9999", "3333", "5555", "6666", "1122", "1313",
  "8888", "4321", "2001", "1010", "1004", "2580", "1230",
]);

// PINs that are physically easiest to type on a phone keypad
// (straight lines / columns / diagonals / single key).
export const KEYPAD_EASY = new Set([
  // single key x4
  "0000", "1111", "2222", "3333", "4444", "5555", "6666", "7777", "8888", "9999",
  // vertical column slides
  "1470", "2580", "3690", "0741", "0852", "0963",
  // diagonals
  "1590", "3570", "0951", "0753",
  // top / middle / bottom rows
  "1230", "4560", "7890", "0321", "0654", "0987",
]);

export type PinTag = "repeated" | "sequential" | "common" | "keypad";

export function tagsFor(pin: string): PinTag[] {
  const tags: PinTag[] = [];
  if (/^(\d)\1{3}$/.test(pin)) tags.push("repeated");
  if (isSequential(pin)) tags.push("sequential");
  if (COMMON_PINS.has(pin)) tags.push("common");
  if (KEYPAD_EASY.has(pin)) tags.push("keypad");
  return tags;
}

function isSequential(pin: string): boolean {
  const asc = "0123456789";
  const desc = "9876543210";
  return asc.includes(pin) || desc.includes(pin);
}

export type StatusFilter = "all" | "checked" | "unchecked";
export type CategoryFilter = "any" | "common" | "keypad" | "repeated" | "sequential";

export function matchesCategory(pin: string, cat: CategoryFilter): boolean {
  if (cat === "any") return true;
  const t = tagsFor(pin);
  return t.includes(cat as PinTag);
}
