import { NextResponse } from "next/server";
import {
  findRegistrationByBoardRoll,
  getLatestCorrectionRequest,
} from "@/lib/db";

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_LOOKUPS = 20;
const lookupRateMap = new Map<string, { count: number; resetAt: number }>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = lookupRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    lookupRateMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  if (entry.count >= RATE_MAX_LOOKUPS) return true;
  entry.count += 1;
  return false;
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { error: "Too many lookup attempts. Please wait a few minutes and try again." },
      { status: 429 }
    );
  }

  try {
    const body = (await request.json()) as { boardRollNumber?: unknown };
    const boardRollNumber =
      typeof body.boardRollNumber === "string" ? body.boardRollNumber.trim() : "";

    if (!boardRollNumber || boardRollNumber.length > 64) {
      return NextResponse.json(
        { error: "Please enter a valid Board Roll Number." },
        { status: 400 }
      );
    }

    const record = await findRegistrationByBoardRoll(boardRollNumber);
    if (!record) {
      return NextResponse.json(
        { error: "No submitted registration found for this Board Roll Number." },
        { status: 404 }
      );
    }

    if (record.isDisabled) {
      return NextResponse.json(
        {
          error:
            "This registration has been disabled by the administration. Please contact your Class Incharge.",
        },
        { status: 403 }
      );
    }

    const correctionRequest = await getLatestCorrectionRequest(record.referenceNo);
    return NextResponse.json({ record, correctionRequest }, { status: 200 });
  } catch (error) {
    console.error("Lookup failed:", error);
    return NextResponse.json(
      { error: "Unable to look up registration right now." },
      { status: 500 }
    );
  }
}
