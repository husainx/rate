import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, userVendors } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { eq, and, or, inArray } from "drizzle-orm";
import { z } from "zod";
import bcrypt from "bcryptjs";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20; // 20 seconds max (Vercel limit is 25s for Hobby, 60s for Pro)

const createUserSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(["vendor_admin", "user"]).default("user"),
});

const updateUserSchema = z.object({
  userId: z.number().int().positive(),
  name: z.string().min(1).max(120).optional().nullable(),
  role: z.enum(["vendor_admin", "user"]).optional(),
  password: z.string().min(8).optional(),
});

// Helper function to get vendor IDs that the current user has access to
async function getUserVendorIds(session: any): Promise<number[]> {
  const userId = parseInt(session.user.id);
  const userRole = session.user.role;
  const primaryVendorId = session.user.vendorId
    ? parseInt(session.user.vendorId)
    : null;

  // Get all vendor associations for this user
  const userVendorAssociations = await db.query.userVendors.findMany({
    where: eq(userVendors.userId, userId),
  });

  const vendorIds = new Set<number>();

  // Add primary vendor if exists
  if (primaryVendorId) {
    vendorIds.add(primaryVendorId);
  }

  // Add all vendors from userVendors table
  userVendorAssociations.forEach((uv) => {
    vendorIds.add(uv.vendorId);
  });

  return Array.from(vendorIds);
}

// Helper function to verify user has access to a vendor
async function verifyVendorAccess(
  session: any,
  vendorId: number
): Promise<boolean> {
  const userVendorIds = await getUserVendorIds(session);
  return userVendorIds.includes(vendorId);
}

// GET - List users for vendor admin's vendor(s)
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only vendor_admin can access this endpoint
  if (session.user.role !== "vendor_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const userVendorIds = await getUserVendorIds(session);

    if (userVendorIds.length === 0) {
      return NextResponse.json([]);
    }

    // Get all users associated with the vendor admin's vendors
    // Users can be associated via:
    // 1. Primary vendorId matching
    // 2. userVendors junction table
    const allUsers = await db.query.users.findMany({
      with: {
        vendor: true,
        userVendors: {
          with: {
            vendor: true,
          },
        },
      },
    });

    // Filter users that belong to any of the vendor admin's vendors
    const filteredUsers = allUsers.filter((user: any) => {
      // Check if user's primary vendorId matches
      if (user.vendorId && userVendorIds.includes(user.vendorId)) {
        return true;
      }

      // Check if user has any userVendors association with vendor admin's vendors
      if (user.userVendors) {
        return user.userVendors.some((uv: any) =>
          userVendorIds.includes(uv.vendorId)
        );
      }

      return false;
    });

    // Transform to include vendor roles
    const usersWithRoles = filteredUsers.map((user: any) => ({
      ...user,
      userVendors: user.userVendors
        ?.filter((uv: any) => userVendorIds.includes(uv.vendorId))
        .map((uv: any) => ({
          ...uv,
          role: uv.role || null,
        })) || [],
    }));

    return NextResponse.json(usersWithRoles);
  } catch (error: any) {
    console.error("Error fetching users:", error);
    return NextResponse.json(
      { error: "Failed to fetch users", details: error.message },
      { status: 500 }
    );
  }
}

