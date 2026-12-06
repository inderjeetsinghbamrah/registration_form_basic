import { NextResponse } from "next/server";
import { canAccessStudent, getAdminSession, type AdminSession } from "@/lib/adminAuth";
import {
  adminUpdateStudent,
  deleteStudentPermanently,
  findClassInchargeForLogin,
  findRegistrationByReference,
  listPendingCorrectionRequests,
  listRegistrations,
  setStudentDisabled,
  setStudentEditLock,
} from "@/lib/db";
import {
  INITIAL_FORM_DATA,
  sanitizeExtraQualifications,
  validateRegistration,
} from "@/lib/validation";
import type { RegistrationFormData } from "@/types/registration";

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

export async function GET() {
  const session = await resolveEffectiveSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [all, allPending] = await Promise.all([
      listRegistrations(),
      listPendingCorrectionRequests(),
    ]);
    const students = all.filter((s) => canAccessStudent(session, s));
    const allowedRefs = new Set(students.map((s) => s.referenceNo));
    const pendingRequests = allPending.filter((r) => allowedRefs.has(r.referenceNo));
    return NextResponse.json({ students, pendingRequests });
  } catch (error) {
    console.error("Admin list students error:", error);
    return NextResponse.json(
      { error: "Failed to load student registrations." },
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
      referenceNo?: string;
      action?: "unlock" | "lock" | "disable" | "enable";
    };

    const referenceNo = String(body.referenceNo || "").trim();
    if (!referenceNo) {
      return NextResponse.json({ error: "Missing referenceNo." }, { status: 400 });
    }

    const target = await findRegistrationByReference(referenceNo);
    if (!target) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    if (!canAccessStudent(session, target)) {
      return NextResponse.json(
        { error: "Forbidden: student is outside your assigned classes." },
        { status: 403 }
      );
    }

    let ok = false;
    switch (body.action) {
      case "unlock":
        ok = await setStudentEditLock(referenceNo, true);
        break;
      case "lock":
        ok = await setStudentEditLock(referenceNo, false);
        break;
      case "disable":
        ok = await setStudentDisabled(referenceNo, true);
        break;
      case "enable":
        ok = await setStudentDisabled(referenceNo, false);
        break;
      default:
        return NextResponse.json({ error: "Invalid action." }, { status: 400 });
    }

    if (!ok) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin update student error:", error);
    return NextResponse.json(
      { error: "Failed to update student status." },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  const session = await resolveEffectiveSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      referenceNo?: string;
      updates?: Partial<RegistrationFormData>;
    };
    const referenceNo = String(body.referenceNo || "").trim();
    if (!referenceNo || !body.updates) {
      return NextResponse.json({ error: "Missing referenceNo or updates." }, { status: 400 });
    }

    const target = await findRegistrationByReference(referenceNo);
    if (!target) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    if (!canAccessStudent(session, target)) {
      return NextResponse.json(
        { error: "Forbidden: student is outside your assigned classes." },
        { status: 403 }
      );
    }

    const payload: RegistrationFormData = { ...target };
    for (const key of Object.keys(INITIAL_FORM_DATA) as Array<keyof RegistrationFormData>) {
      if (key === "extraQualifications") continue;
      if (typeof body.updates[key] === "string") {
        (payload as unknown as Record<string, string>)[key] = body.updates[key];
      }
    }
    if (Array.isArray(body.updates.extraQualifications)) {
      payload.extraQualifications = sanitizeExtraQualifications(
        body.updates.extraQualifications
      );
    }

    const { fieldErrors, extraQualErrors } = validateRegistration(payload);
    if (
      Object.keys(fieldErrors).length > 0 ||
      Object.keys(extraQualErrors).length > 0
    ) {
      return NextResponse.json(
        {
          error: "Validation failed. Please fix highlighted fields.",
          errors: fieldErrors,
          extraQualErrors,
        },
        { status: 400 }
      );
    }

    const updated = await adminUpdateStudent(referenceNo, payload);
    if (!updated) {
      return NextResponse.json({ error: "Failed to update student." }, { status: 500 });
    }
    return NextResponse.json({ student: updated });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("Board Roll Number")) {
      return NextResponse.json({ error: msg }, { status: 409 });
    }
    console.error("Admin edit student error:", error);
    return NextResponse.json(
      { error: "Failed to save student changes." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const session = await resolveEffectiveSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { referenceNo?: string };
    const referenceNo = String(body.referenceNo || "").trim();
    if (!referenceNo) {
      return NextResponse.json({ error: "Missing referenceNo." }, { status: 400 });
    }

    const target = await findRegistrationByReference(referenceNo);
    if (!target) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    if (!canAccessStudent(session, target)) {
      return NextResponse.json(
        { error: "Forbidden: student is outside your assigned classes." },
        { status: 403 }
      );
    }

    const deleted = await deleteStudentPermanently(referenceNo);
    if (!deleted) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin delete student error:", error);
    return NextResponse.json(
      { error: "Failed to permanently delete student." },
      { status: 500 }
    );
  }
}
