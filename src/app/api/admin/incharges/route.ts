import { NextResponse } from "next/server";
import {
  DEFAULT_INCHARGE_PASSWORD,
  getAdminSession,
  hashPassword,
} from "@/lib/adminAuth";
import {
  createClassIncharge,
  deleteClassIncharge,
  listClassIncharges,
  updateClassIncharge,
} from "@/lib/db";
import type { AssignedClass } from "@/types/registration";

function sanitizeClasses(raw: unknown): AssignedClass[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is AssignedClass => {
      return (
        typeof c === "object" &&
        c !== null &&
        typeof (c as AssignedClass).courseName === "string" &&
        typeof (c as AssignedClass).currentYear === "string"
      );
    })
    .map((c) => ({
      courseName: c.courseName.trim(),
      currentYear: c.currentYear.trim(),
      semester:
        typeof c.semester === "string" && c.semester.trim()
          ? c.semester.trim()
          : "ALL",
    }));
}

function sanitizeStudentRefs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
        .map((r) => r.trim())
    )
  );
}

export async function GET() {
  const session = await getAdminSession();
  if (!session || session.role !== "superadmin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const incharges = await listClassIncharges();
    return NextResponse.json({ incharges });
  } catch (error) {
    console.error("List incharges error:", error);
    return NextResponse.json(
      { error: "Failed to load class incharges." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session || session.role !== "superadmin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      username?: string;
      fullName?: string;
      assignedClasses?: unknown;
    };

    const username = String(body.username || "").trim().toLowerCase();
    const fullName = String(body.fullName || "").trim();
    const assignedClasses = sanitizeClasses(body.assignedClasses);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username) || username.length > 120) {
      return NextResponse.json(
        { error: "Username must be a valid Email ID." },
        { status: 400 }
      );
    }
    if (fullName.length < 2) {
      return NextResponse.json(
        { error: "Full name is required." },
        { status: 400 }
      );
    }
    if (assignedClasses.length === 0) {
      return NextResponse.json(
        { error: "Assign at least one class (Course + Year)." },
        { status: 400 }
      );
    }

    const created = await createClassIncharge({
      username,
      fullName,
      passwordHash: hashPassword(DEFAULT_INCHARGE_PASSWORD),
      assignedClasses,
    });

    return NextResponse.json(
      { incharge: created, defaultPassword: DEFAULT_INCHARGE_PASSWORD },
      { status: 201 }
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      return NextResponse.json(
        { error: "Username already exists." },
        { status: 409 }
      );
    }
    console.error("Create incharge error:", error);
    return NextResponse.json(
      { error: "Failed to create class incharge." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const session = await getAdminSession();
  if (!session || session.role !== "superadmin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      id?: number;
      assignedClasses?: unknown;
      assignedStudents?: unknown;
      isActive?: boolean;
      resetToDefault?: boolean;
    };

    const id = Number(body.id);
    if (!id) {
      return NextResponse.json({ error: "Invalid incharge ID." }, { status: 400 });
    }

    const result = await updateClassIncharge(id, {
      assignedClasses: body.assignedClasses
        ? sanitizeClasses(body.assignedClasses)
        : undefined,
      assignedStudents: body.assignedStudents
        ? sanitizeStudentRefs(body.assignedStudents)
        : undefined,
      isActive: typeof body.isActive === "boolean" ? body.isActive : undefined,
      passwordHash: body.resetToDefault
        ? hashPassword(DEFAULT_INCHARGE_PASSWORD)
        : undefined,
      mustResetPassword: body.resetToDefault ? true : undefined,
    });

    if (!result.ok) {
      return NextResponse.json({ error: "Incharge not found." }, { status: 404 });
    }
    return NextResponse.json({
      success: true,
      assignedStudents: result.assignedStudents,
      removedCount: result.removedCount || 0,
    });
  } catch (error) {
    console.error("Update incharge error:", error);
    return NextResponse.json(
      { error: "Failed to update class incharge." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const session = await getAdminSession();
  if (!session || session.role !== "superadmin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as { id?: number };
    const id = Number(body.id);
    if (!id) {
      return NextResponse.json({ error: "Invalid incharge ID." }, { status: 400 });
    }
    const ok = await deleteClassIncharge(id);
    if (!ok) {
      return NextResponse.json({ error: "Incharge not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete incharge error:", error);
    return NextResponse.json(
      { error: "Failed to delete class incharge." },
      { status: 500 }
    );
  }
}
