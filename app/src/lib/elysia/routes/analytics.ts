import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { feedbackDailyDeviceStats, feedbackHourlyDeviceStats, feedbackDailyQuestionStats, feedbackHourlyQuestionStats, locations, devices, ratings, ratingAnswers, ratingQuestions, deviceProfiles } from "@/lib/db/schema";
import { and, eq, gte, lte, sql, isNotNull, inArray, desc } from "drizzle-orm";
import { getSelectedVendorId } from "@/lib/api/vendor-access";
import { requireAuth } from "../app";
import { auth } from "@/lib/auth";

function parseDateRange(startDate: string | null, endDate: string | null) {
  let startDateObj: Date | null = null;
  let endDateObj: Date | null = null;

  if (startDate) {
    // Parse as UTC to avoid timezone shifts - date string represents calendar date
    const [year, month, day] = startDate.split('-').map(Number);
    startDateObj = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
  }
  if (endDate) {
    // Parse as UTC to avoid timezone shifts - date string represents calendar date
    const [year, month, day] = endDate.split('-').map(Number);
    endDateObj = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));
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

      // Worst floor query - use device's local date (sent from frontend as query param or use UTC date)
      // Format current UTC date as YYYY-MM-DD to match date string format
      const now = new Date();
      const today = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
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

    // Apply date filtering - parse as UTC to match date string format
    if (startDate) {
      const [year, month, day] = startDate.split('-').map(Number);
      const startDateObj = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
      conditions.push(gte(ratings.createdAt, startDateObj));
    }
    if (endDate) {
      const [year, month, day] = endDate.split('-').map(Number);
      const endDateObj = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));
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
  })
  // GET /api/analytics/questions - Get question-based analytics from aggregate tables
  .get("/questions", async ({ session, query }) => {
    const authSession = requireAuth(session);
    const startDate = query.startDate || null;
    const endDate = query.endDate || null;
    const primaryLocationId = query.primaryLocationId || null;
    const secondaryLocationId = query.secondaryLocationId || null;
    const deviceId = query.deviceId || null;
    const deviceProfileId = query.deviceProfileId || null;
    const type = query.type || "daily"; // "hourly" or "daily"

    const { vendorId, error } = await getSelectedVendorId(authSession);
    if (error || !vendorId) {
      throw new Error(error || "No vendor selected");
    }

    try {
      // Get all questions for vendor's device profiles
      const questionsQuery = deviceProfileId
        ? db.query.ratingQuestions.findMany({
            where: eq(ratingQuestions.deviceProfileId, parseInt(deviceProfileId)),
            with: {
              deviceProfile: {
                columns: { id: true, name: true, vendorId: true },
              },
            },
          })
        : db.query.ratingQuestions.findMany({
            with: {
              deviceProfile: {
                columns: { id: true, name: true, vendorId: true },
              },
            },
          });

      const allQuestions = await questionsQuery;
      const vendorQuestions = allQuestions.filter(
        (q) => {
          const deviceProfile = Array.isArray(q.deviceProfile) ? q.deviceProfile[0] : q.deviceProfile;
          return deviceProfile?.vendorId === vendorId;
        }
      );

      if (vendorQuestions.length === 0) {
        return {
          questions: [],
          summary: {
            totalResponses: 0,
            questionsWithResponses: 0,
          },
        };
      }

      const questionIds = vendorQuestions.map((q) => q.id);

      // Use the appropriate table based on type
      const isHourly = type === "hourly";
      const statsTable = isHourly ? feedbackHourlyQuestionStats : feedbackDailyQuestionStats;
      const timeColumn = isHourly
        ? (feedbackHourlyQuestionStats.hour as any)
        : (feedbackDailyQuestionStats.day as any);

      // Build conditions for aggregate table query
      const conditions = [
        eq(statsTable.vendorId, vendorId),
        inArray(statsTable.questionId, questionIds),
      ];

      if (startDate) {
        if (isHourly) {
          const { startDateObj } = parseDateRange(startDate, null);
          if (startDateObj) {
            conditions.push(gte(timeColumn, startDateObj));
          }
        } else {
          conditions.push(gte(timeColumn, startDate));
        }
      }
      if (endDate) {
        if (isHourly) {
          const { endDateObj } = parseDateRange(null, endDate);
          if (endDateObj) {
            conditions.push(lte(timeColumn, endDateObj));
          }
        } else {
          conditions.push(lte(timeColumn, endDate));
        }
      }
      if (primaryLocationId) conditions.push(eq(statsTable.primaryLocationId, parseInt(primaryLocationId)));
      if (secondaryLocationId) conditions.push(eq(statsTable.secondaryLocationId, parseInt(secondaryLocationId)));
      if (deviceId) conditions.push(eq(statsTable.deviceId, parseInt(deviceId)));

      // Pre-compute date range values for hourly queries
      let startDateObj: Date | null = null;
      let endDateObj: Date | null = null;
      let startDateStr: string | null = null;
      let endDateStr: string | null = null;
      if (isHourly) {
        if (startDate) {
          const parsed = parseDateRange(startDate, null);
          startDateObj = parsed.startDateObj;
          startDateStr = parsed.startDateObj?.toISOString() || null;
        }
        if (endDate) {
          const parsed = parseDateRange(null, endDate);
          endDateObj = parsed.endDateObj;
          endDateStr = parsed.endDateObj?.toISOString() || null;
        }
      }

      // Debug logging for hourly queries
      if (isHourly) {
        console.log("[Hourly Questions API] Query params:", {
          vendorId,
          questionIds: questionIds.length,
          startDate,
          endDate,
          startDateObj: startDateObj?.toISOString(),
          endDateObj: endDateObj?.toISOString(),
          primaryLocationId,
          secondaryLocationId,
          deviceId,
        });
      }

      // Query aggregate table grouped by question
      const aggregatedStats = await db
        .select({
          questionId: statsTable.questionId,
          questionType: statsTable.questionType,
          totalCount: sql<number>`SUM(${statsTable.totalCount})::int`,
          count1: sql<number>`SUM(${statsTable.count1})::int`,
          count2: sql<number>`SUM(${statsTable.count2})::int`,
          count3: sql<number>`SUM(${statsTable.count3})::int`,
          count4: sql<number>`SUM(${statsTable.count4})::int`,
          count5: sql<number>`SUM(${statsTable.count5})::int`,
          avgRating: sql<number>`CASE
            WHEN SUM(${statsTable.totalCount}) > 0
            THEN SUM(COALESCE(${statsTable.avgRating}, 0) * ${statsTable.totalCount})::float / SUM(${statsTable.totalCount})::float
            ELSE 0
          END`,
          lowCount: sql<number>`SUM(${statsTable.lowCount})::int`,
          yesCount: sql<number>`SUM(${statsTable.yesCount})::int`,
          noCount: sql<number>`SUM(${statsTable.noCount})::int`,
          // For multiple choice, we need to aggregate JSONB option counts
          optionCounts: isHourly
            ? sql<string>`(
                SELECT jsonb_object_agg(key, COALESCE(sum_val, 0))
                FROM (
                  SELECT
                    key,
                    SUM(COALESCE((value)::int, 0)) as sum_val
                  FROM feedback_hourly_question_stats fqs,
                       jsonb_each_text(fqs.option_counts)
                  WHERE fqs.question_id = ${statsTable.questionId}
                    AND fqs.vendor_id = ${vendorId}
                    ${startDateStr ? sql`AND fqs.hour >= ${startDateStr}::timestamp` : sql``}
                    ${endDateStr ? sql`AND fqs.hour <= ${endDateStr}::timestamp` : sql``}
                    ${primaryLocationId ? sql`AND fqs.primary_location_id = ${parseInt(primaryLocationId)}` : sql``}
                    ${secondaryLocationId ? sql`AND fqs.secondary_location_id = ${parseInt(secondaryLocationId)}` : sql``}
                    ${deviceId ? sql`AND fqs.device_id = ${parseInt(deviceId)}` : sql``}
                  GROUP BY key
                ) agg
              )`
            : sql<string>`(
                SELECT jsonb_object_agg(key, COALESCE(sum_val, 0))
                FROM (
                  SELECT
                    key,
                    SUM(COALESCE((value)::int, 0)) as sum_val
                  FROM feedback_daily_question_stats fqs,
                       jsonb_each_text(fqs.option_counts)
                  WHERE fqs.question_id = ${statsTable.questionId}
                    AND fqs.vendor_id = ${vendorId}
                    ${startDate ? sql`AND fqs.day >= ${startDate}::date` : sql``}
                    ${endDate ? sql`AND fqs.day <= ${endDate}::date` : sql``}
                    ${primaryLocationId ? sql`AND fqs.primary_location_id = ${parseInt(primaryLocationId)}` : sql``}
                    ${secondaryLocationId ? sql`AND fqs.secondary_location_id = ${parseInt(secondaryLocationId)}` : sql``}
                    ${deviceId ? sql`AND fqs.device_id = ${parseInt(deviceId)}` : sql``}
                  GROUP BY key
                ) agg
              )`,
        })
        .from(statsTable)
        .where(and(...conditions))
        .groupBy(statsTable.questionId, statsTable.questionType);

      // Debug logging for hourly queries
      if (isHourly) {
        console.log("[Hourly Questions API] Aggregated stats count:", aggregatedStats.length);
        console.log("[Hourly Questions API] Question IDs being queried:", questionIds);
        if (aggregatedStats.length > 0) {
          console.log("[Hourly Questions API] Sample stat:", aggregatedStats[0]);
          console.log("[Hourly Questions API] All stats question IDs:", aggregatedStats.map(s => s.questionId));
        } else {
          console.log("[Hourly Questions API] No aggregated stats found - checking if table has data...");
          // Check if table has any data at all for this vendor
          const anyData = await db
            .select({ count: sql<number>`COUNT(*)::int` })
            .from(statsTable)
            .where(eq(statsTable.vendorId, vendorId));
          console.log("[Hourly Questions API] Total rows in table for vendor:", anyData[0]?.count || 0);
        }
      }

      // Create map of aggregated stats by question ID
      const statsMap = new Map<number, typeof aggregatedStats[0]>();
      aggregatedStats.forEach((stat) => {
        statsMap.set(stat.questionId, stat);
      });

      // For text questions, we need to fetch sample answers from raw data
      const textQuestions = vendorQuestions.filter((q) => q.questionType === "text");
      const textSamplesMap = new Map<number, string[]>();

      if (textQuestions.length > 0) {
        const textQuestionIds = textQuestions.map((q) => q.id);

        // Build conditions for raw answers query
        const ratingConditions = [eq(ratings.vendorId, vendorId)];
        const { startDateObj, endDateObj } = parseDateRange(startDate, endDate);
        if (startDateObj) ratingConditions.push(gte(ratings.createdAt, startDateObj));
        if (endDateObj) ratingConditions.push(lte(ratings.createdAt, endDateObj));
        if (secondaryLocationId) {
          ratingConditions.push(eq(ratings.locationId, parseInt(secondaryLocationId)));
        } else if (primaryLocationId) {
          const secondaryLocations = await db.query.locations.findMany({
            where: eq(locations.parentId, parseInt(primaryLocationId)),
            columns: { id: true },
          });
          if (secondaryLocations.length > 0) {
            ratingConditions.push(inArray(ratings.locationId, secondaryLocations.map((l) => l.id)));
          }
        }
        if (deviceId) ratingConditions.push(eq(ratings.deviceId, parseInt(deviceId)));

        // Fetch sample text answers (limit 5 per question)
        for (const q of textQuestions) {
          const sampleAnswers = await db
            .select({ answerValue: ratingAnswers.answerValue })
            .from(ratingAnswers)
            .innerJoin(ratings, eq(ratingAnswers.ratingId, ratings.id))
            .where(
              and(
                eq(ratingAnswers.questionId, q.id),
                ...ratingConditions
              )
            )
            .limit(5);

          textSamplesMap.set(
            q.id,
            sampleAnswers.map((a) => a.answerValue).filter((v) => v && v.trim().length > 0)
          );
        }
      }

      // For hourly queries, fetch hourly breakdown data for each question
      const hourlyBreakdownMap = new Map<number, Array<{
        hour: number;
        totalCount: number;
        avgRating: number;
        count1: number;
        count2: number;
        count3: number;
        count4: number;
        count5: number;
      }>>();

      // For daily queries, fetch daily breakdown data for each question
      const dailyBreakdownMap = new Map<number, Array<{
        day: string;
        totalCount: number;
        avgRating: number;
        count1: number;
        count2: number;
        count3: number;
        count4: number;
        count5: number;
      }>>();

      if (isHourly && questionIds.length > 0) {
        // Build conditions for hourly breakdown query
        const breakdownConditions = [
          eq(statsTable.vendorId, vendorId),
          inArray(statsTable.questionId, questionIds),
        ];

        if (startDateObj && isHourly) {
          breakdownConditions.push(gte(feedbackHourlyQuestionStats.hour, startDateObj));
        }
        if (endDateObj && isHourly) {
          breakdownConditions.push(lte(feedbackHourlyQuestionStats.hour, endDateObj));
        }
        if (primaryLocationId) {
          breakdownConditions.push(eq(statsTable.primaryLocationId, parseInt(primaryLocationId)));
        }
        if (secondaryLocationId) {
          breakdownConditions.push(eq(statsTable.secondaryLocationId, parseInt(secondaryLocationId)));
        }
        if (deviceId) {
          breakdownConditions.push(eq(statsTable.deviceId, parseInt(deviceId)));
        }

        // Fetch hourly breakdown for rating questions
        const hourlyBreakdown = await db
          .select({
            questionId: feedbackHourlyQuestionStats.questionId,
            hour: sql<number>`EXTRACT(HOUR FROM ${feedbackHourlyQuestionStats.hour})::int`,
            totalCount: sql<number>`SUM(${feedbackHourlyQuestionStats.totalCount})::int`,
            avgRating: sql<number>`CASE
              WHEN SUM(${feedbackHourlyQuestionStats.totalCount}) > 0
              THEN SUM(COALESCE(${feedbackHourlyQuestionStats.avgRating}, 0) * ${feedbackHourlyQuestionStats.totalCount})::float / SUM(${feedbackHourlyQuestionStats.totalCount})::float
              ELSE 0
            END`,
            count1: sql<number>`SUM(${feedbackHourlyQuestionStats.count1})::int`,
            count2: sql<number>`SUM(${feedbackHourlyQuestionStats.count2})::int`,
            count3: sql<number>`SUM(${feedbackHourlyQuestionStats.count3})::int`,
            count4: sql<number>`SUM(${feedbackHourlyQuestionStats.count4})::int`,
            count5: sql<number>`SUM(${feedbackHourlyQuestionStats.count5})::int`,
          })
          .from(feedbackHourlyQuestionStats)
          .where(and(...breakdownConditions))
          .groupBy(feedbackHourlyQuestionStats.questionId, sql`EXTRACT(HOUR FROM ${feedbackHourlyQuestionStats.hour})`)
          .orderBy(feedbackHourlyQuestionStats.questionId, sql`EXTRACT(HOUR FROM ${feedbackHourlyQuestionStats.hour})`);

        // Group by question ID
        hourlyBreakdown.forEach((row) => {
          if (!hourlyBreakdownMap.has(row.questionId)) {
            hourlyBreakdownMap.set(row.questionId, []);
          }
          hourlyBreakdownMap.get(row.questionId)!.push({
            hour: row.hour,
            totalCount: Number(row.totalCount) || 0,
            avgRating: Number(row.avgRating) || 0,
            count1: Number(row.count1) || 0,
            count2: Number(row.count2) || 0,
            count3: Number(row.count3) || 0,
            count4: Number(row.count4) || 0,
            count5: Number(row.count5) || 0,
          });
        });
      }

      if (!isHourly && questionIds.length > 0) {
        // Build conditions for daily breakdown query
        const breakdownConditions = [
          eq(feedbackDailyQuestionStats.vendorId, vendorId),
          inArray(feedbackDailyQuestionStats.questionId, questionIds),
        ];

        if (startDate) {
          breakdownConditions.push(gte(feedbackDailyQuestionStats.day, startDate));
        }
        if (endDate) {
          breakdownConditions.push(lte(feedbackDailyQuestionStats.day, endDate));
        }
        if (primaryLocationId) {
          breakdownConditions.push(eq(feedbackDailyQuestionStats.primaryLocationId, parseInt(primaryLocationId)));
        }
        if (secondaryLocationId) {
          breakdownConditions.push(eq(feedbackDailyQuestionStats.secondaryLocationId, parseInt(secondaryLocationId)));
        }
        if (deviceId) {
          breakdownConditions.push(eq(feedbackDailyQuestionStats.deviceId, parseInt(deviceId)));
        }

        // Fetch daily breakdown for rating questions
        const dailyBreakdown = await db
          .select({
            questionId: feedbackDailyQuestionStats.questionId,
            day: feedbackDailyQuestionStats.day,
            totalCount: sql<number>`SUM(${feedbackDailyQuestionStats.totalCount})::int`,
            avgRating: sql<number>`CASE
              WHEN SUM(${feedbackDailyQuestionStats.totalCount}) > 0
              THEN SUM(COALESCE(${feedbackDailyQuestionStats.avgRating}, 0) * ${feedbackDailyQuestionStats.totalCount})::float / SUM(${feedbackDailyQuestionStats.totalCount})::float
              ELSE 0
            END`,
            count1: sql<number>`SUM(${feedbackDailyQuestionStats.count1})::int`,
            count2: sql<number>`SUM(${feedbackDailyQuestionStats.count2})::int`,
            count3: sql<number>`SUM(${feedbackDailyQuestionStats.count3})::int`,
            count4: sql<number>`SUM(${feedbackDailyQuestionStats.count4})::int`,
            count5: sql<number>`SUM(${feedbackDailyQuestionStats.count5})::int`,
          })
          .from(feedbackDailyQuestionStats)
          .where(and(...breakdownConditions))
          .groupBy(feedbackDailyQuestionStats.questionId, feedbackDailyQuestionStats.day)
          .orderBy(feedbackDailyQuestionStats.questionId, feedbackDailyQuestionStats.day);

        // Group by question ID
        dailyBreakdown.forEach((row) => {
          if (!dailyBreakdownMap.has(row.questionId)) {
            dailyBreakdownMap.set(row.questionId, []);
          }
          dailyBreakdownMap.get(row.questionId)!.push({
            day: row.day,
            totalCount: Number(row.totalCount) || 0,
            avgRating: Number(row.avgRating) || 0,
            count1: Number(row.count1) || 0,
            count2: Number(row.count2) || 0,
            count3: Number(row.count3) || 0,
            count4: Number(row.count4) || 0,
            count5: Number(row.count5) || 0,
          });
        });
      }

      // Build question stats
      const questionStats = vendorQuestions.map((question) => {
        const aggStats = statsMap.get(question.id);
        const totalResponses = aggStats?.totalCount || 0;

        // Debug logging for hourly queries
        if (isHourly && !aggStats) {
          console.log(`[Hourly Questions API] No stats found for question ${question.id} (${question.questionText})`);
        } else if (isHourly && aggStats) {
          console.log(`[Hourly Questions API] Stats for question ${question.id}:`, {
            totalCount: aggStats.totalCount,
            questionType: question.questionType,
          });
        }

        let stats: any = null;

        if (totalResponses > 0 && aggStats) {
          switch (question.questionType) {
            case "rating": {
              const distribution = {
                1: Number(aggStats.count1) || 0,
                2: Number(aggStats.count2) || 0,
                3: Number(aggStats.count3) || 0,
                4: Number(aggStats.count4) || 0,
                5: Number(aggStats.count5) || 0,
              };
              const lowCount = distribution[1] + distribution[2];
              const negativePercent = totalResponses > 0 ? (lowCount / totalResponses) * 100 : 0;

              stats = {
                type: "rating",
                distribution,
                avgRating: Number((aggStats.avgRating || 0).toFixed(2)),
                lowCount,
                negativePercent: Number(negativePercent.toFixed(1)),
                // Add hourly breakdown for hourly queries
                ...(isHourly ? { hourlyBreakdown: hourlyBreakdownMap.get(question.id) || [] } : {}),
                // Add daily breakdown for daily queries
                ...(!isHourly ? { dailyBreakdown: dailyBreakdownMap.get(question.id) || [] } : {}),
              };
              break;
            }

            case "multiple_choice": {
              // Parse option counts from aggregated JSONB
              const optionCountsRaw = aggStats.optionCounts;
              const optionCountsObj: Record<string, number> = optionCountsRaw
                ? (typeof optionCountsRaw === "string" ? JSON.parse(optionCountsRaw) : optionCountsRaw)
                : {};

              // Get options from question config
              let optionLabels: string[] = [];
              if (question.options) {
                if (Array.isArray(question.options)) {
                  optionLabels = question.options as string[];
                } else if (typeof question.options === "object" && (question.options as any).options) {
                  optionLabels = (question.options as any).options as string[];
                }
              }

              const distribution = optionLabels.map((option, index) => {
                const count = optionCountsObj[String(index)] || optionCountsObj[option] || 0;
                return {
                  option,
                  index,
                  count,
                  percent: totalResponses > 0 ? Number(((count / totalResponses) * 100).toFixed(1)) : 0,
                };
              });

              const sortedOptions = [...distribution].sort((a, b) => b.count - a.count);
              const mostSelected = sortedOptions.length > 0 ? sortedOptions[0] : null;

              stats = {
                type: "multiple_choice",
                distribution,
                mostSelected: mostSelected?.option || null,
                mostSelectedCount: mostSelected?.count || 0,
              };
              break;
            }

            case "yes_no": {
              const yesCount = Number(aggStats.yesCount) || 0;
              const noCount = Number(aggStats.noCount) || 0;

              stats = {
                type: "yes_no",
                yesCount,
                noCount,
                yesPercent: totalResponses > 0 ? Number(((yesCount / totalResponses) * 100).toFixed(1)) : 0,
                noPercent: totalResponses > 0 ? Number(((noCount / totalResponses) * 100).toFixed(1)) : 0,
              };
              break;
            }

            case "text": {
              stats = {
                type: "text",
                responseCount: totalResponses,
                sampleAnswers: textSamplesMap.get(question.id) || [],
              };
              break;
            }
          }
        }

        const deviceProfile = Array.isArray(question.deviceProfile) ? question.deviceProfile[0] : question.deviceProfile;

        return {
          questionId: question.id,
          questionText: question.questionText,
          questionType: question.questionType,
          deviceProfileId: question.deviceProfileId,
          deviceProfileName: deviceProfile?.name || "Unknown",
          order: question.order,
          totalResponses,
          stats,
        };
      });

      // Sort by device profile and order
      questionStats.sort((a, b) => {
        if (a.deviceProfileId !== b.deviceProfileId) {
          return a.deviceProfileId - b.deviceProfileId;
        }
        return (a.order || 0) - (b.order || 0);
      });

      const questionsWithResponses = questionStats.filter((q) => q.totalResponses > 0).length;
      const totalResponses = questionStats.reduce((sum, q) => sum + q.totalResponses, 0);

      return {
        questions: questionStats,
        summary: {
          totalResponses,
          questionsWithResponses,
        },
      };
    } catch (error) {
      console.error("Error fetching question analytics:", error);
      throw error;
    }
  }, {
    query: t.Optional(t.Object({
      startDate: t.Optional(t.String()),
      endDate: t.Optional(t.String()),
      primaryLocationId: t.Optional(t.String()),
      secondaryLocationId: t.Optional(t.String()),
      deviceId: t.Optional(t.String()),
      deviceProfileId: t.Optional(t.String()),
      type: t.Optional(t.Union([t.Literal("hourly"), t.Literal("daily")])),
    })),
  })
  // GET /api/analytics/device-profiles - Get list of device profiles with questions for filter
  .get("/device-profiles", async ({ session }) => {
    const authSession = requireAuth(session);
    const { vendorId, error } = await getSelectedVendorId(authSession);
    if (error || !vendorId) {
      throw new Error(error || "No vendor selected");
    }

    const profiles = await db.query.deviceProfiles.findMany({
      where: eq(deviceProfiles.vendorId, vendorId),
      with: {
        ratingQuestions: {
          columns: {
            id: true,
            questionText: true,
            questionType: true,
            order: true,
          },
          orderBy: (rq, { asc }) => [asc(rq.order)],
        },
      },
      columns: {
        id: true,
        name: true,
      },
    });

    // Only return profiles that have questions
    const profilesWithQuestions = profiles.filter(
      (p) => p.ratingQuestions.length > 0
    );

    return profilesWithQuestions;
  })
  // GET /api/analytics/export - Export analytics data to CSV
  .get("/export", async ({ session, query }) => {
    const authSession = requireAuth(session);
    const startDate = query.startDate || null;
    const endDate = query.endDate || null;
    const primaryLocationId = query.primaryLocationId || null;
    const secondaryLocationId = query.secondaryLocationId || null;
    const deviceId = query.deviceId || null;
    const deviceProfileId = query.deviceProfileId || null;
    const exportType = query.exportType || "device"; // "device" or "profile"

    const { vendorId, error } = await getSelectedVendorId(authSession);
    if (error || !vendorId) {
      throw new Error(error || "No vendor selected");
    }

    try {
      if (exportType === "device") {
        // Export device-level statistics
        const { startDateObj, endDateObj } = parseDateRange(startDate, endDate);

        // Build conditions
        const conditions = [eq(feedbackDailyDeviceStats.vendorId, vendorId)];
        if (startDate) conditions.push(gte(feedbackDailyDeviceStats.day, startDate));
        if (endDate) conditions.push(lte(feedbackDailyDeviceStats.day, endDate));
        if (primaryLocationId) conditions.push(eq(feedbackDailyDeviceStats.primaryLocationId, parseInt(primaryLocationId)));
        if (secondaryLocationId) conditions.push(eq(feedbackDailyDeviceStats.secondaryLocationId, parseInt(secondaryLocationId)));
        if (deviceId) conditions.push(eq(feedbackDailyDeviceStats.deviceId, parseInt(deviceId)));

        // Get device stats
        const deviceStatsRaw = await db
          .select({
            deviceId: feedbackDailyDeviceStats.deviceId,
            primaryLocationId: feedbackDailyDeviceStats.primaryLocationId,
            secondaryLocationId: feedbackDailyDeviceStats.secondaryLocationId,
            day: feedbackDailyDeviceStats.day,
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
          .where(and(...conditions))
          .groupBy(
            feedbackDailyDeviceStats.deviceId,
            feedbackDailyDeviceStats.primaryLocationId,
            feedbackDailyDeviceStats.secondaryLocationId,
            feedbackDailyDeviceStats.day
          )
          .orderBy(feedbackDailyDeviceStats.day, feedbackDailyDeviceStats.deviceId);

        // Get device and location details
        const deviceIds = [...new Set(deviceStatsRaw.map(s => s.deviceId))];
        const locationIds = [
          ...new Set([
            ...deviceStatsRaw.map(s => s.primaryLocationId).filter((id): id is number => id !== null),
            ...deviceStatsRaw.map(s => s.secondaryLocationId).filter((id): id is number => id !== null),
          ])
        ];

        const [deviceDetails, locationDetails] = await Promise.all([
          deviceIds.length > 0 ? db.query.devices.findMany({
            where: inArray(devices.id, deviceIds),
            columns: { id: true, label: true },
          }) : Promise.resolve([]),
          locationIds.length > 0 ? db.query.locations.findMany({
            where: inArray(locations.id, locationIds),
            columns: { id: true, name: true },
          }) : Promise.resolve([]),
        ]);

        const deviceMap = new Map(deviceDetails.map(d => [d.id, d.label]));
        const locationMap = new Map(locationDetails.map(l => [l.id, l.name]));

        // Enrich stats with device and location names
        const deviceStats = deviceStatsRaw.map(stat => ({
          ...stat,
          deviceLabel: deviceMap.get(stat.deviceId) || `Device ${stat.deviceId}`,
          primaryLocationName: stat.primaryLocationId ? (locationMap.get(stat.primaryLocationId) || "N/A") : "N/A",
          secondaryLocationName: stat.secondaryLocationId ? (locationMap.get(stat.secondaryLocationId) || "N/A") : "N/A",
        }));

        // Build CSV
        const csvRows: string[] = [];
        csvRows.push("Date,Device Label,Primary Location,Secondary Location,Total Responses,1 Star,2 Stars,3 Stars,4 Stars,5 Stars,Low Ratings (1-2),Contactable Complaints,Average Rating,Negative %");

        deviceStats.forEach((stat) => {
          const total = Number(stat.totalCount) || 0;
          const negativePercent = total > 0 ? ((Number(stat.lowCount) / total) * 100).toFixed(1) : "0.0";
          const row = [
            stat.day,
            stat.deviceLabel || `Device ${stat.deviceId}`,
            stat.primaryLocationName || "N/A",
            stat.secondaryLocationName || "N/A",
            total.toString(),
            (Number(stat.count1) || 0).toString(),
            (Number(stat.count2) || 0).toString(),
            (Number(stat.count3) || 0).toString(),
            (Number(stat.count4) || 0).toString(),
            (Number(stat.count5) || 0).toString(),
            (Number(stat.lowCount) || 0).toString(),
            (Number(stat.contactLowCount) || 0).toString(),
            (Number(stat.avgRating) || 0).toFixed(2),
            negativePercent,
          ];
          csvRows.push(row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
        });

        const csv = csvRows.join("\n");
        const filename = `analytics-device-export-${startDate || "all"}-${endDate || "all"}.csv`;

        return new Response(csv, {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${filename}"`,
          },
        });
      } else if (exportType === "profile") {
        // Export profile-based question statistics
        const { startDateObj, endDateObj } = parseDateRange(startDate, endDate);

        // Get questions for the vendor
        const questionsQuery = deviceProfileId
          ? db.query.ratingQuestions.findMany({
              where: eq(ratingQuestions.deviceProfileId, parseInt(deviceProfileId)),
              with: {
                deviceProfile: {
                  columns: { id: true, name: true, vendorId: true },
                },
              },
            })
          : db.query.ratingQuestions.findMany({
              with: {
                deviceProfile: {
                  columns: { id: true, name: true, vendorId: true },
                },
              },
            });

        const allQuestions = await questionsQuery;
        const vendorQuestions = allQuestions.filter(
          (q) => {
            const deviceProfile = Array.isArray(q.deviceProfile) ? q.deviceProfile[0] : q.deviceProfile;
            return deviceProfile?.vendorId === vendorId;
          }
        );

        if (vendorQuestions.length === 0) {
          return new Response("No questions found for export", {
            status: 404,
            headers: { "Content-Type": "text/plain" },
          });
        }

        const questionIds = vendorQuestions.map((q) => q.id);

        // Build conditions for question stats
        const conditions = [
          eq(feedbackDailyQuestionStats.vendorId, vendorId),
          inArray(feedbackDailyQuestionStats.questionId, questionIds),
        ];
        if (startDate) conditions.push(gte(feedbackDailyQuestionStats.day, startDate));
        if (endDate) conditions.push(lte(feedbackDailyQuestionStats.day, endDate));
        if (primaryLocationId) conditions.push(eq(feedbackDailyQuestionStats.primaryLocationId, parseInt(primaryLocationId)));
        if (secondaryLocationId) conditions.push(eq(feedbackDailyQuestionStats.secondaryLocationId, parseInt(secondaryLocationId)));
        if (deviceId) conditions.push(eq(feedbackDailyQuestionStats.deviceId, parseInt(deviceId)));
        if (deviceProfileId) {
          // Filter by device profile through questions
          const profileQuestionIds = vendorQuestions
            .filter((q) => q.deviceProfileId === parseInt(deviceProfileId))
            .map((q) => q.id);
          if (profileQuestionIds.length > 0) {
            conditions.push(inArray(feedbackDailyQuestionStats.questionId, profileQuestionIds));
          }
        }

        // Get question stats
        const questionStatsRaw = await db
          .select({
            questionId: feedbackDailyQuestionStats.questionId,
            deviceId: feedbackDailyQuestionStats.deviceId,
            primaryLocationId: feedbackDailyQuestionStats.primaryLocationId,
            secondaryLocationId: feedbackDailyQuestionStats.secondaryLocationId,
            day: feedbackDailyQuestionStats.day,
            totalCount: sql<number>`SUM(${feedbackDailyQuestionStats.totalCount})::int`,
            count1: sql<number>`SUM(${feedbackDailyQuestionStats.count1})::int`,
            count2: sql<number>`SUM(${feedbackDailyQuestionStats.count2})::int`,
            count3: sql<number>`SUM(${feedbackDailyQuestionStats.count3})::int`,
            count4: sql<number>`SUM(${feedbackDailyQuestionStats.count4})::int`,
            count5: sql<number>`SUM(${feedbackDailyQuestionStats.count5})::int`,
            yesCount: sql<number>`SUM(${feedbackDailyQuestionStats.yesCount})::int`,
            noCount: sql<number>`SUM(${feedbackDailyQuestionStats.noCount})::int`,
            avgRating: sql<number>`CASE
              WHEN SUM(${feedbackDailyQuestionStats.totalCount}) > 0
              THEN SUM(COALESCE(${feedbackDailyQuestionStats.avgRating}, 0) * ${feedbackDailyQuestionStats.totalCount})::float / SUM(${feedbackDailyQuestionStats.totalCount})::float
              ELSE 0
            END`,
          })
          .from(feedbackDailyQuestionStats)
          .where(and(...conditions))
          .groupBy(
            feedbackDailyQuestionStats.questionId,
            feedbackDailyQuestionStats.deviceId,
            feedbackDailyQuestionStats.primaryLocationId,
            feedbackDailyQuestionStats.secondaryLocationId,
            feedbackDailyQuestionStats.day
          )
          .orderBy(feedbackDailyQuestionStats.questionId, feedbackDailyQuestionStats.day);

        // Get question, device, and location details
        const uniqueQuestionIds = [...new Set(questionStatsRaw.map(s => s.questionId))];
        const deviceIds = [...new Set(questionStatsRaw.map(s => s.deviceId).filter((id): id is number => id !== null))];
        const locationIds = [
          ...new Set([
            ...questionStatsRaw.map(s => s.primaryLocationId).filter((id): id is number => id !== null),
            ...questionStatsRaw.map(s => s.secondaryLocationId).filter((id): id is number => id !== null),
          ])
        ];

        const [questionDetails, deviceDetails, locationDetails] = await Promise.all([
          uniqueQuestionIds.length > 0 ? db.query.ratingQuestions.findMany({
            where: inArray(ratingQuestions.id, uniqueQuestionIds),
            columns: { id: true, questionText: true, questionType: true, deviceProfileId: true, order: true },
            with: {
              deviceProfile: {
                columns: { id: true, name: true },
              },
            },
          }) : Promise.resolve([]),
          deviceIds.length > 0 ? db.query.devices.findMany({
            where: inArray(devices.id, deviceIds),
            columns: { id: true, label: true },
          }) : Promise.resolve([]),
          locationIds.length > 0 ? db.query.locations.findMany({
            where: inArray(locations.id, locationIds),
            columns: { id: true, name: true },
          }) : Promise.resolve([]),
        ]);

        const questionMap = new Map(questionDetails.map(q => {
          const deviceProfile = Array.isArray(q.deviceProfile) ? q.deviceProfile[0] : q.deviceProfile;
          return [q.id, {
            questionText: q.questionText,
            questionType: q.questionType,
            deviceProfileName: deviceProfile?.name || "Unknown",
            order: q.order || 0,
          }];
        }));
        const deviceMap = new Map(deviceDetails.map(d => [d.id, d.label]));
        const locationMap = new Map(locationDetails.map(l => [l.id, l.name]));

        // Enrich stats with question, device, and location names
        // Also ensure all questions are included even if they have no stats
        const questionStatsWithData = questionStatsRaw.map(stat => {
          const questionInfo = questionMap.get(stat.questionId);
          return {
            ...stat,
            questionText: questionInfo?.questionText || "",
            questionType: questionInfo?.questionType || "",
            deviceProfileName: questionInfo?.deviceProfileName || "Unknown",
            deviceLabel: stat.deviceId ? (deviceMap.get(stat.deviceId) || "N/A") : "N/A",
            primaryLocationName: stat.primaryLocationId ? (locationMap.get(stat.primaryLocationId) || "N/A") : "N/A",
            secondaryLocationName: stat.secondaryLocationId ? (locationMap.get(stat.secondaryLocationId) || "N/A") : "N/A",
            order: questionInfo?.order || 0,
          };
        });

        // Get questions that have stats
        const questionsWithStats = new Set(questionStatsWithData.map(s => s.questionId));

        // Add questions that don't have any stats (with zero values)
        const questionsWithoutStats = vendorQuestions.filter(q => !questionsWithStats.has(q.id));
        const questionStatsWithoutData = questionsWithoutStats.map(question => {
          const deviceProfile = Array.isArray(question.deviceProfile) ? question.deviceProfile[0] : question.deviceProfile;
          return {
            questionId: question.id,
            deviceId: null,
            primaryLocationId: null,
            secondaryLocationId: null,
            day: startDate || new Date().toISOString().split('T')[0],
            totalCount: 0,
            count1: 0,
            count2: 0,
            count3: 0,
            count4: 0,
            count5: 0,
            yesCount: 0,
            noCount: 0,
            avgRating: 0,
            questionText: question.questionText,
            questionType: question.questionType,
            deviceProfileName: deviceProfile?.name || "Unknown",
            deviceLabel: "N/A",
            primaryLocationName: "N/A",
            secondaryLocationName: "N/A",
            order: question.order || 0,
          };
        });

        // Combine stats with data and stats without data
        const questionStats = [...questionStatsWithData, ...questionStatsWithoutData].sort((a, b) => {
          if (a.deviceProfileName !== b.deviceProfileName) {
            return a.deviceProfileName.localeCompare(b.deviceProfileName);
          }
          if (a.order !== b.order) {
            return a.order - b.order;
          }
          return a.day.localeCompare(b.day);
        });

        // Build CSV
        const csvRows: string[] = [];
        csvRows.push("Date,Device Profile,Question Text,Question Type,Device Label,Primary Location,Secondary Location,Total Responses,1 Star,2 Stars,3 Stars,4 Stars,5 Stars,Yes Count,No Count,Average Rating");

        questionStats.forEach((stat) => {
          const row = [
            stat.day,
            stat.deviceProfileName || "Unknown",
            stat.questionText || "",
            stat.questionType || "",
            stat.deviceLabel || "N/A",
            stat.primaryLocationName || "N/A",
            stat.secondaryLocationName || "N/A",
            (Number(stat.totalCount) || 0).toString(),
            (Number(stat.count1) || 0).toString(),
            (Number(stat.count2) || 0).toString(),
            (Number(stat.count3) || 0).toString(),
            (Number(stat.count4) || 0).toString(),
            (Number(stat.count5) || 0).toString(),
            (Number(stat.yesCount) || 0).toString(),
            (Number(stat.noCount) || 0).toString(),
            (Number(stat.avgRating) || 0).toFixed(2),
          ];
          csvRows.push(row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
        });

        const csv = csvRows.join("\n");
        const filename = `analytics-profile-export-${startDate || "all"}-${endDate || "all"}.csv`;

        return new Response(csv, {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${filename}"`,
          },
        });
      } else {
        throw new Error("Invalid export type. Must be 'device' or 'profile'");
      }
    } catch (error) {
      console.error("Error exporting analytics:", error);
      throw error;
    }
  }, {
    query: t.Optional(t.Object({
      startDate: t.Optional(t.String()),
      endDate: t.Optional(t.String()),
      primaryLocationId: t.Optional(t.String()),
      secondaryLocationId: t.Optional(t.String()),
      deviceId: t.Optional(t.String()),
      deviceProfileId: t.Optional(t.String()),
      exportType: t.Optional(t.Union([t.Literal("device"), t.Literal("profile")])),
    })),
  });
