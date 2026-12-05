import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createPreAuthToken,
  createSessionToken,
  getAdminSession,
  getTotpQrUrl,
  verifyAdminPassword,
  verifyPreAuthToken,
  verifyTotpCode,
} from "@/lib/adminAuth";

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
  return NextResponse.json({
    authenticated: true,
    username: session.username,
    totpQrUrl: getTotpQrUrl(),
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
    };

    if (body.step === "password") {
      const username = String(body.username || "");
      const password = String(body.password || "");
      if (!verifyAdminPassword(username, password)) {
        return NextResponse.json(
          { error: "Invalid superadmin username or password." },
          { status: 401 }
        );
      }
      const preAuthToken = createPreAuthToken(username.trim());
      return NextResponse.json({ step: "totp_required", preAuthToken });
    }

    if (body.step === "totp") {
      const preAuth = verifyPreAuthToken(String(body.preAuthToken || ""));
      if (!preAuth) {
        return NextResponse.json(
          { error: "Session expired. Please re-enter your password." },
          { status: 401 }
        );
      }
      if (!verifyTotpCode(String(body.code || ""))) {
        return NextResponse.json(
          { error: "Invalid 6-digit authenticator code." },
          { status: 401 }
        );
      }

      const sessionToken = createSessionToken(preAuth.u);
      const response = NextResponse.json({
        authenticated: true,
        username: preAuth.u,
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
