import { db } from "@/lib/db";
import { sql } from "drizzle-orm";

/**
 * Aggregates daily feedback stats per question from the rating_answers table
 * and upserts into feedbackDailyQuestionStats.
 *
 * @param fromDate - Start date (inclusive) in YYYY-MM-DD format or Date object
 * @param toDate - End date (inclusive) in YYYY-MM-DD format or Date object
 * @returns Number of rows inserted/updated
 */
export async function refreshDailyQuestionStats(
  fromDate?: string | Date,
  toDate?: string | Date
): Promise<number> {
  try {
    // First, get the actual date range from the ratings table that have answers
    const dateRangeResult = await db.execute(sql`
      SELECT
        MIN(DATE(r.created_at))::text AS min_date,
        MAX(DATE(r.created_at))::text AS max_date
      FROM rating_answers ra
      INNER JOIN ratings r ON ra.rating_id = r.id
    `);

    const row = Array.isArray(dateRangeResult) && dateRangeResult.length > 0
      ? dateRangeResult[0]
      : (dateRangeResult as any)[0] || null;

    const actualMinDate = row?.min_date as string | null;
    const actualMaxDate = row?.max_date as string | null;

    if (!actualMinDate || !actualMaxDate) {
      console.log("[Refresh Question Stats] No rating answers data found in database");
      return 0;
    }

    // Determine the date range to use
    let fromDateStr: string;
    let toDateStr: string;

    if (fromDate && toDate) {
      const requestedFrom = typeof fromDate === "string" ? fromDate : fromDate.toISOString().split("T")[0];
      const requestedTo = typeof toDate === "string" ? toDate : toDate.toISOString().split("T")[0];

      // Use the requested range, but ensure it doesn't go beyond actual data
      // This allows refreshing a specific range even if it's wider than actual data
      fromDateStr = requestedFrom;
      toDateStr = requestedTo;

      console.log(`[Refresh Question Stats] Requested: ${requestedFrom} to ${requestedTo}, Actual data: ${actualMinDate} to ${actualMaxDate}, Using: ${fromDateStr} to ${toDateStr}`);
    } else {
      fromDateStr = actualMinDate;
      toDateStr = actualMaxDate;
      console.log(`[Refresh Question Stats] No date range specified, using actual date range: ${fromDateStr} to ${toDateStr}`);
    }

    if (fromDateStr > toDateStr) {
      console.log(`[Refresh Question Stats] Invalid date range: ${fromDateStr} > ${toDateStr}. No data to update.`);
      return 0;
    }

    // Aggregate stats for rating-type questions
    let ratingResult;
    try {
      console.log("[Refresh Daily Question Stats] Executing rating query for date range:", fromDateStr, "to", toDateStr);
      ratingResult = await db.execute(sql`
      INSERT INTO feedback_daily_question_stats (
        day,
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
        DATE(r.created_at) AS day,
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
        AND DATE(r.created_at) >= ${fromDateStr}::date
        AND DATE(r.created_at) <= ${toDateStr}::date
      GROUP BY
        DATE(r.created_at),
        rq.id,
        d.id
      ON CONFLICT ON CONSTRAINT feedback_daily_question_stats_day_question_device_uniq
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
      console.log(`[Refresh Daily Question Stats] Rating query completed: ${ratingRowCount} rows affected`);
    } catch (error: any) {
      console.error("[Refresh Daily Question Stats] ERROR in rating query!");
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
      console.log("[Refresh Daily Question Stats] Executing yes_no query for date range:", fromDateStr, "to", toDateStr);
      yesNoResult = await db.execute(sql`
      INSERT INTO feedback_daily_question_stats (
        day,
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
        DATE(r.created_at) AS day,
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
        AND DATE(r.created_at) >= ${fromDateStr}::date
        AND DATE(r.created_at) <= ${toDateStr}::date
      GROUP BY
        DATE(r.created_at),
        rq.id,
        d.id
      ON CONFLICT ON CONSTRAINT feedback_daily_question_stats_day_question_device_uniq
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
      console.error("[Refresh Daily Question Stats] Error in yes_no query:", error);
      throw error;
    }

    // Aggregate stats for multiple_choice questions (using JSONB for option counts)
    let multiChoiceResult;
    try {
      console.log("[Refresh Daily Question Stats] Executing multiple_choice query for date range:", fromDateStr, "to", toDateStr);
      multiChoiceResult = await db.execute(sql`
      INSERT INTO feedback_daily_question_stats (
        day,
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
        DATE(r.created_at) AS day,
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
            AND DATE(r2.created_at) = DATE(r.created_at)
            AND r2.device_id = d.id
          GROUP BY ra2.answer_value
        ) sub
      ) option_agg ON true
      WHERE rq.question_type = 'multiple_choice'
        AND DATE(r.created_at) >= ${fromDateStr}::date
        AND DATE(r.created_at) <= ${toDateStr}::date
      GROUP BY
        DATE(r.created_at),
        rq.id,
        d.id,
        option_agg.option_counts
      ON CONFLICT ON CONSTRAINT feedback_daily_question_stats_day_question_device_uniq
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
      console.error("[Refresh Daily Question Stats] ERROR in multiple_choice query!");
      console.error("Error type:", typeof error);
      console.error("Error constructor:", error?.constructor?.name);
      console.error("Error message:", error?.message);
      console.error("Error code:", error?.code);
      console.error("Error detail:", error?.detail);
      console.error("Error hint:", error?.hint);
      console.error("Error severity:", error?.severity);
      console.error("Error position:", error?.position);
      console.error("Error internalPosition:", error?.internalPosition);
      console.error("Error internalQuery:", error?.internalQuery);
      console.error("Error where:", error?.where);
      console.error("Error schema:", error?.schema);
      console.error("Error table:", error?.table);
      console.error("Error column:", error?.column);
      console.error("Error dataType:", error?.dataType);
      console.error("Error constraint:", error?.constraint);
      console.error("Error file:", error?.file);
      console.error("Error line:", error?.line);
      console.error("Error routine:", error?.routine);
      console.error("Full error object:", error);
      console.error("Error string:", String(error));
      console.error("Error JSON:", JSON.stringify(error, Object.getOwnPropertyNames(error)));

      // Create a new error with all the details preserved
      const enhancedError = new Error(
        `Multiple choice query failed: ${error?.message || String(error)}\n` +
        `Code: ${error?.code || 'N/A'}\n` +
        `Detail: ${error?.detail || 'N/A'}\n` +
        `Hint: ${error?.hint || 'N/A'}\n` +
        `Position: ${error?.position || 'N/A'}`
      );
      (enhancedError as any).originalError = error;
      (enhancedError as any).code = error?.code;
      (enhancedError as any).detail = error?.detail;
      (enhancedError as any).hint = error?.hint;
      throw enhancedError;
    }

    // Aggregate stats for text questions (just count)
    let textResult;
    try {
      console.log("[Refresh Daily Question Stats] Executing text query for date range:", fromDateStr, "to", toDateStr);
      textResult = await db.execute(sql`
      INSERT INTO feedback_daily_question_stats (
        day,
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
        DATE(r.created_at) AS day,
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
        AND DATE(r.created_at) >= ${fromDateStr}::date
        AND DATE(r.created_at) <= ${toDateStr}::date
      GROUP BY
        DATE(r.created_at),
        rq.id,
        d.id
      ON CONFLICT ON CONSTRAINT feedback_daily_question_stats_day_question_device_uniq
      DO UPDATE SET
        primary_location_id = EXCLUDED.primary_location_id,
        secondary_location_id = EXCLUDED.secondary_location_id,
        vendor_id = EXCLUDED.vendor_id,
        question_type = EXCLUDED.question_type,
        total_count = EXCLUDED.total_count,
        updated_at = EXCLUDED.updated_at
    `);
    } catch (error: any) {
      console.error("[Refresh Daily Question Stats] Error in text query:", error);
      throw error;
    }

    const ratingRows = (ratingResult as any)?.rowCount || (ratingResult as any)?.length || 0;
    const yesNoRows = (yesNoResult as any)?.rowCount || (yesNoResult as any)?.length || 0;
    const multiChoiceRows = (multiChoiceResult as any)?.rowCount || (multiChoiceResult as any)?.length || 0;
    const textRows = (textResult as any)?.rowCount || (textResult as any)?.length || 0;
    const totalRows = ratingRows + yesNoRows + multiChoiceRows + textRows;

    console.log(`[Refresh Question Stats] Updated ${totalRows} rows (rating: ${ratingRows}, yes_no: ${yesNoRows}, multiple_choice: ${multiChoiceRows}, text: ${textRows}) for date range ${fromDateStr} to ${toDateStr}`);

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

    console.error("[Refresh Daily Question Stats] ERROR CAUGHT:", errorInfo);
    console.error("[Refresh Daily Question Stats] Full error:", error);

    // Try to extract meaningful error message
    const errorMessage = error?.message || error?.detail || error?.hint || error?.toString() || String(error) || 'Unknown error';
    const errorCode = error?.code;
    const errorDetails = error?.detail || error?.hint || '';

    const fullErrorMessage = `Failed to refresh daily question stats: ${errorMessage}${errorCode ? ` (code: ${errorCode})` : ""}${errorDetails ? `\nDetails: ${errorDetails}` : ""}\nMake sure the feedback_daily_question_stats table exists by running migrations.`;

    console.error("[Refresh Daily Question Stats] Throwing error:", fullErrorMessage);

    throw new Error(fullErrorMessage);
  }
}

/**
 * Helper function to refresh stats for a single day
 */
export async function refreshDailyQuestionStatsForDay(day: string | Date): Promise<number> {
  const dayStr = typeof day === "string" ? day : day.toISOString().split("T")[0];
  const nextDay = new Date(dayStr);
  nextDay.setDate(nextDay.getDate() + 1);
  return refreshDailyQuestionStats(dayStr, nextDay.toISOString().split("T")[0]);
}

/**
 * Helper function to refresh stats for the last N days
 */
export async function refreshDailyQuestionStatsForLastDays(days: number): Promise<number> {
  const toDate = new Date();
  toDate.setHours(23, 59, 59, 999);
  const fromDate = new Date(toDate);
  fromDate.setDate(fromDate.getDate() - days);
  fromDate.setHours(0, 0, 0, 0);

  return refreshDailyQuestionStats(
    fromDate.toISOString().split("T")[0],
    toDate.toISOString().split("T")[0]
  );
}
