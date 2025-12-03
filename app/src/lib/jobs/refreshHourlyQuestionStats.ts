import { db } from "@/lib/db";
import { sql } from "drizzle-orm";

/**
 * Aggregates hourly feedback stats per question from the rating_answers table
 * and upserts into feedbackHourlyQuestionStats.
 *
 * @param fromHour - Start hour (inclusive) as Date or timestamp string
 * @param toHour - End hour (inclusive) as Date or timestamp string
 * @returns Number of rows inserted/updated
 */
export async function refreshHourlyQuestionStats(
  fromHour?: string | Date,
  toHour?: string | Date
): Promise<number> {
  try {
    // First, get the actual hour range from the ratings table that have answers
    const hourRangeResult = await db.execute(sql`
      SELECT
        DATE_TRUNC('hour', MIN(r.created_at))::timestamp AS min_hour,
        DATE_TRUNC('hour', MAX(r.created_at))::timestamp AS max_hour
      FROM rating_answers ra
      INNER JOIN ratings r ON ra.rating_id = r.id
    `);

    const row = Array.isArray(hourRangeResult) && hourRangeResult.length > 0
      ? hourRangeResult[0]
      : (hourRangeResult as any)[0] || null;

    const actualMinHour = row?.min_hour ? new Date(row.min_hour) : null;
    const actualMaxHour = row?.max_hour ? new Date(row.max_hour) : null;

    if (!actualMinHour || !actualMaxHour) {
      console.log("[Refresh Hourly Question Stats] No rating answers data found in database");
      return 0;
    }

    actualMinHour.setMinutes(0, 0, 0);
    actualMaxHour.setMinutes(0, 0, 0);

    // Determine the hour range to use
    let fromHourDate: Date;
    let toHourDate: Date;

    if (fromHour && toHour) {
      fromHourDate = typeof fromHour === "string" ? new Date(fromHour) : fromHour;
      toHourDate = typeof toHour === "string" ? new Date(toHour) : toHour;

      fromHourDate.setMinutes(0, 0, 0);
      toHourDate.setMinutes(0, 0, 0);

      // Use the requested range - don't constrain to actual data range
      // This allows refreshing a specific range even if it's wider than actual data
      // The query will simply return 0 rows if there's no data, which is fine

      console.log(`[Refresh Hourly Question Stats] Requested: ${fromHourDate.toISOString()} to ${toHourDate.toISOString()}, Actual data: ${actualMinHour.toISOString()} to ${actualMaxHour.toISOString()}, Using: ${fromHourDate.toISOString()} to ${toHourDate.toISOString()}`);
    } else {
      fromHourDate = new Date(actualMinHour);
      toHourDate = new Date(actualMaxHour);
      console.log(`[Refresh Hourly Question Stats] No hour range specified, using actual hour range: ${fromHourDate.toISOString()} to ${toHourDate.toISOString()}`);
    }

    if (fromHourDate > toHourDate) {
      console.log(`[Refresh Hourly Question Stats] Invalid hour range: ${fromHourDate.toISOString()} > ${toHourDate.toISOString()}. No data to update.`);
      return 0;
    }

    // Aggregate stats for rating-type questions
    let ratingResult;
    try {
      ratingResult = await db.execute(sql`
      INSERT INTO feedback_hourly_question_stats (
        hour,
        question_id,
        device_id,
        primary_location_id,
        secondary_location_id,
        vendor_id,
        question_type,
        total_count,
        count_1,
        count_2,
        count_3,
        count_4,
        count_5,
        avg_rating,
        low_count,
        yes_count,
        no_count,
        option_counts,
        updated_at
      )
      SELECT
        DATE_TRUNC('hour', r.created_at) AS hour,
        rq.id AS question_id,
        d.id AS device_id,
        MAX(loc.parent_id) AS primary_location_id,
        MAX(d.location_id) AS secondary_location_id,
        MAX(d.vendor_id) AS vendor_id,
        'rating' AS question_type,
        COUNT(*) AS total_count,
        COUNT(*) FILTER (WHERE ra.answer_value = '1') AS count_1,
        COUNT(*) FILTER (WHERE ra.answer_value = '2') AS count_2,
        COUNT(*) FILTER (WHERE ra.answer_value = '3') AS count_3,
        COUNT(*) FILTER (WHERE ra.answer_value = '4') AS count_4,
        COUNT(*) FILTER (WHERE ra.answer_value = '5') AS count_5,
        AVG(CAST(ra.answer_value AS INTEGER)) FILTER (WHERE ra.answer_value ~ '^[1-5]$') AS avg_rating,
        COUNT(*) FILTER (WHERE ra.answer_value IN ('1', '2')) AS low_count,
        0 AS yes_count,
        0 AS no_count,
        NULL AS option_counts,
        NOW() AS updated_at
      FROM rating_answers ra
      INNER JOIN ratings r ON ra.rating_id = r.id
      INNER JOIN rating_questions rq ON ra.question_id = rq.id
      INNER JOIN devices d ON r.device_id = d.id
      INNER JOIN locations loc ON d.location_id = loc.id
      WHERE rq.question_type = 'rating'
        AND DATE_TRUNC('hour', r.created_at) >= ${fromHourDate.toISOString()}::timestamp
        AND DATE_TRUNC('hour', r.created_at) <= ${toHourDate.toISOString()}::timestamp
      GROUP BY
        DATE_TRUNC('hour', r.created_at),
        rq.id,
        d.id
      ON CONFLICT ON CONSTRAINT feedback_hourly_question_stats_hour_question_device_uniq
      DO UPDATE SET
        primary_location_id = EXCLUDED.primary_location_id,
        secondary_location_id = EXCLUDED.secondary_location_id,
        vendor_id = EXCLUDED.vendor_id,
        question_type = EXCLUDED.question_type,
        total_count = EXCLUDED.total_count,
        count_1 = EXCLUDED.count_1,
        count_2 = EXCLUDED.count_2,
        count_3 = EXCLUDED.count_3,
        count_4 = EXCLUDED.count_4,
        count_5 = EXCLUDED.count_5,
        avg_rating = EXCLUDED.avg_rating,
        low_count = EXCLUDED.low_count,
        updated_at = EXCLUDED.updated_at
    `);
      const ratingRowCount = (ratingResult as any)?.rowCount || (ratingResult as any)?.length || 0;
      console.log(`[Refresh Hourly Question Stats] Rating query completed: ${ratingRowCount} rows affected`);
    } catch (error: any) {
      console.error("[Refresh Hourly Question Stats] ERROR in rating query!");
      console.error("Error type:", typeof error);
      console.error("Error message:", error?.message);
      console.error("Error code:", error?.code);
      console.error("Error detail:", error?.detail);
      console.error("Full error:", error);
      throw error;
    }

    // Aggregate stats for yes_no questions
    let yesNoResult;
    try {
      yesNoResult = await db.execute(sql`
      INSERT INTO feedback_hourly_question_stats (
        hour,
        question_id,
        device_id,
        primary_location_id,
        secondary_location_id,
        vendor_id,
        question_type,
        total_count,
        count_1,
        count_2,
        count_3,
        count_4,
        count_5,
        avg_rating,
        low_count,
        yes_count,
        no_count,
        option_counts,
        updated_at
      )
      SELECT
        DATE_TRUNC('hour', r.created_at) AS hour,
        rq.id AS question_id,
        d.id AS device_id,
        MAX(loc.parent_id) AS primary_location_id,
        MAX(d.location_id) AS secondary_location_id,
        MAX(d.vendor_id) AS vendor_id,
        'yes_no' AS question_type,
        COUNT(*) AS total_count,
        0 AS count_1,
        0 AS count_2,
        0 AS count_3,
        0 AS count_4,
        0 AS count_5,
        NULL AS avg_rating,
        0 AS low_count,
        COUNT(*) FILTER (WHERE LOWER(ra.answer_value) IN ('yes', 'true', '1')) AS yes_count,
        COUNT(*) FILTER (WHERE LOWER(ra.answer_value) IN ('no', 'false', '0')) AS no_count,
        NULL AS option_counts,
        NOW() AS updated_at
      FROM rating_answers ra
      INNER JOIN ratings r ON ra.rating_id = r.id
      INNER JOIN rating_questions rq ON ra.question_id = rq.id
      INNER JOIN devices d ON r.device_id = d.id
      INNER JOIN locations loc ON d.location_id = loc.id
      WHERE rq.question_type = 'yes_no'
        AND DATE_TRUNC('hour', r.created_at) >= ${fromHourDate.toISOString()}::timestamp
        AND DATE_TRUNC('hour', r.created_at) <= ${toHourDate.toISOString()}::timestamp
      GROUP BY
        DATE_TRUNC('hour', r.created_at),
        rq.id,
        d.id
      ON CONFLICT ON CONSTRAINT feedback_hourly_question_stats_hour_question_device_uniq
      DO UPDATE SET
        primary_location_id = EXCLUDED.primary_location_id,
        secondary_location_id = EXCLUDED.secondary_location_id,
        vendor_id = EXCLUDED.vendor_id,
        question_type = EXCLUDED.question_type,
        total_count = EXCLUDED.total_count,
        yes_count = EXCLUDED.yes_count,
        no_count = EXCLUDED.no_count,
        updated_at = EXCLUDED.updated_at
    `);
    } catch (error: any) {
      console.error("[Refresh Hourly Question Stats] Error in yes_no query:", error);
      throw error;
    }

    // Aggregate stats for multiple_choice questions (using JSONB for option counts)
    let multiChoiceResult;
    try {
      multiChoiceResult = await db.execute(sql`
      INSERT INTO feedback_hourly_question_stats (
        hour,
        question_id,
        device_id,
        primary_location_id,
        secondary_location_id,
        vendor_id,
        question_type,
        total_count,
        count_1,
        count_2,
        count_3,
        count_4,
        count_5,
        avg_rating,
        low_count,
        yes_count,
        no_count,
        option_counts,
        updated_at
      )
      SELECT
        DATE_TRUNC('hour', r.created_at) AS hour,
        rq.id AS question_id,
        d.id AS device_id,
        MAX(loc.parent_id) AS primary_location_id,
        MAX(d.location_id) AS secondary_location_id,
        MAX(d.vendor_id) AS vendor_id,
        'multiple_choice' AS question_type,
        COUNT(*) AS total_count,
        0 AS count_1,
        0 AS count_2,
        0 AS count_3,
        0 AS count_4,
        0 AS count_5,
        NULL AS avg_rating,
        0 AS low_count,
        0 AS yes_count,
        0 AS no_count,
        COALESCE(
          option_agg.option_counts,
          '{}'::jsonb
        ) AS option_counts,
        NOW() AS updated_at
      FROM rating_answers ra
      INNER JOIN ratings r ON ra.rating_id = r.id
      INNER JOIN rating_questions rq ON ra.question_id = rq.id
      INNER JOIN devices d ON r.device_id = d.id
      INNER JOIN locations loc ON d.location_id = loc.id
      LEFT JOIN LATERAL (
        SELECT jsonb_object_agg(answer_value, cnt) AS option_counts
        FROM (
          SELECT ra2.answer_value, COUNT(*)::int AS cnt
          FROM rating_answers ra2
          INNER JOIN ratings r2 ON ra2.rating_id = r2.id
          WHERE ra2.question_id = rq.id
            AND DATE_TRUNC('hour', r2.created_at) = DATE_TRUNC('hour', r.created_at)
            AND r2.device_id = d.id
          GROUP BY ra2.answer_value
        ) sub
      ) option_agg ON true
      WHERE rq.question_type = 'multiple_choice'
        AND DATE_TRUNC('hour', r.created_at) >= ${fromHourDate.toISOString()}::timestamp
        AND DATE_TRUNC('hour', r.created_at) <= ${toHourDate.toISOString()}::timestamp
      GROUP BY
        DATE_TRUNC('hour', r.created_at),
        rq.id,
        d.id,
        option_agg.option_counts
      ON CONFLICT ON CONSTRAINT feedback_hourly_question_stats_hour_question_device_uniq
      DO UPDATE SET
        primary_location_id = EXCLUDED.primary_location_id,
        secondary_location_id = EXCLUDED.secondary_location_id,
        vendor_id = EXCLUDED.vendor_id,
        question_type = EXCLUDED.question_type,
        total_count = EXCLUDED.total_count,
        option_counts = EXCLUDED.option_counts,
        updated_at = EXCLUDED.updated_at
    `);
    } catch (error: any) {
      console.error("[Refresh Hourly Question Stats] Error in multiple_choice query:", error);
      throw error;
    }

    // Aggregate stats for text questions (just count)
    let textResult;
    try {
      textResult = await db.execute(sql`
      INSERT INTO feedback_hourly_question_stats (
        hour,
        question_id,
        device_id,
        primary_location_id,
        secondary_location_id,
        vendor_id,
        question_type,
        total_count,
        count_1,
        count_2,
        count_3,
        count_4,
        count_5,
        avg_rating,
        low_count,
        yes_count,
        no_count,
        option_counts,
        updated_at
      )
      SELECT
        DATE_TRUNC('hour', r.created_at) AS hour,
        rq.id AS question_id,
        d.id AS device_id,
        MAX(loc.parent_id) AS primary_location_id,
        MAX(d.location_id) AS secondary_location_id,
        MAX(d.vendor_id) AS vendor_id,
        'text' AS question_type,
        COUNT(*) AS total_count,
        0 AS count_1,
        0 AS count_2,
        0 AS count_3,
        0 AS count_4,
        0 AS count_5,
        NULL AS avg_rating,
        0 AS low_count,
        0 AS yes_count,
        0 AS no_count,
        NULL AS option_counts,
        NOW() AS updated_at
      FROM rating_answers ra
      INNER JOIN ratings r ON ra.rating_id = r.id
      INNER JOIN rating_questions rq ON ra.question_id = rq.id
      INNER JOIN devices d ON r.device_id = d.id
      INNER JOIN locations loc ON d.location_id = loc.id
      WHERE rq.question_type = 'text'
        AND DATE_TRUNC('hour', r.created_at) >= ${fromHourDate.toISOString()}::timestamp
        AND DATE_TRUNC('hour', r.created_at) <= ${toHourDate.toISOString()}::timestamp
      GROUP BY
        DATE_TRUNC('hour', r.created_at),
        rq.id,
        d.id
      ON CONFLICT ON CONSTRAINT feedback_hourly_question_stats_hour_question_device_uniq
      DO UPDATE SET
        primary_location_id = EXCLUDED.primary_location_id,
        secondary_location_id = EXCLUDED.secondary_location_id,
        vendor_id = EXCLUDED.vendor_id,
        question_type = EXCLUDED.question_type,
        total_count = EXCLUDED.total_count,
        updated_at = EXCLUDED.updated_at
    `);
    } catch (error: any) {
      console.error("[Refresh Hourly Question Stats] Error in text query:", error);
      throw error;
    }

    const ratingRows = (ratingResult as any)?.rowCount || (ratingResult as any)?.length || 0;
    const yesNoRows = (yesNoResult as any)?.rowCount || (yesNoResult as any)?.length || 0;
    const multiChoiceRows = (multiChoiceResult as any)?.rowCount || (multiChoiceResult as any)?.length || 0;
    const textRows = (textResult as any)?.rowCount || (textResult as any)?.length || 0;
    const totalRows = ratingRows + yesNoRows + multiChoiceRows + textRows;

    console.log(`[Refresh Hourly Question Stats] Updated ${totalRows} rows (rating: ${ratingRows}, yes_no: ${yesNoRows}, multiple_choice: ${multiChoiceRows}, text: ${textRows}) for hour range ${fromHourDate.toISOString()} to ${toHourDate.toISOString()}`);

    return totalRows;
  } catch (error: any) {
    // Log error details immediately to ensure they're captured
    const errorInfo = {
      message: error?.message,
      code: error?.code,
      detail: error?.detail,
      hint: error?.hint,
      stack: error?.stack,
      name: error?.name,
      toString: String(error),
      keys: error ? Object.keys(error) : [],
    };

    console.error("[Refresh Hourly Question Stats] ERROR CAUGHT:", errorInfo);
    console.error("[Refresh Hourly Question Stats] Full error:", error);

    // Try to extract meaningful error message
    const errorMessage = error?.message || error?.detail || error?.hint || error?.toString() || String(error) || 'Unknown error';
    const errorCode = error?.code;
    const errorDetails = error?.detail || error?.hint || '';

    const fullErrorMessage = `Failed to refresh hourly question stats: ${errorMessage}${errorCode ? ` (code: ${errorCode})` : ""}${errorDetails ? `\nDetails: ${errorDetails}` : ""}\nMake sure the feedback_hourly_question_stats table exists by running migrations.`;

    console.error("[Refresh Hourly Question Stats] Throwing error:", fullErrorMessage);

    throw new Error(fullErrorMessage);
  }
}

/**
 * Helper function to refresh stats for the last N hours
 */
export async function refreshHourlyQuestionStatsForLastHours(hours: number): Promise<number> {
  const toHour = new Date();
  toHour.setMinutes(0, 0, 0);
  const fromHour = new Date(toHour);
  fromHour.setHours(fromHour.getHours() - hours);

  return refreshHourlyQuestionStats(fromHour, toHour);
}
