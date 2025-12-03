import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices, locations } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { eq, inArray } from "drizzle-orm";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20; // 20 seconds max (Vercel limit is 25s for Hobby, 60s for Pro)

// GET - List all devices (super admin only), optionally filtered by vendor
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role !== "super_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const vendorId = searchParams.get("vendorId");

  let allDevices;

  if (vendorId) {
    // Get all locations for this vendor first
    const vendorLocations = await db.query.locations.findMany({
      where: eq(locations.vendorId, parseInt(vendorId)),
    });
    const locationIds = vendorLocations.map((loc) => loc.id);

    if (locationIds.length === 0) {
      return NextResponse.json([]);
    }

    // Get devices for vendor locations
    allDevices = await db.query.devices.findMany({
      where: inArray(devices.locationId, locationIds),
      with: {
        location: {
          with: {
            vendor: {
              columns: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
        },
      },
    });
  } else {
    allDevices = await db.query.devices.findMany({
      with: {
        location: {
          with: {
            vendor: {
              columns: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
        },
      },
    });
  }

  return NextResponse.json(allDevices);
}
