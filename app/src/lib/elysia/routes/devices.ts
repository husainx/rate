import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { devices, locations, vendors, deviceProfiles } from "@/lib/db/schema";
import { eq, and, inArray, count, gt, sql } from "drizzle-orm";
import { generatePairingPin } from "@/lib/utils";
import { randomUUID } from "crypto";
import QRCode from "qrcode";
import { getSelectedVendorId } from "@/lib/api/vendor-access";
import { requireAuth, errorResponse, successResponse } from "../app";
import { auth } from "@/lib/auth";
import { DEFAULT_RATING_QUESTIONS } from "@/lib/constants/rating-questions";
import { RatingQuestion } from "@/types/ratings";

const normalizeQuestions = (
  questions?: RatingQuestion[] | null
): RatingQuestion[] => {
  const trimmedQuestions =
    questions
      ?.map((question) => ({
        ...question,
        prompt: question.prompt?.trim() || question.questionText || "",
        description:
          question.description === undefined ? null : question.description,
        questionType: question.questionType || "rating",
        required: question.required ?? true,
        options: question.options ?? null,
      }))
      .filter((question) => question.prompt.length > 0 || !!question.questionText) || [];

  const base = trimmedQuestions.length > 0
    ? trimmedQuestions
    : DEFAULT_RATING_QUESTIONS;

  return base
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((question, index) => ({
      id: question.id || randomUUID(),
      questionText:
        question.questionText ||
        question.prompt ||
        "How was your experience today?",
      questionType: question.questionType || "rating",
      required: question.required ?? true,
      options: question.options ?? null,
      description:
        question.description === undefined ? null : question.description,
      order: index,
    }));
};

