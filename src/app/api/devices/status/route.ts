import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices, locations } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { eq, inArray } from "drizzle-orm";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20; // 20 seconds max (Vercel limit is 25s for Hobby, 60s for Pro)

// Helper function to get and validate selected vendor ID from session
async function getSelectedVendorId(session: any): Promise<{ vendorId: number | null; error?: string }> {
  const isSuperAdmin = session.user.role === "super_admin";
  const isVendorAdmin = session.user.role === "vendor_admin";
  const isUser = session.user.role === "user";
  const userId = parseInt(session.user.id);

  // Get selected vendor ID from session (set via JWT)
  let selectedVendorId: number | null = null;

  if (session.user.selectedVendorId) {
    selectedVendorId = parseInt(session.user.selectedVendorId);
  } else if (session.user.vendorId) {
    // Fallback to primary vendorId if selectedVendorId is not set
    selectedVendorId = parseInt(session.user.vendorId);
  }

  if (!selectedVendorId) {
    return { vendorId: null, error: "No vendor selected. Please select a vendor first." };
  }

  // Verify user has access to the selected vendor
  if (isSuperAdmin) {
    // Super admin can access any vendor
    return { vendorId: selectedVendorId };
  } else if (isVendorAdmin || isUser) {
    // Vendor admin and users can only access their own vendor
    if (session.user.vendorId && parseInt(session.user.vendorId) === selectedVendorId) {
      return { vendorId: selectedVendorId };
    } else {
      return { vendorId: null, error: "Access denied to this vendor" };
    }
  } else {
    return { vendorId: null, error: "Invalid user role" };
  }
}

// GET - Actively check device heartbeat status (verifies recent activity)
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isSuperAdmin = session.user.role === "super_admin";
  const { searchParams } = new URL(req.url);
  const queryVendorId = searchParams.get("vendorId");

  let deviceStatuses: Array<{ id: number; lastSeenAt: Date | null; pingRequestedAt: Date | null }> = [];

  // For super admin, check if vendorId is provided in query params
  if (isSuperAdmin && queryVendorId) {
    const vendorId = parseInt(queryVendorId);
    const vendorLocations = await db.query.locations.findMany({
      where: eq(locations.vendorId, vendorId),
    });
    const locationIds = vendorLocations.map(loc => loc.id);

    if (locationIds.length > 0) {
      deviceStatuses = await db.query.devices.findMany({
        where: inArray(devices.locationId, locationIds),
        columns: {
          id: true,
          lastSeenAt: true,
          pingRequestedAt: true,
        },
      });
    }
  } else if (isSuperAdmin && !session.user.selectedVendorId) {
    // For super admin, return all devices if no selected vendor
    deviceStatuses = await db.query.devices.findMany({
      columns: {
        id: true,
        lastSeenAt: true,
        pingRequestedAt: true,
      },
    });
  } else {
    // Get and validate selected vendor ID
    const { vendorId, error } = await getSelectedVendorId(session);

    if (error) {
      return NextResponse.json({ error }, { status: 403 });
    }

    if (!vendorId) {
      return NextResponse.json([]);
    }

    // Get all locations for this vendor first
    const vendorLocations = await db.query.locations.findMany({
      where: eq(locations.vendorId, vendorId),
    });
    const locationIds = vendorLocations.map(loc => loc.id);

    if (locationIds.length > 0) {
      // Get only device status (id, lastSeenAt, and pingRequestedAt) for vendor locations
      deviceStatuses = await db.query.devices.findMany({
        where: inArray(devices.locationId, locationIds),
        columns: {
          id: true,
          lastSeenAt: true,
          pingRequestedAt: true,
        },
      });
    }
  }

  // Actively check device status by verifying recent heartbeat activity
  // Devices send heartbeats every 600 seconds (10 minutes), so we check if lastSeenAt is within last 12 minutes (with buffer)
  const now = new Date();
  const activeCheckThreshold = 12 * 60 * 1000; // 12 minutes in milliseconds (600s + 2min buffer)

  const checkedStatuses = deviceStatuses.map(device => {
    if (!device.lastSeenAt) {
      return { id: device.id, lastSeenAt: null, isActive: false };
    }

    const lastSeen = new Date(device.lastSeenAt);
    const timeSinceLastSeen = now.getTime() - lastSeen.getTime();

    // If device was pinged recently, check if it responded
    let isActive = timeSinceLastSeen <= activeCheckThreshold;

    if (device.pingRequestedAt) {
      const pingRequested = new Date(device.pingRequestedAt);
      const pingAge = now.getTime() - pingRequested.getTime();

      // If ping was requested within last 30 seconds and device hasn't responded (lastSeenAt is older than ping)
      if (pingAge < 30000 && lastSeen.getTime() < pingRequested.getTime()) {
        // Device was pinged but didn't respond - it's offline
        isActive = false;
        console.log(`[Status API] Device ${device.id} was pinged but didn't respond - marking as offline`);
      }
    }

    return {
      id: device.id,
      lastSeenAt: device.lastSeenAt,
      isActive,
    };
  });

  return NextResponse.json(checkedStatuses);
}
