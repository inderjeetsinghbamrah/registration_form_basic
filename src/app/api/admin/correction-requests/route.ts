import { NextResponse } from "next/server";
import { canAccessStudent, getAdminSession, type AdminSession } from "@/lib/adminAuth";
import {
  findClassInchargeForLogin,
  findRegistrationByReference,
  listPendingCorrectionRequests,
  markCorrectionRequestsRead,
  resolveCorrectionRequest,
} from "@/lib/db";

async function resolveEffectiveSession(): Promise<AdminSession | null> {
  const session = await getAdminSession();
  if (!session) return null;
  if (session.role === "superadmin") return session;

  const fresh = await findClassInchargeForLogin(session.username);
  if (!fresh || !fresh.isActive) return null;
  return {
    username: fresh.username,
    fullName: fresh.fullName,
    role: "incharge",
    assignedClasses: fresh.assignedClasses,
    assignedStudents: fresh.assignedStudents,
  };
}

export async function POST(request: Request) {
  const session = await resolveEffectiveSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { requestIds?: unknown };
    const requestIds = Array.isArray(body.requestIds)
      ? body.requestIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
      : [];

    await markCorrectionRequestsRead(requestIds, session.username);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Mark notifications read error:", error);
    return NextResponse.json(
      { error: "Failed to mark notifications read." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const session = await resolveEffectiveSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      requestId?: number;
      action?: "approve" | "reject";
      adminRemark?: string;
    };

    const requestId = Number(body.requestId);
    const action = body.action;
    const adminRemark = String(body.adminRemark || "").trim();

    if (!requestId || (action !== "approve" && action !== "reject")) {
      return NextResponse.json(
        { error: "Invalid requestId or action." },
        { status: 400 }
      );
    }

    const pending = await listPendingCorrectionRequests();
    const targetReq = pending.find((r) => r.id === requestId);
    if (!targetReq) {
      return NextResponse.json(
        { error: "Pending correction request not found." },
        { status: 404 }
      );
    }

    const student = await findRegistrationByReference(targetReq.referenceNo);
    if (!student || !canAccessStudent(session, student)) {
      return NextResponse.json(
        { error: "Forbidden: student is outside your assigned classes." },
        { status: 403 }
      );
    }

    const resolved = await resolveCorrectionRequest({
      requestId,
      action,
      adminRemark,
      resolvedBy: `${session.fullName} (${session.username})`,
    });

    if (!resolved) {
      return NextResponse.json(
        { error: "Request was already resolved." },
        { status: 409 }
      );
    }

    return NextResponse.json({ correctionRequest: resolved });
  } catch (error) {
    console.error("Resolve correction request error:", error);
    return NextResponse.json(
      { error: "Failed to resolve correction request." },
      { status: 500 }
    );
  }
}
