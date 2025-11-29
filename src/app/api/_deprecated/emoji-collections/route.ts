/**
 * DEPRECATED: This route is now handled by Elysia at /api/emoji/collections
 * See: src/lib/elysia/routes/
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { emojiCollections, emojiItems, vendors, userVendors } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq, and, isNull, or } from "drizzle-orm";
import { writeFile, mkdir, readdir, unlink } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20; // 20 seconds max (Vercel limit is 25s for Hobby, 60s for Pro)

const createCollectionSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().optional().nullable(),
  vendorId: z.number().int().positive().nullable().optional(),
});

const updateCollectionSchema = z.object({
  id: z.number(),
  name: z.string().min(1).max(120).optional(),
  description: z.string().optional().nullable(),
});

// GET - List emoji collections
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    let collections;

    if (session.user.role === "super_admin") {
      // Super admin can see all collections
      collections = await db.query.emojiCollections.findMany({
        with: {
          vendor: {
            columns: {
              id: true,
              name: true,
              slug: true,
            },
          },
          items: {
            orderBy: (items: any, { asc }: any) => [asc(items.order)],
            columns: {
              id: true,
              name: true,
              fileUrl: true,
              fileType: true,
              order: true,
              collectionId: true,
              createdAt: true,
            },
          },
        },
        orderBy: (collections, { asc }) => [asc(collections.name)],
      });
    } else {
      // Regular users can see their vendor's collections and global collections
      const userId = parseInt(session.user.id || "0");
      const userVendorAssociations = await db.query.userVendors.findMany({
        where: eq(userVendors.userId, userId),
        with: {
          vendor: true,
        },
      });

      const vendorIds = userVendorAssociations.map((uv) => uv.vendorId);
      if (session.user.vendorId) {
        vendorIds.push(parseInt(session.user.vendorId));
      }

      collections = await db.query.emojiCollections.findMany({
        where: or(
          isNull(emojiCollections.vendorId), // Global collections
          ...(vendorIds.length > 0
            ? vendorIds.map((vid) => eq(emojiCollections.vendorId, vid))
            : [])
        ),
        with: {
          vendor: {
            columns: {
              id: true,
              name: true,
              slug: true,
            },
          },
          items: {
            orderBy: (items: any, { asc }: any) => [asc(items.order)],
            columns: {
              id: true,
              name: true,
              fileUrl: true,
              fileType: true,
              order: true,
              collectionId: true,
              createdAt: true,
            },
          },
        },
        orderBy: (collections, { asc }) => [asc(collections.name)],
      });
    }

    return NextResponse.json(collections);
  } catch (error) {
    console.error("Error fetching emoji collections:", error);
    return NextResponse.json(
      { error: "Failed to fetch collections" },
      { status: 500 }
    );
  }
}

// POST - Create emoji collection (super admin only)
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only super admins can create emoji collections
  if (session.user.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only super admins can create emoji collections" },
      { status: 403 }
    );
  }

  const parsed = createCollectionSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.errors },
      { status: 422 }
    );
  }

  try {
    // Super admin can assign collections to any vendor or leave as global (null)
    const vendorId: number | null = parsed.data.vendorId ?? null;

    // Verify vendor exists if vendorId is provided
    if (vendorId) {
      const vendor = await db.query.vendors.findFirst({
        where: eq(vendors.id, vendorId),
      });
      if (!vendor) {
        return NextResponse.json(
          { error: "Vendor not found" },
          { status: 404 }
        );
      }
    }

    const [collection] = await db
      .insert(emojiCollections)
      .values({
        name: parsed.data.name,
        description: parsed.data.description || null,
        vendorId,
      })
      .returning();

    return NextResponse.json(collection);
  } catch (error) {
    console.error("Error creating emoji collection:", error);
    return NextResponse.json(
      { error: "Failed to create collection" },
      { status: 500 }
    );
  }
}

// PUT - Update emoji collection (super admin only)
export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only super admins can update emoji collections
  if (session.user.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only super admins can update emoji collections" },
      { status: 403 }
    );
  }

  const parsed = updateCollectionSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.errors },
      { status: 422 }
    );
  }

  try {
    const { id, ...updates } = parsed.data;

    // Check if collection exists
    const collection = await db.query.emojiCollections.findFirst({
      where: eq(emojiCollections.id, id),
    });

    if (!collection) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    const [updated] = await db
      .update(emojiCollections)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(emojiCollections.id, id))
      .returning();

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating emoji collection:", error);
    return NextResponse.json(
      { error: "Failed to update collection" },
      { status: 500 }
    );
  }
}

// DELETE - Delete emoji collection (super admin only)
export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only super admins can delete emoji collections
  if (session.user.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only super admins can delete emoji collections" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");

  if (!id || isNaN(parseInt(id))) {
    return NextResponse.json({ error: "Invalid collection ID" }, { status: 400 });
  }

  try {
    const collectionId = parseInt(id);

    // Check if collection exists
    const collection = await db.query.emojiCollections.findFirst({
      where: eq(emojiCollections.id, collectionId),
      with: {
        items: true,
      },
    });

    if (!collection) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    // Delete associated emoji files
    for (const item of collection.items) {
      try {
        const filePath = join(process.cwd(), "public", item.fileUrl);
        if (existsSync(filePath)) {
          await unlink(filePath);
        }
      } catch (error) {
        console.error(`Error deleting file ${item.fileUrl}:`, error);
      }
    }

    // Delete emoji items
    await db
      .delete(emojiItems)
      .where(eq(emojiItems.collectionId, collectionId));

    // Delete collection
    await db
      .delete(emojiCollections)
      .where(eq(emojiCollections.id, collectionId));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting emoji collection:", error);
    return NextResponse.json(
      { error: "Failed to delete collection" },
      { status: 500 }
    );
  }
}
*/
