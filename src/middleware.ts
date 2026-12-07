import { NextRequest, NextResponse } from "next/server";
import {
  PENDING_2FA_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  unsealEdgeToken,
} from "@/lib/sessionEdge";

const PUBLIC_PAGES = new Set(["/login", "/2fa/setup", "/2fa/verify", "/api-docs"]);

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon.ico") ||
    pathname.startsWith("/api/cron/")
  ) {
    return NextResponse.next();
  }

  // Basic Origin/Host check on mutating API calls (OWASP A07)
  if (
    pathname.startsWith("/api/") &&
    ["POST", "PUT", "PATCH", "DELETE"].includes(request.method)
  ) {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) {
          return NextResponse.json(
            { error: { code: "CSRF_ORIGIN_MISMATCH", message: "Cross-origin mutation blocked." } },
            { status: 403 }
          );
        }
      } catch {
        return NextResponse.json(
          { error: { code: "INVALID_ORIGIN", message: "Invalid Origin header." } },
          { status: 403 }
        );
      }
    }
  }

  if (pathname.startsWith("/api/auth/") || pathname === "/api/docs") {
    return NextResponse.next();
  }

  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = sessionToken ? await unsealEdgeToken(sessionToken) : null;

  if (session && session.twoFaVerified) {
    if (pathname === "/" || pathname === "/login") {
      return NextResponse.redirect(new URL("/timesheets", request.url));
    }
    return NextResponse.next();
  }

  const pendingToken = request.cookies.get(PENDING_2FA_COOKIE_NAME)?.value;
  const pending = pendingToken ? await unsealEdgeToken(pendingToken) : null;

  if (pathname.startsWith("/api/")) {
    if (pending) {
      return NextResponse.json(
        { error: { code: "TWO_FA_REQUIRED", message: "Two-factor authentication required." } },
        { status: 403 }
      );
    }
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Authentication required." } },
      { status: 401 }
    );
  }

  if (pending) {
    const target = pending.twoFaMode === "setup" ? "/2fa/setup" : "/2fa/verify";
    if (pathname !== target) {
      return NextResponse.redirect(new URL(target, request.url));
    }
    return NextResponse.next();
  }

  if (PUBLIC_PAGES.has(pathname)) {
    return NextResponse.next();
  }

  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
