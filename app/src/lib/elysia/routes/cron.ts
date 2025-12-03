import { Elysia, t } from "elysia";
import { refreshDailyFeedbackStats, refreshDailyFeedbackStatsForLastDays } from "@/lib/jobs/refreshDailyFeedbackStats";
import { refreshHourlyFeedbackStats, refreshHourlyFeedbackStatsForLastHours } from "@/lib/jobs/refreshHourlyFeedbackStats";
import { refreshDailyQuestionStats, refreshDailyQuestionStatsForLastDays } from "@/lib/jobs/refreshDailyQuestionStats";
import { refreshHourlyQuestionStats, refreshHourlyQuestionStatsForLastHours } from "@/lib/jobs/refreshHourlyQuestionStats";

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

// Handler for refresh-daily-question-stats
async function handleRefreshDailyQuestionStats(query: { days?: string; from?: string; to?: string }) {
  try {
    const daysParam = query.days;
    const fromParam = query.from;
    const toParam = query.to;

    let rowsAffected = 0;

    if (fromParam && toParam) {
      console.log(`[Refresh Question Stats API] Refreshing daily question stats from ${fromParam} to ${toParam}`);
      rowsAffected = await refreshDailyQuestionStats(fromParam, toParam);
    } else {
      const days = daysParam ? parseInt(daysParam, 10) : 7;
      console.log(`[Refresh Question Stats API] Refreshing daily question stats for last ${days} days`);
      rowsAffected = await refreshDailyQuestionStatsForLastDays(days);
    }

    return {
      success: true,
      rowsAffected,
      message: `Refreshed question stats for ${rowsAffected} question-device-day combinations`,
    };
  } catch (error: any) {
    console.error("[Refresh Question Stats API] Error in handleRefreshDailyQuestionStats:", error);
    const errorMessage = error?.message || error?.toString() || String(error) || 'Unknown error';
    console.error("[Refresh Question Stats API] Error message:", errorMessage);
    throw new Error(`Failed to refresh daily question stats: ${errorMessage}`);
  }
}

// Handler for refresh-hourly-question-stats
async function handleRefreshHourlyQuestionStats(query: { hours?: string; from?: string; to?: string }) {
  try {
    const hoursParam = query.hours;
    const fromParam = query.from;
    const toParam = query.to;

    let rowsAffected = 0;

    if (fromParam && toParam) {
      console.log(`[Refresh Question Stats API] Refreshing hourly question stats from ${fromParam} to ${toParam}`);
      rowsAffected = await refreshHourlyQuestionStats(fromParam, toParam);
    } else {
      const hours = hoursParam ? parseInt(hoursParam, 10) : 24;
      console.log(`[Refresh Question Stats API] Refreshing hourly question stats for last ${hours} hours`);
      rowsAffected = await refreshHourlyQuestionStatsForLastHours(hours);
    }

    return {
      success: true,
      rowsAffected,
      message: `Refreshed question stats for ${rowsAffected} question-device-hour combinations`,
    };
  } catch (error: any) {
    console.error("[Refresh Question Stats API] Error in handleRefreshHourlyQuestionStats:", error);
    const errorMessage = error?.message || error?.toString() || String(error) || 'Unknown error';
    console.error("[Refresh Question Stats API] Error message:", errorMessage);
    throw new Error(`Failed to refresh hourly question stats: ${errorMessage}`);
  }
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
  })
  // Question stats routes
  .get("/refresh-daily-question-stats", async ({ query }) => {
    return handleRefreshDailyQuestionStats(query);
  }, {
    query: t.Optional(t.Object({
      days: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    })),
  })
  .post("/refresh-daily-question-stats", async ({ query }) => {
    return handleRefreshDailyQuestionStats(query);
  }, {
    query: t.Optional(t.Object({
      days: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    })),
  })
  .get("/refresh-hourly-question-stats", async ({ query }) => {
    return handleRefreshHourlyQuestionStats(query);
  }, {
    query: t.Optional(t.Object({
      hours: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    })),
  })
  .post("/refresh-hourly-question-stats", async ({ query }) => {
    return handleRefreshHourlyQuestionStats(query);
  }, {
    query: t.Optional(t.Object({
      hours: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    })),
  });
