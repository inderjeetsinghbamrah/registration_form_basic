import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  findRegistrationByBoardRoll,
  listRegistrations,
  saveRegistration,
  updateUnlockedRegistration,
} from "@/lib/db";
import {
  INITIAL_FORM_DATA,
  sanitizeExtraQualifications,
  validateRegistration,
} from "@/lib/validation";
import type { RegistrationFormData } from "@/types/registration";

const MAX_BODY_BYTES = 3 * 1024 * 1024; // 3 MB max (includes optional passport photo)
const RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_MAX_REQUESTS = 10;

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  if (entry.count >= RATE_MAX_REQUESTS) {
    return true;
  }
  entry.count += 1;
  return false;
}

function isAdminAuthorized(request: Request): boolean {
  const secret = process.env.ADMIN_API_SECRET;
  if (!secret || secret.length < 16) return false;

  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return false;

  const token = authHeader.slice(7);
  const tokenBuf = Buffer.from(token);
  const secretBuf = Buffer.from(secret);
  if (tokenBuf.length !== secretBuf.length) return false;

  return crypto.timingSafeEqual(tokenBuf, secretBuf);
}

export async function GET(request: Request) {
  if (!isAdminAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const records = await listRegistrations();
    return NextResponse.json({ count: records.length, registrations: records });
  } catch (error) {
    console.error("Failed to fetch registrations:", error);
    return NextResponse.json(
      { error: "Failed to fetch registrations" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { error: "Too many submissions. Please wait a few minutes and try again." },
      { status: 429 }
    );
  }

  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Payload too large. Please upload a smaller photo (max 2 MB)." },
      { status: 413 }
    );
  }

  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: "Payload too large. Please upload a smaller photo (max 2 MB)." },
        { status: 413 }
      );
    }

    const body = JSON.parse(rawText) as Partial<RegistrationFormData>;

    // Whitelist only known form keys so unexpected properties are ignored
    const payload: RegistrationFormData = { ...INITIAL_FORM_DATA };
    for (const key of Object.keys(INITIAL_FORM_DATA) as Array<keyof RegistrationFormData>) {
      if (key === "extraQualifications") continue;
      if (typeof body[key] === "string") {
        (payload as unknown as Record<string, string>)[key] = body[key];
      }
    }
    payload.extraQualifications = sanitizeExtraQualifications(body.extraQualifications);

    const { fieldErrors, extraQualErrors } = validateRegistration(payload);
    if (
      Object.keys(fieldErrors).length > 0 ||
      Object.keys(extraQualErrors).length > 0
    ) {
      return NextResponse.json(
        {
          error: "Validation failed. Please check highlighted fields.",
          errors: fieldErrors,
          extraQualErrors,
        },
        { status: 400 }
      );
    }

    const existing = await findRegistrationByBoardRoll(payload.boardRollNumber);
    if (existing) {
      if (existing.isDisabled) {
        return NextResponse.json(
          {
            error:
              "This registration has been disabled by the administration. Please contact your Class Incharge.",
          },
          { status: 403 }
        );
      }
      if (existing.canEdit) {
        const updated = await updateUnlockedRegistration(existing.referenceNo, payload);
        if (!updated) {
          return NextResponse.json(
            { error: "Unable to update unlocked registration." },
            { status: 409 }
          );
        }
        return NextResponse.json(
          {
            referenceNo: updated.referenceNo,
            submittedAt: updated.submittedAt,
            updated: true,
          },
          { status: 200 }
        );
      }
      return NextResponse.json(
        {
          error:
            "This Board Roll Number is already registered. Please print your submitted PDF or contact your Class Incharge if you need any changes.",
          referenceNo: existing.referenceNo,
        },
        { status: 409 }
      );
    }

    const saved = await saveRegistration(payload);
    return NextResponse.json(
      {
        referenceNo: saved.referenceNo,
        submittedAt: saved.submittedAt,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Failed to save registration:", error);
    return NextResponse.json(
      { error: "Unable to process registration right now." },
      { status: 500 }
    );
  }
}
