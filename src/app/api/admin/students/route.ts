import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/adminAuth";
import {
  deleteStudentPermanently,
  listRegistrations,
  setStudentDisabled,
  setStudentEditLock,
} from "@/lib/db";

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const students = await listRegistrations();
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
