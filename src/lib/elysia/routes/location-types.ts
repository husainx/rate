import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { locationTypes } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getSelectedVendorId } from "@/lib/api/vendor-access";
import { requireAuth } from "../app";
import { auth } from "@/lib/auth";

export const locationTypesRoutes = new Elysia({ prefix: "/location-types" })
  .derive(async ({ request }) => {
    // Get session for authenticated routes
    const session = await auth();
    return { session };
  })
  .get("/", async ({ session }) => {
    const authSession = requireAuth(session);
    const isSuperAdmin = authSession.user.role === "super_admin";

    if (isSuperAdmin && !authSession.user.selectedVendorId) {
      const allTypes = await db.query.locationTypes.findMany({
        orderBy: (types, { asc }) => [asc(types.name)],
      });
      return allTypes;
    }

    const { vendorId, error } = await getSelectedVendorId(authSession);
    if (error) {
      throw new Error(error);
    }
    if (!vendorId) {
      return [];
    }

    const types = await db.query.locationTypes.findMany({
      where: eq(locationTypes.vendorId, vendorId),
      orderBy: (types, { asc }) => [asc(types.name)],
    });
    return types;
  })
  .post("/", async ({ session, body }) => {
    const authSession = requireAuth(session);
    const isSuperAdmin = authSession.user.role === "super_admin";
    let vendorId: number | null = null;

    if (isSuperAdmin) {
      if (body.vendorId) {
        vendorId = body.vendorId;
      } else if (authSession.user.selectedVendorId) {
        vendorId = parseInt(authSession.user.selectedVendorId);
      } else {
        throw new Error("vendorId is required for super admin");
      }
    } else {
      const vendorResult = await getSelectedVendorId(authSession);
      if (vendorResult.error) {
        throw new Error(vendorResult.error);
      }
      vendorId = vendorResult.vendorId;
      if (!vendorId) {
        throw new Error("No vendor selected. Please select a vendor first.");
      }
    }

    try {
      const [locationType] = await db
        .insert(locationTypes)
        .values({
          name: body.name,
          vendorId,
        })
        .returning();
      return locationType;
    } catch (error: any) {
      if (error.code === "23505") {
        throw new Error("Location type with this name already exists");
      }
      throw error;
    }
  }, {
    body: t.Object({
      name: t.String({ minLength: 1, maxLength: 40 }),
      vendorId: t.Optional(t.Number()),
    }),
  })
  .put("/", async ({ session, body }) => {
    const authSession = requireAuth(session);
    const isSuperAdmin = authSession.user.role === "super_admin";
    const { id, ...updates } = body;

    const existingType = await db.query.locationTypes.findFirst({
      where: eq(locationTypes.id, id),
    });
    if (!existingType) {
      throw new Error("Location type not found");
    }

    if (!isSuperAdmin) {
      const { vendorId: selectedVendorId, error } = await getSelectedVendorId(authSession);
      if (error) {
        throw new Error(error);
      }

      if (existingType.vendorId !== selectedVendorId) {
        throw new Error("Location type does not belong to the selected vendor");
      }
    }

    try {
      const [updated] = await db
        .update(locationTypes)
        .set(updates)
        .where(eq(locationTypes.id, id))
        .returning();
      return updated;
    } catch (error: any) {
      if (error.code === "23505") {
        throw new Error("Location type with this name already exists");
      }
      throw error;
    }
  }, {
    body: t.Object({
      id: t.Number(),
      name: t.Optional(t.String({ minLength: 1, maxLength: 40 })),
    }),
  })
  .delete("/", async ({ session, query }) => {
    const authSession = requireAuth(session);
    const isSuperAdmin = authSession.user.role === "super_admin";
    const id = query.id ? parseInt(query.id) : null;

    if (!id || isNaN(id)) {
      throw new Error("ID is required");
    }

    const existingType = await db.query.locationTypes.findFirst({
      where: eq(locationTypes.id, id),
    });
    if (!existingType) {
      throw new Error("Location type not found");
    }

    if (!isSuperAdmin) {
      const { vendorId: selectedVendorId, error } = await getSelectedVendorId(authSession);
      if (error) {
        throw new Error(error);
      }

      if (existingType.vendorId !== selectedVendorId) {
        throw new Error("Location type does not belong to the selected vendor");
      }
    }

    try {
      await db.delete(locationTypes).where(eq(locationTypes.id, id));
      return { success: true };
    } catch (error: any) {
      if (error.code === "23503") {
        throw new Error("Cannot delete location type that is in use");
      }
      throw error;
    }
  }, {
    query: t.Object({
      id: t.String(),
    }),
  });
