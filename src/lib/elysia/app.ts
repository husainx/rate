import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { cookie } from "@elysiajs/cookie";
import { auth } from "@/lib/auth";
import type { Session } from "next-auth";

// Create base Elysia app with plugins
export const app = new Elysia()
  .use(cors({
    credentials: true,
    origin: process.env.NEXTAUTH_URL || "*",
  }))
  .use(cookie())
  .derive(async ({ request }) => {
    // Get session for authenticated routes
    const session = await auth();
    return { session };
  });

// Helper to check authentication
export function requireAuth(session: Session | null) {
  if (!session?.user) {
    throw new Error("Unauthorized");
  }
  return session;
}

// Helper to create error response
export function errorResponse(message: string, status: number = 400) {
  return new Response(
    JSON.stringify({ error: message }),
    {
      status,
      headers: { "Content-Type": "application/json" },
    }
  );
}

// Helper to create success response
export function successResponse(data: any, status: number = 200) {
  return new Response(
    JSON.stringify(data),
    {
      status,
      headers: { "Content-Type": "application/json" },
    }
  );
}

// Helper to add session derive middleware to routes
export function withSession<T extends Elysia<any, any, any, any, any, any, any>>(route: T) {
  return route.derive(async ({ request }) => {
    const session = await auth();
    return { session };
  });
}
