import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices, deviceProfiles } from "@/lib/db/schema";
import { z } from "zod";
import { eq } from "drizzle-orm";

const getProfileSchema = z.object({
  deviceToken: z.string().uuid(),
});

// GET - Get device profile by device token (for kiosk)
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const deviceToken = searchParams.get("deviceToken");

  if (!deviceToken) {
    return NextResponse.json({ error: "Device token is required" }, { status: 400 });
  }

  const parsed = getProfileSchema.safeParse({ deviceToken });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid device token" }, { status: 422 });
  }

  // Find device by token with vendor relation
  const allDevices = await db.query.devices.findMany({
    with: {
      vendor: true,
    },
  });
  const device = allDevices.find((d) => d.token === parsed.data.deviceToken);

  if (!device) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }

  // Get vendor logo
  const vendorLogoUrl = (device.vendor as { logoUrl?: string | null } | null)?.logoUrl || null;

  // If device has a profile, fetch it
  if (device.deviceProfileId) {
    const profile = await db.query.deviceProfiles.findFirst({
      where: eq(deviceProfiles.id, device.deviceProfileId),
    });

    if (profile) {
      return NextResponse.json({
        preRatingMessage: profile.preRatingMessage,
        postRatingMessage: profile.postRatingMessage,
        vendorLogoUrl,
      });
    }
  }

  // Return empty messages if no profile, but still include vendor logo
  return NextResponse.json({
    preRatingMessage: null,
    postRatingMessage: null,
    vendorLogoUrl,
  });
}
