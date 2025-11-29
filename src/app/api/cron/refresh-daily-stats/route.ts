import { NextResponse } from "next/server";
import { refreshDailyFeedbackStats, refreshDailyFeedbackStatsForLastDays } from "@/lib/jobs/refreshDailyFeedbackStats";

/**
 * API route to refresh daily feedback stats
 *
 * Can be called:
 * - Manually via HTTP request
 * - Via Vercel Cron Jobs (https://vercel.com/docs/cron-jobs)
 * - Via external cron service
 *
 * Query parameters:
 * - days: number - Refresh last N days (default: 7)
 * - from: string - Start date YYYY-MM-DD (requires 'to' parameter)
 * - to: string - End date YYYY-MM-DD (requires 'from' parameter)
 *
 * Example:
 *   GET /api/cron/refresh-daily-stats?days=30
 *   GET /api/cron/refresh-daily-stats?from=2024-01-01&to=2024-01-31
 */
export const maxDuration = 60; // Allow up to 60 seconds for large date ranges

export async function GET(req: Request) {
  // Optional: Add CRON_SECRET environment variable for production security
  // For now, allowing access since middleware handles public routes
  // In production, you can add: if (process.env.CRON_SECRET && req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return 401

  try {
    const { searchParams } = new URL(req.url);
    const daysParam = searchParams.get("days");
    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");

    let rowsAffected = 0;

    if (fromParam && toParam) {
      // Custom date range
      console.log(`[Refresh Stats API] Refreshing stats from ${fromParam} to ${toParam}`);
      rowsAffected = await refreshDailyFeedbackStats(fromParam, toParam);
    } else {
      // Default: last N days (default 7)
      const days = daysParam ? parseInt(daysParam, 10) : 7;
      console.log(`[Refresh Stats API] Refreshing stats for last ${days} days`);
      rowsAffected = await refreshDailyFeedbackStatsForLastDays(days);
    }

    return NextResponse.json({
      success: true,
      rowsAffected,
      message: `Refreshed stats for ${rowsAffected} device-day combinations`,
    });
  } catch (error) {
    console.error("[Refresh Stats API] Error:", error);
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
