import { Elysia, t } from "elysia";
import { refreshDailyFeedbackStats, refreshDailyFeedbackStatsForLastDays } from "@/lib/jobs/refreshDailyFeedbackStats";
import { refreshHourlyFeedbackStats, refreshHourlyFeedbackStatsForLastHours } from "@/lib/jobs/refreshHourlyFeedbackStats";

// Handler for refresh-daily-stats
async function handleRefreshDailyStats(query: { days?: string; from?: string; to?: string }) {
  const daysParam = query.days;
  const fromParam = query.from;
  const toParam = query.to;

  let rowsAffected = 0;

  if (fromParam && toParam) {
    console.log(`[Refresh Stats API] Refreshing stats from ${fromParam} to ${toParam}`);
    rowsAffected = await refreshDailyFeedbackStats(fromParam, toParam);
  } else {
    const days = daysParam ? parseInt(daysParam, 10) : 7;
    console.log(`[Refresh Stats API] Refreshing stats for last ${days} days`);
    rowsAffected = await refreshDailyFeedbackStatsForLastDays(days);
  }

  return {
    success: true,
    rowsAffected,
    message: `Refreshed stats for ${rowsAffected} device-day combinations`,
  };
}

// Handler for refresh-hourly-stats
async function handleRefreshHourlyStats(query: { hours?: string; from?: string; to?: string }) {
  const hoursParam = query.hours;
  const fromParam = query.from;
  const toParam = query.to;

  let rowsAffected = 0;

  if (fromParam && toParam) {
    console.log(`[Refresh Hourly Stats API] Refreshing stats from ${fromParam} to ${toParam}`);
    rowsAffected = await refreshHourlyFeedbackStats(fromParam, toParam);
  } else {
    const hours = hoursParam ? parseInt(hoursParam, 10) : 24;
    console.log(`[Refresh Hourly Stats API] Refreshing stats for last ${hours} hours`);
    rowsAffected = await refreshHourlyFeedbackStatsForLastHours(hours);
  }

  return {
    success: true,
    rowsAffected,
    message: `Refreshed stats for ${rowsAffected} device-hour combinations`,
  };
}

export const cronRoutes = new Elysia({ prefix: "/cron" })
  .get("/refresh-daily-stats", async ({ query }) => {
    return handleRefreshDailyStats(query);
  }, {
    query: t.Optional(t.Object({
      days: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    })),
  })
  .post("/refresh-daily-stats", async ({ query }) => {
    return handleRefreshDailyStats(query);
  }, {
    query: t.Optional(t.Object({
      days: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    })),
  })
  .get("/refresh-hourly-stats", async ({ query }) => {
    return handleRefreshHourlyStats(query);
  }, {
    query: t.Optional(t.Object({
      hours: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    })),
  })
  .post("/refresh-hourly-stats", async ({ query }) => {
    return handleRefreshHourlyStats(query);
  }, {
    query: t.Optional(t.Object({
      hours: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    })),
  });
