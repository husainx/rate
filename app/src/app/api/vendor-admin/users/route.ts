/**
 * This route forwards to Elysia at /api/admin/vendor-admin/users
 * See: src/lib/elysia/routes/admin.ts
 */

import { elysiaApp, modifyRequestForElysia, createRequestWithBody } from "@/app/api/[[...slug]]/route";

// Re-export handlers that forward to Elysia
export async function GET(req: Request) {
  // Modify the request to map /api/vendor-admin/users to /api/admin/vendor-admin/users
  const url = new URL(req.url);
  url.pathname = url.pathname.replace("/vendor-admin/", "/admin/vendor-admin/");
  const modifiedReq = createRequestWithBody(url, req);
  return elysiaApp.handle(modifyRequestForElysia(modifiedReq));
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  url.pathname = url.pathname.replace("/vendor-admin/", "/admin/vendor-admin/");
  const modifiedReq = createRequestWithBody(url, req);
  return elysiaApp.handle(modifyRequestForElysia(modifiedReq));
}

export async function PUT(req: Request) {
  const url = new URL(req.url);
  url.pathname = url.pathname.replace("/vendor-admin/", "/admin/vendor-admin/");
  const modifiedReq = createRequestWithBody(url, req);
  return elysiaApp.handle(modifyRequestForElysia(modifiedReq));
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  url.pathname = url.pathname.replace("/vendor-admin/", "/admin/vendor-admin/");
  const modifiedReq = createRequestWithBody(url, req);
  return elysiaApp.handle(modifyRequestForElysia(modifiedReq));
}

export const runtime = "nodejs";
export const maxDuration = 20;
