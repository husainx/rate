import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { locations, vendors, userVendors } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq, and, count } from "drizzle-orm";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20; // 20 seconds max (Vercel limit is 25s for Hobby, 60s for Pro)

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

// Helper function to get and validate selected vendor ID from session
async function getSelectedVendorId(session: any): Promise<{ vendorId: number | null; error?: string }> {
  const isSuperAdmin = session.user.role === "super_admin";
  const isVendorAdmin = session.user.role === "vendor_admin";
  const isUser = session.user.role === "user";
  const userId = parseInt(session.user.id);

  // Get selected vendor ID from session (set via JWT)
  let selectedVendorId: number | null = null;

  if (session.user.selectedVendorId) {
    selectedVendorId = parseInt(session.user.selectedVendorId);
  } else if (session.user.vendorId) {
    // Fallback to primary vendorId if selectedVendorId is not set
    selectedVendorId = parseInt(session.user.vendorId);
  }

  if (!selectedVendorId) {
    return { vendorId: null, error: "No vendor selected. Please select a vendor first." };
  }

  // Verify user has access to the selected vendor
  if (isSuperAdmin) {
    // Super admin can access any vendor
    return { vendorId: selectedVendorId };
  } else if (isVendorAdmin || isUser) {
    // Check if user has access to this vendor via userVendors junction table
    const userVendorAssociation = await db.query.userVendors.findFirst({
      where: and(
        eq(userVendors.userId, userId),
        eq(userVendors.vendorId, selectedVendorId)
      ),
    });

    // Also check if user's primary vendorId matches
    const userPrimaryVendorId = session.user.vendorId ? parseInt(session.user.vendorId) : null;
    const hasAccess = userVendorAssociation !== undefined || userPrimaryVendorId === selectedVendorId;

    if (!hasAccess) {
      return { vendorId: null, error: "You do not have access to the selected vendor" };
    }

    return { vendorId: selectedVendorId };
  } else {
    // Regular admin - can only access their own vendor
    const userVendorId = session.user.vendorId ? parseInt(session.user.vendorId) : null;
    if (userVendorId !== selectedVendorId) {
      return { vendorId: null, error: "You can only access your own vendor" };
    }
    return { vendorId: selectedVendorId };
  }
}

// GET - List all locations (filtered by vendor)
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isSuperAdmin = session.user.role === "super_admin";

  // For super admin, return all locations if no selected vendor
  if (isSuperAdmin && !session.user.selectedVendorId) {
    const allLocations = await db.query.locations.findMany({
      with: {
        type: true,
      },
    });
    return NextResponse.json(allLocations);
  }

  // Get and validate selected vendor ID
  const { vendorId, error } = await getSelectedVendorId(session);

  if (error) {
    return NextResponse.json({ error }, { status: 403 });
  }

  if (!vendorId) {
    return NextResponse.json([]);
  }

  const allLocations = await db.query.locations.findMany({
    where: eq(locations.vendorId, vendorId),
    with: {
      type: true,
    },
  });
  return NextResponse.json(allLocations);
}

const createLocationSchemaWithVendor = createLocationSchema.extend({
  vendorId: z.number().optional(), // For super admins
});

// POST - Create location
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

  const isSuperAdmin = session.user.role === "super_admin";
  let parsed;
  let vendorId: number | null = null;

  if (isSuperAdmin) {
    // Super admin can specify vendorId in request body
    parsed = createLocationSchemaWithVendor.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
    }
    if (parsed.data.vendorId) {
      vendorId = parsed.data.vendorId;
    } else if (session.user.selectedVendorId) {
      // Use selected vendor from JWT if not specified in body
      vendorId = parseInt(session.user.selectedVendorId);
    } else {
      return NextResponse.json({ error: "vendorId is required for super admin" }, { status: 422 });
    }
  } else {
    // Get and validate selected vendor ID from session
    const vendorResult = await getSelectedVendorId(session);
    if (vendorResult.error) {
      return NextResponse.json({ error: vendorResult.error }, { status: 403 });
    }
    vendorId = vendorResult.vendorId;
    if (!vendorId) {
      return NextResponse.json({ error: "No vendor selected. Please select a vendor first." }, { status: 403 });
    }

    parsed = createLocationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
    }
  }

  // If parentId is provided, verify it belongs to the same vendor
  if (parsed.data.parentId) {
    const parentLocation = await db.query.locations.findFirst({
      where: eq(locations.id, parsed.data.parentId),
    });
    if (!parentLocation || parentLocation.vendorId !== vendorId) {
      return NextResponse.json({ error: "Parent location not found or access denied" }, { status: 403 });
    }
  }

  // Check maxLocations limit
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
      return NextResponse.json(
        { error: `Maximum location limit reached (${vendor.maxLocations}). Cannot create more locations.` },
        { status: 403 }
      );
    }
  }

  const [location] = await db.insert(locations).values({
    name: parsed.data.name,
    typeId: parsed.data.typeId,
    parentId: parsed.data.parentId,
    vendorId,
  }).returning();
  return NextResponse.json(location);
}

// PUT - Update location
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

  const parsed = updateLocationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const { id, ...updates } = parsed.data;

  // Verify location exists
  const existingLocation = await db.query.locations.findFirst({
    where: eq(locations.id, id),
  });
  if (!existingLocation) {
    return NextResponse.json({ error: "Location not found" }, { status: 404 });
  }

  // Get and validate selected vendor ID from session
  const { vendorId: selectedVendorId, error } = await getSelectedVendorId(session);

  if (error) {
    return NextResponse.json({ error }, { status: 403 });
  }

  // Verify the location belongs to the selected vendor
  if (existingLocation.vendorId !== selectedVendorId) {
    return NextResponse.json({
      error: "Location does not belong to the selected vendor"
    }, { status: 403 });
  }

  // If parentId is being updated, verify it belongs to the same vendor
  if (updates.parentId !== undefined && updates.parentId !== null) {
    const parentLocation = await db.query.locations.findFirst({
      where: eq(locations.id, updates.parentId),
    });
    if (!parentLocation || parentLocation.vendorId !== existingLocation.vendorId) {
      return NextResponse.json({ error: "Parent location not found or access denied" }, { status: 403 });
    }
  }

  const whereClause = and(eq(locations.id, id), eq(locations.vendorId, selectedVendorId!));

  const [updated] = await db
    .update(locations)
    .set(updates)
    .where(whereClause)
    .returning();

  return NextResponse.json(updated);
}
