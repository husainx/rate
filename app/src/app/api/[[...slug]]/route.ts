import { app } from "@/lib/elysia/app";
import { devicesRoutes } from "@/lib/elysia/routes/devices";
import { ratingsRoutes } from "@/lib/elysia/routes/ratings";
import { analyticsRoutes } from "@/lib/elysia/routes/analytics";
import { locationsRoutes } from "@/lib/elysia/routes/locations";
import { vendorsRoutes } from "@/lib/elysia/routes/vendors";
import { profileRoutes } from "@/lib/elysia/routes/profile";
import { emojiRoutes } from "@/lib/elysia/routes/emoji";
import { adminRoutes } from "@/lib/elysia/routes/admin";
import { deviceProfilesRoutes } from "@/lib/elysia/routes/device-profiles";
import { ratingQuestionsRoutes } from "@/lib/elysia/routes/rating-questions";
import { cronRoutes } from "@/lib/elysia/routes/cron";
import { locationTypesRoutes } from "@/lib/elysia/routes/location-types";
import { legacyRoutes } from "@/lib/elysia/routes/legacy";

// Build the Elysia app with all routes
// Note: Routes are already prefixed (e.g., /devices, /ratings)
// The catch-all route is at /api/[[...slug]], so requests to /api/devices
// will have slug = ["devices"], and Elysia will match /devices
const elysiaApp = app
  .use(devicesRoutes)
  .use(ratingsRoutes)
  .use(analyticsRoutes)
  .use(locationsRoutes)
  .use(vendorsRoutes)
  .use(profileRoutes)
  .use(emojiRoutes)
  .use(adminRoutes)
  .use(deviceProfilesRoutes)
  .use(ratingQuestionsRoutes)
  .use(cronRoutes)
  .use(locationTypesRoutes)
  .use(legacyRoutes)
  .onError(({ code, error, set }) => {
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (errorMessage === "Unauthorized") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    console.error("[Elysia Error]", code, error);
    const status = (error as any)?.status || 500;
    set.status = status;
    return { error: errorMessage || "Internal server error" };
  });

// Export for use by other route files that need to forward to Elysia
export { elysiaApp };

// Helper to create a Request with proper duplex option when body exists
function createRequestWithBody(url: URL, req: Request): Request {
  const requestInit: RequestInit & { duplex?: 'half' } = {
    method: req.method,
    headers: req.headers,
    // @ts-ignore - Next.js Request may have additional properties
    signal: req.signal,
    // @ts-ignore
    redirect: req.redirect,
  };

  // Add body and duplex option if body exists
  // duplex is required by Fetch API when body is a ReadableStream
  if (req.body !== null) {
    requestInit.body = req.body;
    requestInit.duplex = 'half';
  }

  return new Request(url, requestInit);
}

// Helper to modify request URL to remove /api prefix for Elysia
export function modifyRequestForElysia(req: Request): Request {
  const url = new URL(req.url);
  // Remove /api prefix from pathname
  const pathname = url.pathname.replace(/^\/api/, '') || '/';
  const newUrl = new URL(pathname + url.search, url.origin);

  return createRequestWithBody(newUrl, req);
}

// Export helper for use in other route files
export { createRequestWithBody };

// Export handlers for Next.js
export async function GET(req: Request) {
  return elysiaApp.handle(modifyRequestForElysia(req));
}

export async function POST(req: Request) {
  return elysiaApp.handle(modifyRequestForElysia(req));
}

export async function PUT(req: Request) {
  return elysiaApp.handle(modifyRequestForElysia(req));
}

export async function DELETE(req: Request) {
  return elysiaApp.handle(modifyRequestForElysia(req));
}

export async function PATCH(req: Request) {
  return elysiaApp.handle(modifyRequestForElysia(req));
}

export const runtime = "nodejs";
export const maxDuration = 20;
