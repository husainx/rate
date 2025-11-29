/**
 * DEPRECATED: This route is now handled by Elysia at /api/emoji-items
 * See: src/lib/elysia/routes/
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { emojiItems, emojiCollections, userVendors } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { writeFile, mkdir, unlink } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";

const createItemSchema = z.object({
  collectionId: z.number().int().positive(),
  name: z.string().min(1).max(120),
  fileUrl: z.string().min(1).max(500),
  fileType: z.enum(["lottie", "png"]),
  order: z.number().int().default(0),
});

const updateItemSchema = z.object({
  id: z.number(),
  name: z.string().min(1).max(120).optional(),
  order: z.number().int().optional(),
});

// GET - List emoji items for a collection
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const collectionId = searchParams.get("collectionId");

  if (!collectionId || isNaN(parseInt(collectionId))) {
    return NextResponse.json(
      { error: "Invalid collection ID" },
      { status: 400 }
    );
  }

  try {
    const items = await db.query.emojiItems.findMany({
      where: eq(emojiItems.collectionId, parseInt(collectionId)),
      orderBy: (items, { asc }) => [asc(items.order)],
    });

    return NextResponse.json(items);
  } catch (error) {
    console.error("Error fetching emoji items:", error);
    return NextResponse.json(
      { error: "Failed to fetch items" },
      { status: 500 }
    );
  }
}

// POST - Upload emoji file and create item (super admin only)
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only super admins can upload emoji files
  if (session.user.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only super admins can upload emoji files" },
      { status: 403 }
    );
  }

  try {
    const contentType = req.headers.get("content-type") || "";

    // Check if it's JSON (existing file selection) or FormData (new upload)
    let collectionIdParam: string | null;
    let name: string | null;
    let orderParam: string | null;
    let file: File | null = null;
    let fileUrl: string | null = null;
    let fileType: "lottie" | "png" | null = null;

    if (contentType.includes("application/json")) {
      // Handle JSON request (selecting existing file)
      let body: any;
      try {
        body = await req.json();
      } catch (error) {
        return NextResponse.json(
          { error: "Invalid JSON in request body" },
          { status: 400 }
        );
      }

      if (!body || typeof body !== "object") {
        return NextResponse.json(
          { error: "Invalid request body" },
          { status: 400 }
        );
      }

      collectionIdParam = body.collectionId?.toString() || null;
      name = body.name || null;
      orderParam = body.order?.toString() || null;
      fileUrl = body.fileUrl || null;
      fileType = body.fileType || null;
    } else {
      // Handle FormData request (uploading new file)
      const formData = await req.formData();
      file = formData.get("file") as File | null;
      collectionIdParam = formData.get("collectionId") as string | null;
      name = formData.get("name") as string | null;
      orderParam = formData.get("order") as string | null;
    }

    if (!collectionIdParam || !name) {
      return NextResponse.json(
        { error: "Missing required fields: collectionId, name" },
        { status: 400 }
      );
    }

    // If using existing file, validate fileUrl and fileType
    if (fileUrl && fileType) {
      const collectionId = parseInt(collectionIdParam);
      if (isNaN(collectionId)) {
        return NextResponse.json(
          { error: "Invalid collection ID" },
          { status: 400 }
        );
      }

      // Check if collection exists
      const collection = await db.query.emojiCollections.findFirst({
        where: eq(emojiCollections.id, collectionId),
      });

      if (!collection) {
        return NextResponse.json(
          { error: "Collection not found" },
          { status: 404 }
        );
      }

      // Verify file exists
      const filePath = join(process.cwd(), "public", fileUrl);
      if (!existsSync(filePath)) {
        return NextResponse.json(
          { error: "File not found at the specified path" },
          { status: 404 }
        );
      }

      // Create emoji item using existing file
      const order = orderParam ? parseInt(orderParam) : 0;

      // Type assertion - we've already validated fileUrl and fileType are not null above
      const [item] = await db
        .insert(emojiItems)
        .values({
          collectionId,
          name,
          fileUrl: fileUrl as string,
          fileType: fileType as "lottie" | "png",
          order,
        })
        .returning();

      return NextResponse.json(item);
    }

    // Continue with file upload logic
    if (!file) {
      return NextResponse.json(
        { error: "Missing required field: file or fileUrl" },
        { status: 400 }
      );
    }

    const collectionId = parseInt(collectionIdParam);
    if (isNaN(collectionId)) {
      return NextResponse.json(
        { error: "Invalid collection ID" },
        { status: 400 }
      );
    }

    // Check if collection exists
    const collection = await db.query.emojiCollections.findFirst({
      where: eq(emojiCollections.id, collectionId),
    });

    if (!collection) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    // Validate file type
    const fileExtension = file.name.split(".").pop()?.toLowerCase() || "";
    let detectedFileType: "lottie" | "png";

    if (fileExtension === "lottie" || file.type === "application/json") {
      detectedFileType = "lottie";
    } else if (
      fileExtension === "png" ||
      file.type === "image/png" ||
      file.type.startsWith("image/")
    ) {
      detectedFileType = "png";
    } else {
      return NextResponse.json(
        { error: "File must be a Lottie (.lottie) or PNG (.png) file" },
        { status: 400 }
      );
    }

    // Validate file size (max 10MB for lottie, 5MB for png)
    const maxSize = detectedFileType === "lottie" ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxSize) {
      return NextResponse.json(
        {
          error: `File size must be less than ${maxSize / 1024 / 1024}MB for ${detectedFileType} files`,
        },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Create uploads directory if it doesn't exist
    const uploadsDir = join(
      process.cwd(),
      "public",
      "uploads",
      "emoji",
      collectionId.toString()
    );
    if (!existsSync(uploadsDir)) {
      await mkdir(uploadsDir, { recursive: true });
    }

    // Generate unique filename
    const filename = `emoji-${collectionId}-${Date.now()}.${fileExtension}`;
    const filepath = join(uploadsDir, filename);

    // Save file
    await writeFile(filepath, buffer);

    // Create emoji item in database
    fileUrl = `/uploads/emoji/${collectionId}/${filename}`;
    fileType = detectedFileType;
    const order = orderParam ? parseInt(orderParam) : 0;

    // Type assertion - we've already set fileUrl and fileType above
    const [item] = await db
      .insert(emojiItems)
      .values({
        collectionId,
        name,
        fileUrl: fileUrl as string,
        fileType: fileType as "lottie" | "png",
        order,
      })
      .returning();

    return NextResponse.json(item);
  } catch (error) {
    console.error("Error uploading emoji file:", error);
    return NextResponse.json(
      { error: "Failed to upload emoji file" },
      { status: 500 }
    );
  }
}

// PUT - Update emoji item (super admin only)
export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only super admins can update emoji items
  if (session.user.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only super admins can update emoji items" },
      { status: 403 }
    );
  }

  const parsed = updateItemSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.errors },
      { status: 422 }
    );
  }

  try {
    const { id, ...updates } = parsed.data;

    // Check if item exists
    const item = await db.query.emojiItems.findFirst({
      where: eq(emojiItems.id, id),
    });

    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    const [updated] = await db
      .update(emojiItems)
      .set(updates)
      .where(eq(emojiItems.id, id))
      .returning();

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating emoji item:", error);
    return NextResponse.json(
      { error: "Failed to update item" },
      { status: 500 }
    );
  }
}

// DELETE - Delete emoji item (super admin only)
export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only super admins can delete emoji items
  if (session.user.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only super admins can delete emoji items" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");

  if (!id || isNaN(parseInt(id))) {
    return NextResponse.json({ error: "Invalid item ID" }, { status: 400 });
  }

  try {
    const itemId = parseInt(id);

    // Check if item exists
    const item = await db.query.emojiItems.findFirst({
      where: eq(emojiItems.id, itemId),
    });

    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    // Delete file
    try {
      const filePath = join(process.cwd(), "public", item.fileUrl);
      if (existsSync(filePath)) {
        await unlink(filePath);
      }
    } catch (error) {
      console.error(`Error deleting file ${item.fileUrl}:`, error);
    }

    // Delete item
    await db.delete(emojiItems).where(eq(emojiItems.id, itemId));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting emoji item:", error);
    return NextResponse.json(
      { error: "Failed to delete item" },
      { status: 500 }
    );
  }
}
*/
