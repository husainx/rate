import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { vendors, userVendors } from "@/lib/db/schema";
import { and } from "drizzle-orm";
import { requireAuth } from "../app";
import { auth } from "@/lib/auth";

function safeParseInt(value: string | undefined | null): number | null {
  if (!value) return null;
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) || !Number.isFinite(parsed) ? null : parsed;
}

export const profileRoutes = new Elysia({ prefix: "/profile" })
  .derive(async ({ request }) => {
    // Get session for authenticated routes
    const session = await auth();
    return { session };
  })
  .get("/", async ({ session }) => {
    const authSession = requireAuth(session);
    const userId = parseInt(authSession.user.id!);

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
      throw new Error("User not found");
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      imageUrl: user.imageUrl,
      theme: user.theme || "system",
      role: user.role,
    };
  })
  .patch("/", async ({ session, body }) => {
    const authSession = requireAuth(session);
    const currentUserId = parseInt(authSession.user.id!);
    const isSuperAdmin = authSession.user.role === "super_admin";

    let targetUserId = currentUserId;
    if (body.targetUserId !== undefined) {
      if (!isSuperAdmin) {
        throw new Error("Only super admins can update other users' passwords");
      }
      targetUserId = body.targetUserId;
    }

    if (targetUserId !== currentUserId && !isSuperAdmin) {
      throw new Error("You can only update your own profile");
    }

    if (body.currentPassword || body.newPassword) {
      if (!body.newPassword) {
        throw new Error("New password is required");
      }

      const targetUser = await db.query.users.findFirst({
        where: eq(users.id, targetUserId),
        columns: {
          id: true,
          password: true,
          email: true,
        },
      });

      if (!targetUser) {
        throw new Error("User not found");
      }

      if (targetUserId === currentUserId) {
        if (!body.currentPassword) {
          throw new Error("Current password is required to update your own password");
        }

        const isValidPassword = await bcrypt.compare(
          body.currentPassword,
          targetUser.password
        );

        if (!isValidPassword) {
          throw new Error("Current password is incorrect");
        }
      } else if (!isSuperAdmin) {
        throw new Error("Unauthorized to update this user's password");
      }

      const hashedPassword = await bcrypt.hash(body.newPassword, 10);

      await db
        .update(users)
        .set({ password: hashedPassword, updatedAt: new Date() })
        .where(eq(users.id, targetUserId));

      if (targetUserId === currentUserId) {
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

        return {
          id: updatedUser?.id,
          email: updatedUser?.email,
          name: updatedUser?.name,
          imageUrl: updatedUser?.imageUrl,
          theme: updatedUser?.theme || "system",
          role: updatedUser?.role,
        };
      } else {
        return {
          success: true,
          message: `Password updated successfully for user ${targetUser.email}`,
        };
      }
    }

    if (targetUserId !== currentUserId) {
      throw new Error("You can only update your own profile");
    }

    const updateData: { name?: string; theme?: string; updatedAt?: Date } = {
      updatedAt: new Date(),
    };

    if (body.name !== undefined) {
      updateData.name = body.name;
    }

    if (body.theme !== undefined) {
      updateData.theme = body.theme;
    }

    await db
      .update(users)
      .set(updateData)
      .where(eq(users.id, targetUserId));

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

    return {
      id: updatedUser?.id,
      email: updatedUser?.email,
      name: updatedUser?.name,
      imageUrl: updatedUser?.imageUrl,
      theme: updatedUser?.theme || "system",
      role: updatedUser?.role,
    };
  }, {
    body: t.Object({
      name: t.Optional(t.String({ maxLength: 120 })),
      theme: t.Optional(t.Union([t.Literal("light"), t.Literal("dark"), t.Literal("system")])),
      currentPassword: t.Optional(t.String()),
      newPassword: t.Optional(t.String({ minLength: 8 })),
      targetUserId: t.Optional(t.Number()),
    }),
  })
  .post("/", async ({ session, request }) => {
    const authSession = requireAuth(session);

    try {
      const formData = await request.formData();
      const file = formData.get("file") as File | null;

      if (!file) {
        throw new Error("No file provided");
      }

      // Validate file type
      if (!file.type.startsWith("image/")) {
        throw new Error("File must be an image");
      }

      // Validate file size (max 5MB)
      if (file.size > 5 * 1024 * 1024) {
        throw new Error("File size must be less than 5MB");
      }

      const userId = parseInt(authSession.user.id!);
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

      return { imageUrl };
    } catch (error) {
      console.error("Error uploading profile photo:", error);
      throw error;
    }
  })
  .get("/selected-vendor", async ({ session }) => {
    const authSession = requireAuth(session);
    const cookieStore = await cookies();
    const selectedVendorId = safeParseInt(cookieStore.get("selectedVendorId")?.value);

    if (!selectedVendorId) {
      return {
        vendorId: safeParseInt(authSession.user.vendorId),
      };
    }

    return { vendorId: selectedVendorId };
  })
  .post("/selected-vendor", async ({ session, body }) => {
    const authSession = requireAuth(session);
    const vendorId = body.vendorId;
    const userId = safeParseInt(authSession.user.id!);

    if (!userId) {
      throw new Error("Invalid user session");
    }

    const isSuperAdmin = authSession.user.role === "super_admin";
    const isVendorAdmin = authSession.user.role === "vendor_admin";
    const isUser = authSession.user.role === "user";

    const vendor = await db.query.vendors.findFirst({
      where: eq(vendors.id, vendorId),
    });

    if (!vendor) {
      throw new Error("Vendor not found");
    }

    if (isSuperAdmin) {
      // Super admin can select any vendor
    } else if (isVendorAdmin || isUser) {
      const userVendorAssociation = await db.query.userVendors.findFirst({
        where: and(
          eq(userVendors.userId, userId),
          eq(userVendors.vendorId, vendorId)
        ),
      });

      const userPrimaryVendorId = safeParseInt(authSession.user.vendorId);
      const hasAccess = userVendorAssociation !== undefined || userPrimaryVendorId === vendorId;

      if (!hasAccess) {
        throw new Error("You do not have access to this vendor");
      }
    } else {
      const userVendorId = safeParseInt(authSession.user.vendorId);
      if (userVendorId !== vendorId) {
        throw new Error("You can only select your own vendor");
      }
    }

    const cookieStore = await cookies();
    cookieStore.set("selectedVendorId", vendorId.toString(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });

    return { success: true, vendorId };
  }, {
    body: t.Object({
      vendorId: t.Number(),
    }),
  });
