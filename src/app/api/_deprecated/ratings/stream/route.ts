/**
 * DEPRECATED: This route is now handled by Elysia at /api/ratings/stream
 * See: src/lib/elysia/routes/ratings.ts
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ratings, locations, devices } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { desc, eq, inArray, and } from "drizzle-orm";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 30; // SSE streams can run longer

// GET - SSE stream for live ratings feed (filtered by vendor)
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const vendorId = session.user.vendorId ? parseInt(session.user.vendorId) : null;
  if (!vendorId) {
    return NextResponse.json({ error: "User must be associated with a vendor" }, { status: 403 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();

      const send = (data: object) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      // Get vendor locations
      const vendorLocations = await db.query.locations.findMany({
        where: eq(locations.vendorId, vendorId),
      });
      const locationIds = vendorLocations.map(loc => loc.id);

      if (locationIds.length === 0) {
        send({ type: "initial", ratings: [] });
        return;
      }

      // Send initial data (filtered by vendor)
      const recentRatings = await db
        .select()
        .from(ratings)
        .where(inArray(ratings.locationId, locationIds))
        .orderBy(desc(ratings.createdAt))
        .limit(50);

      // Optimized: Only fetch devices and locations needed for these ratings
      const ratingDeviceIds = [...new Set(recentRatings.map(r => r.deviceId))];
      const ratingLocationIds = [...new Set(recentRatings.map(r => r.locationId))];

      const fetchedDevices = ratingDeviceIds.length > 0
        ? await db.query.devices.findMany({
            where: inArray(devices.id, ratingDeviceIds),
            columns: {
              id: true,
              label: true,
              locationId: true,
              vendorId: true,
            },
          })
        : [];
      const fetchedLocations = vendorLocations.filter(loc => ratingLocationIds.includes(loc.id));

      // Create lookup maps for O(1) access
      const deviceMap = new Map(fetchedDevices.map(d => [d.id, d]));
      const locationMap = new Map(fetchedLocations.map(l => [l.id, l]));

      const ratingsWithRelations = recentRatings.map((rating) => ({
        ...rating,
        device: deviceMap.get(rating.deviceId) || null,
        location: locationMap.get(rating.locationId) || null,
      }));

      send({ type: "initial", ratings: ratingsWithRelations });

      // Poll for new ratings every 2 seconds
      let lastId = recentRatings[0]?.id || 0;
      const interval = setInterval(async () => {
        try {
          const allRatings = await db
            .select()
            .from(ratings)
            .where(inArray(ratings.locationId, locationIds))
            .orderBy(desc(ratings.createdAt));
          const newRatings = allRatings.filter((r) => r.id > lastId);

          if (newRatings.length > 0) {
            // Optimized: Only fetch devices and locations needed for new ratings
            const newRatingDeviceIds = [...new Set(newRatings.map(r => r.deviceId))];
            const newRatingLocationIds = [...new Set(newRatings.map(r => r.locationId))];

            const fetchedDevices = newRatingDeviceIds.length > 0
              ? await db.query.devices.findMany({
                  where: inArray(devices.id, newRatingDeviceIds),
                  columns: {
                    id: true,
                    label: true,
                    locationId: true,
                    vendorId: true,
                  },
                })
              : [];
            const fetchedLocations = vendorLocations.filter(loc => newRatingLocationIds.includes(loc.id));

            // Create lookup maps for O(1) access
            const deviceMap = new Map(fetchedDevices.map(d => [d.id, d]));
            const locationMap = new Map(fetchedLocations.map(l => [l.id, l]));

            const ratingsWithRelations = newRatings.map((rating) => ({
              ...rating,
              device: deviceMap.get(rating.deviceId) || null,
              location: locationMap.get(rating.locationId) || null,
            }));

            send({ type: "new", ratings: ratingsWithRelations });
            lastId = newRatings[0].id;
          }
        } catch (error) {
          console.error("Error polling ratings:", error);
        }
      }, 2000);

      // Cleanup on close
      return () => {
        clearInterval(interval);
        controller.close();
      };
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
*/