// POST - Create a new user for vendor admin's vendor
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only vendor_admin can access this endpoint
  if (session.user.role !== "vendor_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = createUserSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.errors },
      { status: 422 }
    );
  }

  const { name, email, password, role } = parsed.data;

  try {
    const userVendorIds = await getUserVendorIds(session);

    if (userVendorIds.length === 0) {
      return NextResponse.json(
        { error: "No vendor assigned to your account" },
        { status: 400 }
      );
    }

    // Use the first vendor as the primary vendor for the new user
    const primaryVendorId = userVendorIds[0];

    // Check if user already exists
    const existingUser = await db.query.users.findFirst({
      where: eq(users.email, email),
    });

    if (existingUser) {
      // If user exists, just add them to the vendor
      const existingAssociation = await db.query.userVendors.findFirst({
        where: and(
          eq(userVendors.userId, existingUser.id),
          eq(userVendors.vendorId, primaryVendorId)
        ),
      });

      if (!existingAssociation) {
        // Add user to vendor
        await db.insert(userVendors).values({
          userId: existingUser.id,
          vendorId: primaryVendorId,
          role: role,
        });

        // Update primary vendorId if user doesn't have one
        if (!existingUser.vendorId) {
          await db
            .update(users)
            .set({ vendorId: primaryVendorId, updatedAt: new Date() })
            .where(eq(users.id, existingUser.id));
        }
      }

      // Fetch updated user
      const updatedUser = await db.query.users.findFirst({
        where: eq(users.id, existingUser.id),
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
    }

    // Create new user
    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = await db
      .insert(users)
      .values({
        email,
        name: name || null,
        password: hashedPassword,
        role: role, // Set global role
        vendorId: primaryVendorId, // Set primary vendor
      })
      .returning();

    const userId = newUser[0].id;

    // Add user to vendor via userVendors junction table
    await db.insert(userVendors).values({
      userId,
      vendorId: primaryVendorId,
      role: role,
    });

    // Fetch created user
    const createdUser = await db.query.users.findFirst({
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

    return NextResponse.json(createdUser, { status: 201 });
  } catch (error: any) {
    console.error("Error creating user:", error);
    if (error.message?.includes("unique") || error.message?.includes("email")) {
      return NextResponse.json(
        { error: "Email already exists" },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Failed to create user", details: error.message },
      { status: 500 }
    );
  }
}

// PUT - Update user (only users belonging to vendor admin's vendor)
export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only vendor_admin can access this endpoint
  if (session.user.role !== "vendor_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = updateUserSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.errors },
      { status: 422 }
    );
  }

  const { userId, name, role, password } = parsed.data;

  try {
    const userVendorIds = await getUserVendorIds(session);

    if (userVendorIds.length === 0) {
      return NextResponse.json(
        { error: "No vendor assigned to your account" },
        { status: 400 }
      );
    }

    // Verify user exists and belongs to vendor admin's vendor
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
      with: {
        userVendors: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Check if user belongs to any of vendor admin's vendors
    const hasAccess =
      (user.vendorId && userVendorIds.includes(user.vendorId)) ||
      (user.userVendors &&
        user.userVendors.some((uv) => userVendorIds.includes(uv.vendorId)));

    if (!hasAccess) {
      return NextResponse.json(
        { error: "You can only manage users for your vendor" },
        { status: 403 }
      );
    }

    // Prevent vendor admin from changing user's role to super_admin
    if (user.role === "super_admin") {
      return NextResponse.json(
        { error: "Cannot modify super admin users" },
        { status: 403 }
      );
    }

    // Update user fields
    const updateData: any = { updatedAt: new Date() };
    if (name !== undefined) {
      updateData.name = name;
    }
    if (password) {
      updateData.password = await bcrypt.hash(password, 10);
    }
    // Only update role if provided and user is not super_admin
    if (role && user.role !== "super_admin") {
      updateData.role = role;
    }

    await db.update(users).set(updateData).where(eq(users.id, userId));

    // Update vendor-specific role in userVendors for vendor admin's vendors
    if (role) {
      for (const vendorId of userVendorIds) {
        const userVendor = await db.query.userVendors.findFirst({
          where: and(
            eq(userVendors.userId, userId),
            eq(userVendors.vendorId, vendorId)
          ),
        });

        if (userVendor) {
          await db
            .update(userVendors)
            .set({ role: role })
            .where(
              and(
                eq(userVendors.userId, userId),
                eq(userVendors.vendorId, vendorId)
              )
            );
        }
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

// DELETE - Remove user from vendor (or delete if only belongs to this vendor)
export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only vendor_admin can access this endpoint
  if (session.user.role !== "vendor_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const userIdParam = searchParams.get("userId");
  const vendorIdParam = searchParams.get("vendorId");

  if (!userIdParam) {
    return NextResponse.json(
      { error: "userId is required" },
      { status: 400 }
    );
  }

  const userId = parseInt(userIdParam);
  const vendorId = vendorIdParam ? parseInt(vendorIdParam) : null;

  try {
    const userVendorIds = await getUserVendorIds(session);

    if (userVendorIds.length === 0) {
      return NextResponse.json(
        { error: "No vendor assigned to your account" },
        { status: 400 }
      );
    }

    // Verify user exists
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
      with: {
        userVendors: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Prevent deletion of super_admin
    if (user.role === "super_admin") {
      return NextResponse.json(
        { error: "Cannot delete super admin users" },
        { status: 403 }
      );
    }

    // Prevent vendor admin from deleting themselves
    if (parseInt(session.user.id) === userId) {
      return NextResponse.json(
        { error: "Cannot delete your own account" },
        { status: 403 }
      );
    }

    // If vendorId is specified, only remove from that vendor
    if (vendorId) {
      if (!userVendorIds.includes(vendorId)) {
        return NextResponse.json(
          { error: "You can only manage users for your vendor" },
          { status: 403 }
        );
      }

      // Remove user from vendor
      await db
        .delete(userVendors)
        .where(
          and(
            eq(userVendors.userId, userId),
            eq(userVendors.vendorId, vendorId)
          )
        );

      // If this was the primary vendor, update primary vendorId
      if (user.vendorId === vendorId) {
        const remainingVendors = await db.query.userVendors.findMany({
          where: eq(userVendors.userId, userId),
        });

        if (remainingVendors.length > 0) {
          // Set first remaining vendor as primary
          await db
            .update(users)
            .set({
              vendorId: remainingVendors[0].vendorId,
              updatedAt: new Date(),
            })
            .where(eq(users.id, userId));
        } else {
          // No more vendors, clear primary vendorId
          await db
            .update(users)
            .set({ vendorId: null, updatedAt: new Date() })
            .where(eq(users.id, userId));
        }
      }

      return NextResponse.json({ success: true });
    } else {
      // Remove from all vendor admin's vendors
      // Check if user belongs to any of vendor admin's vendors
      const hasAccess =
        (user.vendorId && userVendorIds.includes(user.vendorId)) ||
        (user.userVendors &&
          user.userVendors.some((uv) => userVendorIds.includes(uv.vendorId)));

      if (!hasAccess) {
        return NextResponse.json(
          { error: "You can only manage users for your vendor" },
          { status: 403 }
        );
      }

      // Remove from all vendor admin's vendors
      await db
        .delete(userVendors)
        .where(
          and(
            eq(userVendors.userId, userId),
            inArray(userVendors.vendorId, userVendorIds)
          )
        );

      // Check if user has any remaining vendor associations
      const remainingVendors = await db.query.userVendors.findMany({
        where: eq(userVendors.userId, userId),
      });

      // If user's primary vendor was one of the removed vendors, update it
      if (user.vendorId && userVendorIds.includes(user.vendorId)) {
        if (remainingVendors.length > 0) {
          // Set first remaining vendor as primary
          await db
            .update(users)
            .set({
              vendorId: remainingVendors[0].vendorId,
              updatedAt: new Date(),
            })
            .where(eq(users.id, userId));
        } else {
          // No more vendors, clear primary vendorId
          await db
            .update(users)
            .set({ vendorId: null, updatedAt: new Date() })
            .where(eq(users.id, userId));
        }
      }

      return NextResponse.json({ success: true });
    }
  } catch (error: any) {
    console.error("Error removing user:", error);
    return NextResponse.json(
      { error: "Failed to remove user", details: error.message },
      { status: 500 }
    );
  }
}
