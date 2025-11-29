import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";

// Optimize middleware execution time
export const config = {
  matcher: [
    "/admin/:path*",
    "/api/:path*",
  ],
  // Skip middleware for static files and Next.js internals
  runtime: "nodejs",
};

export default auth((req) => {
  const { nextUrl } = req;

  // Public API routes that don't require user authentication
  // (they use device tokens or pairing tokens instead)
  // Device tokens have infinite lifetime and are validated separately in each route
  const publicApiRoutes = [
    "/api/auth/",
    "/api/devices/heartbeat",
    "/api/devices/pair",
    "/api/devices/profile", // Device token validation (infinite lifetime)
    "/api/devices/exit-check", // Device token validation (infinite lifetime)
    "/api/devices/ping", // Device token validation (infinite lifetime) - GET endpoint
    "/api/vendors/verify-pin", // PIN verification from kiosk (uses vendorId + PIN)
    "/api/cron/", // Cron jobs (protected by Vercel cron secret or should be secured)
  ];

  const isPublicApiRoute = publicApiRoutes.some(route =>
    nextUrl.pathname.startsWith(route)
  );

  // Ratings POST endpoint is public (uses device token)
  const isRatingsPost = nextUrl.pathname === "/api/ratings" &&
    (req.method === "POST" || req.method === "OPTIONS");

  // Skip auth check for public routes to avoid timeout
  // This prevents database queries and cookie reads for routes that don't need auth
  if (isPublicApiRoute || isRatingsPost) {
    return NextResponse.next();
  }

  // Check if user exists and is valid (has required properties like id and email)
  // Use optional chaining to avoid errors if auth is slow
  const user = req.auth?.user;
  const isLoggedIn = !!(user && user.id && user.email);
  const userRole = user?.role;

  const isOnAdmin = nextUrl.pathname.startsWith("/admin");
  const isOnLogin = nextUrl.pathname.startsWith("/admin/login");
  const isAdminRoot = nextUrl.pathname === "/admin";

  // Admin API routes that require authentication
  const isAdminApiRoute = nextUrl.pathname.startsWith("/api/") &&
    !isPublicApiRoute &&
    !isRatingsPost;

  // Handle /admin root path redirect
  if (isAdminRoot) {
    if (!isLoggedIn) {
      return NextResponse.redirect(new URL("/admin/login", nextUrl));
    }
    // Redirect based on user role
    if (userRole === "super_admin") {
      return NextResponse.redirect(new URL("/admin/super-admin/dashboard", nextUrl));
    } else {
      return NextResponse.redirect(new URL("/admin/analytics", nextUrl));
    }
  }

  // Protect admin pages
  if (isOnAdmin && !isOnLogin && !isLoggedIn) {
    return NextResponse.redirect(new URL("/admin/login", nextUrl));
  }

  if (isOnLogin && isLoggedIn) {
    // Redirect logged-in users to appropriate dashboard
    if (userRole === "super_admin") {
      return NextResponse.redirect(new URL("/admin/super-admin/dashboard", nextUrl));
    } else {
      return NextResponse.redirect(new URL("/admin/analytics", nextUrl));
    }
  }

  // Protect admin API routes
  if (isAdminApiRoute && !isLoggedIn) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.next();
});
