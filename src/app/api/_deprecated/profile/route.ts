/**
 * DEPRECATED: This route is now handled by Elysia at /api/profile
 * See: src/lib/elysia/routes/
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";
import bcrypt from "bcryptjs";

const updateProfileSchema = z.object({
  name: z.string().max(120).optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8).optional(),
  targetUserId: z.number().optional(), // For super admin to update other users' passwords
});

// GET - Fetch user profile
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = parseInt(session.user.id);
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: {
      id: true,
      email: true,
      name: true,
      imageUrl: true,
      theme: true,
      role: true,
    },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({
    id: user.id,
    email: user.email,
    name: user.name,
    imageUrl: user.imageUrl,
    theme: user.theme || "system",
    role: user.role,
  });
}

// PATCH - Update user profile
export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const currentUserId = parseInt(session.user.id);
  const isSuperAdmin = session.user.role === "super_admin";
  const parsed = updateProfileSchema.safeParse(await req.json());

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.errors },
      { status: 422 }
    );
  }

  // Determine target user ID
  let targetUserId = currentUserId;
  if (parsed.data.targetUserId !== undefined) {
    // Only super admins can specify a target user ID
    if (!isSuperAdmin) {
      return NextResponse.json(
        { error: "Only super admins can update other users' passwords" },
        { status: 403 }
      );
    }
    targetUserId = parsed.data.targetUserId;
  }

  // Authorization check: users can only update their own profile unless they're super admin
  if (targetUserId !== currentUserId && !isSuperAdmin) {
    return NextResponse.json(
      { error: "You can only update your own profile" },
      { status: 403 }
    );
  }

  // Handle password update
  if (parsed.data.currentPassword || parsed.data.newPassword) {
    if (!parsed.data.newPassword) {
      return NextResponse.json(
        { error: "New password is required" },
        { status: 400 }
      );
    }

    // Fetch target user to verify current password (if not super admin)
    const targetUser = await db.query.users.findFirst({
      where: eq(users.id, targetUserId),
      columns: {
        id: true,
        password: true,
        email: true,
      },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // If updating own password, require current password verification
    // Super admins can update any user's password without current password
    if (targetUserId === currentUserId) {
      if (!parsed.data.currentPassword) {
        return NextResponse.json(
          { error: "Current password is required to update your own password" },
          { status: 400 }
        );
      }

      // Verify current password
      const isValidPassword = await bcrypt.compare(
        parsed.data.currentPassword,
        targetUser.password
      );

      if (!isValidPassword) {
        return NextResponse.json(
          { error: "Current password is incorrect" },
          { status: 401 }
        );
      }
    } else if (!isSuperAdmin) {
      // This should not happen due to earlier check, but adding for safety
      return NextResponse.json(
        { error: "Unauthorized to update this user's password" },
        { status: 403 }
      );
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(parsed.data.newPassword, 10);

    // Update password
    await db
      .update(users)
      .set({ password: hashedPassword, updatedAt: new Date() })
      .where(eq(users.id, targetUserId));

    // If updating own password, return own profile
    // If super admin updating another user, return success message
    if (targetUserId === currentUserId) {
      // Fetch updated user (without password)
      const updatedUser = await db.query.users.findFirst({
        where: eq(users.id, targetUserId),
        columns: {
          id: true,
          email: true,
          name: true,
          imageUrl: true,
          theme: true,
          role: true,
        },
      });

      return NextResponse.json({
        id: updatedUser?.id,
        email: updatedUser?.email,
        name: updatedUser?.name,
        imageUrl: updatedUser?.imageUrl,
        theme: updatedUser?.theme || "system",
        role: updatedUser?.role,
      });
    } else {
      // Super admin updated another user's password
      return NextResponse.json({
        success: true,
        message: `Password updated successfully for user ${targetUser.email}`,
      });
    }
  }

  // Handle regular profile update (name, theme)
  // Users can only update their own profile
  if (targetUserId !== currentUserId) {
    return NextResponse.json(
      { error: "You can only update your own profile" },
      { status: 403 }
    );
  }

  const updateData: { name?: string; theme?: string; updatedAt?: Date } = {
    updatedAt: new Date(),
  };

  if (parsed.data.name !== undefined) {
    updateData.name = parsed.data.name;
  }

  if (parsed.data.theme !== undefined) {
    updateData.theme = parsed.data.theme;
  }

  await db
    .update(users)
    .set(updateData)
    .where(eq(users.id, targetUserId));

  // Fetch updated user
  const updatedUser = await db.query.users.findFirst({
    where: eq(users.id, targetUserId),
    columns: {
      id: true,
      email: true,
      name: true,
      imageUrl: true,
      theme: true,
      role: true,
    },
  });

  return NextResponse.json({
    id: updatedUser?.id,
    email: updatedUser?.email,
    name: updatedUser?.name,
    imageUrl: updatedUser?.imageUrl,
    theme: updatedUser?.theme || "system",
    role: updatedUser?.role,
  });
}

// POST - Upload profile photo
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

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

    const userId = parseInt(session.user.id);
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Create uploads directory if it doesn't exist
    const uploadsDir = join(process.cwd(), "public", "uploads", "profiles");
    if (!existsSync(uploadsDir)) {
      await mkdir(uploadsDir, { recursive: true });
    }

    // Generate unique filename
    const fileExtension = file.name.split(".").pop() || "jpg";
    const filename = `${userId}-${Date.now()}.${fileExtension}`;
    const filepath = join(uploadsDir, filename);

    // Save file
    await writeFile(filepath, buffer);

    // Update user's imageUrl in database
    const imageUrl = `/uploads/profiles/${filename}`;
    await db
      .update(users)
      .set({ imageUrl, updatedAt: new Date() })
      .where(eq(users.id, userId));

    return NextResponse.json({ imageUrl });
  } catch (error) {
    console.error("Error uploading profile photo:", error);
    return NextResponse.json(
      { error: "Failed to upload image" },
      { status: 500 }
    );
  }
}
*/
