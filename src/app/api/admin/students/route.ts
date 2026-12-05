import { NextResponse } from "next/server";
import { canAccessStudent, getAdminSession } from "@/lib/adminAuth";
import {
  adminUpdateStudent,
  deleteStudentPermanently,
  findRegistrationByReference,
  listRegistrations,
  setStudentDisabled,
  setStudentEditLock,
} from "@/lib/db";
import type { RegistrationFormData } from "@/types/registration";

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const all = await listRegistrations();
    const students = all.filter((s) => canAccessStudent(session, s));
    return NextResponse.json({ students });
  } catch (error) {
    console.error("Admin list students error:", error);
    return NextResponse.json(
      { error: "Failed to load student registrations." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const session = await getAdminSession();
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
  const session = await getAdminSession();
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

    const updated = await adminUpdateStudent(referenceNo, body.updates);
    if (!updated) {
      return NextResponse.json({ error: "Failed to update student." }, { status: 500 });
    }
    return NextResponse.json({ student: updated });
  } catch (error) {
    console.error("Admin edit student error:", error);
    return NextResponse.json(
      { error: "Failed to save student changes." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const session = await getAdminSession();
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
