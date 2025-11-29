/**
 * DEPRECATED: This route is now handled by Elysia at /api/admin/vendor-admin/users
 * See: src/lib/elysia/routes/admin.ts
 * This file forwards to Elysia catch-all route.
 */

import { elysiaApp, modifyRequestForElysia } from "@/app/api/[[...slug]]/route";

// Re-export handlers that forward to Elysia
export async function GET(req: Request) {
  // Modify the request to map /api/vendor-admin/users to /api/admin/vendor-admin/users
  const url = new URL(req.url);
  url.pathname = url.pathname.replace("/vendor-admin/", "/admin/vendor-admin/");
  const modifiedReq = new Request(url, {
    method: req.method,
    headers: req.headers,
    body: req.body,
    // @ts-ignore
    signal: req.signal,
    // @ts-ignore
    redirect: req.redirect,
  });
  return elysiaApp.handle(modifyRequestForElysia(modifiedReq));
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  url.pathname = url.pathname.replace("/vendor-admin/", "/admin/vendor-admin/");
  const modifiedReq = new Request(url, {
    method: req.method,
    headers: req.headers,
    body: req.body,
    // @ts-ignore
    signal: req.signal,
    // @ts-ignore
    redirect: req.redirect,
  });
  return elysiaApp.handle(modifyRequestForElysia(modifiedReq));
}

export async function PUT(req: Request) {
  const url = new URL(req.url);
  url.pathname = url.pathname.replace("/vendor-admin/", "/admin/vendor-admin/");
  const modifiedReq = new Request(url, {
    method: req.method,
    headers: req.headers,
    body: req.body,
    // @ts-ignore
    signal: req.signal,
    // @ts-ignore
    redirect: req.redirect,
  });
  return elysiaApp.handle(modifyRequestForElysia(modifiedReq));
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  url.pathname = url.pathname.replace("/vendor-admin/", "/admin/vendor-admin/");
  const modifiedReq = new Request(url, {
    method: req.method,
    headers: req.headers,
    body: req.body,
    // @ts-ignore
    signal: req.signal,
    // @ts-ignore
    redirect: req.redirect,
  });
  return elysiaApp.handle(modifyRequestForElysia(modifiedReq));
}

export const runtime = "nodejs";
export const maxDuration = 20;
