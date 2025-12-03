import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { ratings, devices, locations } from "@/lib/db/schema";

/**
 * Aggregates daily feedback stats from the ratings table and upserts into feedbackDailyDeviceStats.
 * Automatically determines the actual date range from the ratings table to ensure accurate updates.
 *
 * @param fromDate - Start date (inclusive) in YYYY-MM-DD format or Date object (optional - will use actual min date if not provided)
 * @param toDate - End date (inclusive) in YYYY-MM-DD format or Date object (optional - will use actual max date if not provided)
 * @returns Number of rows inserted/updated
 */
export async function refreshDailyFeedbackStats(
  fromDate?: string | Date,
  toDate?: string | Date
): Promise<number> {
  try {
    // First, get the actual date range from the ratings table
    const dateRangeResult = await db.execute(sql`
      SELECT
        MIN(DATE(created_at))::text AS min_date,
        MAX(DATE(created_at))::text AS max_date
      FROM ratings
    `);

    // Handle different result formats (Drizzle may return rows differently)
    const row = Array.isArray(dateRangeResult) && dateRangeResult.length > 0
      ? dateRangeResult[0]
      : (dateRangeResult as any)[0] || null;

    const actualMinDate = row?.min_date as string | null;
    const actualMaxDate = row?.max_date as string | null;

    if (!actualMinDate || !actualMaxDate) {
      console.log("[Refresh Stats] No ratings data found in database");
      return 0;
    }

    // Determine the date range to use:
    // - If fromDate/toDate are provided, use the intersection of requested range and actual data range
    // - Otherwise, use the actual date range from ratings table
    let fromDateStr: string;
    let toDateStr: string;

    if (fromDate && toDate) {
      // Use provided dates, but clamp them to the actual data range
      const requestedFrom = typeof fromDate === "string" ? fromDate : fromDate.toISOString().split("T")[0];
      const requestedTo = typeof toDate === "string" ? toDate : toDate.toISOString().split("T")[0];

      // Clamp to actual data range: ensure we don't go outside what exists in ratings table
      fromDateStr = requestedFrom < actualMinDate ? actualMinDate : (requestedFrom > actualMaxDate ? actualMaxDate : requestedFrom);
      toDateStr = requestedTo > actualMaxDate ? actualMaxDate : (requestedTo < actualMinDate ? actualMinDate : requestedTo);

      console.log(`[Refresh Stats] Requested: ${requestedFrom} to ${requestedTo}, Actual data: ${actualMinDate} to ${actualMaxDate}, Using: ${fromDateStr} to ${toDateStr}`);
    } else {
      // Use the actual date range from ratings table (all available data)
      fromDateStr = actualMinDate;
      toDateStr = actualMaxDate;
      console.log(`[Refresh Stats] No date range specified, using actual date range from ratings table: ${fromDateStr} to ${toDateStr}`);
    }

    // Ensure fromDate <= toDate
    if (fromDateStr > toDateStr) {
      console.log(`[Refresh Stats] Invalid date range: ${fromDateStr} > ${toDateStr}. No data to update.`);
      return 0;
    }

    // Use a single SQL statement with grouping and ON CONFLICT to upsert
    // This aggregates stats from ratings table, joining with devices and locations
    // to get primary_location_id (parent location) and secondary_location_id (device's direct location)
    // For scores: prefer first rating-type question answer from rating_answers, fall back to ratings.score
    // According to MULTI_QUESTION_RATINGS.md: "First rating question's answer becomes the primary score"
    // Note: We group only by (day, device_id) to match the unique constraint.
    // For location fields, we use MAX() to pick a value (devices should have consistent locations)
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
        MAX(loc.parent_id) AS primary_location_id,
        MAX(d.location_id) AS secondary_location_id,
        MAX(d.vendor_id) AS vendor_id,
        COUNT(*) FILTER (WHERE COALESCE(
          (SELECT CAST(ra.answer_value AS INTEGER)
           FROM rating_answers ra
           INNER JOIN rating_questions rq ON ra.question_id = rq.id
           WHERE ra.rating_id = r.id
             AND rq.question_type = 'rating'
             AND ra.answer_value ~ '^[1-5]$'
           ORDER BY rq."order" ASC, ra.id ASC
           LIMIT 1),
          r.score
        ) = 1) AS count_1,
        COUNT(*) FILTER (WHERE COALESCE(
          (SELECT CAST(ra.answer_value AS INTEGER)
           FROM rating_answers ra
           INNER JOIN rating_questions rq ON ra.question_id = rq.id
           WHERE ra.rating_id = r.id
             AND rq.question_type = 'rating'
             AND ra.answer_value ~ '^[1-5]$'
           ORDER BY rq."order" ASC, ra.id ASC
           LIMIT 1),
          r.score
        ) = 2) AS count_2,
        COUNT(*) FILTER (WHERE COALESCE(
          (SELECT CAST(ra.answer_value AS INTEGER)
           FROM rating_answers ra
           INNER JOIN rating_questions rq ON ra.question_id = rq.id
           WHERE ra.rating_id = r.id
             AND rq.question_type = 'rating'
             AND ra.answer_value ~ '^[1-5]$'
           ORDER BY rq."order" ASC, ra.id ASC
           LIMIT 1),
          r.score
        ) = 3) AS count_3,
        COUNT(*) FILTER (WHERE COALESCE(
          (SELECT CAST(ra.answer_value AS INTEGER)
           FROM rating_answers ra
           INNER JOIN rating_questions rq ON ra.question_id = rq.id
           WHERE ra.rating_id = r.id
             AND rq.question_type = 'rating'
             AND ra.answer_value ~ '^[1-5]$'
           ORDER BY rq."order" ASC, ra.id ASC
           LIMIT 1),
          r.score
        ) = 4) AS count_4,
        COUNT(*) FILTER (WHERE COALESCE(
          (SELECT CAST(ra.answer_value AS INTEGER)
           FROM rating_answers ra
           INNER JOIN rating_questions rq ON ra.question_id = rq.id
           WHERE ra.rating_id = r.id
             AND rq.question_type = 'rating'
             AND ra.answer_value ~ '^[1-5]$'
           ORDER BY rq."order" ASC, ra.id ASC
           LIMIT 1),
          r.score
        ) = 5) AS count_5,
        COUNT(*) FILTER (WHERE COALESCE(
          (SELECT CAST(ra.answer_value AS INTEGER)
           FROM rating_answers ra
           INNER JOIN rating_questions rq ON ra.question_id = rq.id
           WHERE ra.rating_id = r.id
             AND rq.question_type = 'rating'
             AND ra.answer_value ~ '^[1-5]$'
           ORDER BY rq."order" ASC, ra.id ASC
           LIMIT 1),
          r.score
        ) BETWEEN 1 AND 5) AS total_count,
        AVG(COALESCE(
          (SELECT CAST(ra.answer_value AS INTEGER)
           FROM rating_answers ra
           INNER JOIN rating_questions rq ON ra.question_id = rq.id
           WHERE ra.rating_id = r.id
             AND rq.question_type = 'rating'
             AND ra.answer_value ~ '^[1-5]$'
           ORDER BY rq."order" ASC, ra.id ASC
           LIMIT 1),
          r.score
        )) AS avg_rating,
        COUNT(*) FILTER (WHERE COALESCE(
          (SELECT CAST(ra.answer_value AS INTEGER)
           FROM rating_answers ra
           INNER JOIN rating_questions rq ON ra.question_id = rq.id
           WHERE ra.rating_id = r.id
             AND rq.question_type = 'rating'
             AND ra.answer_value ~ '^[1-5]$'
           ORDER BY rq."order" ASC, ra.id ASC
           LIMIT 1),
          r.score
        ) <= 2) AS low_count,
        COUNT(*) FILTER (WHERE COALESCE(
          (SELECT CAST(ra.answer_value AS INTEGER)
           FROM rating_answers ra
           INNER JOIN rating_questions rq ON ra.question_id = rq.id
           WHERE ra.rating_id = r.id
             AND rq.question_type = 'rating'
             AND ra.answer_value ~ '^[1-5]$'
           ORDER BY rq."order" ASC, ra.id ASC
           LIMIT 1),
          r.score
        ) <= 2 AND r.contact IS NOT NULL AND TRIM(r.contact) != '') AS contact_low_count,
        NOW() AS updated_at
      FROM ratings r
      INNER JOIN devices d ON r.device_id = d.id
      INNER JOIN locations loc ON d.location_id = loc.id
      WHERE DATE(r.created_at) >= ${fromDateStr}::date
        AND DATE(r.created_at) <= ${toDateStr}::date
      GROUP BY
        DATE(r.created_at),
        d.id
      ON CONFLICT (day, device_id)
      DO UPDATE SET
        primary_location_id = EXCLUDED.primary_location_id,
        secondary_location_id = EXCLUDED.secondary_location_id,
        vendor_id = EXCLUDED.vendor_id,
        -- NOTE: These values REPLACE the existing ones (recalculate from scratch),
        -- they do NOT add to the values set by recordRatingEvent.
        -- This ensures data consistency by recalculating from the raw ratings table.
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

    // For INSERT ... ON CONFLICT, PostgreSQL returns the number of rows affected
    // The result is an array-like object, we need to check the actual return format
    const rowsAffected = (result as any).rowCount || (result as any).length || 0;
    console.log(`[Refresh Stats] Updated ${rowsAffected} device-day combinations for date range ${fromDateStr} to ${toDateStr}`);

    // Return the number of rows affected
    return rowsAffected;
  } catch (error: any) {
    // Provide better error message
    const errorMessage = error?.message || String(error);
    const errorCode = error?.code;
    throw new Error(
      `Failed to refresh daily stats: ${errorMessage}${errorCode ? ` (code: ${errorCode})` : ""}\n` +
      `Make sure the feedback_daily_device_stats table exists by running migrations.`
    );
  }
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
