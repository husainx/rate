import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { ratings, devices, locations } from "@/lib/db/schema";

/**
 * Aggregates hourly feedback stats from the ratings table and upserts into feedbackHourlyDeviceStats.
 * Automatically determines the actual hour range from the ratings table to ensure accurate updates.
 *
 * @param fromHour - Start hour (inclusive) as Date or timestamp string (optional - will use actual min hour if not provided)
 * @param toHour - End hour (inclusive) as Date or timestamp string (optional - will use actual max hour if not provided)
 * @returns Number of rows inserted/updated
 */
export async function refreshHourlyFeedbackStats(
  fromHour?: string | Date,
  toHour?: string | Date
): Promise<number> {
  try {
    // First, get the actual hour range from the ratings table
    const hourRangeResult = await db.execute(sql`
      SELECT
        DATE_TRUNC('hour', MIN(created_at))::timestamp AS min_hour,
        DATE_TRUNC('hour', MAX(created_at))::timestamp AS max_hour
      FROM ratings
    `);

    // Handle different result formats (Drizzle may return rows differently)
    const row = Array.isArray(hourRangeResult) && hourRangeResult.length > 0
      ? hourRangeResult[0]
      : (hourRangeResult as any)[0] || null;

    const actualMinHour = row?.min_hour ? new Date(row.min_hour) : null;
    const actualMaxHour = row?.max_hour ? new Date(row.max_hour) : null;

    if (!actualMinHour || !actualMaxHour) {
      console.log("[Refresh Hourly Stats] No ratings data found in database");
      return 0;
    }

    // Normalize hours to start of hour (minutes/seconds/ms = 0)
    actualMinHour.setMinutes(0, 0, 0);
    actualMaxHour.setMinutes(0, 0, 0);

    // Determine the hour range to use
    let fromHourDate: Date;
    let toHourDate: Date;

    if (fromHour && toHour) {
      // Use provided hours, but clamp them to the actual data range
      fromHourDate = typeof fromHour === "string" ? new Date(fromHour) : fromHour;
      toHourDate = typeof toHour === "string" ? new Date(toHour) : toHour;

      // Normalize to start of hour
      fromHourDate.setMinutes(0, 0, 0);
      toHourDate.setMinutes(0, 0, 0);

      // Clamp to actual data range
      if (fromHourDate < actualMinHour) fromHourDate = new Date(actualMinHour);
      if (fromHourDate > actualMaxHour) fromHourDate = new Date(actualMaxHour);
      if (toHourDate > actualMaxHour) toHourDate = new Date(actualMaxHour);
      if (toHourDate < actualMinHour) toHourDate = new Date(actualMinHour);

      console.log(`[Refresh Hourly Stats] Requested: ${fromHourDate.toISOString()} to ${toHourDate.toISOString()}, Actual data: ${actualMinHour.toISOString()} to ${actualMaxHour.toISOString()}`);
    } else {
      // Use the actual hour range from ratings table
      fromHourDate = new Date(actualMinHour);
      toHourDate = new Date(actualMaxHour);
      console.log(`[Refresh Hourly Stats] No hour range specified, using actual hour range from ratings table: ${fromHourDate.toISOString()} to ${toHourDate.toISOString()}`);
    }

    // Ensure fromHour <= toHour
    if (fromHourDate > toHourDate) {
      console.log(`[Refresh Hourly Stats] Invalid hour range: ${fromHourDate.toISOString()} > ${toHourDate.toISOString()}. No data to update.`);
      return 0;
    }

    // Use a single SQL statement with grouping and ON CONFLICT to upsert
    // This aggregates stats from ratings table, joining with devices and locations
    // to get primary_location_id (parent location) and secondary_location_id (device's direct location)
    // For scores: prefer first rating-type question answer from rating_answers, fall back to ratings.score
    // According to MULTI_QUESTION_RATINGS.md: "First rating question's answer becomes the primary score"
    // Note: We group only by (hour, device_id) to match the unique constraint.
    // For location fields, we use MAX() to pick a value (devices should have consistent locations)
    const result = await db.execute(sql`
      INSERT INTO feedback_hourly_device_stats (
        hour,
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
        DATE_TRUNC('hour', r.created_at) AS hour,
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
      WHERE DATE_TRUNC('hour', r.created_at) >= ${fromHourDate.toISOString()}::timestamp
        AND DATE_TRUNC('hour', r.created_at) <= ${toHourDate.toISOString()}::timestamp
      GROUP BY
        DATE_TRUNC('hour', r.created_at),
        d.id
      ON CONFLICT (hour, device_id)
      DO UPDATE SET
        primary_location_id = EXCLUDED.primary_location_id,
        secondary_location_id = EXCLUDED.secondary_location_id,
        vendor_id = EXCLUDED.vendor_id,
        -- NOTE: These values REPLACE the existing ones (recalculate from scratch),
        -- they do NOT add to any values. This ensures data consistency by recalculating from the raw ratings table.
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
    console.log(`[Refresh Hourly Stats] Updated ${rowsAffected} device-hour combinations for hour range ${fromHourDate.toISOString()} to ${toHourDate.toISOString()}`);

    // Return the number of rows affected
    return typeof rowsAffected === 'number' ? rowsAffected : 0;
  } catch (error: any) {
    // Provide better error message with full details
    const errorMessage = error?.message || String(error);
    const errorCode = error?.code;
    const errorDetail = error?.detail || "";
    const errorHint = error?.hint || "";

    console.error("[Refresh Hourly Stats] Full error details:", {
      message: errorMessage,
      code: errorCode,
      detail: errorDetail,
      hint: errorHint,
      error: error,
    });

    throw new Error(
      `Failed to refresh hourly stats: ${errorMessage}${errorCode ? ` (code: ${errorCode})` : ""}${errorDetail ? `\nDetail: ${errorDetail}` : ""}${errorHint ? `\nHint: ${errorHint}` : ""}\n` +
      `Make sure the feedback_hourly_device_stats table exists by running migrations: npm run db:migrate`
    );
  }
}

/**
 * Helper function to refresh stats for a specific hour
 */
export async function refreshHourlyFeedbackStatsForHour(hour: string | Date): Promise<number> {
  const hourDate = typeof hour === "string" ? new Date(hour) : hour;
  hourDate.setMinutes(0, 0, 0);

  const nextHour = new Date(hourDate);
  nextHour.setHours(nextHour.getHours() + 1);

  return refreshHourlyFeedbackStats(hourDate, nextHour);
}

/**
 * Helper function to refresh stats for the last N hours
 */
export async function refreshHourlyFeedbackStatsForLastHours(hours: number): Promise<number> {
  const toHour = new Date();
  toHour.setMinutes(0, 0, 0);

  const fromHour = new Date(toHour);
  fromHour.setHours(fromHour.getHours() - hours);

  return refreshHourlyFeedbackStats(fromHour, toHour);
}

/**
 * Refresh stats for the previous hour (typically called at the end of each hour)
 */
export async function refreshHourlyFeedbackStatsForPreviousHour(): Promise<number> {
  const previousHour = new Date();
  previousHour.setHours(previousHour.getHours() - 1);
  previousHour.setMinutes(0, 0, 0);

  return refreshHourlyFeedbackStatsForHour(previousHour);
}
