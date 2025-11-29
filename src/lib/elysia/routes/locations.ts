import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { locations, vendors } from "@/lib/db/schema";
import { eq, and, count } from "drizzle-orm";
import { getSelectedVendorId } from "@/lib/api/vendor-access";
import { requireAuth } from "../app";
import { auth } from "@/lib/auth";

export const locationsRoutes = new Elysia({ prefix: "/locations" })
  .derive(async ({ request }) => {
    // Get session for authenticated routes
    const session = await auth();
    return { session };
  })
  .get("/", async ({ session }) => {
    const authSession = requireAuth(session);
    const isSuperAdmin = authSession.user.role === "super_admin";

    if (isSuperAdmin && !authSession.user.selectedVendorId) {
      const allLocations = await db.query.locations.findMany({
        with: {
          type: true,
        },
      });
      return allLocations;
    }

    const { vendorId, error } = await getSelectedVendorId(authSession);
    if (error) {
      throw new Error(error);
    }
    if (!vendorId) {
      return [];
    }

    const allLocations = await db.query.locations.findMany({
      where: eq(locations.vendorId, vendorId),
      with: {
        type: true,
      },
    });
    return allLocations;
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

    if (body.parentId) {
      const parentLocation = await db.query.locations.findFirst({
        where: eq(locations.id, body.parentId),
      });
      if (!parentLocation || parentLocation.vendorId !== vendorId) {
        throw new Error("Parent location not found or access denied");
      }
    }

    const vendor = await db.query.vendors.findFirst({
      where: eq(vendors.id, vendorId),
    });
    if (vendor?.maxLocations !== null && vendor?.maxLocations !== undefined) {
      const [locationCountResult] = await db
        .select({ count: count() })
        .from(locations)
        .where(eq(locations.vendorId, vendorId));
      const currentLocationCount = locationCountResult?.count || 0;
      if (currentLocationCount >= vendor.maxLocations) {
        throw new Error(`Maximum location limit reached (${vendor.maxLocations}). Cannot create more locations.`);
      }
    }

    const [location] = await db.insert(locations).values({
      name: body.name,
      typeId: body.typeId,
      parentId: body.parentId,
      vendorId,
    }).returning();
    return location;
  }, {
    body: t.Object({
      parentId: t.Optional(t.Number()),
      name: t.String({ minLength: 1, maxLength: 120 }),
      typeId: t.Number(),
      vendorId: t.Optional(t.Number()),
    }),
  })
  .put("/", async ({ session, body }) => {
    const authSession = requireAuth(session);
    const { id, ...updates } = body;

    const existingLocation = await db.query.locations.findFirst({
      where: eq(locations.id, id),
    });
    if (!existingLocation) {
      throw new Error("Location not found");
    }

    const { vendorId: selectedVendorId, error } = await getSelectedVendorId(authSession);
    if (error) {
      throw new Error(error);
    }

    if (existingLocation.vendorId !== selectedVendorId) {
      throw new Error("Location does not belong to the selected vendor");
    }

    if (updates.parentId !== undefined && updates.parentId !== null) {
      const parentLocation = await db.query.locations.findFirst({
        where: eq(locations.id, updates.parentId),
      });
      if (!parentLocation || parentLocation.vendorId !== existingLocation.vendorId) {
        throw new Error("Parent location not found or access denied");
      }
    }

    const whereClause = and(eq(locations.id, id), eq(locations.vendorId, selectedVendorId!));

    const [updated] = await db
      .update(locations)
      .set(updates)
      .where(whereClause)
      .returning();

    return updated;
  }, {
    body: t.Object({
      id: t.Number(),
      name: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
      typeId: t.Optional(t.Number()),
      parentId: t.Optional(t.Nullable(t.Number())),
    }),
  });
