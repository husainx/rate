import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices } from "@/lib/db/schema";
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

  const allDevices = await db.query.devices.findMany();
  const device = allDevices.find((d) => d.id === parsed.data.deviceId);

  if (!device) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }

  // Generate new token - this will invalidate the current token on the device
  const newToken = randomUUID();

  await db
    .update(devices)
    .set({
      token: newToken,
    })
    .where(eq(devices.id, device.id));

  return NextResponse.json({
    success: true,
    message: "Device token reset. Device will need to re-pair.",
  });
}
