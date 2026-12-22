import { SignJWT, jwtVerify } from "jose";

export const COOKIE_NAME = "pv_session";
const ALG = "HS256";

function secretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("AUTH_SECRET is missing or too short (set it in your env).");
  }
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(username: string): Promise<string> {
  return new SignJWT({ sub: username })
    .setProtectedHeader({ alg: ALG })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secretKey());
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<boolean> {
  if (!token) return false;
  try {
    await jwtVerify(token, secretKey(), { algorithms: [ALG] });
    return true;
  } catch {
    return false;
  }
}

/** Constant-time-ish credential check against env vars. */
export function checkCredentials(username: string, password: string): boolean {
  const u = process.env.AUTH_USERNAME ?? "";
  const p = process.env.AUTH_PASSWORD ?? "";
  if (!u || !p) return false;
  // Length-independent comparison to limit timing leaks.
  const safeEqual = (a: string, b: string) => {
    const enc = new TextEncoder();
    const ab = enc.encode(a);
    const bb = enc.encode(b);
    let diff = ab.length ^ bb.length;
    const len = Math.max(ab.length, bb.length);
    for (let i = 0; i < len; i++) {
      diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
    }
    return diff === 0;
  };
  return safeEqual(username, u) && safeEqual(password, p);
}
