import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { AssignedClass } from "@/types/registration";

export const ADMIN_COOKIE_NAME = "gpcb_admin_session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const PREAUTH_TTL_MS = 5 * 60 * 1000; // 5 minutes

export interface AdminSession {
  username: string;
  fullName: string;
  role: "superadmin" | "incharge";
  assignedClasses: AssignedClass[];
  assignedStudents: string[];
}

interface SessionTokenPayload extends AdminSession {
  exp: number;
}

function getSessionSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_API_SECRET || "";
  if (secret.length < 16) {
    throw new Error("ADMIN_SESSION_SECRET must be configured (min 16 chars).");
  }
  return secret;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// --- Password Hashing for Class Incharges (scrypt + random salt) ---
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signPayload(payloadB64: string, purpose: string): string {
  return crypto
    .createHmac("sha256", `${getSessionSecret()}:${purpose}`)
    .update(payloadB64)
    .digest("base64url");
}

function createSignedToken(data: Record<string, unknown>, purpose: string): string {
  const payloadB64 = Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
  const sig = signPayload(payloadB64, purpose);
  return `${payloadB64}.${sig}`;
}

function verifySignedToken<T extends { exp: number }>(
  token: string,
  purpose: string
): T | null {
  if (!token || !token.includes(".")) return null;
  const [payloadB64, sig] = token.split(".");
  if (!payloadB64 || !sig) return null;

  const expectedSig = signPayload(payloadB64, purpose);
  if (!timingSafeEqualStr(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as T;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

// --- RFC 6238 TOTP (Base32 + HMAC-SHA1, 6 digits, 30s step) ---
function base32ToBuffer(base32: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = base32.toUpperCase().replace(/=+$/, "").replace(/\s+/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (let i = 0; i < clean.length; i += 1) {
    const idx = alphabet.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(secretBase32: string, counterOffset = 0): string {
  const key = base32ToBuffer(secretBase32);
  const counter = Math.floor(Date.now() / 1000 / 30) + counterOffset;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));

  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(code % 1_000_000).padStart(6, "0");
}

export function verifyTotpCodeWithSecret(
  inputCode: string,
  secretBase32: string
): boolean {
  if (!secretBase32) return false;
  const clean = inputCode.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;

  for (const offset of [-1, 0, 1]) {
    const expected = generateTotpCode(secretBase32, offset);
    if (timingSafeEqualStr(clean, expected)) {
      return true;
    }
  }
  return false;
}

export function verifyTotpCode(inputCode: string): boolean {
  const secret = process.env.SUPERADMIN_TOTP_SECRET || "";
  return verifyTotpCodeWithSecret(inputCode, secret);
}

export const DEFAULT_INCHARGE_PASSWORD =
  process.env.DEFAULT_INCHARGE_PASSWORD || "Welcome@123";

export function verifySuperadminPassword(username: string, password: string): boolean {
  const expectedUser = (
    process.env.SUPERADMIN_USERNAME || "inderjeetsinghit@gmail.com"
  ).toLowerCase();
  const expectedPass = process.env.SUPERADMIN_PASSWORD;
  if (!expectedPass) return false;

  return (
    timingSafeEqualStr(username.trim().toLowerCase(), expectedUser) &&
    timingSafeEqualStr(password, expectedPass)
  );
}

export function createPreAuthToken(username: string): string {
  return createSignedToken(
    { u: username, exp: Date.now() + PREAUTH_TTL_MS },
    "preauth"
  );
}

export function verifyPreAuthToken(token: string): { u: string; exp: number } | null {
  return verifySignedToken<{ u: string; exp: number }>(token, "preauth");
}

export function createSessionToken(session: AdminSession): string {
  const payload: SessionTokenPayload = {
    ...session,
    exp: Date.now() + SESSION_TTL_MS,
  };
  return createSignedToken(payload as unknown as Record<string, unknown>, "session");
}

export async function getAdminSession(): Promise<AdminSession | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
    if (!token) return null;
    const parsed = verifySignedToken<SessionTokenPayload>(token, "session");
    if (!parsed || !parsed.username || !parsed.role) return null;
    return {
      username: parsed.username,
      fullName: parsed.fullName || parsed.username,
      role: parsed.role,
      assignedClasses: Array.isArray(parsed.assignedClasses)
        ? parsed.assignedClasses
        : [],
      assignedStudents: Array.isArray(parsed.assignedStudents)
        ? parsed.assignedStudents
        : [],
    };
  } catch {
    return null;
  }
}

export function isStudentInAssignedClasses(
  assignedClasses: AssignedClass[],
  student: { courseName: string; currentYear: string; semester?: string }
): boolean {
  return assignedClasses.some(
    (c) =>
      c.courseName === student.courseName &&
      (c.currentYear === "ALL" || c.currentYear === student.currentYear) &&
      (!c.semester || c.semester === "ALL" || c.semester === student.semester)
  );
}

export function canAccessStudent(
  session: AdminSession,
  student: {
    referenceNo: string;
    courseName: string;
    currentYear: string;
    semester?: string;
  }
): boolean {
  if (session.role === "superadmin") return true;
  if (session.assignedStudents?.includes(student.referenceNo)) return true;
  return isStudentInAssignedClasses(session.assignedClasses, student);
}

export function getTotpQrUrl(secretOverride?: string, emailOverride?: string): string {
  const secret = secretOverride || process.env.SUPERADMIN_TOTP_SECRET || "";
  const user =
    emailOverride || process.env.SUPERADMIN_USERNAME || "inderjeetsinghit@gmail.com";
  const issuer = "GPCB-Registration-Admin";
  const otpauth = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(
    user
  )}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;
  return `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
    otpauth
  )}`;
}
