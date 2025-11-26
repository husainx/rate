import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { deviceProfiles, vendors, userVendors } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq, and, inArray } from "drizzle-orm";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20; // 20 seconds max (Vercel limit is 25s for Hobby, 60s for Pro)

const createDeviceProfileSchema = z.object({
  name: z.string().min(1).max(120),
  preRatingMessage: z.string().optional(),
  postRatingMessage: z.string().optional(),
});

const updateDeviceProfileSchema = z.object({
  id: z.number(),
  name: z.string().min(1).max(120).optional(),
  preRatingMessage: z.string().optional(),
  postRatingMessage: z.string().optional(),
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

// GET - List all device profiles (filtered by vendor)
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isSuperAdmin = session.user.role === "super_admin";

  // For super admin, return all profiles if no selected vendor
  if (isSuperAdmin && !session.user.selectedVendorId) {
    const allProfiles = await db.query.deviceProfiles.findMany({
      with: {
        vendor: true,
      },
    });
    return NextResponse.json(allProfiles);
  }

  // Get and validate selected vendor ID
  const { vendorId, error } = await getSelectedVendorId(session);

  if (error) {
    return NextResponse.json({ error }, { status: 403 });
  }

  if (!vendorId) {
    return NextResponse.json([]);
  }

  // Get device profiles for this vendor
  const profiles = await db.query.deviceProfiles.findMany({
    where: eq(deviceProfiles.vendorId, vendorId),
    orderBy: (profiles, { asc }) => [asc(profiles.name)],
  });

  return NextResponse.json(profiles);
}

// POST - Create new device profile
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

  const parsed = createDeviceProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  // Get and validate selected vendor ID from session
  const { vendorId: selectedVendorId, error: vendorError } = await getSelectedVendorId(session);

  if (vendorError) {
    return NextResponse.json({ error: vendorError }, { status: 403 });
  }

  if (!selectedVendorId) {
    return NextResponse.json({ error: "Invalid vendor" }, { status: 400 });
  }

  const [profile] = await db
    .insert(deviceProfiles)
    .values({
      vendorId: selectedVendorId,
      name: parsed.data.name,
      preRatingMessage: parsed.data.preRatingMessage || null,
      postRatingMessage: parsed.data.postRatingMessage || null,
    })
    .returning();

  return NextResponse.json(profile);
}

// PUT - Update device profile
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

  const parsed = updateDeviceProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const { id, ...updates } = parsed.data;

  // Verify profile exists
  const profile = await db.query.deviceProfiles.findFirst({
    where: eq(deviceProfiles.id, id),
  });
  if (!profile) {
    return NextResponse.json({ error: "Device profile not found" }, { status: 404 });
  }

  // Get and validate selected vendor ID from session
  const { vendorId: selectedVendorId, error: vendorError } = await getSelectedVendorId(session);

  if (vendorError) {
    return NextResponse.json({ error: vendorError }, { status: 403 });
  }

  // Verify profile belongs to the selected vendor
  if (profile.vendorId !== selectedVendorId) {
    return NextResponse.json({
      error: "Device profile does not belong to the selected vendor"
    }, { status: 403 });
  }

  const updateData: any = {
    updatedAt: new Date(),
  };
  if (updates.name !== undefined) updateData.name = updates.name;
  if (updates.preRatingMessage !== undefined) updateData.preRatingMessage = updates.preRatingMessage || null;
  if (updates.postRatingMessage !== undefined) updateData.postRatingMessage = updates.postRatingMessage || null;

  const [updated] = await db
    .update(deviceProfiles)
    .set(updateData)
    .where(eq(deviceProfiles.id, id))
    .returning();

  return NextResponse.json(updated);
}

// DELETE - Delete device profile
export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "Device profile ID is required" }, { status: 400 });
  }

  const profileId = parseInt(id);

  // Verify profile exists
  const profile = await db.query.deviceProfiles.findFirst({
    where: eq(deviceProfiles.id, profileId),
  });
  if (!profile) {
    return NextResponse.json({ error: "Device profile not found" }, { status: 404 });
  }

  // Get and validate selected vendor ID from session
  const { vendorId: selectedVendorId, error: vendorError } = await getSelectedVendorId(session);

  if (vendorError) {
    return NextResponse.json({ error: vendorError }, { status: 403 });
  }

  // Verify profile belongs to the selected vendor
  if (profile.vendorId !== selectedVendorId) {
    return NextResponse.json({
      error: "Device profile does not belong to the selected vendor"
    }, { status: 403 });
  }

  await db
    .delete(deviceProfiles)
    .where(eq(deviceProfiles.id, profileId));

  return NextResponse.json({ success: true });
}
