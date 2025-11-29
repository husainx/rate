import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { locations } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { eq } from "drizzle-orm";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20; // 20 seconds max (Vercel limit is 25s for Hobby, 60s for Pro)

// GET - List all locations (super admin only), optionally filtered by vendor
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role !== "super_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const vendorId = searchParams.get("vendorId");

  const queryOptions: any = {
    with: {
      type: true,
      vendor: true,
    },
  };

  if (vendorId) {
    queryOptions.where = eq(locations.vendorId, parseInt(vendorId));
  }

  const allLocations = await db.query.locations.findMany(queryOptions);
  return NextResponse.json(allLocations);
}
