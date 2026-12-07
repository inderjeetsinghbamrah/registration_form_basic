import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/cache";
import {
  createCorrectionRequest,
  findRegistrationByBoardRoll,
} from "@/lib/db";

const RATE_WINDOW_SECONDS = 15 * 60;
const RATE_MAX_REQUESTS = 10;

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const { allowed } = await checkRateLimit(
    `corr:${ip}`,
    RATE_MAX_REQUESTS,
    RATE_WINDOW_SECONDS
  );
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a few minutes and try again." },
      { status: 429 }
    );
  }

  try {
    const body = (await request.json()) as {
      boardRollNumber?: unknown;
      reason?: unknown;
    };

    const boardRollNumber =
      typeof body.boardRollNumber === "string" ? body.boardRollNumber.trim() : "";
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";

    if (!boardRollNumber) {
      return NextResponse.json(
        { error: "Board Roll Number is required." },
        { status: 400 }
      );
    }
    if (reason.length < 5 || reason.length > 500) {
      return NextResponse.json(
        { error: "Please describe what needs correction (5–500 characters)." },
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
            "This registration is disabled. Please contact your Class Incharge.",
        },
        { status: 403 }
      );
    }
    if (record.canEdit) {
      return NextResponse.json(
        {
          error:
            "Your form is already unlocked! Click Load & Edit Form to update your details.",
        },
        { status: 400 }
      );
    }

    const correctionRequest = await createCorrectionRequest({
      referenceNo: record.referenceNo,
      boardRollNumber: record.boardRollNumber,
      studentName: record.studentName,
      reason,
    });

    return NextResponse.json({ correctionRequest }, { status: 201 });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("pending correction request")) {
      return NextResponse.json({ error: msg }, { status: 409 });
    }
    console.error("Correction request error:", error);
    return NextResponse.json(
      { error: "Unable to submit correction request right now." },
      { status: 500 }
    );
  }
}
