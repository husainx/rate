import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices } from "@/lib/db/schema";
import { z } from "zod";
import { eq } from "drizzle-orm";

const heartbeatSchema = z.object({
  deviceToken: z.string().uuid(),
});

// POST - Update device last seen timestamp
export async function POST(req: Request) {
  const parsed = heartbeatSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const allDevices = await db.query.devices.findMany();
  const device = allDevices.find((d) => d.token === parsed.data.deviceToken);

  if (!device) {
    return NextResponse.json({ error: "Unknown device" }, { status: 401 });
  }

  await db
    .update(devices)
    .set({ lastSeenAt: new Date() })
    .where(eq(devices.id, device.id));

  return NextResponse.json({ ok: true });
}
