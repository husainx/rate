import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices, locations, vendors, userVendors, deviceProfiles } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq, and, inArray, count } from "drizzle-orm";
import { generatePairingPin } from "@/lib/utils";
import { randomUUID } from "crypto";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20; // 20 seconds max (Vercel limit is 25s for Hobby, 60s for Pro)

const createDeviceSchema = z.object({
  locationId: z.number(),
  label: z.string().min(1).max(80),
  deviceProfileId: z.number().optional(),
});

const updateDeviceSchema = z.object({
  id: z.number(),
  label: z.string().min(1).max(80).optional(),
  locationId: z.number().optional(),
  active: z.boolean().optional(),
  deviceProfileId: z.number().optional().nullable(),
});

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
    // Check if user has access to this vendor via userVendors junction table
    const userVendorAssociation = await db.query.userVendors.findFirst({
      where: and(
        eq(userVendors.userId, userId),
        eq(userVendors.vendorId, selectedVendorId)
      ),
    });

    // Also check if user's primary vendorId matches
    const userPrimaryVendorId = session.user.vendorId ? parseInt(session.user.vendorId) : null;
    const hasAccess = userVendorAssociation !== undefined || userPrimaryVendorId === selectedVendorId;

    if (!hasAccess) {
      return { vendorId: null, error: "You do not have access to the selected vendor" };
    }

    return { vendorId: selectedVendorId };
  } else {
    // Regular admin - can only access their own vendor
    const userVendorId = session.user.vendorId ? parseInt(session.user.vendorId) : null;
    if (userVendorId !== selectedVendorId) {
      return { vendorId: null, error: "You can only access your own vendor" };
    }
    return { vendorId: selectedVendorId };
  }
}

