import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { feedbackDailyDeviceStats, feedbackHourlyDeviceStats, locations, devices } from "@/lib/db/schema";
import { and, eq, gte, lte, sql, isNotNull, inArray } from "drizzle-orm";
import { ratings } from "@/lib/db/schema";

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
  const primaryLocationId = searchParams.get("primaryLocationId"); // Primary location
  const secondaryLocationId = searchParams.get("secondaryLocationId"); // Sub location

  // Debug: Log date parameters
  console.log("[Analytics API] Date filters:", { startDate, endDate, primaryLocationId, secondaryLocationId });

  // Get vendor ID
  const { vendorId, error } = await getSelectedVendorId(session);
  if (error || !vendorId) {
    return NextResponse.json({ error: error || "No vendor selected" }, { status: 403 });
  }

  // Build where conditions
  const conditions = [eq(feedbackDailyDeviceStats.vendorId, vendorId)];

  if (startDate) {
    // Use date comparison for daily stats (day is a date field)
    conditions.push(gte(feedbackDailyDeviceStats.day, startDate));
  }
  if (endDate) {
    // Include the end date (day is a date field, so <= endDate includes that day)
    conditions.push(lte(feedbackDailyDeviceStats.day, endDate));
  }
  if (primaryLocationId) {
    conditions.push(eq(feedbackDailyDeviceStats.primaryLocationId, parseInt(primaryLocationId)));
  }
  if (secondaryLocationId) {
    conditions.push(eq(feedbackDailyDeviceStats.secondaryLocationId, parseInt(secondaryLocationId)));
  }

  const whereClause = and(...conditions);

  try {
    // 1. Overall KPIs (aggregated across all selected data)
    const overallStats = await db
      .select({
        totalCount: sql<number>`SUM(${feedbackDailyDeviceStats.totalCount})::int`,
        count1: sql<number>`SUM(${feedbackDailyDeviceStats.count1})::int`,
        count2: sql<number>`SUM(${feedbackDailyDeviceStats.count2})::int`,
        count3: sql<number>`SUM(${feedbackDailyDeviceStats.count3})::int`,
        count4: sql<number>`SUM(${feedbackDailyDeviceStats.count4})::int`,
        count5: sql<number>`SUM(${feedbackDailyDeviceStats.count5})::int`,
        lowCount: sql<number>`SUM(${feedbackDailyDeviceStats.lowCount})::int`,
        contactLowCount: sql<number>`SUM(${feedbackDailyDeviceStats.contactLowCount})::int`,
        avgRating: sql<number>`CASE
          WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
          THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
          ELSE 0
        END`,
      })
      .from(feedbackDailyDeviceStats)
      .where(whereClause);

    // 2. Daily trend data (for line chart)
    const dailyTrend = await db
      .select({
        day: feedbackDailyDeviceStats.day,
        totalCount: sql<number>`SUM(${feedbackDailyDeviceStats.totalCount})::int`,
        avgRating: sql<number>`CASE
          WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
          THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
          ELSE 0
        END`,
        lowCount: sql<number>`SUM(${feedbackDailyDeviceStats.lowCount})::int`,
      })
      .from(feedbackDailyDeviceStats)
      .where(whereClause)
      .groupBy(feedbackDailyDeviceStats.day)
      .orderBy(feedbackDailyDeviceStats.day);

    // 3. Floor-level stats (when hospital is selected, but not when a specific floor is selected)
    let floorStats: any[] = [];
    if (primaryLocationId && !secondaryLocationId) {
      const floorConditions = [eq(feedbackDailyDeviceStats.vendorId, vendorId)];
      if (startDate) {
        floorConditions.push(gte(feedbackDailyDeviceStats.day, startDate));
      }
      if (endDate) {
        floorConditions.push(lte(feedbackDailyDeviceStats.day, endDate));
      }
      floorConditions.push(eq(feedbackDailyDeviceStats.primaryLocationId, parseInt(primaryLocationId)));

      floorStats = await db
        .select({
          secondaryLocationId: feedbackDailyDeviceStats.secondaryLocationId,
          totalCount: sql<number>`SUM(${feedbackDailyDeviceStats.totalCount})::int`,
          count1: sql<number>`SUM(${feedbackDailyDeviceStats.count1})::int`,
          count2: sql<number>`SUM(${feedbackDailyDeviceStats.count2})::int`,
          count3: sql<number>`SUM(${feedbackDailyDeviceStats.count3})::int`,
          count4: sql<number>`SUM(${feedbackDailyDeviceStats.count4})::int`,
          count5: sql<number>`SUM(${feedbackDailyDeviceStats.count5})::int`,
          lowCount: sql<number>`SUM(${feedbackDailyDeviceStats.lowCount})::int`,
          contactLowCount: sql<number>`SUM(${feedbackDailyDeviceStats.contactLowCount})::int`,
          avgRating: sql<number>`CASE
            WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
            THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
            ELSE 0
          END`,
        })
        .from(feedbackDailyDeviceStats)
        .where(and(...floorConditions))
        .groupBy(feedbackDailyDeviceStats.secondaryLocationId)
        .orderBy(sql`SUM(${feedbackDailyDeviceStats.totalCount}) DESC`);
    }

    // 4. Device-level stats (when floor is selected)
    let deviceStats: any[] = [];
    if (secondaryLocationId) {
      deviceStats = await db
        .select({
          deviceId: feedbackDailyDeviceStats.deviceId,
          totalCount: sql<number>`SUM(${feedbackDailyDeviceStats.totalCount})::int`,
          count1: sql<number>`SUM(${feedbackDailyDeviceStats.count1})::int`,
          count2: sql<number>`SUM(${feedbackDailyDeviceStats.count2})::int`,
          count3: sql<number>`SUM(${feedbackDailyDeviceStats.count3})::int`,
          count4: sql<number>`SUM(${feedbackDailyDeviceStats.count4})::int`,
          count5: sql<number>`SUM(${feedbackDailyDeviceStats.count5})::int`,
          lowCount: sql<number>`SUM(${feedbackDailyDeviceStats.lowCount})::int`,
          avgRating: sql<number>`CASE
            WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
            THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
            ELSE 0
          END`,
        })
        .from(feedbackDailyDeviceStats)
        .where(whereClause)
        .groupBy(feedbackDailyDeviceStats.deviceId)
        .orderBy(sql`SUM(${feedbackDailyDeviceStats.totalCount}) DESC`);

      // Fetch device labels
      if (deviceStats.length > 0) {
        const deviceIds = deviceStats.map((d) => d.deviceId);
        const deviceDetails = await db.query.devices.findMany({
          where: inArray(devices.id, deviceIds),
          columns: { id: true, label: true },
        });
        const deviceMap = new Map(deviceDetails.map((d) => [d.id, d.label]));
        deviceStats = deviceStats.map((stat) => ({
          ...stat,
          deviceLabel: deviceMap.get(stat.deviceId) || `Device ${stat.deviceId}`,
        }));
      }
    }

    // 5. Fetch location names for floor stats
    if (floorStats.length > 0) {
      const locationIds = floorStats.map((f) => f.secondaryLocationId).filter((id): id is number => id !== null);
      if (locationIds.length > 0) {
        const locationDetails = await db.query.locations.findMany({
          where: inArray(locations.id, locationIds),
          columns: { id: true, name: true },
        });
        const locationMap = new Map(locationDetails.map((l) => [l.id, l.name]));
        floorStats = floorStats.map((stat) => ({
          ...stat,
          locationName: locationMap.get(stat.secondaryLocationId) || `Location ${stat.secondaryLocationId}`,
        }));
      }
    }

    // 6. Worst floor today (optional KPI)
    // Get worst performing sub-location for today
    // If no data for today, try to get worst from the selected date range
    const today = new Date().toISOString().split("T")[0];
    const worstFloorConditions = [
      eq(feedbackDailyDeviceStats.vendorId, vendorId),
      eq(feedbackDailyDeviceStats.day, today),
    ];

    if (primaryLocationId) {
      worstFloorConditions.push(eq(feedbackDailyDeviceStats.primaryLocationId, parseInt(primaryLocationId)));
    } else {
      // When no primary location selected, still filter to locations that have a primary location
      worstFloorConditions.push(isNotNull(feedbackDailyDeviceStats.primaryLocationId));
    }

    let worstFloorToday = await db
      .select({
        secondaryLocationId: feedbackDailyDeviceStats.secondaryLocationId,
        avgRating: sql<number>`CASE
          WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
          THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
          ELSE 0
        END`,
        totalCount: sql<number>`SUM(${feedbackDailyDeviceStats.totalCount})::int`,
      })
      .from(feedbackDailyDeviceStats)
      .where(and(...worstFloorConditions))
      .groupBy(feedbackDailyDeviceStats.secondaryLocationId)
      .having(sql`SUM(${feedbackDailyDeviceStats.totalCount}) > 0`)
      .orderBy(sql`CASE
        WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
        THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
        ELSE 999
      END ASC`)
      .limit(1);

    // If no data for today, try to get worst from the date range instead
    if (worstFloorToday.length === 0 && startDate && endDate) {
      const worstFloorConditionsRange = [
        eq(feedbackDailyDeviceStats.vendorId, vendorId),
        gte(feedbackDailyDeviceStats.day, startDate),
        lte(feedbackDailyDeviceStats.day, endDate),
      ];

      if (primaryLocationId) {
        worstFloorConditionsRange.push(eq(feedbackDailyDeviceStats.primaryLocationId, parseInt(primaryLocationId)));
      } else {
        worstFloorConditionsRange.push(isNotNull(feedbackDailyDeviceStats.primaryLocationId));
      }

      worstFloorToday = await db
        .select({
          secondaryLocationId: feedbackDailyDeviceStats.secondaryLocationId,
          avgRating: sql<number>`CASE
            WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
            THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
            ELSE 0
          END`,
          totalCount: sql<number>`SUM(${feedbackDailyDeviceStats.totalCount})::int`,
        })
        .from(feedbackDailyDeviceStats)
        .where(and(...worstFloorConditionsRange))
        .groupBy(feedbackDailyDeviceStats.secondaryLocationId)
        .having(sql`SUM(${feedbackDailyDeviceStats.totalCount}) > 0`)
        .orderBy(sql`CASE
          WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
          THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
          ELSE 999
        END ASC`)
        .limit(1);
    }

    // 7. Get heatmap data (hourly by floor) - query hourly stats table for time-of-day analysis
    let heatmapData: any[] = [];
    // Show heatmap if primary location is selected (with optional secondary location filter)
    if (primaryLocationId) {
      let locationIds: number[] = [];
      let locationMap: Map<number, string> = new Map();

      if (secondaryLocationId) {
        // If a specific secondary location is selected, only show that one
        const secondaryLocation = await db.query.locations.findFirst({
          where: and(
            eq(locations.id, parseInt(secondaryLocationId)),
            eq(locations.parentId, parseInt(primaryLocationId))
          ),
          columns: { id: true, name: true },
        });
        if (secondaryLocation) {
          locationIds = [secondaryLocation.id];
          locationMap.set(secondaryLocation.id, secondaryLocation.name);
        }
      } else {
        // Get all secondary locations under this primary location
        const secondaryLocations = await db.query.locations.findMany({
          where: eq(locations.parentId, parseInt(primaryLocationId)),
          columns: { id: true, name: true },
        });
        locationIds = secondaryLocations.map((l) => l.id);
        locationMap = new Map(secondaryLocations.map((l) => [l.id, l.name]));
      }

      if (locationIds.length > 0) {
        // Build conditions for hourly stats query
        // IMPORTANT: Use the same date filtering logic as the daily stats to ensure consistency
        const hourlyConditions = [
          eq(feedbackHourlyDeviceStats.vendorId, vendorId),
          eq(feedbackHourlyDeviceStats.primaryLocationId, parseInt(primaryLocationId)),
          inArray(feedbackHourlyDeviceStats.secondaryLocationId, locationIds),
        ];

        // Always apply date filtering - dates are passed as YYYY-MM-DD strings
        // IMPORTANT: Dates must be applied to ensure heatmap respects date range
        if (startDate) {
          // Parse YYYY-MM-DD string and set to start of day
          const [year, month, day] = startDate.split('-').map(Number);
          const startDateObj = new Date(year, month - 1, day, 0, 0, 0, 0);
          hourlyConditions.push(gte(feedbackHourlyDeviceStats.hour, startDateObj));
          console.log("[Analytics API] Heatmap startDate filter:", startDate, "->", startDateObj.toISOString());
        }
        if (endDate) {
          // Parse YYYY-MM-DD string and set to end of day
          const [year, month, day] = endDate.split('-').map(Number);
          const endDateObj = new Date(year, month - 1, day, 23, 59, 59, 999);
          hourlyConditions.push(lte(feedbackHourlyDeviceStats.hour, endDateObj));
          console.log("[Analytics API] Heatmap endDate filter:", endDate, "->", endDateObj.toISOString());
        }

        const heatmapStats = await db
          .select({
            secondaryLocationId: feedbackHourlyDeviceStats.secondaryLocationId,
            hour: sql<number>`EXTRACT(HOUR FROM ${feedbackHourlyDeviceStats.hour})::int`,
            totalCount: sql<number>`SUM(${feedbackHourlyDeviceStats.totalCount})::int`,
            avgRating: sql<number>`CASE
              WHEN SUM(${feedbackHourlyDeviceStats.totalCount}) > 0
              THEN SUM(${feedbackHourlyDeviceStats.avgRating} * ${feedbackHourlyDeviceStats.totalCount})::float / SUM(${feedbackHourlyDeviceStats.totalCount})::float
              ELSE 0
            END`,
            lowCount: sql<number>`SUM(${feedbackHourlyDeviceStats.lowCount})::int`,
          })
          .from(feedbackHourlyDeviceStats)
          .where(and(...hourlyConditions))
          .groupBy(
            feedbackHourlyDeviceStats.secondaryLocationId,
            sql`EXTRACT(HOUR FROM ${feedbackHourlyDeviceStats.hour})`
          )
          .orderBy(
            feedbackHourlyDeviceStats.secondaryLocationId,
            sql`EXTRACT(HOUR FROM ${feedbackHourlyDeviceStats.hour})`
          );

        heatmapData = heatmapStats
          .filter((stat) => stat.secondaryLocationId !== null)
          .map((stat) => ({
            locationId: stat.secondaryLocationId,
            locationName: locationMap.get(stat.secondaryLocationId!) || `Location ${stat.secondaryLocationId}`,
            hour: Number(stat.hour),
            totalCount: Number(stat.totalCount) || 0,
            avgRating: Number(stat.avgRating) || 0,
            lowCount: Number(stat.lowCount) || 0,
            negativePercent: stat.totalCount > 0 ? ((Number(stat.lowCount) / Number(stat.totalCount)) * 100) : 0,
          }));
      }
    }

    // 8. Get day-of-week heatmap data (for Daily Repeat Pattern)
    const dayOfWeekData = await db
      .select({
        dayOfWeek: sql<number>`EXTRACT(DOW FROM ${feedbackDailyDeviceStats.day})::int`,
        totalCount: sql<number>`SUM(${feedbackDailyDeviceStats.totalCount})::int`,
        avgRating: sql<number>`CASE
          WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
          THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
          ELSE 0
        END`,
        lowCount: sql<number>`SUM(${feedbackDailyDeviceStats.lowCount})::int`,
      })
      .from(feedbackDailyDeviceStats)
      .where(whereClause)
      .groupBy(sql`EXTRACT(DOW FROM ${feedbackDailyDeviceStats.day})`)
      .orderBy(sql`EXTRACT(DOW FROM ${feedbackDailyDeviceStats.day})`);

    // 9. Get hourly trend data (aggregated by hour across all days)
    const hourlyConditions = [eq(feedbackHourlyDeviceStats.vendorId, vendorId)];

    if (startDate) {
      const [year, month, day] = startDate.split('-').map(Number);
      const startDateObj = new Date(year, month - 1, day, 0, 0, 0, 0);
      hourlyConditions.push(gte(feedbackHourlyDeviceStats.hour, startDateObj));
    }
    if (endDate) {
      const [year, month, day] = endDate.split('-').map(Number);
      const endDateObj = new Date(year, month - 1, day, 23, 59, 59, 999);
      hourlyConditions.push(lte(feedbackHourlyDeviceStats.hour, endDateObj));
    }
    if (primaryLocationId) {
      hourlyConditions.push(eq(feedbackHourlyDeviceStats.primaryLocationId, parseInt(primaryLocationId)));
    }
    if (secondaryLocationId) {
      hourlyConditions.push(eq(feedbackHourlyDeviceStats.secondaryLocationId, parseInt(secondaryLocationId)));
    }

    const hourlyTrend = await db
      .select({
        hour: sql<number>`EXTRACT(HOUR FROM ${feedbackHourlyDeviceStats.hour})::int`,
        totalCount: sql<number>`SUM(${feedbackHourlyDeviceStats.totalCount})::int`,
        avgRating: sql<number>`CASE
          WHEN SUM(${feedbackHourlyDeviceStats.totalCount}) > 0
          THEN SUM(${feedbackHourlyDeviceStats.avgRating} * ${feedbackHourlyDeviceStats.totalCount})::float / SUM(${feedbackHourlyDeviceStats.totalCount})::float
          ELSE 0
        END`,
        lowCount: sql<number>`SUM(${feedbackHourlyDeviceStats.lowCount})::int`,
        contactLowCount: sql<number>`SUM(${feedbackHourlyDeviceStats.contactLowCount})::int`,
        // For median calculation, we need individual ratings - will calculate on frontend
        count1: sql<number>`SUM(${feedbackHourlyDeviceStats.count1})::int`,
        count2: sql<number>`SUM(${feedbackHourlyDeviceStats.count2})::int`,
        count3: sql<number>`SUM(${feedbackHourlyDeviceStats.count3})::int`,
        count4: sql<number>`SUM(${feedbackHourlyDeviceStats.count4})::int`,
        count5: sql<number>`SUM(${feedbackHourlyDeviceStats.count5})::int`,
      })
      .from(feedbackHourlyDeviceStats)
      .where(and(...hourlyConditions))
      .groupBy(sql`EXTRACT(HOUR FROM ${feedbackHourlyDeviceStats.hour})`)
      .orderBy(sql`EXTRACT(HOUR FROM ${feedbackHourlyDeviceStats.hour})`);

    // Calculate hourly KPIs
    let peakFeedbackHour: number | null = null;
    let worstRatingHour: number | null = null;
    let ratingStabilityIndex = 0;
    let feedbackPerHourAvg = 0;
    let medianResponseRating = 0;

    if (hourlyTrend.length > 0) {
      // Peak Feedback Hour (hour with highest totalCount)
      const peakHour = hourlyTrend.reduce((max, current) =>
        current.totalCount > max.totalCount ? current : max
      );
      peakFeedbackHour = Number(peakHour.hour);

      // Worst Rating Hour (hour with lowest avgRating, minimum 1 rating)
      // Filter out hours with 0 ratings to avoid showing hours with no data
      const hoursWithRatings = hourlyTrend.filter(h => Number(h.totalCount) > 0 && Number(h.avgRating) > 0);
      if (hoursWithRatings.length > 0) {
        const worstHour = hoursWithRatings.reduce((min, current) =>
          Number(current.avgRating) < Number(min.avgRating) ? current : min
        );
        worstRatingHour = Number(worstHour.hour);
      }

      // Rating Stability Index (variance of ratings across hours)
      const ratings = hourlyTrend.map(h => Number(h.avgRating)).filter(r => r > 0);
      if (ratings.length > 1) {
        const mean = ratings.reduce((sum, r) => sum + r, 0) / ratings.length;
        const variance = ratings.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / ratings.length;
        ratingStabilityIndex = Math.sqrt(variance); // Standard deviation
      }

      // Feedback per Hour Avg
      const totalFeedback = hourlyTrend.reduce((sum, h) => sum + Number(h.totalCount), 0);
      feedbackPerHourAvg = hourlyTrend.length > 0 ? totalFeedback / hourlyTrend.length : 0;

      // Median Response Rating (approximate from rating distribution)
      // Calculate median from count distribution
      const allRatings: number[] = [];
      hourlyTrend.forEach(h => {
        for (let i = 0; i < Number(h.count1); i++) allRatings.push(1);
        for (let i = 0; i < Number(h.count2); i++) allRatings.push(2);
        for (let i = 0; i < Number(h.count3); i++) allRatings.push(3);
        for (let i = 0; i < Number(h.count4); i++) allRatings.push(4);
        for (let i = 0; i < Number(h.count5); i++) allRatings.push(5);
      });
      if (allRatings.length > 0) {
        allRatings.sort((a, b) => a - b);
        const mid = Math.floor(allRatings.length / 2);
        medianResponseRating = allRatings.length % 2 === 0
          ? (allRatings[mid - 1] + allRatings[mid]) / 2
          : allRatings[mid];
      }
    }

    // 10. Get alerts (low ratings with contact from raw ratings - need to query ratings table)
    // For now, we'll use contactLowCount from daily stats, but for real-time alerts we'd query ratings
    // This is a simplified version - you might want to add a separate endpoint for real-time alerts

    const overall = overallStats[0] || {
      totalCount: 0,
      count1: 0,
      count2: 0,
      count3: 0,
      count4: 0,
      count5: 0,
      lowCount: 0,
      contactLowCount: 0,
      avgRating: 0,
    };

    return NextResponse.json({
      overall: {
        totalCount: Number(overall.totalCount) || 0,
        count1: Number(overall.count1) || 0,
        count2: Number(overall.count2) || 0,
        count3: Number(overall.count3) || 0,
        count4: Number(overall.count4) || 0,
        count5: Number(overall.count5) || 0,
        lowCount: Number(overall.lowCount) || 0,
        contactLowCount: Number(overall.contactLowCount) || 0,
        avgRating: Number(overall.avgRating) || 0,
        negativePercent: overall.totalCount > 0 ? ((Number(overall.lowCount) / Number(overall.totalCount)) * 100) : 0,
      },
      dailyTrend: dailyTrend.map((d) => ({
        day: d.day,
        totalCount: Number(d.totalCount) || 0,
        avgRating: Number(d.avgRating) || 0,
        lowCount: Number(d.lowCount) || 0,
        negativePercent: d.totalCount > 0 ? ((Number(d.lowCount) / Number(d.totalCount)) * 100) : 0,
      })),
      floorStats: floorStats.map((f) => ({
        locationId: f.secondaryLocationId,
        locationName: f.locationName || `Location ${f.secondaryLocationId}`,
        totalCount: Number(f.totalCount) || 0,
        count1: Number(f.count1) || 0,
        count2: Number(f.count2) || 0,
        count3: Number(f.count3) || 0,
        count4: Number(f.count4) || 0,
        count5: Number(f.count5) || 0,
        lowCount: Number(f.lowCount) || 0,
        contactLowCount: Number(f.contactLowCount) || 0,
        avgRating: Number(f.avgRating) || 0,
        negativePercent: f.totalCount > 0 ? ((Number(f.lowCount) / Number(f.totalCount)) * 100) : 0,
      })),
      deviceStats: deviceStats.map((d) => ({
        deviceId: d.deviceId,
        deviceLabel: d.deviceLabel,
        totalCount: Number(d.totalCount) || 0,
        count1: Number(d.count1) || 0,
        count2: Number(d.count2) || 0,
        count3: Number(d.count3) || 0,
        count4: Number(d.count4) || 0,
        count5: Number(d.count5) || 0,
        lowCount: Number(d.lowCount) || 0,
        avgRating: Number(d.avgRating) || 0,
        negativePercent: d.totalCount > 0 ? ((Number(d.lowCount) / Number(d.totalCount)) * 100) : 0,
      })),
      worstFloorToday: worstFloorToday.length > 0
        ? {
            locationId: worstFloorToday[0].secondaryLocationId,
            avgRating: Number(worstFloorToday[0].avgRating) || 0,
            totalCount: Number(worstFloorToday[0].totalCount) || 0,
          }
        : null,
      heatmap: heatmapData,
      dayOfWeekHeatmap: dayOfWeekData.map((d) => ({
        dayOfWeek: Number(d.dayOfWeek),
        dayName: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][Number(d.dayOfWeek)],
        avgRating: Number(d.avgRating) || 0,
        totalCount: Number(d.totalCount) || 0,
        negativePercent: d.totalCount > 0 ? ((Number(d.lowCount) / Number(d.totalCount)) * 100) : 0,
      })),
      hourlyTrend: hourlyTrend.map((h) => ({
        hour: Number(h.hour),
        totalCount: Number(h.totalCount) || 0,
        avgRating: Number(h.avgRating) || 0,
        lowCount: Number(h.lowCount) || 0,
        contactLowCount: Number(h.contactLowCount) || 0,
        negativePercent: h.totalCount > 0 ? ((Number(h.lowCount) / Number(h.totalCount)) * 100) : 0,
        count1: Number(h.count1) || 0,
        count2: Number(h.count2) || 0,
        count3: Number(h.count3) || 0,
        count4: Number(h.count4) || 0,
        count5: Number(h.count5) || 0,
      })),
      hourlyKPIs: {
        peakFeedbackHour,
        worstRatingHour,
        ratingStabilityIndex: Number(ratingStabilityIndex.toFixed(2)),
        feedbackPerHourAvg: Number(feedbackPerHourAvg.toFixed(1)),
        medianResponseRating: Number(medianResponseRating.toFixed(1)),
      },
    });
  } catch (error) {
    console.error("Error fetching analytics:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
