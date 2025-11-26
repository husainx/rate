import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices } from "@/lib/db/schema";
import { z } from "zod";
import { eq, and, gt } from "drizzle-orm";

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

  // Find device with matching token and PIN, and ensure token hasn't expired
  const allDevices = await db.query.devices.findMany();
  const device = allDevices.find(
    (d) =>
      d.pairingToken === pairingToken &&
      d.pairingPin === pairingPin &&
      d.pairingTokenExpiresAt &&
      new Date(d.pairingTokenExpiresAt) > new Date()
  );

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
