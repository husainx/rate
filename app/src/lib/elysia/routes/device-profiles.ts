import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { deviceProfiles, vendorEmojiCollections } from "@/lib/db/schema";
import { eq, inArray, or, isNull } from "drizzle-orm";
import { getSelectedVendorId } from "@/lib/api/vendor-access";
import { requireAuth } from "../app";
import { auth } from "@/lib/auth";

export const deviceProfilesRoutes = new Elysia({ prefix: "/device-profiles" })
  .derive(async ({ request }) => {
    // Get session for authenticated routes
    const session = await auth();
    return { session };
  })
  .get("/", async ({ session }) => {
    const authSession = requireAuth(session);
    const isSuperAdmin = authSession.user.role === "super_admin";

    if (isSuperAdmin && !authSession.user.selectedVendorId) {
      const allProfiles = await db.query.deviceProfiles.findMany({
        with: {
          vendor: true,
          emojiCollection: {
            columns: {
              id: true,
              name: true,
            },
          },
        },
      });
      return allProfiles;
    }

    const { vendorId, error } = await getSelectedVendorId(authSession);
    if (error) {
      throw new Error(error);
    }
    if (!vendorId) {
      return [];
    }

    const profiles = await db.query.deviceProfiles.findMany({
      where: eq(deviceProfiles.vendorId, vendorId),
      with: {
        emojiCollection: {
          columns: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: (profiles, { asc }) => [asc(profiles.name)],
    });
    return profiles;
  })
  .post("/", async ({ session, body }) => {
    const authSession = requireAuth(session);
    const { vendorId: selectedVendorId, error: vendorError } = await getSelectedVendorId(authSession);

    if (vendorError) {
      throw new Error(vendorError);
    }
    if (!selectedVendorId) {
      throw new Error("Invalid vendor");
    }

    const [profile] = await db
      .insert(deviceProfiles)
      .values({
        vendorId: selectedVendorId,
        name: body.name,
        emojiCollectionId: body.emojiCollectionId || null,
        primaryColor: body.primaryColor || null,
      })
      .returning();

    return profile;
  }, {
    body: t.Object({
      name: t.String({ minLength: 1, maxLength: 120 }),
      emojiCollectionId: t.Optional(t.Number()),
      primaryColor: t.Optional(t.String({ minLength: 7, maxLength: 7 })),
    }),
  })
  .put("/", async ({ session, body }) => {
    const authSession = requireAuth(session);
    const { id, ...updates } = body;

    const profile = await db.query.deviceProfiles.findFirst({
      where: eq(deviceProfiles.id, id),
    });
    if (!profile) {
      throw new Error("Device profile not found");
    }

    const { vendorId: selectedVendorId, error: vendorError } = await getSelectedVendorId(authSession);
    if (vendorError) {
      throw new Error(vendorError);
    }

    if (profile.vendorId !== selectedVendorId) {
      throw new Error("Device profile does not belong to the selected vendor");
    }

    const updateData: any = {
      updatedAt: new Date(),
    };
    if (updates.name !== undefined) updateData.name = updates.name;
    if (updates.emojiCollectionId !== undefined) updateData.emojiCollectionId = updates.emojiCollectionId || null;
    if (updates.primaryColor !== undefined) updateData.primaryColor = updates.primaryColor || null;

    const [updated] = await db
      .update(deviceProfiles)
      .set(updateData)
      .where(eq(deviceProfiles.id, id))
      .returning();

    return updated;
  }, {
    body: t.Object({
      id: t.Number(),
      name: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
      emojiCollectionId: t.Optional(t.Number()),
      primaryColor: t.Optional(t.String({ minLength: 7, maxLength: 7 })),
    }),
  })
  .delete("/", async ({ session, query }) => {
    const authSession = requireAuth(session);
    const id = query.id ? parseInt(query.id) : null;

    if (!id) {
      throw new Error("Device profile ID is required");
    }

    const profile = await db.query.deviceProfiles.findFirst({
      where: eq(deviceProfiles.id, id),
    });
    if (!profile) {
      throw new Error("Device profile not found");
    }

    const { vendorId: selectedVendorId, error: vendorError } = await getSelectedVendorId(authSession);
    if (vendorError) {
      throw new Error(vendorError);
    }

    if (profile.vendorId !== selectedVendorId) {
      throw new Error("Device profile does not belong to the selected vendor");
    }

    await db.delete(deviceProfiles).where(eq(deviceProfiles.id, id));
    return { success: true };
  }, {
    query: t.Object({
      id: t.String(),
    }),
  });
