/**
 * DEPRECATED: This route is now handled by Elysia at /api/devices/pair
 * See: src/lib/elysia/routes/
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices } from "@/lib/db/schema";
import { z } from "zod";
import { eq, and, gt } from "drizzle-orm";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 10; // Kiosk routes should be fast

const pairSchema = z.object({
  pairingToken: z.string().uuid(),
  pairingPin: z.string().length(6),
});

// POST - Exchange QR token + PIN for device token
export async function POST(req: Request) {
  const parsed = pairSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const { pairingToken, pairingPin } = parsed.data;

  // Optimized: Use indexed pairingToken lookup instead of loading all devices
  const device = await db.query.devices.findFirst({
    where: and(
      eq(devices.pairingToken, pairingToken),
      eq(devices.pairingPin, pairingPin),
      gt(devices.pairingTokenExpiresAt, new Date())
    ),
  });

  if (!device) {
    return NextResponse.json(
      { error: "Invalid or expired pairing token/PIN" },
      { status: 401 }
    );
  }

  // Clear pairing credentials after successful pairing
  await db
    .update(devices)
    .set({
      pairingToken: null,
      pairingTokenExpiresAt: null,
      pairingPin: null,
    })
    .where(eq(devices.id, device.id));

  return NextResponse.json({
    deviceToken: device.token,
    deviceId: device.id,
    locationId: device.locationId,
    vendorId: device.vendorId,
  });
}
*/