// GET - List all devices (admin only, filtered by vendor)
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isSuperAdmin = session.user.role === "super_admin";

  // For super admin, return all devices if no selected vendor
  if (isSuperAdmin && !session.user.selectedVendorId) {
    const allDevices = await db.query.devices.findMany({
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
    return NextResponse.json(allDevices);
  }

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

  if (locationIds.length === 0) {
    return NextResponse.json([]);
  }

  // Get devices for vendor locations using inArray
  const allDevices = await db.query.devices.findMany({
    where: inArray(devices.locationId, locationIds),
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

  let body;
  try {
    body = await req.json();
  } catch (error) {
    return NextResponse.json({ error: "Invalid JSON in request body" }, { status: 400 });
  }

  const parsed = createDeviceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  // Verify location exists
  const location = await db.query.locations.findFirst({
    where: eq(locations.id, parsed.data.locationId),
  });
  if (!location) {
    return NextResponse.json({ error: "Location not found" }, { status: 404 });
  }

  // Get and validate selected vendor ID from session
  const { vendorId: selectedVendorId, error: vendorError } = await getSelectedVendorId(session);

  if (vendorError) {
    return NextResponse.json({ error: vendorError }, { status: 403 });
  }

  // Verify location belongs to the selected vendor
  if (location.vendorId !== selectedVendorId) {
    return NextResponse.json({
      error: "Location does not belong to the selected vendor"
    }, { status: 403 });
  }

  // Verify location is not a primary level location (must have a parent)
  if (location.parentId === null) {
    return NextResponse.json({
      error: "Devices cannot be assigned to primary level locations. Please select a sub-location."
    }, { status: 400 });
  }

  const vendorId = selectedVendorId;

  // Check maxDevices limit
  if (!vendorId) {
    return NextResponse.json({ error: "Invalid vendor" }, { status: 400 });
  }

  // If deviceProfileId is provided, verify it belongs to the vendor
  if (parsed.data.deviceProfileId) {
    const profile = await db.query.deviceProfiles.findFirst({
      where: eq(deviceProfiles.id, parsed.data.deviceProfileId),
    });
    if (!profile) {
      return NextResponse.json({ error: "Device profile not found" }, { status: 404 });
    }
    if (profile.vendorId !== vendorId) {
      return NextResponse.json({
        error: "Device profile does not belong to the selected vendor"
      }, { status: 403 });
    }
  }

  const vendor = await db.query.vendors.findFirst({
    where: eq(vendors.id, vendorId),
  });
  if (vendor?.maxDevices !== null && vendor?.maxDevices !== undefined) {
    // Get all locations for this vendor
    const vendorLocations = await db.query.locations.findMany({
      where: eq(locations.vendorId, vendorId),
    });
    const locationIds = vendorLocations.map(loc => loc.id);

    if (locationIds.length > 0) {
      const [deviceCountResult] = await db
        .select({ count: count() })
        .from(devices)
        .where(inArray(devices.locationId, locationIds));
      const currentDeviceCount = deviceCountResult?.count || 0;
      if (currentDeviceCount >= vendor.maxDevices) {
        return NextResponse.json(
          { error: `Maximum device limit reached (${vendor.maxDevices}). Cannot create more devices.` },
          { status: 403 }
        );
      }
    }
  }

  const pairingCode = Math.random().toString(36).substring(2, 12).toUpperCase();
  const pairingPin = generatePairingPin();
  const pairingToken = randomUUID();
  const pairingTokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

  const [device] = await db
    .insert(devices)
    .values({
      vendorId: vendorId,
      locationId: parsed.data.locationId,
      label: parsed.data.label,
      deviceProfileId: parsed.data.deviceProfileId || null,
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

  let body;
  try {
    body = await req.json();
  } catch (error) {
    return NextResponse.json({ error: "Invalid JSON in request body" }, { status: 400 });
  }

  const parsed = updateDeviceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const { id, ...updates } = parsed.data;

  // Verify device exists
  const device = await db.query.devices.findFirst({
    where: eq(devices.id, id),
    with: {
      location: true,
    },
  });
  if (!device || !device.location) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }

  // Get and validate selected vendor ID from session
  const { vendorId: selectedVendorId, error: vendorError } = await getSelectedVendorId(session);

  if (vendorError) {
    return NextResponse.json({ error: vendorError }, { status: 403 });
  }

  // Verify device belongs to a location owned by the selected vendor
  if ((device.location as any).vendorId !== selectedVendorId) {
    return NextResponse.json({
      error: "Device does not belong to the selected vendor"
    }, { status: 403 });
  }

  // If locationId is being updated, verify the new location belongs to the same vendor
  if (updates.locationId !== undefined) {
    const newLocation = await db.query.locations.findFirst({
      where: eq(locations.id, updates.locationId),
    });
    if (!newLocation || newLocation.vendorId !== selectedVendorId) {
      return NextResponse.json({
        error: "Location does not belong to the selected vendor"
      }, { status: 403 });
    }
    // Verify new location is not a primary level location (must have a parent)
    if (newLocation.parentId === null) {
      return NextResponse.json({
        error: "Devices cannot be assigned to primary level locations. Please select a sub-location."
      }, { status: 400 });
    }
  }

  // If deviceProfileId is being updated, verify it belongs to the vendor
  if (updates.deviceProfileId !== undefined) {
    if (updates.deviceProfileId !== null) {
      const profile = await db.query.deviceProfiles.findFirst({
        where: eq(deviceProfiles.id, updates.deviceProfileId),
      });
      if (!profile) {
        return NextResponse.json({ error: "Device profile not found" }, { status: 404 });
      }
      if (profile.vendorId !== selectedVendorId) {
        return NextResponse.json({
          error: "Device profile does not belong to the selected vendor"
        }, { status: 403 });
      }
    }
  }

  const updateData: any = { ...updates };
  if (updates.deviceProfileId !== undefined) {
    updateData.deviceProfileId = updates.deviceProfileId;
  }

  const [updated] = await db
    .update(devices)
    .set(updateData)
    .where(eq(devices.id, id))
    .returning();

  return NextResponse.json(updated);
}
