import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ratings, locations, devices } from "@/lib/db/schema";
import { and, eq, gte, lte, sql, isNotNull, inArray, desc } from "drizzle-orm";

export const maxDuration = 20;

async function getSelectedVendorId(session: any): Promise<{ vendorId: number | null; error?: string }> {
  if (session.user.role === "super_admin") {
    const selectedVendorId = session.user.selectedVendorId;
    if (!selectedVendorId) {
      return { vendorId: null, error: "No vendor selected" };
    }
    return { vendorId: parseInt(selectedVendorId) };
  }

  // Regular admin - use their vendorId
  if (!session.user.vendorId) {
    return { vendorId: null, error: "User has no vendor assigned" };
  }
  return { vendorId: parseInt(session.user.vendorId) };
}

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const primaryLocationId = searchParams.get("primaryLocationId");
  const secondaryLocationId = searchParams.get("secondaryLocationId");
  const limit = parseInt(searchParams.get("limit") || "50");

  // Get vendor ID
  const { vendorId, error } = await getSelectedVendorId(session);
  if (error || !vendorId) {
    return NextResponse.json({ error: error || "No vendor selected" }, { status: 403 });
  }

  // Build where conditions
  const conditions = [
    eq(ratings.vendorId, vendorId),
    sql`${ratings.score} <= 2`, // Low ratings only (1 or 2 stars)
    // Must have contact info - check for both NOT NULL and not empty string
    sql`${ratings.contact} IS NOT NULL AND TRIM(${ratings.contact}) != ''`,
  ];

  // Apply date filtering - use provided dates or show all data
  if (startDate) {
    // Parse YYYY-MM-DD string and set to start of day
    const [year, month, day] = startDate.split('-').map(Number);
    const startDateObj = new Date(year, month - 1, day, 0, 0, 0, 0);
    conditions.push(gte(ratings.createdAt, startDateObj));
  }
  if (endDate) {
    // Parse YYYY-MM-DD string and set to end of day
    const [year, month, day] = endDate.split('-').map(Number);
    const endDateObj = new Date(year, month - 1, day, 23, 59, 59, 999);
    conditions.push(lte(ratings.createdAt, endDateObj));
  }
  // If no dates provided, show all alerts (no date restriction)
  if (secondaryLocationId) {
    conditions.push(eq(ratings.locationId, parseInt(secondaryLocationId)));
  } else if (primaryLocationId) {
    // Get all secondary locations under this primary location
    const secondaryLocations = await db.query.locations.findMany({
      where: eq(locations.parentId, parseInt(primaryLocationId)),
      columns: { id: true },
    });
    if (secondaryLocations.length > 0) {
      const locationIds = secondaryLocations.map((l) => l.id);
      conditions.push(inArray(ratings.locationId, locationIds));
    } else {
      // No secondary locations, return empty
      return NextResponse.json({ alerts: [] });
    }
  }

  try {
    console.log("[Alerts API] Fetching alerts with conditions:", {
      vendorId,
      startDate,
      endDate,
      primaryLocationId,
      secondaryLocationId,
      limit,
      conditionCount: conditions.length,
    });

    // Debug: Check if there are any ratings matching the basic criteria
    const debugQuery = await db
      .select({
        total: sql<number>`COUNT(*)::int`,
        withContact: sql<number>`COUNT(*) FILTER (WHERE ${ratings.contact} IS NOT NULL AND TRIM(${ratings.contact}) != '')::int`,
        lowRating: sql<number>`COUNT(*) FILTER (WHERE ${ratings.score} <= 2)::int`,
        lowRatingWithContact: sql<number>`COUNT(*) FILTER (WHERE ${ratings.score} <= 2 AND ${ratings.contact} IS NOT NULL AND TRIM(${ratings.contact}) != '')::int`,
      })
      .from(ratings)
      .where(eq(ratings.vendorId, vendorId));

    console.log("[Alerts API] Debug stats for vendor:", debugQuery[0]);

    const alerts = await db
      .select({
        id: ratings.id,
        score: ratings.score,
        contact: ratings.contact,
        comment: ratings.comment,
        customerName: ratings.customerName,
        createdAt: ratings.createdAt,
        locationId: ratings.locationId,
        deviceId: ratings.deviceId,
      })
      .from(ratings)
      .where(and(...conditions))
      .orderBy(desc(ratings.createdAt))
      .limit(limit);

    console.log("[Alerts API] Found", alerts.length, "alerts matching all conditions");

    // Fetch location and device names
    const locationIds = [...new Set(alerts.map((a) => a.locationId))];
    const deviceIds = [...new Set(alerts.map((a) => a.deviceId))];

    const locationDetails = locationIds.length > 0
      ? await db.query.locations.findMany({
          where: inArray(locations.id, locationIds),
          columns: { id: true, name: true, parentId: true },
        })
      : [];

    const deviceDetails = deviceIds.length > 0
      ? await db.query.devices.findMany({
          where: inArray(devices.id, deviceIds),
          columns: { id: true, label: true },
        })
      : [];

    const locationMap = new Map(locationDetails.map((l) => [l.id, l]));
    const deviceMap = new Map(deviceDetails.map((d) => [d.id, d.label]));

    // Get primary location names
    const primaryLocationIds = [...new Set(locationDetails.map((l) => l.parentId).filter(Boolean))];
    const primaryLocations = primaryLocationIds.length > 0
      ? await db.query.locations.findMany({
          where: inArray(locations.id, primaryLocationIds as number[]),
          columns: { id: true, name: true },
        })
      : [];
    const primaryLocationMap = new Map(primaryLocations.map((l) => [l.id, l.name]));

    const alertsWithDetails = alerts.map((alert) => {
      const location = locationMap.get(alert.locationId);
      const primaryLocationName = location?.parentId ? primaryLocationMap.get(location.parentId) : null;

      return {
        id: alert.id,
        score: alert.score,
        contact: alert.contact,
        comment: alert.comment,
        customerName: alert.customerName,
        createdAt: alert.createdAt ? alert.createdAt.toISOString() : new Date().toISOString(),
        locationName: location?.name || "Unknown",
        primaryLocationName: primaryLocationName || null,
        deviceLabel: deviceMap.get(alert.deviceId) || "Unknown Device",
      };
    });

    return NextResponse.json({ alerts: alertsWithDetails });
  } catch (error) {
    console.error("Error fetching alerts:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
