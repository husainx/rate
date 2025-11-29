/**
 * DEPRECATED: This route is now handled by Elysia at /api/devices/reset-token
 * See: src/lib/elysia/routes/
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices, locations } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";

const resetTokenSchema = z.object({
  deviceId: z.number(),
});

// POST - Reset device token (forces device to re-pair)
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = resetTokenSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const isSuperAdmin = session.user.role === "super_admin";
  let vendorId: number | null = null;

  if (!isSuperAdmin) {
    vendorId = session.user.vendorId ? parseInt(session.user.vendorId) : null;
    if (!vendorId) {
      return NextResponse.json({ error: "User must be associated with a vendor" }, { status: 403 });
    }
  }

  // Get device with location info
  const device = await db.query.devices.findFirst({
    where: eq(devices.id, parsed.data.deviceId),
    with: {
      location: true,
    },
  });

  if (!device || !device.location) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }

  // For non-super admins, verify device belongs to their vendor
  if (!isSuperAdmin && (device.location as any).vendorId !== vendorId) {
    return NextResponse.json({ error: "Device not found or access denied" }, { status: 403 });
  }

  // Generate new token - this will invalidate the current token on the device
  const newToken = randomUUID();
  const now = new Date();

  await db
    .update(devices)
    .set({
      token: newToken,
      exitRequestedAt: now, // Set exit request flag so device exits immediately
    })
    .where(eq(devices.id, device.id));

  console.log(`[Reset Token] Device ${device.id} token reset and exit requested`);

  return NextResponse.json({
    success: true,
    message: "Device token reset. Device will exit kiosk mode immediately.",
  });
}
*/
