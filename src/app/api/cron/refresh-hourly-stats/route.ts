import { NextResponse } from "next/server";
import { refreshHourlyFeedbackStats, refreshHourlyFeedbackStatsForPreviousHour, refreshHourlyFeedbackStatsForLastHours } from "@/lib/jobs/refreshHourlyFeedbackStats";

/**
 * API route to refresh hourly feedback stats
 *
 * Can be called:
 * - Manually via HTTP request
 * - Via Vercel Cron Jobs (https://vercel.com/docs/cron-jobs) - recommended at end of each hour
 * - Via external cron service
 *
 * Query parameters:
 * - hours: number - Refresh last N hours (default: 1, which refreshes previous hour)
 * - from: string - Start hour timestamp (requires 'to' parameter)
 * - to: string - End hour timestamp (requires 'from' parameter)
 * - previous: boolean - Refresh only the previous hour (default: true if no params)
 *
 * Example:
 *   GET /api/cron/refresh-hourly-stats (refreshes previous hour)
 *   GET /api/cron/refresh-hourly-stats?hours=24
 *   GET /api/cron/refresh-hourly-stats?from=2024-01-01T14:00:00Z&to=2024-01-01T15:00:00Z
 */
export const maxDuration = 60; // Allow up to 60 seconds for large hour ranges

export async function GET(req: Request) {
  // Optional: Add CRON_SECRET environment variable for production security
  // For now, allowing access since middleware handles public routes
  // In production, you can add: if (process.env.CRON_SECRET && req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return 401

  try {
    const { searchParams } = new URL(req.url);
    const hoursParam = searchParams.get("hours");
    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");
    const previousParam = searchParams.get("previous");

    let rowsAffected = 0;

    if (fromParam && toParam) {
      // Custom hour range
      console.log(`[Refresh Hourly Stats API] Refreshing stats from ${fromParam} to ${toParam}`);
      rowsAffected = await refreshHourlyFeedbackStats(fromParam, toParam);
    } else if (hoursParam) {
      // Last N hours
      const hours = parseInt(hoursParam, 10);
      console.log(`[Refresh Hourly Stats API] Refreshing stats for last ${hours} hours`);
      rowsAffected = await refreshHourlyFeedbackStatsForLastHours(hours);
    } else if (previousParam === "false") {
      // Explicitly don't refresh previous hour - refresh all available data
      console.log(`[Refresh Hourly Stats API] Refreshing all available hourly stats`);
      rowsAffected = await refreshHourlyFeedbackStats();
    } else {
      // Default: refresh previous hour (typically called at end of each hour)
      console.log(`[Refresh Hourly Stats API] Refreshing stats for previous hour`);
      rowsAffected = await refreshHourlyFeedbackStatsForPreviousHour();
    }

    return NextResponse.json({
      success: true,
      rowsAffected,
      message: `Refreshed stats for ${rowsAffected} device-hour combinations`,
    });
  } catch (error) {
    console.error("[Refresh Hourly Stats API] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

// Also support POST for cron services that prefer POST
export async function POST(req: Request) {
  return GET(req);
}
