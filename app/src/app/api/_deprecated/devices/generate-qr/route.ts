/**
 * DEPRECATED: This route is now handled by Elysia at /api/devices/generate-qr
 * See: src/lib/elysia/routes/
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { generatePairingPin } from "@/lib/utils";
import { randomUUID } from "crypto";
import QRCode from "qrcode";

const generateQRSchema = z.object({
  deviceId: z.number(),
});

// POST - Generate new QR code + PIN for existing device
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = generateQRSchema.safeParse(await req.json());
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

  const pairingPin = generatePairingPin();
  const pairingToken = randomUUID();
  const pairingTokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

  await db
    .update(devices)
    .set({
      pairingPin,
      pairingToken,
      pairingTokenExpiresAt,
    })
    .where(eq(devices.id, device.id));

  // Generate QR code with pairing token
  const qrData = JSON.stringify({
    token: pairingToken,
    locationId: device.locationId,
  });

  const qrCodeDataUrl = await QRCode.toDataURL(qrData);

  const response: {
    qrCode: string;
    pairingPin: string;
    expiresAt: Date;
    pairingToken?: string;
  } = {
    qrCode: qrCodeDataUrl,
    pairingPin,
    expiresAt: pairingTokenExpiresAt,
  };

  // Only include pairing token for super admins
  if (isSuperAdmin) {
    response.pairingToken = pairingToken;
  }

  return NextResponse.json(response);
}
*/
