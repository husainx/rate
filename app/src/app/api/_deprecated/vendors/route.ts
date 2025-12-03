/**
 * DEPRECATED: This route is now handled by Elysia at /api/vendors
 * See: src/lib/elysia/routes/
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { vendors, users, userVendors, emojiCollections } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq, and, sql, inArray } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20; // 20 seconds max (Vercel limit is 25s for Hobby, 60s for Pro)

const createVendorSchema = z.object({
  name: z.string().min(1).max(120),
  slug: z.string().min(1).max(120).regex(/^[a-z0-9-]+$/, "Slug must contain only lowercase letters, numbers, and hyphens"),
  maxLocations: z.number().int().positive().nullable().optional(),
  maxDevices: z.number().int().positive().nullable().optional(),
  userOption: z.enum(["new", "existing"]).optional().default("new"),
  existingUserId: z.number().int().positive().optional(),
});

const updateVendorSchema = z.object({
  id: z.number(),
  name: z.string().min(1).max(120).optional(),
  slug: z.string().min(1).max(120).regex(/^[a-z0-9-]+$/, "Slug must contain only lowercase letters, numbers, and hyphens").optional(),
  maxLocations: z.number().int().positive().nullable().optional(),
  maxDevices: z.number().int().positive().nullable().optional(),
  vendorAdminUserId: z.number().int().positive().optional(),
  emojiPackId: z.number().int().positive().nullable().optional(),
  pin: z.string().max(20).nullable().optional(),
  logoUrl: z.string().max(500).nullable().optional(),
});

// Cache for emoji_collections table existence check
let emojiCollectionsTableExistsCache: boolean | null = null;
let emojiCollectionsTableCacheTime: number = 0;
const EMOJI_COLLECTIONS_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// Helper function to check if emoji_collections table exists (with caching)
async function checkEmojiCollectionsTableExists(): Promise<boolean> {
  const now = Date.now();
  // Return cached value if still valid
  if (emojiCollectionsTableExistsCache !== null && (now - emojiCollectionsTableCacheTime) < EMOJI_COLLECTIONS_CACHE_TTL) {
    return emojiCollectionsTableExistsCache;
  }

  try {
    await db.execute(sql`SELECT 1 FROM "emoji_collections" LIMIT 1`);
    emojiCollectionsTableExistsCache = true;
    emojiCollectionsTableCacheTime = now;
    return true;
  } catch (error: any) {
    // Table doesn't exist (error code 42P01)
    if (error?.code === "42P01" || error?.cause?.code === "42P01") {
      emojiCollectionsTableExistsCache = false;
      emojiCollectionsTableCacheTime = now;
      return false;
    }
    // Other error, assume table exists to avoid breaking queries
    emojiCollectionsTableExistsCache = true;
    emojiCollectionsTableCacheTime = now;
    return true;
  }
}

// GET - List all vendors (super admin only, or own vendor for regular admins)
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Check if emoji_collections table exists
  const emojiCollectionsExists = await checkEmojiCollectionsTableExists();

  // Super admins can see all vendors
  if (session.user.role === "super_admin") {
    // Optimize: Load vendors first, then fetch vendor admins separately to avoid deep nesting
    const allVendors = await db.query.vendors.findMany({
      orderBy: (vendors, { asc }) => [asc(vendors.name)],
      with: {
        ...(emojiCollectionsExists ? { emojiPack: true } : {}),
      },
    });

    // Fetch vendor admins in optimized queries
    const vendorIds = allVendors.map(v => v.id);
    let vendorAdminsMap: Map<number, any> = new Map();

    if (vendorIds.length > 0) {
      // Get vendor admin users for all vendors in one query (users with vendorId matching)
      const vendorAdminUsers = await db.query.users.findMany({
        where: and(
          eq(users.role, "vendor_admin"),
          inArray(users.vendorId, vendorIds)
        ),
        columns: {
          id: true,
          name: true,
          email: true,
          vendorId: true,
        },
      });

      // Map vendor admins by vendorId (prefer users with matching vendorId)
      vendorAdminUsers.forEach((user: any) => {
        if (user.vendorId && !vendorAdminsMap.has(user.vendorId)) {
          vendorAdminsMap.set(user.vendorId, {
            id: user.id,
            name: user.name,
            email: user.email,
          });
        }
      });

      // Also check userVendors junction table for vendor admins
      const userVendorAdmins = await db.query.userVendors.findMany({
        where: and(
          inArray(userVendors.vendorId, vendorIds),
          eq(userVendors.role, "vendor_admin")
        ),
        with: {
          user: {
            columns: {
              id: true,
              name: true,
              email: true,
              vendorId: true,
            },
          },
        },
      });

      // Add vendor admins from junction table (prefer users with matching vendorId)
      userVendorAdmins.forEach((uv: any) => {
        if (uv.user) {
          // Prefer user with matching vendorId, otherwise use first found
          if (uv.user.vendorId === uv.vendorId || !vendorAdminsMap.has(uv.vendorId)) {
            vendorAdminsMap.set(uv.vendorId, {
              id: uv.user.id,
              name: uv.user.name,
              email: uv.user.email,
            });
          }
        }
      });
    }

    // Transform to include vendor admin info
    const vendorsWithAdmin = allVendors.map((vendor) => ({
      ...vendor,
      vendorAdmin: vendorAdminsMap.get(vendor.id) || null,
    }));

    return NextResponse.json(vendorsWithAdmin);
  }

  // For vendor_admin and user roles, get vendors from userVendors junction table
  if (session.user.role === "vendor_admin" || session.user.role === "user") {
    const userId = session.user.id ? parseInt(session.user.id) : null;
    if (!userId || isNaN(userId)) {
      console.error("[Vendors API] Invalid user ID:", session.user.id);
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    const userVendorAssociations = await db.query.userVendors.findMany({
      where: eq(userVendors.userId, userId),
      with: {
        vendor: true,
      },
    });

    let vendorList = userVendorAssociations
      .map((uv: any) => uv.vendor)
      .filter(Boolean)
      .sort((a: any, b: any) => a.name.localeCompare(b.name));

    console.log("[Vendors API] User vendor associations:", {
      userId,
      associationsCount: userVendorAssociations.length,
      vendorListCount: vendorList.length,
      userVendorId: session.user.vendorId,
    });

    // If user has a vendorId but no entries in userVendors, include that vendor too
    if (session.user.vendorId) {
      const vendorId = parseInt(session.user.vendorId);
      try {
        const vendorFromId = await db.query.vendors.findFirst({
          where: eq(vendors.id, vendorId),
          with: {
            ...(emojiCollectionsExists ? { emojiPack: true } : {}),
          },
        });

        console.log("[Vendors API] Vendor from ID:", {
          vendorId,
          found: !!vendorFromId,
          vendor: vendorFromId ? { id: vendorFromId.id, name: vendorFromId.name } : null,
        });

        // Only add if not already in the list
        if (vendorFromId && !vendorList.find((v: any) => v.id === vendorFromId.id)) {
          vendorList.push(vendorFromId);
          vendorList.sort((a: any, b: any) => a.name.localeCompare(b.name));
        }
      } catch (error) {
        console.error("[Vendors API] Error fetching vendor by ID:", error);
      }
    }

    console.log("[Vendors API] Final vendor list:", vendorList.map((v: any) => ({ id: v.id, name: v.name })));
    return NextResponse.json(vendorList);
  }

  // Regular admins can only see their own vendor
  if (session.user.vendorId) {
    const vendor = await db.query.vendors.findFirst({
      where: eq(vendors.id, parseInt(session.user.vendorId)),
      with: {
        ...(emojiCollectionsExists ? { emojiPack: true } : {}),
      },
    });
    return NextResponse.json(vendor ? [vendor] : []);
  }

  return NextResponse.json([]);
}

// POST - Create vendor (super admin only) or upload logo
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Check if this is a file upload (FormData) or JSON (vendor creation)
  const contentType = req.headers.get("content-type") || "";

  if (contentType.includes("multipart/form-data")) {
    // Handle logo upload
    try {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      const vendorIdParam = formData.get("vendorId") as string | null;

      if (!file) {
        return NextResponse.json(
          { error: "No file provided" },
          { status: 400 }
        );
      }

      // Validate file type
      if (!file.type.startsWith("image/")) {
        return NextResponse.json(
          { error: "File must be an image" },
          { status: 400 }
        );
      }

      // Validate file size (max 5MB)
      if (file.size > 5 * 1024 * 1024) {
        return NextResponse.json(
          { error: "File size must be less than 5MB" },
          { status: 400 }
        );
      }

      // Determine vendor ID
      let vendorId: number | null = null;

      if (session.user.role === "super_admin") {
        // Super admin can upload logo for any vendor
        if (!vendorIdParam) {
          return NextResponse.json(
            { error: "Vendor ID is required" },
            { status: 400 }
          );
        }
        vendorId = parseInt(vendorIdParam);
      } else {
        // Regular vendors can only upload logo for their own vendor
        if (session.user.vendorId) {
          vendorId = parseInt(session.user.vendorId);
        } else {
          return NextResponse.json(
            { error: "No vendor associated with your account" },
            { status: 403 }
          );
        }
      }

      if (!vendorId || isNaN(vendorId)) {
        return NextResponse.json(
          { error: "Invalid vendor ID" },
          { status: 400 }
        );
      }

      // Verify vendor exists
      const vendor = await db.query.vendors.findFirst({
        where: eq(vendors.id, vendorId),
      });

      if (!vendor) {
        return NextResponse.json(
          { error: "Vendor not found" },
          { status: 404 }
        );
      }

      // Verify authorization for non-super-admin users
      if (session.user.role !== "super_admin") {
        // Check if user is associated with this vendor
        const userVendorAssoc = await db.query.userVendors.findFirst({
          where: and(
            eq(userVendors.userId, parseInt(session.user.id!)),
            eq(userVendors.vendorId, vendorId)
          ),
        });

        // Also check if user's primary vendorId matches
        const hasAccess =
          parseInt(session.user.vendorId || "0") === vendorId ||
          !!userVendorAssoc;

        if (!hasAccess) {
          return NextResponse.json(
            { error: "You don't have permission to update this vendor's logo" },
            { status: 403 }
          );
        }
      }

      const bytes = await file.arrayBuffer();
      const buffer = Buffer.from(bytes);

      // Create uploads directory if it doesn't exist
      const uploadsDir = join(process.cwd(), "public", "uploads", "vendors");
      if (!existsSync(uploadsDir)) {
        await mkdir(uploadsDir, { recursive: true });
      }

      // Generate unique filename
      const fileExtension = file.name.split(".").pop() || "jpg";
      const filename = `vendor-${vendorId}-${Date.now()}.${fileExtension}`;
      const filepath = join(uploadsDir, filename);

      // Save file
      await writeFile(filepath, buffer);

      // Update vendor's logoUrl in database
      const logoUrl = `/uploads/vendors/${filename}`;
      await db
        .update(vendors)
        .set({ logoUrl, updatedAt: new Date() })
        .where(eq(vendors.id, vendorId));

      return NextResponse.json({ logoUrl });
    } catch (error) {
      console.error("Error uploading vendor logo:", error);
      return NextResponse.json(
        { error: "Failed to upload logo" },
        { status: 500 }
      );
    }
  } else {
    // Handle vendor creation (existing POST logic)
    if (session.user.role !== "super_admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const parsed = createVendorSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid payload", details: parsed.error.errors }, { status: 422 });
    }

    try {
      const [vendor] = await db.insert(vendors).values({
        name: parsed.data.name,
        slug: parsed.data.slug,
        maxLocations: parsed.data.maxLocations ?? null,
        maxDevices: parsed.data.maxDevices ?? null,
      }).returning();

      let vendorAdmin;
      let adminUserResponse = null;

      if (parsed.data.userOption === "existing" && parsed.data.existingUserId) {
        // Associate existing user with vendor
        const existingUser = await db.query.users.findFirst({
          where: eq(users.id, parsed.data.existingUserId),
        });

        if (!existingUser) {
          return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        // Check if user is already associated with this vendor
        const existingAssociation = await db.query.userVendors.findFirst({
          where: and(
            eq(userVendors.userId, parsed.data.existingUserId),
            eq(userVendors.vendorId, vendor.id)
          ),
        });

        if (!existingAssociation) {
          // Create association in junction table
          await db.insert(userVendors).values({
            userId: parsed.data.existingUserId,
            vendorId: vendor.id,
          });

          // Update user's primary vendorId if not set
          if (!existingUser.vendorId) {
            await db
              .update(users)
              .set({ vendorId: vendor.id })
              .where(eq(users.id, parsed.data.existingUserId));
          }
        }

        vendorAdmin = existingUser;
        adminUserResponse = {
          name: vendorAdmin.name,
          email: vendorAdmin.email,
          role: vendorAdmin.role,
          existingUser: true,
        };
      } else {
        // Create new vendor admin user
        const adminEmail = `admin@${parsed.data.slug}.com`;
        const defaultPassword = `${parsed.data.slug}@admin123`;
        const hashedPassword = await bcrypt.hash(defaultPassword, 10);

        // Create vendor admin user
        [vendorAdmin] = await db.insert(users).values({
          email: adminEmail,
          password: hashedPassword,
          name: `${parsed.data.name} Admin`,
          role: "vendor_admin",
          vendorId: vendor.id,
        }).returning();

        // Also add to junction table
        await db.insert(userVendors).values({
          userId: vendorAdmin.id,
          vendorId: vendor.id,
        });

        adminUserResponse = {
          name: vendorAdmin.name,
          email: vendorAdmin.email,
          password: defaultPassword,
          role: vendorAdmin.role,
          existingUser: false,
        };
      }

      return NextResponse.json({
        vendor,
        adminUser: adminUserResponse,
      });
    } catch (error: any) {
      if (error.code === "23505") { // Unique constraint violation
        return NextResponse.json({ error: "Vendor with this slug already exists" }, { status: 409 });
      }
      return NextResponse.json({ error: "Failed to create vendor" }, { status: 500 });
    }
  }
}

// PUT - Update vendor
export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = updateVendorSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload", details: parsed.error.errors }, { status: 422 });
  }

  const { id, vendorAdminUserId, emojiPackId, pin, ...updates } = parsed.data;

  try {
    // Check if vendor exists
    const existingVendor = await db.query.vendors.findFirst({
      where: eq(vendors.id, id),
    });

    if (!existingVendor) {
      return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
    }

    // Check authorization
    const isSuperAdmin = session.user.role === "super_admin";
    const isVendorAdmin = session.user.role === "vendor_admin";
    const userVendorId = session.user.vendorId
      ? parseInt(session.user.vendorId)
      : null;
    const userId = session.user.id ? parseInt(session.user.id) : null;

    // Super admin can update everything
    // Vendor admin can only update PIN for their own vendor
    if (!isSuperAdmin) {
      let hasAccess = false;

      // Check if vendor admin has access via direct vendorId
      if (isVendorAdmin && userVendorId === id) {
        hasAccess = true;
      }

      // Also check userVendors junction table
      if (!hasAccess && isVendorAdmin && userId) {
        const userVendorAssociation = await db.query.userVendors.findFirst({
          where: and(
            eq(userVendors.userId, userId),
            eq(userVendors.vendorId, id)
          ),
        });
        if (userVendorAssociation) {
          hasAccess = true;
        }
      }

      if (hasAccess) {
        // Vendor admin can only update PIN
        if (Object.keys(updates).length > 0 || vendorAdminUserId !== undefined || emojiPackId !== undefined) {
          return NextResponse.json(
            { error: "Vendor admins can only update the PIN" },
            { status: 403 }
          );
        }
        // PIN update is optional - if not provided, no update will happen
      } else {
        return NextResponse.json(
          { error: "You don't have permission to update this vendor" },
          { status: 403 }
        );
      }
    }

    // Validate emojiPackId if provided
    if (emojiPackId !== undefined && emojiPackId !== null) {
      const emojiPack = await db.query.emojiCollections.findFirst({
        where: eq(emojiCollections.id, emojiPackId),
      });

      if (!emojiPack) {
        return NextResponse.json(
          { error: "Emoji collection not found" },
          { status: 404 }
        );
      }
    }

    // Build update object based on permissions
    const updateData: any = { updatedAt: new Date() };

    if (isSuperAdmin) {
      // Super admin can update everything
      Object.assign(updateData, updates);
      if (emojiPackId !== undefined) {
        updateData.emojiPackId = emojiPackId;
      }
      if (pin !== undefined) {
        updateData.pin = pin;
      }
      // Handle logoUrl if provided
      if (parsed.data.logoUrl !== undefined) {
        // If setting a logoUrl, verify the file exists
        if (parsed.data.logoUrl) {
          const logoPath = join(process.cwd(), "public", parsed.data.logoUrl);
          if (!existsSync(logoPath)) {
            return NextResponse.json(
              { error: "Logo file not found at the specified path" },
              { status: 404 }
            );
          }
        }
        updateData.logoUrl = parsed.data.logoUrl;
      }
    } else if (isVendorAdmin && pin !== undefined) {
      // Vendor admin can only update PIN (if provided)
      // Authorization was already checked above
      updateData.pin = pin;
    }

    const [updated] = await db
      .update(vendors)
      .set(updateData)
      .where(eq(vendors.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
    }

    // Fetch updated vendor with relations
    const emojiCollectionsExists = await checkEmojiCollectionsTableExists();
    const updatedWithRelations = await db.query.vendors.findFirst({
      where: eq(vendors.id, id),
      with: {
        ...(emojiCollectionsExists ? { emojiPack: true } : {}),
      },
    });

    // Handle vendor admin change if provided
    if (vendorAdminUserId !== undefined) {
      // Get current vendor admin users
      const currentAdmins = await db.query.userVendors.findMany({
        where: and(
          eq(userVendors.vendorId, id),
        ),
        with: {
          user: true,
        },
      });

      // Find vendor_admin users for this vendor
      const vendorAdminAssociations = currentAdmins.filter(
        (uv: any) => uv.user?.role === "vendor_admin"
      );

      // If a new admin is selected
      if (vendorAdminUserId) {
        const newAdmin = await db.query.users.findFirst({
          where: eq(users.id, vendorAdminUserId),
        });

        if (!newAdmin) {
          return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        // Check if user is already associated with this vendor
        const existingAssociation = await db.query.userVendors.findFirst({
          where: and(
            eq(userVendors.userId, vendorAdminUserId),
            eq(userVendors.vendorId, id)
          ),
        });

        if (!existingAssociation) {
          // Create association in junction table
          await db.insert(userVendors).values({
            userId: vendorAdminUserId,
            vendorId: id,
          });
        }

        // Update user's role to vendor_admin if needed
        if (newAdmin.role !== "vendor_admin") {
          await db
            .update(users)
            .set({ role: "vendor_admin" })
            .where(eq(users.id, vendorAdminUserId));
        }

        // Update user's primary vendorId
        await db
          .update(users)
          .set({ vendorId: id })
          .where(eq(users.id, vendorAdminUserId));
      }
    }

    return NextResponse.json(updatedWithRelations || updated);
  } catch (error: any) {
    if (error.code === "23505") { // Unique constraint violation
      return NextResponse.json({ error: "Vendor with this slug already exists" }, { status: 409 });
    }
    return NextResponse.json({ error: "Failed to update vendor" }, { status: 500 });
  }
}
*/
