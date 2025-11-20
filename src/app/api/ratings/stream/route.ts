import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ratings } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { desc } from "drizzle-orm";

// GET - SSE stream for live ratings feed
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();

      const send = (data: object) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      // Send initial data
      const recentRatings = await db
        .select()
        .from(ratings)
        .orderBy(desc(ratings.createdAt))
        .limit(50);

      const devices = await db.query.devices.findMany();
      const locations = await db.query.locations.findMany();

      const ratingsWithRelations = recentRatings.map((rating) => ({
        ...rating,
        device: devices.find((d) => d.id === rating.deviceId),
        location: locations.find((l) => l.id === rating.locationId),
      }));

      send({ type: "initial", ratings: ratingsWithRelations });

      // Poll for new ratings every 2 seconds
      let lastId = recentRatings[0]?.id || 0;
      const interval = setInterval(async () => {
        try {
          const allRatings = await db
            .select()
            .from(ratings)
            .orderBy(desc(ratings.createdAt));
          const newRatings = allRatings.filter((r) => r.id > lastId);

          if (newRatings.length > 0) {
            const devices = await db.query.devices.findMany();
            const locations = await db.query.locations.findMany();

            const ratingsWithRelations = newRatings.map((rating) => ({
              ...rating,
              device: devices.find((d) => d.id === rating.deviceId),
              location: locations.find((l) => l.id === rating.locationId),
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
