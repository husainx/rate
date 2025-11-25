import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { vendors, userVendors } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { cookies } from "next/headers";

const updateSelectedVendorSchema = z.object({
  vendorId: z.number(),
});

// POST - Update selected vendor (stores in cookie for JWT callback to read)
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

  const parsed = updateSelectedVendorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
  }

  const vendorId = parsed.data.vendorId;
  const userId = parseInt(session.user.id);
  const isSuperAdmin = session.user.role === "super_admin";
  const isVendorAdmin = session.user.role === "vendor_admin";
  const isUser = session.user.role === "user";

  // Verify vendor exists
  const vendor = await db.query.vendors.findFirst({
    where: eq(vendors.id, vendorId),
  });

  if (!vendor) {
    return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
  }

  // Verify user has access to this vendor
  if (isSuperAdmin) {
    // Super admin can select any vendor
  } else if (isVendorAdmin || isUser) {
    // Check if user has access to this vendor via userVendors junction table
    const userVendorAssociation = await db.query.userVendors.findFirst({
      where: and(
        eq(userVendors.userId, userId),
        eq(userVendors.vendorId, vendorId)
      ),
    });

    // Also check if user's primary vendorId matches
    const userPrimaryVendorId = session.user.vendorId ? parseInt(session.user.vendorId) : null;
    const hasAccess = userVendorAssociation !== undefined || userPrimaryVendorId === vendorId;

    if (!hasAccess) {
      return NextResponse.json(
        { error: "You do not have access to this vendor" },
        { status: 403 }
      );
    }
  } else {
    // Regular admin - can only select their own vendor
    const userVendorId = session.user.vendorId ? parseInt(session.user.vendorId) : null;
    if (userVendorId !== vendorId) {
      return NextResponse.json(
        { error: "You can only select your own vendor" },
        { status: 403 }
      );
    }
  }

  // Store selected vendor ID in a cookie (will be read by JWT callback)
  const cookieStore = await cookies();
  cookieStore.set("selectedVendorId", vendorId.toString(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30, // 30 days
    path: "/",
  });

  return NextResponse.json({ success: true, vendorId });
}

// GET - Get current selected vendor
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cookieStore = await cookies();
  const selectedVendorId = cookieStore.get("selectedVendorId")?.value;

  if (!selectedVendorId) {
    // Return user's primary vendorId as fallback
    return NextResponse.json({
      vendorId: session.user.vendorId ? parseInt(session.user.vendorId) : null,
    });
  }

  return NextResponse.json({ vendorId: parseInt(selectedVendorId) });
}
