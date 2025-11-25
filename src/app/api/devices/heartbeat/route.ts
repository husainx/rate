import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices } from "@/lib/db/schema";
import { z } from "zod";
import { eq, inArray } from "drizzle-orm";

// Support both single device token and batch of tokens
const singleHeartbeatSchema = z.object({
  deviceToken: z.string().uuid(),
});

const batchHeartbeatSchema = z.object({
  deviceTokens: z.array(z.string().uuid()).min(1).max(100), // Batch up to 100 devices
});

const heartbeatSchema = z.union([
  singleHeartbeatSchema,
  batchHeartbeatSchema,
]);

// POST - Update device last seen timestamp (supports single or batch)
export async function POST(req: Request) {
  const parsed = heartbeatSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const now = new Date();

  // Handle batch request
  if ("deviceTokens" in parsed.data) {
    const { deviceTokens } = parsed.data;

    // Fetch all devices in one query
    const allDevices = await db.query.devices.findMany();
    const matchingDevices = allDevices.filter((d) =>
      deviceTokens.includes(d.token)
    );

    if (matchingDevices.length === 0) {
      return NextResponse.json({ error: "No matching devices found" }, { status: 401 });
    }

    // Update all matching devices in batch
    const deviceIds = matchingDevices.map(d => d.id);
    await db
      .update(devices)
      .set({ lastSeenAt: now })
      .where(inArray(devices.id, deviceIds));

    return NextResponse.json({
      ok: true,
      updated: matchingDevices.length,
      total: deviceTokens.length
    });
  }

  // Handle single device request (backward compatible)
  const { deviceToken } = parsed.data;
  const allDevices = await db.query.devices.findMany();
  const device = allDevices.find((d) => d.token === deviceToken);

  if (!device) {
    return NextResponse.json({ error: "Unknown device" }, { status: 401 });
  }

  await db
    .update(devices)
    .set({ lastSeenAt: now })
    .where(eq(devices.id, device.id));

  return NextResponse.json({ ok: true });
}
