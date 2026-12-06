import { NextResponse } from "next/server";
import {
  DEFAULT_INCHARGE_PASSWORD,
  getAdminSession,
  hashPassword,
  verifyPasswordHash,
} from "@/lib/adminAuth";
import {
  completeInchargePasswordReset,
  completeSuperadminPasswordReset,
  findClassInchargeForLogin,
  findSuperadminForLogin,
} from "@/lib/db";

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      currentPassword?: string;
      newPassword?: string;
    };

    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { error: "Current password and new password are required." },
        { status: 400 }
      );
    }
    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters." },
        { status: 400 }
      );
    }
    if (newPassword === currentPassword) {
      return NextResponse.json(
        { error: "New password must be different from your current password." },
        { status: 400 }
      );
    }

    if (session.role === "superadmin") {
      const sa = await findSuperadminForLogin(session.username);
      if (!sa || !verifyPasswordHash(currentPassword, sa.passwordHash)) {
        return NextResponse.json(
          { error: "Current password is incorrect." },
          { status: 401 }
        );
      }
      await completeSuperadminPasswordReset(sa.email, hashPassword(newPassword));
      return NextResponse.json({ success: true });
    }

    if (newPassword === DEFAULT_INCHARGE_PASSWORD) {
      return NextResponse.json(
        { error: "New password cannot be the default password." },
        { status: 400 }
      );
    }

    const incharge = await findClassInchargeForLogin(session.username);
    if (!incharge || !verifyPasswordHash(currentPassword, incharge.passwordHash)) {
      return NextResponse.json(
        { error: "Current password is incorrect." },
        { status: 401 }
      );
    }
    await completeInchargePasswordReset(incharge.username, hashPassword(newPassword));
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Change password error:", error);
    return NextResponse.json(
      { error: "Failed to update password." },
      { status: 500 }
    );
  }
}
