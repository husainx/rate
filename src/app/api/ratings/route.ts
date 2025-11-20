import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ratings } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq, desc, gte, lte, and, count } from "drizzle-orm";

const ratingPayloadSchema = z.object({
  deviceToken: z.string().uuid(),
  score: z.number().min(1).max(5),
  comment: z.string().max(1000).optional(),
  customerName: z.string().max(120).optional(),
  contact: z.string().max(160).optional(),
});

// POST - Submit a rating
export async function POST(req: Request) {
  const parsed = ratingPayloadSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const allDevices = await db.query.devices.findMany();
  const device = allDevices.find((d) => d.token === parsed.data.deviceToken);

  if (!device) {
    return NextResponse.json({ error: "Unknown device" }, { status: 401 });
  }

  await db.insert(ratings).values({
    deviceId: device.id,
    locationId: device.locationId,
    score: parsed.data.score,
    comment: parsed.data.comment,
    customerName: parsed.data.customerName,
    contact: parsed.data.contact,
  });

  return NextResponse.json({ ok: true });
}

// GET - List ratings (admin only)
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const locationId = searchParams.get("locationId");
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "20");
  const offset = (page - 1) * limit;

  // Build filter conditions
  const conditions = [];

  if (locationId) {
    conditions.push(eq(ratings.locationId, parseInt(locationId)));
  }

  if (startDate) {
    conditions.push(gte(ratings.createdAt, new Date(startDate)));
  }

  if (endDate) {
    // Add one day to endDate to include the entire end date
    const endDateObj = new Date(endDate);
    endDateObj.setHours(23, 59, 59, 999);
    conditions.push(lte(ratings.createdAt, endDateObj));
  }

  // Get total count for pagination
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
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

  // Fetch related device and location data
  const devices = await db.query.devices.findMany();
  const locations = await db.query.locations.findMany();

  const ratingsWithRelations = allRatings.map((rating) => ({
    ...rating,
    device: devices.find((d) => d.id === rating.deviceId),
    location: locations.find((l) => l.id === rating.locationId),
  }));

  return NextResponse.json({
    data: ratingsWithRelations,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
}
