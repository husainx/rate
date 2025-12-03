/**
 * Script to refresh daily feedback stats
 * Usage:
 *   npm run refresh-stats                    # Refresh last 7 days
 *   npm run refresh-stats -- --days 30       # Refresh last 30 days
 *   npm run refresh-stats -- --from 2024-01-01 --to 2024-01-31  # Custom range
 *   npm run refresh-stats -- --day 2024-01-15  # Single day
 */
import { config } from "dotenv";
import { refreshDailyFeedbackStats, refreshDailyFeedbackStatsForDay, refreshDailyFeedbackStatsForLastDays } from "../src/lib/jobs/refreshDailyFeedbackStats";

// Load environment variables
config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const args = process.argv.slice(2);

  try {
    let rowsAffected = 0;

    // Parse command line arguments
    if (args.includes("--day")) {
      const dayIndex = args.indexOf("--day");
      const day = args[dayIndex + 1];
      if (!day) {
        throw new Error("--day requires a date (YYYY-MM-DD)");
      }
      console.log(`🔄 Refreshing stats for day: ${day}`);
      rowsAffected = await refreshDailyFeedbackStatsForDay(day);
      console.log(`✅ Refreshed stats for ${rowsAffected} device-day combinations`);
    } else if (args.includes("--from") && args.includes("--to")) {
      const fromIndex = args.indexOf("--from");
      const toIndex = args.indexOf("--to");
      const from = args[fromIndex + 1];
      const to = args[toIndex + 1];
      if (!from || !to) {
        throw new Error("--from and --to require dates (YYYY-MM-DD)");
      }
      console.log(`🔄 Refreshing stats from ${from} to ${to}`);
      rowsAffected = await refreshDailyFeedbackStats(from, to);
      console.log(`✅ Refreshed stats for ${rowsAffected} device-day combinations`);
    } else {
      // Default: refresh last 7 days
      const daysIndex = args.indexOf("--days");
      const days = daysIndex !== -1 ? parseInt(args[daysIndex + 1] || "7", 10) : 7;
      console.log(`🔄 Refreshing stats for last ${days} days`);
      rowsAffected = await refreshDailyFeedbackStatsForLastDays(days);
      console.log(`✅ Refreshed stats for ${rowsAffected} device-day combinations`);
    }

    console.log("✨ Done!");
  } catch (error) {
    console.error("❌ Error refreshing stats:", error);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
