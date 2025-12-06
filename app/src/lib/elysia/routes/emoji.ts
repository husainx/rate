import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { emojiCollections, emojiItems, vendors, userVendors, vendorEmojiCollections } from "@/lib/db/schema";
import { eq, and, isNull, or, inArray } from "drizzle-orm";
import { writeFile, mkdir, readdir, unlink, stat } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";
import { requireAuth } from "../app";
import { auth } from "@/lib/auth";

export const emojiRoutes = new Elysia({ prefix: "/emoji" })
  .derive(async ({ request }) => {
    // Get session for authenticated routes
    const session = await auth();
    return { session };
  })
  .group("/collections", (app) =>
    app
      .get("/", async ({ session }) => {
        const authSession = requireAuth(session);

        if (authSession.user.role === "super_admin") {
          const collections = await db.query.emojiCollections.findMany({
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
          return collections;
        } else {
          const userId = parseInt(authSession.user.id || "0");
          const userVendorAssociations = await db.query.userVendors.findMany({
            where: eq(userVendors.userId, userId),
            with: {
              vendor: true,
            },
          });

          const vendorIds = userVendorAssociations.map((uv) => uv.vendorId);
          if (authSession.user.vendorId) {
            vendorIds.push(parseInt(authSession.user.vendorId));
          }

          // Get emoji collection IDs assigned to vendors via junction table
          let assignedCollectionIds: number[] = [];
          if (vendorIds.length > 0) {
            const vendorAssignments = await db.query.vendorEmojiCollections.findMany({
              where: inArray(vendorEmojiCollections.vendorId, vendorIds),
              columns: {
                emojiCollectionId: true,
              },
            });
            assignedCollectionIds = vendorAssignments.map(a => a.emojiCollectionId);
          }

          const collections = await db.query.emojiCollections.findMany({
            where: or(
              isNull(emojiCollections.vendorId),
              ...(vendorIds.length > 0
                ? vendorIds.map((vid) => eq(emojiCollections.vendorId, vid))
                : []),
              ...(assignedCollectionIds.length > 0
                ? [inArray(emojiCollections.id, assignedCollectionIds)]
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
          return collections;
        }
      })
      .post("/", async ({ session, body }) => {
        const authSession = requireAuth(session);
        if (authSession.user.role !== "super_admin") {
          throw new Error("Only super admins can create emoji collections");
        }

        const vendorId: number | null = body.vendorId ?? null;

        if (vendorId) {
          const vendor = await db.query.vendors.findFirst({
            where: eq(vendors.id, vendorId),
          });
          if (!vendor) {
            throw new Error("Vendor not found");
          }
        }

        const [collection] = await db
          .insert(emojiCollections)
          .values({
            name: body.name,
            description: body.description || null,
            vendorId,
          })
          .returning();

        return collection;
      }, {
        body: t.Object({
          name: t.String({ minLength: 1, maxLength: 120 }),
          description: t.Optional(t.Nullable(t.String())),
          vendorId: t.Optional(t.Nullable(t.Number())),
        }),
      })
      .put("/", async ({ session, body }) => {
        const authSession = requireAuth(session);
        if (authSession.user.role !== "super_admin") {
          throw new Error("Only super admins can update emoji collections");
        }

        const { id, ...updates } = body;

        const collection = await db.query.emojiCollections.findFirst({
          where: eq(emojiCollections.id, id),
        });

        if (!collection) {
          throw new Error("Collection not found");
        }

        const [updated] = await db
          .update(emojiCollections)
          .set({ ...updates, updatedAt: new Date() })
          .where(eq(emojiCollections.id, id))
          .returning();

        return updated;
      }, {
        body: t.Object({
          id: t.Number(),
          name: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
          description: t.Optional(t.Nullable(t.String())),
        }),
      })
      .delete("/", async ({ session, query }) => {
        const authSession = requireAuth(session);
        if (authSession.user.role !== "super_admin") {
          throw new Error("Only super admins can delete emoji collections");
        }

        const id = query.id ? parseInt(query.id) : null;
        if (!id || isNaN(id)) {
          throw new Error("Invalid collection ID");
        }

        const collection = await db.query.emojiCollections.findFirst({
          where: eq(emojiCollections.id, id),
          with: {
            items: true,
          },
        });

        if (!collection) {
          throw new Error("Collection not found");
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

        await db
          .delete(emojiItems)
          .where(eq(emojiItems.collectionId, id));

        await db
          .delete(emojiCollections)
          .where(eq(emojiCollections.id, id));

        return { success: true };
      }, {
        query: t.Object({
          id: t.String(),
        }),
      })
  )
  // GET /api/emoji/items - List emoji items for a collection
  .get("/items", async ({ session, query }) => {
    const authSession = requireAuth(session);
    const collectionId = query.collectionId ? parseInt(query.collectionId) : null;

    if (!collectionId || isNaN(collectionId)) {
      throw new Error("Invalid collection ID");
    }

    const items = await db.query.emojiItems.findMany({
      where: eq(emojiItems.collectionId, collectionId),
      orderBy: (items, { asc }) => [asc(items.order)],
    });

    return items;
  }, {
    query: t.Object({
      collectionId: t.String(),
    }),
  })
  // POST /api/emoji/items - Upload emoji file and create item (super admin only)
  .post("/items", async ({ session, request }) => {
    const authSession = requireAuth(session);
    if (authSession.user.role !== "super_admin") {
      throw new Error("Only super admins can upload emoji files");
    }

    try {
      const contentType = request.headers.get("content-type") || "";

      let collectionIdParam: string | null;
      let name: string | null;
      let orderParam: string | null;
      let file: File | null = null;
      let fileUrl: string | null = null;
      let fileType: "lottie" | "png" | "gif" | null = null;

      if (contentType.includes("application/json")) {
        // Handle JSON request (selecting existing file)
        const body = await request.json();
        collectionIdParam = body.collectionId?.toString() || null;
        name = body.name || null;
        orderParam = body.order?.toString() || null;
        fileUrl = body.fileUrl || null;
        fileType = body.fileType || null;
      } else {
        // Handle FormData request (uploading new file)
        const formData = await request.formData();
        file = formData.get("file") as File | null;
        collectionIdParam = formData.get("collectionId") as string | null;
        name = formData.get("name") as string | null;
        orderParam = formData.get("order") as string | null;
      }

      if (!collectionIdParam || !name) {
        throw new Error("Missing required fields: collectionId, name");
      }

      // If using existing file, validate fileUrl and fileType
      if (fileUrl && fileType) {
        const collectionId = parseInt(collectionIdParam);
        if (isNaN(collectionId)) {
          throw new Error("Invalid collection ID");
        }

        const collection = await db.query.emojiCollections.findFirst({
          where: eq(emojiCollections.id, collectionId),
        });

        if (!collection) {
          throw new Error("Collection not found");
        }

        const filePath = join(process.cwd(), "public", fileUrl);
        if (!existsSync(filePath)) {
          throw new Error("File not found at the specified path");
        }

        const order = orderParam ? parseInt(orderParam) : 0;

        const [item] = await db
          .insert(emojiItems)
          .values({
            collectionId,
            name,
            fileUrl: fileUrl as string,
            fileType: fileType as "lottie" | "png" | "gif",
            order,
          })
          .returning();

        return item;
      }

      // Continue with file upload logic
      if (!file) {
        throw new Error("Missing required field: file or fileUrl");
      }

      const collectionId = parseInt(collectionIdParam);
      if (isNaN(collectionId)) {
        throw new Error("Invalid collection ID");
      }

      const collection = await db.query.emojiCollections.findFirst({
        where: eq(emojiCollections.id, collectionId),
      });

      if (!collection) {
        throw new Error("Collection not found");
      }

      // Validate file type
      const fileExtension = file.name.split(".").pop()?.toLowerCase() || "";
      let detectedFileType: "lottie" | "png" | "gif";

      if (fileExtension === "lottie" || file.type === "application/json") {
        detectedFileType = "lottie";
      } else if (fileExtension === "gif" || file.type === "image/gif") {
        detectedFileType = "gif";
      } else if (
        fileExtension === "png" ||
        file.type === "image/png" ||
        (file.type.startsWith("image/") && fileExtension !== "gif")
      ) {
        detectedFileType = "png";
      } else {
        throw new Error("File must be a Lottie (.lottie), PNG (.png), or GIF (.gif) file");
      }

      // Validate file size (max 10MB for lottie, 5MB for png, 10MB for gif)
      const maxSize = detectedFileType === "lottie" ? 10 * 1024 * 1024 : detectedFileType === "gif" ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
      if (file.size > maxSize) {
        throw new Error(`File size must be less than ${maxSize / 1024 / 1024}MB for ${detectedFileType} files`);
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

      const [item] = await db
        .insert(emojiItems)
        .values({
          collectionId,
          name,
          fileUrl: fileUrl as string,
          fileType: fileType as "lottie" | "png" | "gif",
          order,
        })
        .returning();

      return item;
    } catch (error) {
      console.error("Error uploading emoji file:", error);
      throw error;
    }
  })
  // PUT /api/emoji/items - Update emoji item (super admin only)
  .put("/items", async ({ session, body }) => {
    const authSession = requireAuth(session);
    if (authSession.user.role !== "super_admin") {
      throw new Error("Only super admins can update emoji items");
    }

    const { id, ...updates } = body;

    const item = await db.query.emojiItems.findFirst({
      where: eq(emojiItems.id, id),
    });

    if (!item) {
      throw new Error("Item not found");
    }

    const [updated] = await db
      .update(emojiItems)
      .set(updates)
      .where(eq(emojiItems.id, id))
      .returning();

    return updated;
  }, {
    body: t.Object({
      id: t.Number(),
      name: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
      order: t.Optional(t.Number()),
    }),
  })
  // DELETE /api/emoji/items - Delete emoji item (super admin only)
  .delete("/items", async ({ session, query }) => {
    const authSession = requireAuth(session);
    if (authSession.user.role !== "super_admin") {
      throw new Error("Only super admins can delete emoji items");
    }

    const id = query.id ? parseInt(query.id) : null;
    if (!id || isNaN(id)) {
      throw new Error("Invalid item ID");
    }

    const item = await db.query.emojiItems.findFirst({
      where: eq(emojiItems.id, id),
    });

    if (!item) {
      throw new Error("Item not found");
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
    await db.delete(emojiItems).where(eq(emojiItems.id, id));

    return { success: true };
  }, {
    query: t.Object({
      id: t.String(),
    }),
  })
  // GET /api/emoji/files - List all emoji files from public/uploads/emoji folder (recursively)
  .get("/files", async () => {
    try {
      const emojiDir = join(process.cwd(), "public", "uploads", "emoji");

      if (!existsSync(emojiDir)) {
    return [];
      }

      const emojiFiles: Array<{
        path: string;
        url: string;
        name: string;
        type: "lottie" | "png" | "gif";
        size?: number;
        modified?: Date;
      }> = [];

      // Recursively scan directory
      async function scanDirectory(dir: string, relativePath: string = "") {
        try {
          const entries = await readdir(dir, { withFileTypes: true });

          for (const entry of entries) {
            const fullPath = join(dir, entry.name);
            const relativeFilePath = relativePath ? `${relativePath}/${entry.name}` : entry.name;

            if (entry.isDirectory()) {
              // Recursively scan subdirectories
              await scanDirectory(fullPath, relativeFilePath);
            } else if (entry.isFile()) {
              // Check if it's an emoji file
              const ext = entry.name.split(".").pop()?.toLowerCase();
              if (ext === "lottie" || ext === "png" || ext === "gif") {
                const stats = await stat(fullPath);
                const url = `/uploads/emoji/${relativeFilePath}`;

                emojiFiles.push({
                  path: relativeFilePath,
                  url,
                  name: entry.name,
                  type: ext === "lottie" ? "lottie" : ext === "gif" ? "gif" : "png",
                  size: stats.size,
                  modified: stats.mtime,
                });
              }
            }
          }
        } catch (error) {
          console.error(`Error scanning directory ${dir}:`, error);
        }
      }

      await scanDirectory(emojiDir);

      // Sort by path for consistent ordering
      emojiFiles.sort((a, b) => a.path.localeCompare(b.path));

      return emojiFiles;
    } catch (error) {
      console.error("Error listing emoji files:", error);
      throw error;
    }
  });