export const devicesRoutes = new Elysia({ prefix: "/devices" })
  .derive(async ({ request }) => {
    // Get session for authenticated routes
    const session = await auth();
    return { session };
  })
  // GET /api/devices - List all devices
  .get("/", async ({ session }) => {
    const authSession = requireAuth(session);
    const isSuperAdmin = authSession.user.role === "super_admin";

    if (isSuperAdmin && !authSession.user.selectedVendorId) {
      const allDevices = await db.query.devices.findMany({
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
          deviceProfile: {
            columns: {
              id: true,
              name: true,
            },
          },
        },
      });
      return allDevices;
    }

    const { vendorId, error } = await getSelectedVendorId(authSession);
    if (error) {
      throw new Error(error);
    }
    if (!vendorId) {
      return [];
    }

    const vendorLocations = await db.query.locations.findMany({
      where: eq(locations.vendorId, vendorId),
    });
    const locationIds = vendorLocations.map(loc => loc.id);

    if (locationIds.length === 0) {
      return [];
    }

    const allDevices = await db.query.devices.findMany({
      where: inArray(devices.locationId, locationIds),
      with: {
        location: true,
        deviceProfile: {
          columns: {
            id: true,
            name: true,
          },
        },
      },
    });

    return allDevices;
  })
  // POST /api/devices - Create new device
  .post("/", async ({ session, body }) => {
    const authSession = requireAuth(session);
    const isSuperAdmin = authSession.user.role === "super_admin";

    const createDeviceSchema = {
      locationId: t.Number(),
      label: t.String({ minLength: 1, maxLength: 80 }),
      deviceProfileId: t.Optional(t.Number()),
    };

    const location = await db.query.locations.findFirst({
      where: eq(locations.id, body.locationId),
    });
    if (!location) {
      throw new Error("Location not found");
    }

    let selectedVendorId: number | null = null;

    if (isSuperAdmin) {
      // For super admin, use the location's vendorId
      selectedVendorId = location.vendorId;
    } else {
      const vendorResult = await getSelectedVendorId(authSession);
      if (vendorResult.error) {
        throw new Error(vendorResult.error);
      }
      selectedVendorId = vendorResult.vendorId;

      if (location.vendorId !== selectedVendorId) {
        throw new Error("Location does not belong to the selected vendor");
      }
    }

    if (location.parentId === null) {
      throw new Error("Devices cannot be assigned to primary level locations. Please select a sub-location.");
    }

    const vendorId = selectedVendorId;
    if (!vendorId) {
      throw new Error("Invalid vendor");
    }

    if (body.deviceProfileId) {
      const profile = await db.query.deviceProfiles.findFirst({
        where: eq(deviceProfiles.id, body.deviceProfileId),
      });
      if (!profile) {
        throw new Error("Device profile not found");
      }
      if (profile.vendorId !== vendorId) {
        throw new Error("Device profile does not belong to the selected vendor");
      }
    }

    const vendor = await db.query.vendors.findFirst({
      where: eq(vendors.id, vendorId),
    });
    if (vendor?.maxDevices !== null && vendor?.maxDevices !== undefined) {
      const vendorLocations = await db.query.locations.findMany({
        where: eq(locations.vendorId, vendorId),
      });
      const locationIds = vendorLocations.map(loc => loc.id);

      if (locationIds.length > 0) {
        const [deviceCountResult] = await db
          .select({ count: count() })
          .from(devices)
          .where(inArray(devices.locationId, locationIds));
        const currentDeviceCount = deviceCountResult?.count || 0;
        if (currentDeviceCount >= vendor.maxDevices) {
          throw new Error(`Maximum device limit reached (${vendor.maxDevices}). Cannot create more devices.`);
        }
      }
    }

    const pairingCode = Math.random().toString(36).substring(2, 12).toUpperCase();
    const pairingPin = generatePairingPin();
    const pairingToken = randomUUID();
    const pairingTokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const [device] = await db
      .insert(devices)
      .values({
        vendorId: vendorId,
        locationId: body.locationId,
        label: body.label,
        deviceProfileId: body.deviceProfileId || null,
        pairingCode,
        pairingPin,
        pairingToken,
        pairingTokenExpiresAt,
      })
      .returning();

    return {
      device,
      provisioning: {
        pairingCode,
        pairingPin,
        pairingToken,
        expiresAt: pairingTokenExpiresAt,
      },
    };
  }, {
    body: t.Object({
      locationId: t.Number(),
      label: t.String({ minLength: 1, maxLength: 80 }),
      deviceProfileId: t.Optional(t.Number()),
    }),
  })
  // PUT /api/devices - Update device
  .put("/", async ({ session, body }) => {
    const authSession = requireAuth(session);

    const { id, ...updates } = body;

    const device = await db.query.devices.findFirst({
      where: eq(devices.id, id),
      with: {
        location: true,
      },
    });
    if (!device || !device.location) {
      throw new Error("Device not found");
    }

    const { vendorId: selectedVendorId, error: vendorError } = await getSelectedVendorId(authSession);
    if (vendorError) {
      throw new Error(vendorError);
    }

    if ((device.location as any).vendorId !== selectedVendorId) {
      throw new Error("Device does not belong to the selected vendor");
    }

    if (updates.locationId !== undefined) {
      const newLocation = await db.query.locations.findFirst({
        where: eq(locations.id, updates.locationId),
      });
      if (!newLocation || newLocation.vendorId !== selectedVendorId) {
        throw new Error("Location does not belong to the selected vendor");
      }
      if (newLocation.parentId === null) {
        throw new Error("Devices cannot be assigned to primary level locations. Please select a sub-location.");
      }
    }

    if (updates.deviceProfileId !== undefined) {
      if (updates.deviceProfileId !== null) {
        const profile = await db.query.deviceProfiles.findFirst({
          where: eq(deviceProfiles.id, updates.deviceProfileId),
        });
        if (!profile) {
          throw new Error("Device profile not found");
        }
        if (profile.vendorId !== selectedVendorId) {
          throw new Error("Device profile does not belong to the selected vendor");
        }
      }
    }

    const updateData: any = { ...updates };
    if (updates.deviceProfileId !== undefined) {
      updateData.deviceProfileId = updates.deviceProfileId;
    }

    const [updated] = await db
      .update(devices)
      .set(updateData)
      .where(eq(devices.id, id))
      .returning();

    return updated;
  }, {
    body: t.Object({
      id: t.Number(),
      label: t.Optional(t.String({ minLength: 1, maxLength: 80 })),
      locationId: t.Optional(t.Number()),
      active: t.Optional(t.Boolean()),
      deviceProfileId: t.Optional(t.Nullable(t.Number())),
    }),
  })
  // POST /api/devices/pair - Exchange QR token + PIN for device token
  .post("/pair", async ({ body }) => {
    const device = await db.query.devices.findFirst({
      where: and(
        eq(devices.pairingToken, body.pairingToken),
        eq(devices.pairingPin, body.pairingPin),
        gt(devices.pairingTokenExpiresAt, new Date())
      ),
    });

    if (!device) {
      throw new Error("Invalid or expired pairing token/PIN");
    }

    await db
      .update(devices)
      .set({
        pairingToken: null,
        pairingTokenExpiresAt: null,
        pairingPin: null,
      })
      .where(eq(devices.id, device.id));

    return {
      deviceToken: device.token,
      deviceId: device.id,
      locationId: device.locationId,
      vendorId: device.vendorId,
    };
  }, {
    body: t.Object({
      pairingToken: t.String({ format: "uuid" }),
      pairingPin: t.String({ length: 6 }),
    }),
  })
  // POST /api/devices/heartbeat - Update device last seen timestamp
  .post("/heartbeat", async ({ body }) => {
    const now = new Date();

    if ("deviceTokens" in body && Array.isArray(body.deviceTokens)) {
      const matchingDevices = await db.query.devices.findMany({
        where: inArray(devices.token, body.deviceTokens),
      });

      if (matchingDevices.length === 0) {
        throw new Error("No matching devices found");
      }

      const deviceIds = matchingDevices.map(d => d.id);
      await db
        .update(devices)
        .set({ lastSeenAt: now })
        .where(inArray(devices.id, deviceIds));

      return {
        ok: true,
        updated: matchingDevices.length,
        total: body.deviceTokens.length,
      };
    }

    if ("deviceToken" in body) {
      const device = await db.query.devices.findFirst({
        where: eq(devices.token, body.deviceToken),
      });

      if (!device) {
        throw new Error("Unknown device");
      }

      await db
        .update(devices)
        .set({ lastSeenAt: now })
        .where(eq(devices.id, device.id));

      return { ok: true };
    }

    throw new Error("Invalid request body");
  }, {
    body: t.Union([
      t.Object({
        deviceToken: t.String({ format: "uuid" }),
      }),
      t.Object({
        deviceTokens: t.Array(t.String({ format: "uuid" }), { minItems: 1, maxItems: 100 }),
      }),
    ]),
  })
  // GET /api/devices/ping - Check if device is being pinged
  .get("/ping", async ({ query }) => {
    const deviceToken = query.deviceToken;
    if (!deviceToken) {
      throw new Error("Device token required");
    }

    const device = await db.query.devices.findFirst({
      where: eq(devices.token, deviceToken),
    });

    if (!device) {
      throw new Error("Unknown device");
    }

    const now = new Date();
    const isPinged = device.pingRequestedAt !== null &&
      (now.getTime() - new Date(device.pingRequestedAt).getTime()) < 30000;

    if (isPinged) {
      await db
        .update(devices)
        .set({ pingRequestedAt: null })
        .where(eq(devices.id, device.id));
    }

    return { pinged: isPinged };
  }, {
    query: t.Object({
      deviceToken: t.String({ format: "uuid" }),
    }),
  })
  // POST /api/devices/ping - Request ping for all devices
  .post("/ping", async ({ session, query }) => {
    const authSession = requireAuth(session);
    const isSuperAdmin = authSession.user.role === "super_admin";
    const queryVendorId = query.vendorId;

    let deviceTokens: string[] = [];

    if (isSuperAdmin && queryVendorId) {
      const vendorId = parseInt(queryVendorId);
      const vendorLocations = await db.query.locations.findMany({
        where: eq(locations.vendorId, vendorId),
      });
      const locationIds = vendorLocations.map(loc => loc.id);

      if (locationIds.length > 0) {
        const vendorDevices = await db.query.devices.findMany({
          where: inArray(devices.locationId, locationIds),
          columns: { token: true },
        });
        deviceTokens = vendorDevices.map(d => d.token);
      }
    } else if (isSuperAdmin && !authSession.user.selectedVendorId) {
      const allDevices = await db.query.devices.findMany({
        columns: { token: true },
      });
      deviceTokens = allDevices.map(d => d.token);
    } else {
      const { vendorId, error } = await getSelectedVendorId(authSession);
      if (error) {
        throw new Error(error);
      }
      if (!vendorId) {
        throw new Error("No vendor selected");
      }

      const vendorLocations = await db.query.locations.findMany({
        where: eq(locations.vendorId, vendorId),
      });
      const locationIds = vendorLocations.map(loc => loc.id);

      if (locationIds.length > 0) {
        const vendorDevices = await db.query.devices.findMany({
          where: inArray(devices.locationId, locationIds),
          columns: { token: true },
        });
        deviceTokens = vendorDevices.map(d => d.token);
      }
    }

    if (deviceTokens.length === 0) {
      return { pinged: 0, message: "No devices to ping" };
    }

    const now = new Date();
    const devicesToPing = await db.query.devices.findMany({
      where: inArray(devices.token, deviceTokens),
      columns: { id: true },
    });
    const deviceIds = devicesToPing.map(d => d.id);

    if (deviceIds.length > 0) {
      await db
        .update(devices)
        .set({ pingRequestedAt: now })
        .where(inArray(devices.id, deviceIds));
    }

    return {
      pinged: deviceIds.length,
      message: `Ping requested for ${deviceIds.length} device(s). Devices will respond within 10 seconds.`,
    };
  }, {
    query: t.Optional(t.Object({
      vendorId: t.Optional(t.String()),
    })),
  })
  // GET /api/devices/profile - Get device profile
  .get("/profile", async ({ query }) => {
    const deviceToken = query.deviceToken;
    if (!deviceToken) {
      throw new Error("Device token is required");
    }

    // Check if emoji_collections table exists (simplified - you may want to cache this)
    let emojiCollectionsExists = true;
    try {
      await db.execute(sql`SELECT 1 FROM "emoji_collections" LIMIT 1`);
    } catch {
      emojiCollectionsExists = false;
    }

    const device = await db.query.devices.findFirst({
      where: eq(devices.token, deviceToken),
      with: {
        vendor: {
          with: {
            ...(emojiCollectionsExists ? {
              emojiPack: {
                with: {
                  items: {
                    orderBy: (items: any, { asc }: any) => [asc(items.order)],
                    columns: {
                      id: true,
                      name: true,
                      fileUrl: true,
                      fileType: true,
                      order: true,
                    },
                  },
                },
              },
            } : {}),
          },
        },
      },
    });

    if (!device) {
      throw new Error("Device not found");
    }

    const vendorLogoUrl = (device.vendor as { logoUrl?: string | null } | null)?.logoUrl || null;
    const vendor = device.vendor as any;
    const emojiPack = vendor?.emojiPack;
    const emojiPackItems = emojiPack?.items || [];

    const emojiMap: Record<number, { fileUrl: string; fileType: "lottie" | "png" } | null> = {
      1: null, 2: null, 3: null, 4: null, 5: null,
    };

    for (let rating = 1; rating <= 5; rating++) {
      const targetOrder = 5 - rating;
      let item = emojiPackItems.find((item: any) => item.order === targetOrder);
      const reversedIndex = emojiPackItems.length - rating;
      if (!item && reversedIndex >= 0 && emojiPackItems[reversedIndex]) {
        item = emojiPackItems[reversedIndex];
      }
      if (item) {
        emojiMap[rating as keyof typeof emojiMap] = {
          fileUrl: item.fileUrl,
          fileType: item.fileType,
        };
      }
    }

    if (device.deviceProfileId) {
      const profile = await db.query.deviceProfiles.findFirst({
        where: eq(deviceProfiles.id, device.deviceProfileId),
      });

      if (profile) {
        return {
          vendorLogoUrl,
          emojiPack: emojiPackItems.length > 0 ? emojiMap : null,
          vendorId: device.vendorId,
          deviceProfileId: device.deviceProfileId,
          questions: normalizeQuestions(null),
        };
      }
    }

    return {
      vendorLogoUrl,
      emojiPack: emojiPackItems.length > 0 ? emojiMap : null,
      vendorId: device.vendorId,
      deviceProfileId: device.deviceProfileId,
      questions: normalizeQuestions(null),
    };
  }, {
    query: t.Object({
      deviceToken: t.String({ format: "uuid" }),
    }),
  })
  // GET /api/devices/exit-check - Check if device should exit
  .get("/exit-check", async ({ query }) => {
    const deviceToken = query.deviceToken;
    if (!deviceToken) {
      throw new Error("Device token required");
    }

    const device = await db.query.devices.findFirst({
      where: eq(devices.token, deviceToken),
    });

    if (!device) {
      throw new Error("Unknown device");
    }

    const now = new Date();
    const shouldExit = device.exitRequestedAt !== null &&
      (now.getTime() - new Date(device.exitRequestedAt).getTime()) < 60000;

    if (shouldExit) {
      await db
        .update(devices)
        .set({ exitRequestedAt: null })
        .where(eq(devices.id, device.id));
    }

    return { shouldExit };
  }, {
    query: t.Object({
      deviceToken: t.String({ format: "uuid" }),
    }),
  })
  // POST /api/devices/generate-qr - Generate new QR code
  .post("/generate-qr", async ({ session, body }) => {
    const authSession = requireAuth(session);
    const isSuperAdmin = authSession.user.role === "super_admin";
    let vendorId: number | null = null;

    if (!isSuperAdmin) {
      vendorId = authSession.user.vendorId ? parseInt(authSession.user.vendorId) : null;
      if (!vendorId) {
        throw new Error("User must be associated with a vendor");
      }
    }

    const device = await db.query.devices.findFirst({
      where: eq(devices.id, body.deviceId),
      with: {
        location: true,
      },
    });

    if (!device || !device.location) {
      throw new Error("Device not found");
    }

    if (!isSuperAdmin && (device.location as any).vendorId !== vendorId) {
      throw new Error("Device not found or access denied");
    }

    const pairingPin = generatePairingPin();
    const pairingToken = randomUUID();
    const pairingTokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await db
      .update(devices)
      .set({
        pairingPin,
        pairingToken,
        pairingTokenExpiresAt,
      })
      .where(eq(devices.id, device.id));

    const qrData = JSON.stringify({
      token: pairingToken,
      locationId: device.locationId,
    });

    const qrCodeDataUrl = await QRCode.toDataURL(qrData);

    const response: any = {
      qrCode: qrCodeDataUrl,
      pairingPin,
      expiresAt: pairingTokenExpiresAt,
    };

    if (isSuperAdmin) {
      response.pairingToken = pairingToken;
    }

    return response;
  }, {
    body: t.Object({
      deviceId: t.Number(),
    }),
  })
  // POST /api/devices/reset-token - Reset device token
  .post("/reset-token", async ({ session, body }) => {
    const authSession = requireAuth(session);
    const isSuperAdmin = authSession.user.role === "super_admin";
    let vendorId: number | null = null;

    if (!isSuperAdmin) {
      vendorId = authSession.user.vendorId ? parseInt(authSession.user.vendorId) : null;
      if (!vendorId) {
        throw new Error("User must be associated with a vendor");
      }
    }

    const device = await db.query.devices.findFirst({
      where: eq(devices.id, body.deviceId),
      with: {
        location: true,
      },
    });

    if (!device || !device.location) {
      throw new Error("Device not found");
    }

    if (!isSuperAdmin && (device.location as any).vendorId !== vendorId) {
      throw new Error("Device not found or access denied");
    }

    const newToken = randomUUID();
    const now = new Date();

    await db
      .update(devices)
      .set({
        token: newToken,
        exitRequestedAt: now,
      })
      .where(eq(devices.id, device.id));

    return {
      success: true,
      message: "Device token reset. Device will exit kiosk mode immediately.",
    };
  }, {
    body: t.Object({
      deviceId: t.Number(),
    }),
  })
  // GET /api/devices/status - Check device heartbeat status
  .get("/status", async ({ session, query }) => {
    const authSession = requireAuth(session);
    const isSuperAdmin = authSession.user.role === "super_admin";
    const queryVendorId = query.vendorId;

    let deviceStatuses: Array<{ id: number; lastSeenAt: Date | null; pingRequestedAt: Date | null }> = [];

    if (isSuperAdmin && queryVendorId) {
      const vendorId = parseInt(queryVendorId);
      const vendorLocations = await db.query.locations.findMany({
        where: eq(locations.vendorId, vendorId),
      });
      const locationIds = vendorLocations.map(loc => loc.id);

      if (locationIds.length > 0) {
        deviceStatuses = await db.query.devices.findMany({
          where: inArray(devices.locationId, locationIds),
          columns: {
            id: true,
            lastSeenAt: true,
            pingRequestedAt: true,
          },
        });
      }
    } else if (isSuperAdmin && !authSession.user.selectedVendorId) {
      deviceStatuses = await db.query.devices.findMany({
        columns: {
          id: true,
          lastSeenAt: true,
          pingRequestedAt: true,
        },
      });
    } else {
      const { vendorId, error } = await getSelectedVendorId(authSession);
      if (error) {
        throw new Error(error);
      }
      if (!vendorId) {
        return [];
      }

      const vendorLocations = await db.query.locations.findMany({
        where: eq(locations.vendorId, vendorId),
      });
      const locationIds = vendorLocations.map(loc => loc.id);

      if (locationIds.length > 0) {
        deviceStatuses = await db.query.devices.findMany({
          where: inArray(devices.locationId, locationIds),
          columns: {
            id: true,
            lastSeenAt: true,
            pingRequestedAt: true,
          },
        });
      }
    }

    const now = new Date();
    const activeCheckThreshold = 12 * 60 * 1000;

    const checkedStatuses = deviceStatuses.map(device => {
      if (!device.lastSeenAt) {
        return { id: device.id, lastSeenAt: null, isActive: false };
      }

      const lastSeen = new Date(device.lastSeenAt);
      const timeSinceLastSeen = now.getTime() - lastSeen.getTime();
      let isActive = timeSinceLastSeen <= activeCheckThreshold;

      if (device.pingRequestedAt) {
        const pingRequested = new Date(device.pingRequestedAt);
        const pingAge = now.getTime() - pingRequested.getTime();

        if (pingAge < 30000 && lastSeen.getTime() < pingRequested.getTime()) {
          isActive = false;
        }
      }

      return {
        id: device.id,
        lastSeenAt: device.lastSeenAt,
        isActive,
      };
    });

    return checkedStatuses;
  }, {
    query: t.Optional(t.Object({
      vendorId: t.Optional(t.String()),
    })),
  });
