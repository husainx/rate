import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { ratingQuestions, deviceProfiles } from "@/lib/db/schema";
import { eq, and, asc } from "drizzle-orm";
import { getSelectedVendorId } from "@/lib/api/vendor-access";
import { requireAuth } from "../app";
import { auth } from "@/lib/auth";

export const ratingQuestionsRoutes = new Elysia({ prefix: "/rating-questions" })
  .derive(async ({ request }) => {
    // Get session for authenticated routes
    const session = await auth();
    return { session };
  })
  // GET /api/rating-questions?deviceProfileId=X - Get questions for a device profile
  .get("/", async ({ session, query }) => {
    const deviceProfileId = query.deviceProfileId ? parseInt(query.deviceProfileId) : null;

    if (!deviceProfileId) {
      throw new Error("deviceProfileId is required");
    }

    // For public access (kiosk), allow fetching questions without auth
    // For admin access, verify vendor access
    if (session?.user) {
      const authSession = requireAuth(session);
      const profile = await db.query.deviceProfiles.findFirst({
        where: eq(deviceProfiles.id, deviceProfileId),
      });

      if (!profile) {
        throw new Error("Device profile not found");
      }

      const { vendorId, error } = await getSelectedVendorId(authSession);
      if (error || !vendorId) {
        throw new Error(error || "No vendor selected");
      }

      if (profile.vendorId !== vendorId && authSession.user.role !== "super_admin") {
        throw new Error("Device profile does not belong to the selected vendor");
      }
    }

    const questions = await db.query.ratingQuestions.findMany({
      where: eq(ratingQuestions.deviceProfileId, deviceProfileId),
      with: {
        emojiCollection: {
          columns: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: [asc(ratingQuestions.order)],
    });

    return questions;
  }, {
    query: t.Object({
      deviceProfileId: t.String(),
    }),
  })
  // POST /api/rating-questions - Create a new question (admin only)
  .post("/", async ({ session, body }) => {
    const authSession = requireAuth(session);
    const { vendorId: selectedVendorId, error: vendorError } = await getSelectedVendorId(authSession);

    if (vendorError) {
      throw new Error(vendorError);
    }
    if (!selectedVendorId) {
      throw new Error("Invalid vendor");
    }

    // Verify device profile belongs to vendor
    const profile = await db.query.deviceProfiles.findFirst({
      where: eq(deviceProfiles.id, body.deviceProfileId),
    });

    if (!profile) {
      throw new Error("Device profile not found");
    }

    if (profile.vendorId !== selectedVendorId && authSession.user.role !== "super_admin") {
      throw new Error("Device profile does not belong to the selected vendor");
    }

    // Validate question type
    const validQuestionTypes = ["rating", "multiple_choice", "text", "yes_no"];
    if (!validQuestionTypes.includes(body.questionType)) {
      throw new Error(`Invalid question type. Must be one of: ${validQuestionTypes.join(", ")}`);
    }

    // Validate options for multiple_choice
    if (body.questionType === "multiple_choice") {
      let optionsArray: string[] = [];
      if (body.options) {
        if (Array.isArray(body.options)) {
          optionsArray = body.options;
        } else if (typeof body.options === "object" && body.options.options && Array.isArray(body.options.options)) {
          optionsArray = body.options.options;
        }
      }
      if (optionsArray.length === 0) {
        throw new Error("Multiple choice questions require at least one option");
      }
    }

    const [question] = await db
      .insert(ratingQuestions)
      .values({
        deviceProfileId: body.deviceProfileId,
        questionText: body.questionText,
        questionType: body.questionType,
        order: body.order ?? 0,
        required: body.required ?? true,
        options: body.options || null,
        emojiCollectionId: body.emojiCollectionId || null,
      })
      .returning();

    return question;
  }, {
    body: t.Object({
      deviceProfileId: t.Number(),
      questionText: t.String({ minLength: 1 }),
      questionType: t.String(),
      order: t.Optional(t.Number()),
      required: t.Optional(t.Boolean()),
      options: t.Optional(t.Any()),
      emojiCollectionId: t.Optional(t.Number()),
    }),
  })
  // PUT /api/rating-questions/:id - Update a question (admin only)
  .put("/:id", async ({ session, params, body }) => {
    const authSession = requireAuth(session);
    const questionId = parseInt(params.id);

    if (isNaN(questionId)) {
      throw new Error("Invalid question ID");
    }

    const question = await db.query.ratingQuestions.findFirst({
      where: eq(ratingQuestions.id, questionId),
      with: {
        deviceProfile: true,
      },
    });

    if (!question) {
      throw new Error("Question not found");
    }

    const { vendorId: selectedVendorId, error: vendorError } = await getSelectedVendorId(authSession);
    if (vendorError) {
      throw new Error(vendorError);
    }

    if (question.deviceProfile.vendorId !== selectedVendorId && authSession.user.role !== "super_admin") {
      throw new Error("Question does not belong to the selected vendor");
    }

    // Validate question type if provided
    if (body.questionType) {
      const validQuestionTypes = ["rating", "multiple_choice", "text", "yes_no"];
      if (!validQuestionTypes.includes(body.questionType)) {
        throw new Error(`Invalid question type. Must be one of: ${validQuestionTypes.join(", ")}`);
      }
    }

    // Validate options for multiple_choice
    if (body.questionType === "multiple_choice" || (question.questionType === "multiple_choice" && body.options !== undefined)) {
      const options = body.options ?? question.options;
      let optionsArray: string[] = [];
      if (options) {
        if (Array.isArray(options)) {
          optionsArray = options;
        } else if (typeof options === "object" && options.options && Array.isArray(options.options)) {
          optionsArray = options.options;
        }
      }
      if (optionsArray.length === 0) {
        throw new Error("Multiple choice questions require at least one option");
      }
    }

    const updateData: any = {
      updatedAt: new Date(),
    };
    if (body.questionText !== undefined) updateData.questionText = body.questionText;
    if (body.questionType !== undefined) updateData.questionType = body.questionType;
    if (body.order !== undefined) updateData.order = body.order;
    if (body.required !== undefined) updateData.required = body.required;
    if (body.options !== undefined) updateData.options = body.options;
    if (body.emojiCollectionId !== undefined) updateData.emojiCollectionId = body.emojiCollectionId || null;

    const [updated] = await db
      .update(ratingQuestions)
      .set(updateData)
      .where(eq(ratingQuestions.id, questionId))
      .returning();

    return updated;
  }, {
    params: t.Object({
      id: t.String(),
    }),
    body: t.Object({
      questionText: t.Optional(t.String({ minLength: 1 })),
      questionType: t.Optional(t.String()),
      order: t.Optional(t.Number()),
      required: t.Optional(t.Boolean()),
      options: t.Optional(t.Any()),
      emojiCollectionId: t.Optional(t.Number()),
    }),
  })
  // DELETE /api/rating-questions/:id - Delete a question (admin only)
  .delete("/:id", async ({ session, params }) => {
    const authSession = requireAuth(session);
    const questionId = parseInt(params.id);

    if (isNaN(questionId)) {
      throw new Error("Invalid question ID");
    }

    const question = await db.query.ratingQuestions.findFirst({
      where: eq(ratingQuestions.id, questionId),
      with: {
        deviceProfile: true,
      },
    });

    if (!question) {
      throw new Error("Question not found");
    }

    const { vendorId: selectedVendorId, error: vendorError } = await getSelectedVendorId(authSession);
    if (vendorError) {
      throw new Error(vendorError);
    }

    if (question.deviceProfile.vendorId !== selectedVendorId && authSession.user.role !== "super_admin") {
      throw new Error("Question does not belong to the selected vendor");
    }

    await db.delete(ratingQuestions).where(eq(ratingQuestions.id, questionId));
    return { success: true };
  }, {
    params: t.Object({
      id: t.String(),
    }),
  });
