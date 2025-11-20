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

  const allDevices = await db.query.devices.findMany();
  const device = allDevices.find((d) => d.id === parsed.data.deviceId);

  if (!device) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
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

  return NextResponse.json({
    qrCode: qrCodeDataUrl,
    pairingPin,
    expiresAt: pairingTokenExpiresAt,
  });
}
