import { NextResponse } from "next/server";
import { getAdminSession, hashPassword } from "@/lib/adminAuth";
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
    }));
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
      password?: string;
      assignedClasses?: unknown;
    };

    const username = String(body.username || "").trim().toLowerCase();
    const fullName = String(body.fullName || "").trim();
    const password = String(body.password || "");
    const assignedClasses = sanitizeClasses(body.assignedClasses);

    if (!/^[a-z0-9_.-]{3,40}$/.test(username)) {
      return NextResponse.json(
        { error: "Username must be 3–40 lowercase letters, numbers, or _ . -" },
        { status: 400 }
      );
    }
    if (fullName.length < 2) {
      return NextResponse.json(
        { error: "Full name is required." },
        { status: 400 }
      );
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters." },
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
      passwordHash: hashPassword(password),
      assignedClasses,
    });

    return NextResponse.json({ incharge: created }, { status: 201 });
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
      isActive?: boolean;
      newPassword?: string;
    };

    const id = Number(body.id);
    if (!id) {
      return NextResponse.json({ error: "Invalid incharge ID." }, { status: 400 });
    }

    const ok = await updateClassIncharge(id, {
      assignedClasses: body.assignedClasses
        ? sanitizeClasses(body.assignedClasses)
        : undefined,
      isActive: typeof body.isActive === "boolean" ? body.isActive : undefined,
      passwordHash:
        body.newPassword && body.newPassword.length >= 8
          ? hashPassword(body.newPassword)
          : undefined,
    });

    if (!ok) {
      return NextResponse.json({ error: "Incharge not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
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
