import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { devices, locations, users, userVendors, vendors } from "@/lib/db/schema";
import { eq, inArray, and, or } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { requireAuth } from "../app";
import { auth } from "@/lib/auth";

async function getUserVendorIds(session: any): Promise<number[]> {
  const userId = parseInt(session.user.id);
  const primaryVendorId = session.user.vendorId
    ? parseInt(session.user.vendorId)
    : null;

  const userVendorAssociations = await db.query.userVendors.findMany({
    where: eq(userVendors.userId, userId),
  });

  const vendorIds = new Set<number>();
  if (primaryVendorId) {
    vendorIds.add(primaryVendorId);
  }
  userVendorAssociations.forEach((uv) => {
    vendorIds.add(uv.vendorId);
  });

  return Array.from(vendorIds);
}

export const adminRoutes = new Elysia({ prefix: "/admin" })
  .derive(async ({ request }) => {
    // Get session for authenticated routes
    const session = await auth();
    return { session };
  })
  .group("/super-admin", (app) =>
    app
      .get("/devices", async ({ session, query }) => {
        const authSession = requireAuth(session);
        if (authSession.user.role !== "super_admin") {
          throw new Error("Forbidden");
        }

        const vendorId = query.vendorId ? parseInt(query.vendorId) : null;

        let allDevices;

        if (vendorId) {
          const vendorLocations = await db.query.locations.findMany({
            where: eq(locations.vendorId, vendorId),
          });
          const locationIds = vendorLocations.map((loc) => loc.id);

          if (locationIds.length === 0) {
            return [];
          }

          allDevices = await db.query.devices.findMany({
            where: inArray(devices.locationId, locationIds),
            with: {
              location: {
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
          });
        } else {
          allDevices = await db.query.devices.findMany({
            with: {
              location: {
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
          });
        }

        return allDevices;
      }, {
        query: t.Optional(t.Object({
          vendorId: t.Optional(t.String()),
        })),
      })
      .get("/locations", async ({ session }) => {
        const authSession = requireAuth(session);
        if (authSession.user.role !== "super_admin") {
          throw new Error("Forbidden");
        }

        const allLocations = await db.query.locations.findMany({
          with: {
            type: true,
            vendor: {
              columns: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
        });

        return allLocations;
      })
      .get("/users", async ({ session }) => {
        const authSession = requireAuth(session);
        if (authSession.user.role !== "super_admin") {
          throw new Error("Forbidden");
        }

        const allUsers = await db.query.users.findMany({
          columns: {
            id: true,
            email: true,
            name: true,
            role: true,
            vendorId: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: (users, { desc }) => [desc(users.createdAt)],
        });

        return allUsers;
      })
      .post("/users", async ({ session, body }) => {
        const authSession = requireAuth(session);
        if (authSession.user.role !== "super_admin") {
          throw new Error("Forbidden");
        }

        const hashedPassword = await bcrypt.hash(body.password, 10);

        // Create user with optional vendorId
        const userData: any = {
          email: body.email,
          password: hashedPassword,
          name: body.name || null,
          role: body.role || "user",
        };

        if (body.vendorId !== undefined) {
          userData.vendorId = body.vendorId;
        }

        const [user] = await db.insert(users).values(userData).returning();

        // Add to userVendors if vendorRoles are provided
        if (body.vendorRoles && Array.isArray(body.vendorRoles) && body.vendorRoles.length > 0) {
          await db.insert(userVendors).values(
            body.vendorRoles.map((vr: any) => ({
              userId: user.id,
              vendorId: vr.vendorId,
              role: vr.role,
            }))
          );
        } else if (body.vendorId) {
          // If vendorId is provided but no vendorRoles, create a default association
          await db.insert(userVendors).values({
            userId: user.id,
            vendorId: body.vendorId,
            role: body.role === "vendor_admin" ? "vendor_admin" : "user",
          });
        }

        // Fetch created user with relations
        const createdUser = await db.query.users.findFirst({
          where: eq(users.id, user.id),
          with: {
            vendor: true,
            userVendors: {
              with: {
                vendor: true,
              },
            },
          },
        });

        return createdUser;
      }, {
        body: t.Object({
          name: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
          email: t.String({ format: "email" }),
          password: t.String({ minLength: 8 }),
          role: t.Optional(t.Union([t.Literal("super_admin"), t.Literal("vendor_admin"), t.Literal("user")])),
          vendorId: t.Optional(t.Nullable(t.Number())),
          vendorRoles: t.Optional(t.Array(t.Object({
            vendorId: t.Number(),
            role: t.Union([t.Literal("vendor_admin"), t.Literal("user")]),
          }))),
        }),
      })
      .put("/users", async ({ session, body }) => {
        const authSession = requireAuth(session);
        if (authSession.user.role !== "super_admin") {
          throw new Error("Forbidden");
        }

        const { userId, role, vendorId, vendorRoles } = body;

        // Verify user exists
        const user = await db.query.users.findFirst({
          where: eq(users.id, userId),
        });

        if (!user) {
          throw new Error("User not found");
        }

        // Update global role if provided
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
        if (vendorRoles !== undefined && Array.isArray(vendorRoles)) {
          // Get current associations
          const currentAssociations = await db.query.userVendors.findMany({
            where: eq(userVendors.userId, userId),
          });

          const currentVendorIds = currentAssociations.map((uv) => uv.vendorId);
          const newVendorIds = vendorRoles.map((vr: any) => vr.vendorId);

          // Find vendors to add
          const vendorsToAdd = vendorRoles.filter(
            (vr: any) => !currentVendorIds.includes(vr.vendorId)
          );

          // Find vendors to update (role changed)
          const vendorsToUpdate = vendorRoles.filter((vr: any) => {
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
              vendorsToAdd.map((vr: any) => ({
                userId,
                vendorId: vr.vendorId,
                role: vr.role,
              }))
            );
          }

          // Update existing associations with new roles
          if (vendorsToUpdate.length > 0) {
            for (const vr of vendorsToUpdate as any[]) {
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

        return updatedUser;
      }, {
        body: t.Object({
          userId: t.Number(),
          role: t.Optional(t.Union([t.Literal("super_admin"), t.Literal("vendor_admin"), t.Literal("user")])),
          vendorId: t.Optional(t.Nullable(t.Number())),
          vendorRoles: t.Optional(t.Array(t.Object({
            vendorId: t.Number(),
            role: t.Union([t.Literal("vendor_admin"), t.Literal("user")]),
          }))),
        }),
      })
  )
  .group("/vendor-admin", (app) =>
    app
      .get("/users", async ({ session }) => {
        const authSession = requireAuth(session);
        if (authSession.user.role !== "vendor_admin") {
          throw new Error("Forbidden");
        }

        const vendorIds = await getUserVendorIds(authSession);

        if (vendorIds.length === 0) {
          return [];
        }

        const vendorUsers = await db.query.users.findMany({
          where: or(
            inArray(users.vendorId, vendorIds),
            // Also get users from userVendors junction table
            inArray(
              users.id,
              (await db.query.userVendors.findMany({
                where: inArray(userVendors.vendorId, vendorIds),
                columns: { userId: true },
              })).map(uv => uv.userId)
            )
          ),
          columns: {
            id: true,
            email: true,
            name: true,
            role: true,
            vendorId: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        return vendorUsers;
      })
      .post("/users", async ({ session, body }) => {
        const authSession = requireAuth(session);
        if (authSession.user.role !== "vendor_admin") {
          throw new Error("Forbidden");
        }

        const vendorIds = await getUserVendorIds(authSession);
        if (vendorIds.length === 0) {
          throw new Error("No vendor access");
        }

        const hashedPassword = await bcrypt.hash(body.password, 10);
        const [user] = await db.insert(users).values({
          email: body.email,
          password: hashedPassword,
          name: body.name || null,
          role: body.role || "user",
          vendorId: vendorIds[0], // Use first vendor as primary
        }).returning();

        // Add to userVendors for all accessible vendors
        for (const vendorId of vendorIds) {
          await db.insert(userVendors).values({
            userId: user.id,
            vendorId,
          });
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        };
      }, {
        body: t.Object({
          name: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
          email: t.String({ format: "email" }),
          password: t.String({ minLength: 8 }),
          role: t.Optional(t.Union([t.Literal("vendor_admin"), t.Literal("user")])),
        }),
      })
      .put("/users", async ({ session, body }) => {
        const authSession = requireAuth(session);
        if (authSession.user.role !== "vendor_admin") {
          throw new Error("Forbidden");
        }

        const vendorIds = await getUserVendorIds(authSession);
        if (vendorIds.length === 0) {
          throw new Error("No vendor access");
        }

        const user = await db.query.users.findFirst({
          where: eq(users.id, body.userId),
        });

        if (!user) {
          throw new Error("User not found");
        }

        // Verify user belongs to one of the accessible vendors
        const userVendorAssociations = await db.query.userVendors.findMany({
          where: eq(userVendors.userId, body.userId),
        });
        const userVendorIds = userVendorAssociations.map(uv => uv.vendorId);
        const hasAccess = user.vendorId && vendorIds.includes(user.vendorId) ||
          userVendorIds.some(vid => vendorIds.includes(vid));

        if (!hasAccess) {
          throw new Error("User not found or access denied");
        }

        const updateData: any = {};
        if (body.name !== undefined) updateData.name = body.name;
        if (body.role !== undefined) updateData.role = body.role;
        if (body.password !== undefined) {
          updateData.password = await bcrypt.hash(body.password, 10);
        }

        const [updated] = await db
          .update(users)
          .set(updateData)
          .where(eq(users.id, body.userId))
          .returning();

        return {
          id: updated.id,
          email: updated.email,
          name: updated.name,
          role: updated.role,
        };
      }, {
        body: t.Object({
          userId: t.Number(),
          name: t.Optional(t.Nullable(t.String({ minLength: 1, maxLength: 120 }))),
          role: t.Optional(t.Union([t.Literal("vendor_admin"), t.Literal("user")])),
          password: t.Optional(t.String({ minLength: 8 })),
        }),
      })
      .delete("/users", async ({ session, query }) => {
        const authSession = requireAuth(session);
        if (authSession.user.role !== "vendor_admin") {
          throw new Error("Forbidden");
        }

        const vendorIds = await getUserVendorIds(authSession);
        if (vendorIds.length === 0) {
          throw new Error("No vendor access");
        }

        const userId = query.userId ? parseInt(query.userId) : null;
        if (!userId) {
          throw new Error("userId is required");
        }

        // Prevent vendor admin from deleting themselves
        if (parseInt(authSession.user.id!) === userId) {
          throw new Error("Cannot delete your own account");
        }

        // Verify user exists and belongs to one of the accessible vendors
        const user = await db.query.users.findFirst({
          where: eq(users.id, userId),
          with: {
            userVendors: true,
          },
        });

        if (!user) {
          throw new Error("User not found");
        }

        // Prevent deletion of super_admin
        if (user.role === "super_admin") {
          throw new Error("Cannot delete super admin users");
        }

        // Check if user belongs to any of vendor admin's vendors
        const hasAccess =
          (user.vendorId && vendorIds.includes(user.vendorId)) ||
          (user.userVendors &&
            user.userVendors.some((uv) => vendorIds.includes(uv.vendorId)));

        if (!hasAccess) {
          throw new Error("You can only manage users for your vendor");
        }

        // Remove from all vendor admin's vendors
        await db
          .delete(userVendors)
          .where(
            and(
              eq(userVendors.userId, userId),
              inArray(userVendors.vendorId, vendorIds)
            )
          );

        // Check if user has any remaining vendor associations
        const remainingVendors = await db.query.userVendors.findMany({
          where: eq(userVendors.userId, userId),
        });

        // If user's primary vendor was one of the removed vendors, update it
        if (user.vendorId && vendorIds.includes(user.vendorId)) {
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

        return { success: true };
      }, {
        query: t.Optional(t.Object({
          userId: t.Optional(t.String()),
        })),
      })
  );
