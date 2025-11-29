/**
 * DEPRECATED: This route is now handled by Elysia at /api/devices/exit-check
 * See: src/lib/elysia/routes/
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 10; // Kiosk routes should be fast

// GET - Check if device should exit kiosk mode (devices poll this)
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const deviceToken = searchParams.get("deviceToken");

  console.log("[Exit Check API] GET request for device token:", deviceToken?.substring(0, 8) + "...");

  if (!deviceToken) {
    console.log("[Exit Check API] Error: Device token required");
    return NextResponse.json({ error: "Device token required" }, { status: 400 });
  }

  // Find device by token to validate (optimized query using indexed token field)
  const device = await db.query.devices.findFirst({
    where: eq(devices.token, deviceToken),
  });

  if (!device) {
    console.log("[Exit Check API] Error: Unknown device");
    return NextResponse.json({ error: "Unknown device" }, { status: 401 });
  }

  // Check if this device should exit (exitRequestedAt set and within 60 seconds)
  const now = new Date();
  const shouldExit = device.exitRequestedAt !== null &&
    (now.getTime() - new Date(device.exitRequestedAt).getTime()) < 60000; // 60 second window

  console.log("[Exit Check API] Device check:", {
    deviceId: device.id,
    hasExitRequest: device.exitRequestedAt !== null,
    exitRequestedAt: device.exitRequestedAt,
    exitAge: device.exitRequestedAt ? now.getTime() - new Date(device.exitRequestedAt).getTime() : null,
    shouldExit
  });

  if (shouldExit) {
    // Clear the exit request flag (device will exit)
    await db
      .update(devices)
      .set({ exitRequestedAt: null })
      .where(eq(devices.id, device.id));

    console.log("[Exit Check API] Exit request cleared for device:", device.id);
  }

  return NextResponse.json({ shouldExit });
}
*/
