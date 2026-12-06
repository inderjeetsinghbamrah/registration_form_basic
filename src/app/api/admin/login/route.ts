import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  DEFAULT_INCHARGE_PASSWORD,
  createPreAuthToken,
  createSessionToken,
  getAdminSession,
  getTotpQrUrl,
  hashPassword,
  verifyPasswordHash,
  verifyPreAuthToken,
  verifyTotpCodeWithSecret,
} from "@/lib/adminAuth";
import {
  completeInchargePasswordReset,
  completeSuperadminPasswordReset,
  findClassInchargeForLogin,
  findSuperadminForLogin,
} from "@/lib/db";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

function isLoginRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return false;
  }
  if (entry.count >= LOGIN_MAX_ATTEMPTS) return true;
  entry.count += 1;
  return false;
}

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }
  let totpQrUrl: string | undefined;
  if (session.role === "superadmin") {
    const sa = await findSuperadminForLogin(session.username);
    totpQrUrl = sa ? getTotpQrUrl(sa.totpSecret, sa.email) : getTotpQrUrl();
  }
  return NextResponse.json({
    authenticated: true,
    session,
    totpQrUrl,
  });
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (isLoginRateLimited(ip)) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait 15 minutes and try again." },
      { status: 429 }
    );
  }

  try {
    const body = (await request.json()) as {
      step?: string;
      username?: string;
      password?: string;
      preAuthToken?: string;
      code?: string;
      newPassword?: string;
    };

    if (body.step === "password") {
      const username = String(body.username || "");
      const password = String(body.password || "");

      // 1. Check Superadmin in database (requires Tier 2 TOTP)
      const superadmin = await findSuperadminForLogin(username);
      if (superadmin && verifyPasswordHash(password, superadmin.passwordHash)) {
        if (!superadmin.isActive) {
          return NextResponse.json(
            { error: "This Superadmin account is disabled." },
            { status: 403 }
          );
        }
        const preAuthToken = createPreAuthToken(superadmin.email);
        return NextResponse.json({ step: "totp_required", preAuthToken });
      }

      // 2. Check Class Incharge user
      const incharge = await findClassInchargeForLogin(username);
      if (incharge && verifyPasswordHash(password, incharge.passwordHash)) {
        if (!incharge.isActive) {
          return NextResponse.json(
            { error: "This Class Incharge account has been disabled by Superadmin." },
            { status: 403 }
          );
        }

        if (incharge.mustResetPassword) {
          const preAuthToken = createPreAuthToken(incharge.username);
          return NextResponse.json({
            step: "password_reset_required",
            preAuthToken,
          });
        }

        const session = {
          username: incharge.username,
          fullName: incharge.fullName,
          role: "incharge" as const,
          assignedClasses: incharge.assignedClasses,
          assignedStudents: incharge.assignedStudents,
        };
        const sessionToken = createSessionToken(session);
        const response = NextResponse.json({
          authenticated: true,
          session,
        });
        response.cookies.set(ADMIN_COOKIE_NAME, sessionToken, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 8 * 60 * 60,
        });
        return response;
      }

      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401 }
      );
    }

    if (body.step === "totp") {
      const preAuth = verifyPreAuthToken(String(body.preAuthToken || ""));
      if (!preAuth) {
        return NextResponse.json(
          { error: "Session expired. Please re-enter your password." },
          { status: 401 }
        );
      }
      const superadmin = await findSuperadminForLogin(preAuth.u);
      if (!superadmin || !verifyTotpCodeWithSecret(String(body.code || ""), superadmin.totpSecret)) {
        return NextResponse.json(
          { error: "Invalid 6-digit authenticator code." },
          { status: 401 }
        );
      }

      if (superadmin.mustResetPassword) {
        const resetToken = createPreAuthToken(`sa:${superadmin.email}`);
        return NextResponse.json({
          step: "password_reset_required",
          preAuthToken: resetToken,
        });
      }

      const session = {
        username: superadmin.email,
        fullName: superadmin.fullName,
        role: "superadmin" as const,
        assignedClasses: [],
        assignedStudents: [],
      };
      const sessionToken = createSessionToken(session);
      const response = NextResponse.json({
        authenticated: true,
        session,
      });

      response.cookies.set(ADMIN_COOKIE_NAME, sessionToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 8 * 60 * 60,
      });
      return response;
    }

    if (body.step === "reset_password") {
      const preAuth = verifyPreAuthToken(String(body.preAuthToken || ""));
      if (!preAuth) {
        return NextResponse.json(
          { error: "Reset session expired. Please sign in again." },
          { status: 401 }
        );
      }

      const newPassword = String(body.newPassword || "");
      if (newPassword.length < 8) {
        return NextResponse.json(
          { error: "New password must be at least 8 characters long." },
          { status: 400 }
        );
      }
      if (newPassword === DEFAULT_INCHARGE_PASSWORD) {
        return NextResponse.json(
          { error: "New password cannot be the default password." },
          { status: 400 }
        );
      }

      if (preAuth.u.startsWith("sa:")) {
        const email = preAuth.u.slice(3);
        const sa = await findSuperadminForLogin(email);
        if (!sa || !sa.isActive) {
          return NextResponse.json(
            { error: "Superadmin account not found or disabled." },
            { status: 403 }
          );
        }
        await completeSuperadminPasswordReset(sa.email, hashPassword(newPassword));
        const session = {
          username: sa.email,
          fullName: sa.fullName,
          role: "superadmin" as const,
          assignedClasses: [],
          assignedStudents: [],
        };
        const sessionToken = createSessionToken(session);
        const response = NextResponse.json({ authenticated: true, session });
        response.cookies.set(ADMIN_COOKIE_NAME, sessionToken, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 8 * 60 * 60,
        });
        return response;
      }

      const incharge = await findClassInchargeForLogin(preAuth.u);
      if (!incharge || !incharge.isActive) {
        return NextResponse.json(
          { error: "Account not found or disabled." },
          { status: 403 }
        );
      }

      await completeInchargePasswordReset(incharge.username, hashPassword(newPassword));

      const session = {
        username: incharge.username,
        fullName: incharge.fullName,
        role: "incharge" as const,
        assignedClasses: incharge.assignedClasses,
        assignedStudents: incharge.assignedStudents,
      };
      const sessionToken = createSessionToken(session);
      const response = NextResponse.json({
        authenticated: true,
        session,
      });
      response.cookies.set(ADMIN_COOKIE_NAME, sessionToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 8 * 60 * 60,
      });
      return response;
    }

    return NextResponse.json({ error: "Invalid login step." }, { status: 400 });
  } catch (error) {
    console.error("Admin login error:", error);
    return NextResponse.json({ error: "Authentication error." }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
