import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { locations } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq } from "drizzle-orm";

const createLocationSchema = z.object({
  parentId: z.number().optional(),
  name: z.string().min(1).max(120),
  typeId: z.number(),
});

const updateLocationSchema = z.object({
  id: z.number(),
  name: z.string().min(1).max(120).optional(),
  typeId: z.number().optional(),
  parentId: z.number().nullable().optional(),
});

// GET - List all locations
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const allLocations = await db.query.locations.findMany({
    with: {
      type: true,
    },
  });
  return NextResponse.json(allLocations);
}

// POST - Create location
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = createLocationSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const [location] = await db.insert(locations).values(parsed.data).returning();
  return NextResponse.json(location);
}

// PUT - Update location
export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = updateLocationSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const { id, ...updates } = parsed.data;

  const [updated] = await db
    .update(locations)
    .set(updates)
    .where(eq(locations.id, id))
    .returning();

  return NextResponse.json(updated);
}
