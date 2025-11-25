import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ratings, locations, devices } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { desc, eq, inArray, and } from "drizzle-orm";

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

      const allDevices = await db.query.devices.findMany({
        where: inArray(devices.locationId, locationIds),
      });
      const allLocations = vendorLocations;

      const ratingsWithRelations = recentRatings.map((rating) => ({
        ...rating,
        device: allDevices.find((d) => d.id === rating.deviceId),
        location: allLocations.find((l) => l.id === rating.locationId),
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
            const fetchedDevices = await db.query.devices.findMany({
              where: inArray(devices.locationId, locationIds),
            });
            const fetchedLocations = vendorLocations;

            const ratingsWithRelations = newRatings.map((rating) => ({
              ...rating,
              device: fetchedDevices.find((d) => d.id === rating.deviceId),
              location: fetchedLocations.find((l) => l.id === rating.locationId),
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
