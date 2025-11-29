import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { feedbackDailyDeviceStats, feedbackHourlyDeviceStats, locations, devices, ratings } from "@/lib/db/schema";
import { and, eq, gte, lte, sql, isNotNull, inArray, desc } from "drizzle-orm";
import { getSelectedVendorId } from "@/lib/api/vendor-access";
import { requireAuth } from "../app";
import { auth } from "@/lib/auth";

function parseDateRange(startDate: string | null, endDate: string | null) {
  let startDateObj: Date | null = null;
  let endDateObj: Date | null = null;

  if (startDate) {
    const [year, month, day] = startDate.split('-').map(Number);
    startDateObj = new Date(year, month - 1, day, 0, 0, 0, 0);
  }
  if (endDate) {
    const [year, month, day] = endDate.split('-').map(Number);
    endDateObj = new Date(year, month - 1, day, 23, 59, 59, 999);
  }

  return { startDateObj, endDateObj };
}

export const analyticsRoutes = new Elysia({ prefix: "/analytics" })
  .derive(async ({ request }) => {
    const session = await auth();
    return { session };
  })
  .get("/", async ({ session, query }) => {
    const authSession = requireAuth(session);
    const startDate = query.startDate || null;
    const endDate = query.endDate || null;
    const primaryLocationId = query.primaryLocationId || null;
    const secondaryLocationId = query.secondaryLocationId || null;
    const deviceId = query.deviceId || null;

    const { vendorId, error } = await getSelectedVendorId(authSession);
    if (error || !vendorId) {
      throw new Error(error || "No vendor selected");
    }

    const { startDateObj, endDateObj } = parseDateRange(startDate, endDate);

    // Build where conditions for daily stats
    const conditions = [eq(feedbackDailyDeviceStats.vendorId, vendorId)];
    if (startDate) conditions.push(gte(feedbackDailyDeviceStats.day, startDate));
    if (endDate) conditions.push(lte(feedbackDailyDeviceStats.day, endDate));
    if (primaryLocationId) conditions.push(eq(feedbackDailyDeviceStats.primaryLocationId, parseInt(primaryLocationId)));
    if (secondaryLocationId) conditions.push(eq(feedbackDailyDeviceStats.secondaryLocationId, parseInt(secondaryLocationId)));
    if (deviceId) conditions.push(eq(feedbackDailyDeviceStats.deviceId, parseInt(deviceId)));

    const whereClause = and(...conditions);

    // Build hourly conditions once
    const hourlyConditions = [eq(feedbackHourlyDeviceStats.vendorId, vendorId)];
    if (startDateObj) hourlyConditions.push(gte(feedbackHourlyDeviceStats.hour, startDateObj));
    if (endDateObj) hourlyConditions.push(lte(feedbackHourlyDeviceStats.hour, endDateObj));
    if (primaryLocationId) hourlyConditions.push(eq(feedbackHourlyDeviceStats.primaryLocationId, parseInt(primaryLocationId)));
    if (secondaryLocationId) hourlyConditions.push(eq(feedbackHourlyDeviceStats.secondaryLocationId, parseInt(secondaryLocationId)));
    if (deviceId) hourlyConditions.push(eq(feedbackHourlyDeviceStats.deviceId, parseInt(deviceId)));

    try {
      // ========== PHASE 1: Parallel core queries ==========
      const [overallStats, dailyTrend, dayOfWeekData, hourlyTrend] = await Promise.all([
        // 1. Overall KPIs
        db.select({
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
        }).from(feedbackDailyDeviceStats).where(whereClause),

        // 2. Daily trend
        db.select({
          day: feedbackDailyDeviceStats.day,
          totalCount: sql<number>`SUM(${feedbackDailyDeviceStats.totalCount})::int`,
          avgRating: sql<number>`CASE
            WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
            THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
            ELSE 0
          END`,
          lowCount: sql<number>`SUM(${feedbackDailyDeviceStats.lowCount})::int`,
        }).from(feedbackDailyDeviceStats)
          .where(whereClause)
          .groupBy(feedbackDailyDeviceStats.day)
          .orderBy(feedbackDailyDeviceStats.day),

        // 3. Day-of-week data
        db.select({
          dayOfWeek: sql<number>`EXTRACT(DOW FROM ${feedbackDailyDeviceStats.day})::int`,
          totalCount: sql<number>`SUM(${feedbackDailyDeviceStats.totalCount})::int`,
          avgRating: sql<number>`CASE
            WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
            THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
            ELSE 0
          END`,
          lowCount: sql<number>`SUM(${feedbackDailyDeviceStats.lowCount})::int`,
        }).from(feedbackDailyDeviceStats)
          .where(whereClause)
          .groupBy(sql`EXTRACT(DOW FROM ${feedbackDailyDeviceStats.day})`)
          .orderBy(sql`EXTRACT(DOW FROM ${feedbackDailyDeviceStats.day})`),

        // 4. Hourly trend
        db.select({
          hour: sql<number>`EXTRACT(HOUR FROM ${feedbackHourlyDeviceStats.hour})::int`,
          totalCount: sql<number>`SUM(${feedbackHourlyDeviceStats.totalCount})::int`,
          avgRating: sql<number>`CASE
            WHEN SUM(${feedbackHourlyDeviceStats.totalCount}) > 0
            THEN SUM(${feedbackHourlyDeviceStats.avgRating} * ${feedbackHourlyDeviceStats.totalCount})::float / SUM(${feedbackHourlyDeviceStats.totalCount})::float
            ELSE 0
          END`,
          lowCount: sql<number>`SUM(${feedbackHourlyDeviceStats.lowCount})::int`,
          contactLowCount: sql<number>`SUM(${feedbackHourlyDeviceStats.contactLowCount})::int`,
          count1: sql<number>`SUM(${feedbackHourlyDeviceStats.count1})::int`,
          count2: sql<number>`SUM(${feedbackHourlyDeviceStats.count2})::int`,
          count3: sql<number>`SUM(${feedbackHourlyDeviceStats.count3})::int`,
          count4: sql<number>`SUM(${feedbackHourlyDeviceStats.count4})::int`,
          count5: sql<number>`SUM(${feedbackHourlyDeviceStats.count5})::int`,
        }).from(feedbackHourlyDeviceStats)
          .where(and(...hourlyConditions))
          .groupBy(sql`EXTRACT(HOUR FROM ${feedbackHourlyDeviceStats.hour})`)
          .orderBy(sql`EXTRACT(HOUR FROM ${feedbackHourlyDeviceStats.hour})`),
      ]);

      // ========== PHASE 2: Conditional queries (parallel where applicable) ==========
      const phase2Promises: Promise<any>[] = [];
      let floorStatsIndex = -1;
      let deviceStatsIndex = -1;
      let worstFloorIndex = -1;
      let heatmapIndex = -1;

      // Floor stats (when hospital selected but not floor)
      if (primaryLocationId && !secondaryLocationId) {
        const floorConditions = [
          eq(feedbackDailyDeviceStats.vendorId, vendorId),
          eq(feedbackDailyDeviceStats.primaryLocationId, parseInt(primaryLocationId)),
        ];
        if (startDate) floorConditions.push(gte(feedbackDailyDeviceStats.day, startDate));
        if (endDate) floorConditions.push(lte(feedbackDailyDeviceStats.day, endDate));

        floorStatsIndex = phase2Promises.length;
        phase2Promises.push(
          db.select({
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
          }).from(feedbackDailyDeviceStats)
            .where(and(...floorConditions))
            .groupBy(feedbackDailyDeviceStats.secondaryLocationId)
            .orderBy(sql`SUM(${feedbackDailyDeviceStats.totalCount}) DESC`)
        );
      }

      // Device stats (when floor is selected)
      if (secondaryLocationId) {
        deviceStatsIndex = phase2Promises.length;
        phase2Promises.push(
          db.select({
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
          }).from(feedbackDailyDeviceStats)
            .where(whereClause)
            .groupBy(feedbackDailyDeviceStats.deviceId)
            .orderBy(sql`SUM(${feedbackDailyDeviceStats.totalCount}) DESC`)
        );
      }

      // Worst floor query
      const today = new Date().toISOString().split("T")[0];
      const worstFloorConditions = [
        eq(feedbackDailyDeviceStats.vendorId, vendorId),
        eq(feedbackDailyDeviceStats.day, today),
      ];
      if (primaryLocationId) {
        worstFloorConditions.push(eq(feedbackDailyDeviceStats.primaryLocationId, parseInt(primaryLocationId)));
      } else {
        worstFloorConditions.push(isNotNull(feedbackDailyDeviceStats.primaryLocationId));
      }

      worstFloorIndex = phase2Promises.length;
      phase2Promises.push(
        db.select({
          secondaryLocationId: feedbackDailyDeviceStats.secondaryLocationId,
          avgRating: sql<number>`CASE
            WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
            THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
            ELSE 0
          END`,
          totalCount: sql<number>`SUM(${feedbackDailyDeviceStats.totalCount})::int`,
        }).from(feedbackDailyDeviceStats)
          .where(and(...worstFloorConditions))
          .groupBy(feedbackDailyDeviceStats.secondaryLocationId)
          .having(sql`SUM(${feedbackDailyDeviceStats.totalCount}) > 0`)
          .orderBy(sql`CASE
            WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
            THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
            ELSE 999
          END ASC`)
          .limit(1)
      );

      // Heatmap data (when primary location selected)
      if (primaryLocationId) {
        heatmapIndex = phase2Promises.length;

        // Get location IDs first (need this to build query)
        const locationQueryPromise = secondaryLocationId
          ? db.query.locations.findFirst({
              where: and(
                eq(locations.id, parseInt(secondaryLocationId)),
                eq(locations.parentId, parseInt(primaryLocationId))
              ),
              columns: { id: true, name: true },
            }).then(loc => loc ? [{ id: loc.id, name: loc.name }] : [])
          : db.query.locations.findMany({
              where: eq(locations.parentId, parseInt(primaryLocationId)),
              columns: { id: true, name: true },
            });

        phase2Promises.push(locationQueryPromise);
      }

      // Execute phase 2 queries in parallel
      const phase2Results = phase2Promises.length > 0 ? await Promise.all(phase2Promises) : [];

      // Extract results
      let floorStats: any[] = floorStatsIndex >= 0 ? phase2Results[floorStatsIndex] : [];
      let deviceStats: any[] = deviceStatsIndex >= 0 ? phase2Results[deviceStatsIndex] : [];
      let worstFloorToday: any[] = worstFloorIndex >= 0 ? phase2Results[worstFloorIndex] : [];
      const heatmapLocations: { id: number; name: string }[] = heatmapIndex >= 0 ? phase2Results[heatmapIndex] : [];

      // ========== PHASE 3: Dependent queries (location names, heatmap data) ==========
      const phase3Promises: Promise<any>[] = [];
      let heatmapDataIndex = -1;
      let floorLocationNamesIndex = -1;
      let deviceLabelsIndex = -1;
      let worstFloorFallbackIndex = -1;

      // Heatmap stats query (depends on location IDs from phase 2)
      let heatmapData: any[] = [];
      const locationMap = new Map(heatmapLocations.map(l => [l.id, l.name]));

      if (primaryLocationId && heatmapLocations.length > 0) {
        const locationIds = heatmapLocations.map(l => l.id);
        const heatmapConditions = [
          eq(feedbackHourlyDeviceStats.vendorId, vendorId),
          eq(feedbackHourlyDeviceStats.primaryLocationId, parseInt(primaryLocationId)),
          inArray(feedbackHourlyDeviceStats.secondaryLocationId, locationIds),
        ];
        if (startDateObj) heatmapConditions.push(gte(feedbackHourlyDeviceStats.hour, startDateObj));
        if (endDateObj) heatmapConditions.push(lte(feedbackHourlyDeviceStats.hour, endDateObj));

        heatmapDataIndex = phase3Promises.length;
        phase3Promises.push(
          db.select({
            secondaryLocationId: feedbackHourlyDeviceStats.secondaryLocationId,
            hour: sql<number>`EXTRACT(HOUR FROM ${feedbackHourlyDeviceStats.hour})::int`,
            totalCount: sql<number>`SUM(${feedbackHourlyDeviceStats.totalCount})::int`,
            avgRating: sql<number>`CASE
              WHEN SUM(${feedbackHourlyDeviceStats.totalCount}) > 0
              THEN SUM(${feedbackHourlyDeviceStats.avgRating} * ${feedbackHourlyDeviceStats.totalCount})::float / SUM(${feedbackHourlyDeviceStats.totalCount})::float
              ELSE 0
            END`,
            lowCount: sql<number>`SUM(${feedbackHourlyDeviceStats.lowCount})::int`,
          }).from(feedbackHourlyDeviceStats)
            .where(and(...heatmapConditions))
            .groupBy(
              feedbackHourlyDeviceStats.secondaryLocationId,
              sql`EXTRACT(HOUR FROM ${feedbackHourlyDeviceStats.hour})`
            )
            .orderBy(
              feedbackHourlyDeviceStats.secondaryLocationId,
              sql`EXTRACT(HOUR FROM ${feedbackHourlyDeviceStats.hour})`
            )
        );
      }

      // Floor location names
      if (floorStats.length > 0) {
        const locationIds = floorStats.map(f => f.secondaryLocationId).filter((id): id is number => id !== null);
        if (locationIds.length > 0) {
          floorLocationNamesIndex = phase3Promises.length;
          phase3Promises.push(
            db.query.locations.findMany({
              where: inArray(locations.id, locationIds),
              columns: { id: true, name: true },
            })
          );
        }
      }

      // Device labels
      if (deviceStats.length > 0) {
        const deviceIds = deviceStats.map(d => d.deviceId);
        deviceLabelsIndex = phase3Promises.length;
        phase3Promises.push(
          db.query.devices.findMany({
            where: inArray(devices.id, deviceIds),
            columns: { id: true, label: true },
          })
        );
      }

      // Worst floor fallback (if no data for today)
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

        worstFloorFallbackIndex = phase3Promises.length;
        phase3Promises.push(
          db.select({
            secondaryLocationId: feedbackDailyDeviceStats.secondaryLocationId,
            avgRating: sql<number>`CASE
              WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
              THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
              ELSE 0
            END`,
            totalCount: sql<number>`SUM(${feedbackDailyDeviceStats.totalCount})::int`,
          }).from(feedbackDailyDeviceStats)
            .where(and(...worstFloorConditionsRange))
            .groupBy(feedbackDailyDeviceStats.secondaryLocationId)
            .having(sql`SUM(${feedbackDailyDeviceStats.totalCount}) > 0`)
            .orderBy(sql`CASE
              WHEN SUM(${feedbackDailyDeviceStats.totalCount}) > 0
              THEN SUM(${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount})::float / SUM(${feedbackDailyDeviceStats.totalCount})::float
              ELSE 999
            END ASC`)
            .limit(1)
        );
      }

      // Execute phase 3 queries in parallel
      const phase3Results = phase3Promises.length > 0 ? await Promise.all(phase3Promises) : [];

      // Process heatmap data
      if (heatmapDataIndex >= 0) {
        const heatmapStats = phase3Results[heatmapDataIndex];
        heatmapData = heatmapStats
          .filter((stat: any) => stat.secondaryLocationId !== null)
          .map((stat: any) => ({
            locationId: stat.secondaryLocationId,
            locationName: locationMap.get(stat.secondaryLocationId!) || `Location ${stat.secondaryLocationId}`,
            hour: Number(stat.hour),
            totalCount: Number(stat.totalCount) || 0,
            avgRating: Number(stat.avgRating) || 0,
            lowCount: Number(stat.lowCount) || 0,
            negativePercent: stat.totalCount > 0 ? ((Number(stat.lowCount) / Number(stat.totalCount)) * 100) : 0,
          }));
      }

      // Add location names to floor stats
      if (floorLocationNamesIndex >= 0) {
        const locationDetails = phase3Results[floorLocationNamesIndex];
        const floorLocationMap = new Map(locationDetails.map((l: any) => [l.id, l.name]));
        floorStats = floorStats.map((stat: any) => ({
          ...stat,
          locationName: floorLocationMap.get(stat.secondaryLocationId) || `Location ${stat.secondaryLocationId}`,
        }));
      }

      // Add labels to device stats
      if (deviceLabelsIndex >= 0) {
        const deviceDetails = phase3Results[deviceLabelsIndex];
        const deviceLabelMap = new Map(deviceDetails.map((d: any) => [d.id, d.label]));
        deviceStats = deviceStats.map((stat: any) => ({
          ...stat,
          deviceLabel: deviceLabelMap.get(stat.deviceId) || `Device ${stat.deviceId}`,
        }));
      }

      // Use fallback worst floor if needed
      if (worstFloorFallbackIndex >= 0) {
        worstFloorToday = phase3Results[worstFloorFallbackIndex];
      }

      // ========== Calculate hourly KPIs ==========
      let peakFeedbackHour: number | null = null;
      let worstRatingHour: number | null = null;
      let ratingStabilityIndex = 0;
      let feedbackPerHourAvg = 0;
      let medianResponseRating = 0;

      if (hourlyTrend.length > 0) {
        // Peak Feedback Hour
        const peakHour = hourlyTrend.reduce((max, current) =>
          current.totalCount > max.totalCount ? current : max
        );
        peakFeedbackHour = Number(peakHour.hour);

        // Worst Rating Hour
        const hoursWithRatings = hourlyTrend.filter(h => Number(h.totalCount) > 0 && Number(h.avgRating) > 0);
        if (hoursWithRatings.length > 0) {
          const worstHour = hoursWithRatings.reduce((min, current) =>
            Number(current.avgRating) < Number(min.avgRating) ? current : min
          );
          worstRatingHour = Number(worstHour.hour);
        }

        // Rating Stability Index
        const ratings = hourlyTrend.map(h => Number(h.avgRating)).filter(r => r > 0);
        if (ratings.length > 1) {
          const mean = ratings.reduce((sum, r) => sum + r, 0) / ratings.length;
          const variance = ratings.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / ratings.length;
          ratingStabilityIndex = Math.sqrt(variance);
        }

        // Feedback per Hour Avg
        const totalFeedback = hourlyTrend.reduce((sum, h) => sum + Number(h.totalCount), 0);
        feedbackPerHourAvg = hourlyTrend.length > 0 ? totalFeedback / hourlyTrend.length : 0;

        // Median Response Rating (approximate from distribution)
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

      // ========== Build response ==========
      const overall = overallStats[0] || {
        totalCount: 0, count1: 0, count2: 0, count3: 0, count4: 0, count5: 0,
        lowCount: 0, contactLowCount: 0, avgRating: 0,
      };

      return {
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
        dailyTrend: dailyTrend.map(d => ({
          day: d.day,
          totalCount: Number(d.totalCount) || 0,
          avgRating: Number(d.avgRating) || 0,
          lowCount: Number(d.lowCount) || 0,
          negativePercent: d.totalCount > 0 ? ((Number(d.lowCount) / Number(d.totalCount)) * 100) : 0,
        })),
        floorStats: floorStats.map(f => ({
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
        deviceStats: deviceStats.map(d => ({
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
        worstFloorToday: worstFloorToday.length > 0 ? {
          locationId: worstFloorToday[0].secondaryLocationId,
          avgRating: Number(worstFloorToday[0].avgRating) || 0,
          totalCount: Number(worstFloorToday[0].totalCount) || 0,
        } : null,
        heatmap: heatmapData,
        dayOfWeekHeatmap: dayOfWeekData.map(d => ({
          dayOfWeek: Number(d.dayOfWeek),
          dayName: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][Number(d.dayOfWeek)],
          avgRating: Number(d.avgRating) || 0,
          totalCount: Number(d.totalCount) || 0,
          negativePercent: d.totalCount > 0 ? ((Number(d.lowCount) / Number(d.totalCount)) * 100) : 0,
        })),
        hourlyTrend: hourlyTrend.map(h => ({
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
      };
    } catch (error) {
      console.error("Error fetching analytics:", error);
      throw error;
    }
  }, {
    query: t.Optional(t.Object({
      startDate: t.Optional(t.String()),
      endDate: t.Optional(t.String()),
      primaryLocationId: t.Optional(t.String()),
      secondaryLocationId: t.Optional(t.String()),
      deviceId: t.Optional(t.String()),
    })),
  })
  .get("/alerts", async ({ session, query }) => {
    const authSession = requireAuth(session);
    const startDate = query.startDate || null;
    const endDate = query.endDate || null;
    const primaryLocationId = query.primaryLocationId || null;
    const secondaryLocationId = query.secondaryLocationId || null;
    const deviceId = query.deviceId || null;
    const limit = parseInt(query.limit || "50");

    const { vendorId, error } = await getSelectedVendorId(authSession);
    if (error || !vendorId) {
      throw new Error(error || "No vendor selected");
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
        return { alerts: [] };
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
        return { alerts: [] };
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

      return { alerts: alertsWithDetails };
    } catch (error) {
      console.error("Error fetching alerts:", error);
      throw error;
    }
  }, {
    query: t.Optional(t.Object({
      startDate: t.Optional(t.String()),
      endDate: t.Optional(t.String()),
      primaryLocationId: t.Optional(t.String()),
      secondaryLocationId: t.Optional(t.String()),
      deviceId: t.Optional(t.String()),
      limit: t.Optional(t.String()),
    })),
  });
