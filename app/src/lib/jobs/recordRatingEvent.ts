import { db } from "@/lib/db";
import {
  feedbackHourlyDeviceStats,
  feedbackDailyDeviceStats,
} from "@/lib/db/schema";
import { sql } from "drizzle-orm";

/**
 * NOTE: This function is currently DISABLED to prevent double-counting.
 * Stats are now only updated via the refresh button/jobs which recalculate
 * everything from scratch from the raw ratings table.
 *
 * Question stats (feedbackHourlyQuestionStats, feedbackDailyQuestionStats)
 * were never updated by this function - they are only updated via refresh jobs.
 */
export async function recordRatingEvent({
  score,
  deviceId,
  vendorId,
  primaryLocationId,
  secondaryLocationId,
  hasContact,
  createdAt = new Date(),
}: {
  score: number;
  deviceId: number;
  vendorId: number;
  primaryLocationId: number | null;
  secondaryLocationId: number | null;
  hasContact: boolean;
  createdAt?: Date;
}) {
  const hour = new Date(createdAt);
  hour.setMinutes(0, 0, 0); // bucket to hour

  const dayDate = new Date(createdAt);
  dayDate.setHours(0, 0, 0, 0); // bucket to day
  const day = dayDate.toISOString().split("T")[0]; // Convert to YYYY-MM-DD string

  const c = [0, 0, 0, 0, 0];
  c[score - 1] = 1; // set correct count index

  const low = score <= 2 ? 1 : 0;

  await db.transaction(async (tx) => {
    // 🔥 HOURLY UPSERT
    await tx
      .insert(feedbackHourlyDeviceStats)
      .values({
        hour,
        deviceId,
        vendorId,
        primaryLocationId,
        secondaryLocationId,
        count1: c[0],
        count2: c[1],
        count3: c[2],
        count4: c[3],
        count5: c[4],
        totalCount: 1,
        lowCount: low,
        contactLowCount: hasContact && low ? 1 : 0,
        avgRating: score,
      })
      .onConflictDoUpdate({
        target: [
          feedbackHourlyDeviceStats.hour,
          feedbackHourlyDeviceStats.deviceId,
        ],
        set: {
          count1: sql`${feedbackHourlyDeviceStats.count1} + ${c[0]}`,
          count2: sql`${feedbackHourlyDeviceStats.count2} + ${c[1]}`,
          count3: sql`${feedbackHourlyDeviceStats.count3} + ${c[2]}`,
          count4: sql`${feedbackHourlyDeviceStats.count4} + ${c[3]}`,
          count5: sql`${feedbackHourlyDeviceStats.count5} + ${c[4]}`,
          totalCount: sql`${feedbackHourlyDeviceStats.totalCount} + 1`,
          lowCount: sql`${feedbackHourlyDeviceStats.lowCount} + ${low}`,
          contactLowCount: sql`${feedbackHourlyDeviceStats.contactLowCount} + ${
            hasContact && low ? 1 : 0
          }`,
          avgRating: sql`
            ( (${feedbackHourlyDeviceStats.avgRating} * ${feedbackHourlyDeviceStats.totalCount}) + ${score})
            / (${feedbackHourlyDeviceStats.totalCount} + 1)
          `,
          updatedAt: sql`now()`,
        },
      });

    // 🔥 DAILY UPSERT
    await tx
      .insert(feedbackDailyDeviceStats)
      .values({
        day,
        deviceId,
        vendorId,
        primaryLocationId,
        secondaryLocationId,
        count1: c[0],
        count2: c[1],
        count3: c[2],
        count4: c[3],
        count5: c[4],
        totalCount: 1,
        lowCount: low,
        contactLowCount: hasContact && low ? 1 : 0,
        avgRating: score,
      })
      .onConflictDoUpdate({
        target: [
          feedbackDailyDeviceStats.day,
          feedbackDailyDeviceStats.deviceId,
        ],
        set: {
          count1: sql`${feedbackDailyDeviceStats.count1} + ${c[0]}`,
          count2: sql`${feedbackDailyDeviceStats.count2} + ${c[1]}`,
          count3: sql`${feedbackDailyDeviceStats.count3} + ${c[2]}`,
          count4: sql`${feedbackDailyDeviceStats.count4} + ${c[3]}`,
          count5: sql`${feedbackDailyDeviceStats.count5} + ${c[4]}`,
          totalCount: sql`${feedbackDailyDeviceStats.totalCount} + 1`,
          lowCount: sql`${feedbackDailyDeviceStats.lowCount} + ${low}`,
          contactLowCount: sql`${feedbackDailyDeviceStats.contactLowCount} + ${
            hasContact && low ? 1 : 0
          }`,
          avgRating: sql`
            ( (${feedbackDailyDeviceStats.avgRating} * ${feedbackDailyDeviceStats.totalCount}) + ${score})
            / (${feedbackDailyDeviceStats.totalCount} + 1)
          `,
          updatedAt: sql`now()`,
        },
      });
  });
}
