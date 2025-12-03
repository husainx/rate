/**
 * DEPRECATED: This route is now handled by Elysia at /api/location-types
 * See: src/lib/elysia/routes/
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { locationTypes } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getSelectedVendorId } from "@/lib/api/vendor-access";

const createLocationTypeSchema = z.object({
  name: z.string().min(1).max(40),
});

const updateLocationTypeSchema = z.object({
  id: z.number(),
  name: z.string().min(1).max(40).optional(),
});

// GET - List all location types
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isSuperAdmin = session.user.role === "super_admin";

  // For super admin, return all types if no selected vendor
  if (isSuperAdmin && !session.user.selectedVendorId) {
    const allTypes = await db.query.locationTypes.findMany({
      orderBy: (types, { asc }) => [asc(types.name)],
    });
    return NextResponse.json(allTypes);
  }

  // Get and validate selected vendor ID
  const { vendorId, error } = await getSelectedVendorId(session);

  if (error) {
    return NextResponse.json({ error }, { status: 403 });
  }

  if (!vendorId) {
    return NextResponse.json([]);
  }

  // Filter by vendorId
  const types = await db.query.locationTypes.findMany({
    where: eq(locationTypes.vendorId, vendorId),
    orderBy: (types, { asc }) => [asc(types.name)],
  });
  return NextResponse.json(types);
}

// POST - Create location type
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body;
  try {
    body = await req.json();
  } catch (error) {
    return NextResponse.json({ error: "Invalid JSON in request body" }, { status: 400 });
  }

  const parsed = createLocationTypeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  // Get and validate selected vendor ID from session
  const { vendorId, error } = await getSelectedVendorId(session);

  if (error) {
    return NextResponse.json({ error }, { status: 403 });
  }

  if (!vendorId) {
    return NextResponse.json({ error: "No vendor selected. Please select a vendor first." }, { status: 403 });
  }

  try {
    const [locationType] = await db
      .insert(locationTypes)
      .values({
        name: parsed.data.name,
        vendorId,
      })
      .returning();
    return NextResponse.json(locationType);
  } catch (error: any) {
    console.error("Error creating location type:", error);
    if (error.code === "23505") {
      // Unique constraint violation
      return NextResponse.json(
        { error: "Location type with this name already exists" },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: error.message || "Failed to create location type" },
      { status: 500 }
    );
  }
}

// PUT - Update location type
export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body;
  try {
    body = await req.json();
  } catch (error) {
    return NextResponse.json({ error: "Invalid JSON in request body" }, { status: 400 });
  }

  const parsed = updateLocationTypeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const { id, ...updates } = parsed.data;

  // Verify the location type exists and user has access to it
  const existingType = await db.query.locationTypes.findFirst({
    where: eq(locationTypes.id, id),
  });

  if (!existingType) {
    return NextResponse.json({ error: "Location type not found" }, { status: 404 });
  }

  // Get and validate selected vendor ID from session
  const { vendorId: selectedVendorId, error } = await getSelectedVendorId(session);

  if (error) {
    return NextResponse.json({ error }, { status: 403 });
  }

  // Verify the location type belongs to the selected vendor
  if (existingType.vendorId !== selectedVendorId) {
    return NextResponse.json({
      error: "Location type does not belong to the selected vendor"
    }, { status: 403 });
  }

  try {
    const [updated] = await db
      .update(locationTypes)
      .set(updates)
      .where(eq(locationTypes.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Location type not found" }, { status: 404 });
    }

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("Error updating location type:", error);
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Location type with this name already exists" },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: error.message || "Failed to update location type" },
      { status: 500 }
    );
  }
}

// DELETE - Delete location type
export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const id = url.searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "ID is required" }, { status: 400 });
  }

  const locationTypeId = parseInt(id);
  if (isNaN(locationTypeId)) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  // Verify the location type exists and user has access to it
  const existingType = await db.query.locationTypes.findFirst({
    where: eq(locationTypes.id, locationTypeId),
  });

  if (!existingType) {
    return NextResponse.json({ error: "Location type not found" }, { status: 404 });
  }

  // Get and validate selected vendor ID from session
  const { vendorId: selectedVendorId, error } = await getSelectedVendorId(session);

  if (error) {
    return NextResponse.json({ error }, { status: 403 });
  }

  // Verify the location type belongs to the selected vendor
  if (existingType.vendorId !== selectedVendorId) {
    return NextResponse.json({
      error: "Location type does not belong to the selected vendor"
    }, { status: 403 });
  }

  try {
    const [deleted] = await db
      .delete(locationTypes)
      .where(eq(locationTypes.id, locationTypeId))
      .returning();

    if (!deleted) {
      return NextResponse.json({ error: "Location type not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting location type:", error);
    if (error.code === "23503") {
      // Foreign key constraint violation
      return NextResponse.json(
        { error: "Cannot delete location type that is in use" },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: error.message || "Failed to delete location type" },
      { status: 500 }
    );
  }
}
*/
