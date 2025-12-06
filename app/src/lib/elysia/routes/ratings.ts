import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { ratings, devices, locations, ratingAnswers, ratingQuestions } from "@/lib/db/schema";
import { eq, desc, gte, lte, and, count, inArray, asc } from "drizzle-orm";
import { recordRatingEvent } from "@/lib/jobs/recordRatingEvent";
import { getSelectedVendorId } from "@/lib/api/vendor-access";
import { requireAuth, errorResponse } from "../app";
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
      return errorResponse("Unknown device", 401);
    }

    if (device.tokenExpiresAt && device.tokenExpiresAt.getTime() <= Date.now()) {
      return errorResponse("Device token expired", 401);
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

    // Use submittedAt from client if provided and valid, otherwise use server time
    let createdAt = new Date();
    if (body.submittedAt) {
      try {
        const clientTimestamp = new Date(body.submittedAt);
        const now = new Date();
        const maxFutureOffset = 5 * 60 * 1000; // 5 minutes in the future (clock drift tolerance)
        const maxPastOffset = 30 * 24 * 60 * 60 * 1000; // 30 days in the past (reasonable limit)

        // Validate timestamp: not too far in the future, not too far in the past
        if (
          clientTimestamp.getTime() <= now.getTime() + maxFutureOffset &&
          clientTimestamp.getTime() >= now.getTime() - maxPastOffset
        ) {
          createdAt = clientTimestamp;
        } else {
          console.warn(
            `[Ratings API] Invalid submittedAt timestamp: ${body.submittedAt}, using server time`
          );
        }
      } catch (e) {
        console.warn(
          `[Ratings API] Failed to parse submittedAt: ${body.submittedAt}, using server time`,
          e
        );
      }
    }

    // Handle new format: answers array with questionId and answerValue
    let primaryScore: number | undefined = body.score;
    let hasQuestionAnswers = false;

    if (body.answers && Array.isArray(body.answers) && body.answers.length > 0) {
      hasQuestionAnswers = true;

      // Find the first rating-type question to use as primary score
      const ratingQuestionIds = body.answers
        .map(a => a.questionId)
        .filter((id): id is number => typeof id === 'number');

      if (ratingQuestionIds.length > 0) {
        const foundRatingQuestions = await db.query.ratingQuestions.findMany({
          where: inArray(ratingQuestions.id, ratingQuestionIds),
        });

        const ratingTypeQuestionIds = new Set(
          foundRatingQuestions
            .filter(q => q.questionType === 'rating')
            .map(q => q.id)
        );

        const firstRatingAnswer = body.answers.find(
          a => a.questionId && ratingTypeQuestionIds.has(a.questionId)
        );

        if (firstRatingAnswer && typeof firstRatingAnswer.answerValue === 'string') {
          const score = parseInt(firstRatingAnswer.answerValue);
          if (!isNaN(score) && score >= 1 && score <= 5) {
            primaryScore = score;
          }
        }
      }

      // If no rating question found, try to parse first answer as score
      if (primaryScore === undefined && body.answers[0]) {
        const firstAnswer = body.answers[0];
        if (typeof firstAnswer.answerValue === 'string') {
          const score = parseInt(firstAnswer.answerValue);
          if (!isNaN(score) && score >= 1 && score <= 5) {
            primaryScore = score;
          }
        }
      }
    }

    // Fallback: use provided score or default to 3
    if (primaryScore === undefined) {
      primaryScore = body.score ?? 3;
    }

    const [newRating] = await db
      .insert(ratings)
      .values({
        deviceId: device.id,
        locationId: device.locationId,
        vendorId: device.vendorId,
        score: primaryScore,
        comment: body.comment,
        customerName: body.customerName,
        contact: body.contact,
        createdAt,
      })
      .returning({ id: ratings.id });

    // Insert question answers if provided
    if (hasQuestionAnswers && body.answers) {
      const validQuestionIds = body.answers
        .filter(a => a.questionId && typeof a.questionId === 'number')
        .map(a => a.questionId as number);

      if (validQuestionIds.length > 0) {
        // Verify that all questionIds exist in the database
        const existingQuestions = await db.query.ratingQuestions.findMany({
          where: inArray(ratingQuestions.id, validQuestionIds),
          columns: { id: true },
        });

        const existingQuestionIds = new Set(existingQuestions.map(q => q.id));

        const answersToInsert = body.answers
          .filter(a => {
            const questionId = typeof a.questionId === 'number' ? a.questionId : null;
            return questionId !== null && existingQuestionIds.has(questionId);
          })
          .map((answer) => ({
            ratingId: newRating.id,
            questionId: answer.questionId as number,
            answerValue: String(answer.answerValue || ''),
            answerData: answer.answerData || null,
            createdAt,
          }));

        if (answersToInsert.length > 0) {
          await db.insert(ratingAnswers).values(answersToInsert);
        }
      }
    }

    // Real-time stats updates disabled - use refresh button instead
    // This prevents double-counting issues when refresh job runs
    // try {
    //   await recordRatingEvent({
    //     score: primaryScore,
    //     deviceId: device.id,
    //     vendorId: device.vendorId,
    //     primaryLocationId,
    //     secondaryLocationId,
    //     hasContact,
    //     createdAt,
    //   });
    // } catch (error) {
    //   console.error("[Ratings API] Error updating stats:", error);
    // }

    return { ok: true };
  }, {
    body: t.Object({
      deviceToken: t.String({ format: "uuid" }),
      score: t.Optional(t.Number({ minimum: 1, maximum: 5 })), // Optional for backward compatibility
      comment: t.Optional(t.String({ maxLength: 1000 })),
      customerName: t.Optional(t.String({ maxLength: 120 })),
      contact: t.Optional(t.String({ maxLength: 160 })),
      submittedAt: t.Optional(t.String()), // ISO 8601 timestamp from client
      answers: t.Optional(
        t.Array(
          t.Object({
            questionId: t.Number(), // Required for new format
            answerValue: t.String(), // The answer value (score as string, text, option id, etc.)
            answerData: t.Optional(t.Any()), // Optional complex data
          })
        )
      ),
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

    const ratingIds = allRatings.map((rating) => rating.id);

    // Fetch answers with question metadata
    const allAnswers = ratingIds.length > 0
      ? await db.query.ratingAnswers.findMany({
          where: inArray(ratingAnswers.ratingId, ratingIds),
          with: {
            question: true,
          },
          orderBy: (answers, { asc }) => [
            asc(answers.id),
          ],
        })
      : [];

    const answersByRating = new Map<number, (typeof allAnswers)[number][]>();
    allAnswers.forEach((answer) => {
      const existing = answersByRating.get(answer.ratingId) || [];
      answersByRating.set(answer.ratingId, [...existing, answer]);
    });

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

    const ratingsWithRelations = allRatings.map((rating) => {
      const answers = answersByRating.get(rating.id) || [];
      return {
        ...rating,
        answers: answers.map(a => {
          // For multiple choice, try to resolve index to option text if answerValue is a number
          let displayValue = a.answerValue;
          if (a.question?.questionType === 'multiple_choice' && a.question.options) {
            const options = Array.isArray(a.question.options) ? a.question.options : [];
            const answerIndex = parseInt(a.answerValue);
            if (!isNaN(answerIndex) && answerIndex >= 0 && answerIndex < options.length) {
              // Answer is an index, use the option text
              displayValue = options[answerIndex];
            }
            // If answerValue is already text (not a number), use it as-is
          }
          return {
            questionId: a.questionId,
            questionText: a.question?.questionText || null,
            questionType: a.question?.questionType || null,
            answerValue: a.answerValue, // Keep original for data integrity
            displayValue: displayValue, // Human-readable value
            answerData: a.answerData,
            questionOptions: a.question?.options || null, // Include options for UI
          };
        }),
        device: deviceMap.get(rating.deviceId) || null,
        location: locationMap.get(rating.locationId) || null,
      };
    });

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
