import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ratings, devices, locations, userVendors } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq, desc, gte, lte, and, count, inArray } from "drizzle-orm";
import { recordRatingEvent } from "@/lib/jobs/recordRatingEvent";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20; // 20 seconds max (Vercel limit is 25s for Hobby, 60s for Pro)

const ratingPayloadSchema = z.object({
  deviceToken: z.string().uuid(),
  score: z.number().min(1).max(5),
  comment: z.string().max(1000).optional(),
  customerName: z.string().max(120).optional(),
  contact: z.string().max(160).optional(),
});

// POST - Submit a rating
export async function POST(req: Request) {
  const parsed = ratingPayloadSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  // Optimized: Use indexed token lookup instead of loading all devices
  const device = await db.query.devices.findFirst({
    where: eq(devices.token, parsed.data.deviceToken),
  });

  if (!device) {
    return NextResponse.json({ error: "Unknown device" }, { status: 401 });
  }

  // Get the location to determine primary location (parentId)
  const location = await db.query.locations.findFirst({
    where: eq(locations.id, device.locationId),
    columns: {
      id: true,
      parentId: true,
    },
  });

  const primaryLocationId = location?.parentId || null;
  const secondaryLocationId = device.locationId;
  const hasContact = !!(parsed.data.contact && parsed.data.contact.trim());

  // Insert rating
  const createdAt = new Date();
  await db.insert(ratings).values({
    deviceId: device.id,
    locationId: device.locationId,
    vendorId: device.vendorId,
    score: parsed.data.score,
    comment: parsed.data.comment,
    customerName: parsed.data.customerName,
    contact: parsed.data.contact,
    createdAt,
  });

  // Update hourly and daily stats
  try {
    await recordRatingEvent({
      score: parsed.data.score,
      deviceId: device.id,
      vendorId: device.vendorId,
      primaryLocationId,
      secondaryLocationId,
      hasContact,
      createdAt,
    });
  } catch (error) {
    // Log error but don't fail the rating submission
    console.error("[Ratings API] Error updating stats:", error);
  }

  return NextResponse.json({ ok: true });
}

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

// GET - List ratings (admin only, filtered by selected vendor)
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);

  // Get and validate selected vendor ID
  const { vendorId, error } = await getSelectedVendorId(session);

  if (error) {
    return NextResponse.json({ error }, { status: 403 });
  }

  if (!vendorId) {
    return NextResponse.json({
      data: [],
      pagination: {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      },
    });
  }

  const locationId = searchParams.get("locationId");
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "20");
  const offset = (page - 1) * limit;

  // Get all locations for this vendor
  const vendorLocations = await db.query.locations.findMany({
    where: eq(locations.vendorId, vendorId),
  });
  const locationIds = vendorLocations.map(loc => loc.id);

  if (locationIds.length === 0) {
    return NextResponse.json({
      data: [],
      pagination: {
        page,
        limit,
        total: 0,
        totalPages: 0,
      },
    });
  }

  // Build filter conditions
  const conditions = [inArray(ratings.locationId, locationIds)];

  if (locationId) {
    const requestedLocationId = parseInt(locationId);
    // Verify the requested location belongs to the vendor
    if (!locationIds.includes(requestedLocationId)) {
      return NextResponse.json({ error: "Location not found or access denied" }, { status: 403 });
    }
    conditions.push(eq(ratings.locationId, requestedLocationId));
  }

  if (startDate) {
    conditions.push(gte(ratings.createdAt, new Date(startDate)));
  }

  if (endDate) {
    // Add one day to endDate to include the entire end date
    const endDateObj = new Date(endDate);
    endDateObj.setHours(23, 59, 59, 999);
    conditions.push(lte(ratings.createdAt, endDateObj));
  }

  // Get total count for pagination
  const whereClause = and(...conditions);
  const [totalResult] = await db
    .select({ count: count() })
    .from(ratings)
    .where(whereClause);
  const total = totalResult?.count || 0;

  const allRatings = await db
    .select()
    .from(ratings)
    .where(whereClause)
    .orderBy(desc(ratings.createdAt))
    .limit(limit)
    .offset(offset);

  // Fetch related device and location data (optimized: only fetch needed IDs)
  const ratingDeviceIds = [...new Set(allRatings.map(r => r.deviceId))];
  const ratingLocationIds = [...new Set(allRatings.map(r => r.locationId))];

  const fetchedDevices = ratingDeviceIds.length > 0
    ? await db.query.devices.findMany({
        where: inArray(devices.id, ratingDeviceIds),
        columns: {
          id: true,
          label: true,
          locationId: true,
          vendorId: true,
        },
      })
    : [];
  const fetchedLocations = ratingLocationIds.length > 0
    ? vendorLocations.filter(loc => ratingLocationIds.includes(loc.id))
    : [];

  // Create lookup maps for O(1) access
  const deviceMap = new Map(fetchedDevices.map(d => [d.id, d]));
  const locationMap = new Map(fetchedLocations.map(l => [l.id, l]));

  const ratingsWithRelations = allRatings.map((rating) => ({
    ...rating,
    device: deviceMap.get(rating.deviceId) || null,
    location: locationMap.get(rating.locationId) || null,
  }));

  return NextResponse.json({
    data: ratingsWithRelations,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
}
