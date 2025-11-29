import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { ratings, devices, locations } from "@/lib/db/schema";
import { eq, desc, gte, lte, and, count, inArray } from "drizzle-orm";
import { recordRatingEvent } from "@/lib/jobs/recordRatingEvent";
import { getSelectedVendorId } from "@/lib/api/vendor-access";
import { requireAuth } from "../app";
import { auth } from "@/lib/auth";

export const ratingsRoutes = new Elysia({ prefix: "/ratings" })
  .derive(async ({ request }) => {
    // Get session for authenticated routes
    const session = await auth();
    return { session };
  })
  // POST /api/ratings - Submit a rating
  .post("/", async ({ body }) => {
    const device = await db.query.devices.findFirst({
      where: eq(devices.token, body.deviceToken),
    });

    if (!device) {
      throw new Error("Unknown device");
    }

    const location = await db.query.locations.findFirst({
      where: eq(locations.id, device.locationId),
      columns: {
        id: true,
        parentId: true,
      },
    });

    const primaryLocationId = location?.parentId || null;
    const secondaryLocationId = device.locationId;
    const hasContact = !!(body.contact && body.contact.trim());

    const createdAt = new Date();
    await db.insert(ratings).values({
      deviceId: device.id,
      locationId: device.locationId,
      vendorId: device.vendorId,
      score: body.score,
      comment: body.comment,
      customerName: body.customerName,
      contact: body.contact,
      createdAt,
    });

    try {
      await recordRatingEvent({
        score: body.score,
        deviceId: device.id,
        vendorId: device.vendorId,
        primaryLocationId,
        secondaryLocationId,
        hasContact,
        createdAt,
      });
    } catch (error) {
      console.error("[Ratings API] Error updating stats:", error);
    }

    return { ok: true };
  }, {
    body: t.Object({
      deviceToken: t.String({ format: "uuid" }),
      score: t.Number({ minimum: 1, maximum: 5 }),
      comment: t.Optional(t.String({ maxLength: 1000 })),
      customerName: t.Optional(t.String({ maxLength: 120 })),
      contact: t.Optional(t.String({ maxLength: 160 })),
    }),
  })
  // GET /api/ratings - List ratings
  .get("/", async ({ session, query }) => {
    const authSession = requireAuth(session);
    const { vendorId, error } = await getSelectedVendorId(authSession);

    if (error) {
      throw new Error(error);
    }

    if (!vendorId) {
      return {
        data: [],
        pagination: {
          page: 1,
          limit: 20,
          total: 0,
          totalPages: 0,
        },
      };
    }

    const locationId = query.locationId ? parseInt(query.locationId) : null;
    const startDate = query.startDate || null;
    const endDate = query.endDate || null;
    const page = parseInt(query.page || "1");
    const limit = parseInt(query.limit || "20");
    const offset = (page - 1) * limit;

    const vendorLocations = await db.query.locations.findMany({
      where: eq(locations.vendorId, vendorId),
    });
    const locationIds = vendorLocations.map(loc => loc.id);

    if (locationIds.length === 0) {
      return {
        data: [],
        pagination: {
          page,
          limit,
          total: 0,
          totalPages: 0,
        },
      };
    }

    const conditions = [inArray(ratings.locationId, locationIds)];

    if (locationId) {
      if (!locationIds.includes(locationId)) {
        throw new Error("Location not found or access denied");
      }
      conditions.push(eq(ratings.locationId, locationId));
    }

    if (startDate) {
      conditions.push(gte(ratings.createdAt, new Date(startDate)));
    }

    if (endDate) {
      const endDateObj = new Date(endDate);
      endDateObj.setHours(23, 59, 59, 999);
      conditions.push(lte(ratings.createdAt, endDateObj));
    }

    const whereClause = and(...conditions);
    const [totalResult] = await db
      .select({ count: count() })
      .from(ratings)
      .where(whereClause);
    const total = totalResult?.count || 0;

    const allRatings = await db
      .select()
      .from(ratings)
      .where(whereClause)
      .orderBy(desc(ratings.createdAt))
      .limit(limit)
      .offset(offset);

    const ratingDeviceIds = [...new Set(allRatings.map(r => r.deviceId))];
    const ratingLocationIds = [...new Set(allRatings.map(r => r.locationId))];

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

    const deviceMap = new Map(fetchedDevices.map(d => [d.id, d]));
    const locationMap = new Map(fetchedLocations.map(l => [l.id, l]));

    const ratingsWithRelations = allRatings.map((rating) => ({
      ...rating,
      device: deviceMap.get(rating.deviceId) || null,
      location: locationMap.get(rating.locationId) || null,
    }));

    return {
      data: ratingsWithRelations,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }, {
    query: t.Optional(t.Object({
      locationId: t.Optional(t.String()),
      startDate: t.Optional(t.String()),
      endDate: t.Optional(t.String()),
      page: t.Optional(t.String()),
      limit: t.Optional(t.String()),
    })),
  })
  // GET /api/ratings/stream - SSE stream for live ratings
  .get("/stream", async ({ session, set }) => {
    const authSession = requireAuth(session);
    const vendorId = authSession.user.vendorId ? parseInt(authSession.user.vendorId) : null;

    if (!vendorId) {
      throw new Error("User must be associated with a vendor");
    }

    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();

        const send = (data: object) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        };

        const vendorLocations = await db.query.locations.findMany({
          where: eq(locations.vendorId, vendorId),
        });
        const locationIds = vendorLocations.map(loc => loc.id);

        if (locationIds.length === 0) {
          send({ type: "initial", ratings: [] });
          return;
        }

        const recentRatings = await db
          .select()
          .from(ratings)
          .where(inArray(ratings.locationId, locationIds))
          .orderBy(desc(ratings.createdAt))
          .limit(50);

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

        const deviceMap = new Map(fetchedDevices.map(d => [d.id, d]));
        const locationMap = new Map(fetchedLocations.map(l => [l.id, l]));

        const ratingsWithRelations = recentRatings.map((rating) => ({
          ...rating,
          device: deviceMap.get(rating.deviceId) || null,
          location: locationMap.get(rating.locationId) || null,
        }));

        send({ type: "initial", ratings: ratingsWithRelations });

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

        return () => {
          clearInterval(interval);
          controller.close();
        };
      },
    });

    set.headers = {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    };

    return stream;
  });
