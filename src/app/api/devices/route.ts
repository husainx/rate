import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { generatePairingPin } from "@/lib/utils";
import { randomUUID } from "crypto";

const createDeviceSchema = z.object({
  locationId: z.number(),
  label: z.string().min(1).max(80),
});

const updateDeviceSchema = z.object({
  id: z.number(),
  label: z.string().min(1).max(80).optional(),
  locationId: z.number().optional(),
  active: z.boolean().optional(),
});

// GET - List all devices (admin only)
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const allDevices = await db.query.devices.findMany({
    with: {
      location: true,
    },
  });

  return NextResponse.json(allDevices);
}

// POST - Create new device and generate QR+PIN provisioning bundle
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = createDeviceSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const pairingCode = Math.random().toString(36).substring(2, 12).toUpperCase();
  const pairingPin = generatePairingPin();
  const pairingToken = randomUUID();
  const pairingTokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

  const [device] = await db
    .insert(devices)
    .values({
      locationId: parsed.data.locationId,
      label: parsed.data.label,
      pairingCode,
      pairingPin,
      pairingToken,
      pairingTokenExpiresAt,
    })
    .returning();

  return NextResponse.json({
    device,
    provisioning: {
      pairingCode,
      pairingPin,
      pairingToken,
      expiresAt: pairingTokenExpiresAt,
    },
  });
}

// PUT - Update device
export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = updateDeviceSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const { id, ...updates } = parsed.data;

  const [updated] = await db
    .update(devices)
    .set(updates)
    .where(eq(devices.id, id))
    .returning();

  return NextResponse.json(updated);
}
