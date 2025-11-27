import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { ratings, devices, locations } from "@/lib/db/schema";

/**
 * Aggregates daily feedback stats from the ratings table and upserts into feedbackDailyDeviceStats.
 *
 * @param fromDate - Start date (inclusive) in YYYY-MM-DD format or Date object
 * @param toDate - End date (exclusive) in YYYY-MM-DD format or Date object
 * @returns Number of rows inserted/updated
 */
export async function refreshDailyFeedbackStats(
  fromDate: string | Date,
  toDate: string | Date
): Promise<number> {
  // Convert dates to proper timestamp strings for PostgreSQL
  // For date strings, assume start of day (00:00:00)
  // For Date objects, use the actual timestamp
  let fromTimestamp: string;
  let toTimestamp: string;

  if (typeof fromDate === "string") {
    fromTimestamp = `${fromDate} 00:00:00`;
  } else {
    fromTimestamp = fromDate.toISOString().replace("T", " ").split(".")[0];
  }

  if (typeof toDate === "string") {
    toTimestamp = `${toDate} 00:00:00`;
  } else {
    toTimestamp = toDate.toISOString().replace("T", " ").split(".")[0];
  }

  // Use a single SQL statement with grouping and ON CONFLICT to upsert
  // This aggregates stats from ratings table, joining with devices and locations
  // to get primary_location_id (parent location) and secondary_location_id (device's direct location)
  const result = await db.execute(sql`
    INSERT INTO feedback_daily_device_stats (
      day,
      device_id,
      primary_location_id,
      secondary_location_id,
      vendor_id,
      count_1,
      count_2,
      count_3,
      count_4,
      count_5,
      total_count,
      avg_rating,
      low_count,
      contact_low_count,
      updated_at
    )
    SELECT
      DATE(r.created_at) AS day,
      d.id AS device_id,
      loc.parent_id AS primary_location_id,
      d.location_id AS secondary_location_id,
      d.vendor_id AS vendor_id,
      COUNT(*) FILTER (WHERE r.score = 1) AS count_1,
      COUNT(*) FILTER (WHERE r.score = 2) AS count_2,
      COUNT(*) FILTER (WHERE r.score = 3) AS count_3,
      COUNT(*) FILTER (WHERE r.score = 4) AS count_4,
      COUNT(*) FILTER (WHERE r.score = 5) AS count_5,
      COUNT(*) AS total_count,
      AVG(r.score) AS avg_rating,
      COUNT(*) FILTER (WHERE r.score <= 2) AS low_count,
      COUNT(*) FILTER (WHERE r.score <= 2 AND r.contact IS NOT NULL) AS contact_low_count,
      NOW() AS updated_at
    FROM ratings r
    INNER JOIN devices d ON r.device_id = d.id
    INNER JOIN locations loc ON d.location_id = loc.id
    WHERE r.created_at >= ${fromTimestamp}::timestamp
      AND r.created_at < ${toTimestamp}::timestamp
    GROUP BY
      DATE(r.created_at),
      d.id,
      loc.parent_id,
      d.location_id,
      d.vendor_id
    ON CONFLICT (day, device_id)
    DO UPDATE SET
      primary_location_id = EXCLUDED.primary_location_id,
      secondary_location_id = EXCLUDED.secondary_location_id,
      vendor_id = EXCLUDED.vendor_id,
      count_1 = EXCLUDED.count_1,
      count_2 = EXCLUDED.count_2,
      count_3 = EXCLUDED.count_3,
      count_4 = EXCLUDED.count_4,
      count_5 = EXCLUDED.count_5,
      total_count = EXCLUDED.total_count,
      avg_rating = EXCLUDED.avg_rating,
      low_count = EXCLUDED.low_count,
      contact_low_count = EXCLUDED.contact_low_count,
      updated_at = EXCLUDED.updated_at
  `);

  // Return the number of rows affected
  // Note: result.rowCount might not be available in all drivers, but it's the standard
  return result.rowCount || 0;
}

/**
 * Helper function to refresh stats for a single day
 */
export async function refreshDailyFeedbackStatsForDay(day: string | Date): Promise<number> {
  const dayStr = typeof day === "string" ? day : day.toISOString().split("T")[0];
  const nextDay = new Date(dayStr);
  nextDay.setDate(nextDay.getDate() + 1);
  return refreshDailyFeedbackStats(dayStr, nextDay.toISOString().split("T")[0]);
}

/**
 * Helper function to refresh stats for the last N days
 */
export async function refreshDailyFeedbackStatsForLastDays(days: number): Promise<number> {
  const toDate = new Date();
  toDate.setHours(23, 59, 59, 999); // End of today
  const fromDate = new Date(toDate);
  fromDate.setDate(fromDate.getDate() - days);
  fromDate.setHours(0, 0, 0, 0); // Start of day

  return refreshDailyFeedbackStats(
    fromDate.toISOString().split("T")[0],
    toDate.toISOString().split("T")[0]
  );
}
