import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/cache";
import {
  findRegistrationByBoardRoll,
  getLatestCorrectionRequest,
} from "@/lib/db";

const RATE_WINDOW_SECONDS = 15 * 60;
const RATE_MAX_LOOKUPS = 20;

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const { allowed } = await checkRateLimit(
    `lookup:${ip}`,
    RATE_MAX_LOOKUPS,
    RATE_WINDOW_SECONDS
  );
  if (!allowed) {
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
