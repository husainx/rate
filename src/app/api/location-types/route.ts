import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { locationTypes } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq } from "drizzle-orm";

const createLocationTypeSchema = z.object({
  name: z.string().min(1).max(40),
});

const updateLocationTypeSchema = z.object({
  id: z.number(),
  name: z.string().min(1).max(40).optional(),
});

// GET - List all location types
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const allTypes = await db.query.locationTypes.findMany({
    orderBy: (types, { asc }) => [asc(types.name)],
  });
  return NextResponse.json(allTypes);
}

// POST - Create location type
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = createLocationTypeSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  try {
    const [locationType] = await db
      .insert(locationTypes)
      .values(parsed.data)
      .returning();
    return NextResponse.json(locationType);
  } catch (error: any) {
    if (error.code === "23505") {
      // Unique constraint violation
      return NextResponse.json(
        { error: "Location type with this name already exists" },
        { status: 409 }
      );
    }
    throw error;
  }
}

// PUT - Update location type
export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = updateLocationTypeSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const { id, ...updates } = parsed.data;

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
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Location type with this name already exists" },
        { status: 409 }
      );
    }
    throw error;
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

  try {
    const [deleted] = await db
      .delete(locationTypes)
      .where(eq(locationTypes.id, parseInt(id)))
      .returning();

    if (!deleted) {
      return NextResponse.json({ error: "Location type not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    if (error.code === "23503") {
      // Foreign key constraint violation
      return NextResponse.json(
        { error: "Cannot delete location type that is in use" },
        { status: 409 }
      );
    }
    throw error;
  }
}
