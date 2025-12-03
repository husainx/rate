/**
 * DEPRECATED: This route is now handled by Elysia at /api/analytics/alerts
 * See: src/lib/elysia/routes/analytics.ts
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ratings, locations, devices } from "@/lib/db/schema";
import { and, eq, gte, lte, sql, inArray, desc } from "drizzle-orm";
import { getSelectedVendorId } from "@/lib/api/vendor-access";

export const maxDuration = 20;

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
  const deviceId = searchParams.get("deviceId");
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
    sql`${ratings.contact} IS NOT NULL AND TRIM(${ratings.contact}) != ''`,
  ];

  // Apply date filtering
  if (startDate) {
    const [year, month, day] = startDate.split('-').map(Number);
    const startDateObj = new Date(year, month - 1, day, 0, 0, 0, 0);
    conditions.push(gte(ratings.createdAt, startDateObj));
  }
  if (endDate) {
    const [year, month, day] = endDate.split('-').map(Number);
    const endDateObj = new Date(year, month - 1, day, 23, 59, 59, 999);
    conditions.push(lte(ratings.createdAt, endDateObj));
  }

  // Handle location filtering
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
      return NextResponse.json({ alerts: [] });
    }
  }

  // Handle device filtering
  if (deviceId) {
    conditions.push(eq(ratings.deviceId, parseInt(deviceId)));
  }

  try {
    // Fetch alerts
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

    if (alerts.length === 0) {
      return NextResponse.json({ alerts: [] });
    }

    // Get unique IDs for batch fetching
    const locationIds = [...new Set(alerts.map((a) => a.locationId))];
    const deviceIds = [...new Set(alerts.map((a) => a.deviceId))];

    // Fetch location and device details in parallel
    const [locationDetails, deviceDetails] = await Promise.all([
      db.query.locations.findMany({
        where: inArray(locations.id, locationIds),
        columns: { id: true, name: true, parentId: true },
      }),
      db.query.devices.findMany({
        where: inArray(devices.id, deviceIds),
        columns: { id: true, label: true },
      }),
    ]);

    const locationMap = new Map(locationDetails.map((l) => [l.id, l]));
    const deviceMap = new Map(deviceDetails.map((d) => [d.id, d.label]));

    // Get primary location names in one query
    const primaryLocationIds = [...new Set(locationDetails.map((l) => l.parentId).filter(Boolean))] as number[];
    let primaryLocationMap = new Map<number, string>();

    if (primaryLocationIds.length > 0) {
      const primaryLocations = await db.query.locations.findMany({
        where: inArray(locations.id, primaryLocationIds),
        columns: { id: true, name: true },
      });
      primaryLocationMap = new Map(primaryLocations.map((l) => [l.id, l.name]));
    }

    // Build response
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

    return NextResponse.json({ alerts: alertsWithDetails     });
  } catch (error) {
    console.error("Error fetching alerts:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
*/
