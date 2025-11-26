import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices, locations } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { eq, inArray } from "drizzle-orm";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 10; // Kiosk routes should be fast

// Helper function to get and validate selected vendor ID from session
async function getSelectedVendorId(session: any): Promise<{ vendorId: number | null; error?: string }> {
  const isSuperAdmin = session.user.role === "super_admin";
  const isVendorAdmin = session.user.role === "vendor_admin";
  const isUser = session.user.role === "user";

  let selectedVendorId: number | null = null;

  if (session.user.selectedVendorId) {
    selectedVendorId = parseInt(session.user.selectedVendorId);
  } else if (session.user.vendorId) {
    selectedVendorId = parseInt(session.user.vendorId);
  }

  if (!selectedVendorId) {
    return { vendorId: null, error: "No vendor selected. Please select a vendor first." };
  }

  if (isSuperAdmin) {
    return { vendorId: selectedVendorId };
  } else if (isVendorAdmin || isUser) {
    if (session.user.vendorId && parseInt(session.user.vendorId) === selectedVendorId) {
      return { vendorId: selectedVendorId };
    } else {
      return { vendorId: null, error: "Access denied to this vendor" };
    }
  } else {
    return { vendorId: null, error: "Invalid user role" };
  }
}

// POST - Request ping for all devices (admin triggers ping)
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isSuperAdmin = session.user.role === "super_admin";
  const { searchParams } = new URL(req.url);
  const queryVendorId = searchParams.get("vendorId");

  let deviceTokens: string[] = [];

  // For super admin, check if vendorId is provided in query params
  if (isSuperAdmin && queryVendorId) {
    const vendorId = parseInt(queryVendorId);
    const vendorLocations = await db.query.locations.findMany({
      where: eq(locations.vendorId, vendorId),
    });
    const locationIds = vendorLocations.map(loc => loc.id);

    if (locationIds.length > 0) {
      const vendorDevices = await db.query.devices.findMany({
        where: inArray(devices.locationId, locationIds),
        columns: { token: true },
      });
      deviceTokens = vendorDevices.map(d => d.token);
    }
  } else if (isSuperAdmin && !session.user.selectedVendorId) {
    // For super admin, ping all devices if no selected vendor
    const allDevices = await db.query.devices.findMany({
      columns: { token: true },
    });
    deviceTokens = allDevices.map(d => d.token);
  } else {
    // Get and validate selected vendor ID
    const { vendorId, error } = await getSelectedVendorId(session);

    if (error) {
      return NextResponse.json({ error }, { status: 403 });
    }

    if (!vendorId) {
      return NextResponse.json({ error: "No vendor selected" }, { status: 403 });
    }

    // Get all locations for this vendor
    const vendorLocations = await db.query.locations.findMany({
      where: eq(locations.vendorId, vendorId),
    });
    const locationIds = vendorLocations.map(loc => loc.id);

    if (locationIds.length > 0) {
      const vendorDevices = await db.query.devices.findMany({
        where: inArray(devices.locationId, locationIds),
        columns: { token: true },
      });
      deviceTokens = vendorDevices.map(d => d.token);
    }
  }

  if (deviceTokens.length === 0) {
    console.log("[Ping API] POST: No devices to ping");
    return NextResponse.json({ pinged: 0, message: "No devices to ping" });
  }

  // Set ping request for all devices in database
  const now = new Date();
  console.log("[Ping API] POST: Setting ping requests for", deviceTokens.length, "devices");

  // Get device IDs from tokens (optimized query using indexed token field)
  const devicesToPing = await db.query.devices.findMany({
    where: inArray(devices.token, deviceTokens),
    columns: { id: true },
  });
  const deviceIds = devicesToPing.map(d => d.id);

  if (deviceIds.length > 0) {
    await db
      .update(devices)
      .set({ pingRequestedAt: now })
      .where(inArray(devices.id, deviceIds));

    console.log("[Ping API] POST: Updated pingRequestedAt for", deviceIds.length, "devices");
  }

  return NextResponse.json({
    pinged: deviceIds.length,
    message: `Ping requested for ${deviceIds.length} device(s). Devices will respond within 10 seconds.`
  });
}

// GET - Check if device is being pinged (devices poll this)
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const deviceToken = searchParams.get("deviceToken");

  console.log("[Ping API] GET request for device token:", deviceToken?.substring(0, 8) + "...");

  if (!deviceToken) {
    console.log("[Ping API] Error: Device token required");
    return NextResponse.json({ error: "Device token required" }, { status: 400 });
  }

  // Find device by token to validate (optimized query using indexed token field)
  const device = await db.query.devices.findFirst({
    where: eq(devices.token, deviceToken),
  });

  if (!device) {
    console.log("[Ping API] Error: Unknown device");
    return NextResponse.json({ error: "Unknown device" }, { status: 401 });
  }

  // Check if this device is being pinged (pingRequestedAt set and within 30 seconds)
  const now = new Date();
  const isPinged = device.pingRequestedAt !== null &&
    (now.getTime() - new Date(device.pingRequestedAt).getTime()) < 30000; // 30 second window

  console.log("[Ping API] Device check:", {
    deviceId: device.id,
    hasPingRequest: device.pingRequestedAt !== null,
    pingRequestedAt: device.pingRequestedAt,
    pingAge: device.pingRequestedAt ? now.getTime() - new Date(device.pingRequestedAt).getTime() : null,
    isPinged
  });

  if (isPinged) {
    // Clear the ping request (device will respond)
    await db
      .update(devices)
      .set({ pingRequestedAt: null })
      .where(eq(devices.id, device.id));

    console.log("[Ping API] Ping request cleared for device:", device.id);
  }

  return NextResponse.json({ pinged: isPinged });
}
