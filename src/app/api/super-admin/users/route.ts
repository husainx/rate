import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, userVendors } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { eq, and } from "drizzle-orm";
import { z } from "zod";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20; // 20 seconds max (Vercel limit is 25s for Hobby, 60s for Pro)

const vendorRoleSchema = z.object({
  vendorId: z.number().int().positive(),
  role: z.enum(["vendor_admin", "user"]),
});

const updateUserSchema = z.object({
  userId: z.number().int().positive(),
  role: z.enum(["super_admin", "vendor_admin", "user"]).optional(), // Global role (for super_admin)
  vendorId: z.number().int().positive().nullable().optional(), // Primary vendor
  vendorRoles: z.array(vendorRoleSchema).optional(), // Array of vendor-specific roles
});

// GET - List all users (super admin only), optionally filtered by vendor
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

  try {
    const queryOptions: any = {
      with: {
        vendor: {
          columns: {
            id: true,
            name: true,
            slug: true,
          },
        },
        userVendors: {
          with: {
            vendor: {
              columns: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
        },
      },
    };

    if (vendorId) {
      queryOptions.where = eq(users.vendorId, parseInt(vendorId));
    }

    const allUsers = await db.query.users.findMany(queryOptions);

    // Ensure role field exists in userVendors (handle case where migration hasn't run)
    const usersWithRoles = allUsers.map((user: any) => ({
      ...user,
      userVendors: user.userVendors?.map((uv: any) => ({
        ...uv,
        role: uv.role || null, // Default to null if role doesn't exist
      })) || [],
    }));

    return NextResponse.json(usersWithRoles);
  } catch (error: any) {
    console.error("Error fetching users:", error);
    // If error is about missing column, provide helpful message
    if (error.message?.includes("role") || error.message?.includes("column")) {
      return NextResponse.json(
        {
          error: "Database migration required",
          details: "Please run the migration to add the 'role' column to user_vendors table. Run: npm run db:migrate",
          message: error.message
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: "Failed to fetch users", details: error.message },
      { status: 500 }
    );
  }
}

// PUT - Update user role and vendor assignments (super admin only)
export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role !== "super_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = updateUserSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.errors },
      { status: 422 }
    );
  }

  const { userId, role, vendorId, vendorRoles } = parsed.data;

  try {
    // Verify user exists
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Update global role if provided (only for super_admin)
    if (role !== undefined) {
      await db.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, userId));
    }

    // Update primary vendorId if provided
    if (vendorId !== undefined) {
      await db
        .update(users)
        .set({ vendorId, updatedAt: new Date() })
        .where(eq(users.id, userId));
    }

    // Handle vendor-specific roles if provided
    if (vendorRoles !== undefined) {
      // Get current associations
      const currentAssociations = await db.query.userVendors.findMany({
        where: eq(userVendors.userId, userId),
      });

      const currentVendorIds = currentAssociations.map((uv) => uv.vendorId);
      const newVendorIds = vendorRoles.map((vr) => vr.vendorId);

      // Find vendors to add
      const vendorsToAdd = vendorRoles.filter(
        (vr) => !currentVendorIds.includes(vr.vendorId)
      );

      // Find vendors to update (role changed)
      const vendorsToUpdate = vendorRoles.filter((vr) => {
        const existing = currentAssociations.find((uv) => uv.vendorId === vr.vendorId);
        return existing && existing.role !== vr.role;
      });

      // Find vendors to remove
      const vendorsToRemove = currentVendorIds.filter(
        (vid) => !newVendorIds.includes(vid)
      );

      // Add new associations with roles
      if (vendorsToAdd.length > 0) {
        await db.insert(userVendors).values(
          vendorsToAdd.map((vr) => ({
            userId,
            vendorId: vr.vendorId,
            role: vr.role,
          }))
        );
      }

      // Update existing associations with new roles
      if (vendorsToUpdate.length > 0) {
        for (const vr of vendorsToUpdate) {
          await db
            .update(userVendors)
            .set({ role: vr.role })
            .where(
              and(
                eq(userVendors.userId, userId),
                eq(userVendors.vendorId, vr.vendorId)
              )
            );
        }
      }

      // Remove old associations
      if (vendorsToRemove.length > 0) {
        for (const vid of vendorsToRemove) {
          await db
            .delete(userVendors)
            .where(
              and(
                eq(userVendors.userId, userId),
                eq(userVendors.vendorId, vid)
              )
            );
        }
      }

      // If primary vendorId is not in the new list, set it to the first vendor or null
      if (vendorId === undefined && newVendorIds.length > 0) {
        const primaryVendorId = user.vendorId;
        if (!primaryVendorId || !newVendorIds.includes(primaryVendorId)) {
          await db
            .update(users)
            .set({ vendorId: newVendorIds[0], updatedAt: new Date() })
            .where(eq(users.id, userId));
        }
      } else if (vendorId === undefined && newVendorIds.length === 0) {
        // If no vendors, clear primary vendorId
        await db
          .update(users)
          .set({ vendorId: null, updatedAt: new Date() })
          .where(eq(users.id, userId));
      }
    }

    // Fetch updated user
    const updatedUser = await db.query.users.findFirst({
      where: eq(users.id, userId),
      with: {
        vendor: true,
        userVendors: {
          with: {
            vendor: true,
          },
        },
      },
    });

    return NextResponse.json(updatedUser);
  } catch (error: any) {
    console.error("Error updating user:", error);
    return NextResponse.json(
      { error: "Failed to update user", details: error.message },
      { status: 500 }
    );
  }
}
