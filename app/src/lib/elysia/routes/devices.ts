import { Elysia, t } from "elysia";
import { db } from "@/lib/db";
import { devices, locations, vendors, deviceProfiles, ratingQuestions } from "@/lib/db/schema";
import { eq, and, inArray, count, gt, sql, asc } from "drizzle-orm";
import { generatePairingPin } from "@/lib/utils";
import { randomUUID, createHash } from "crypto";
import QRCode from "qrcode";
import { readFile } from "fs/promises";
import { join } from "path";
import { getSelectedVendorId } from "@/lib/api/vendor-access";
import { requireAuth, errorResponse, successResponse } from "../app";
import { auth } from "@/lib/auth";
import { DEFAULT_RATING_QUESTIONS } from "@/lib/constants/rating-questions";
import { RatingQuestion } from "@/types/ratings";
import { networkInterfaces } from "os";
import { console } from "inspector";

function getLocalIp() {
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]!) {
      // Skip over non-IPv4 and internal (i.e. 127.0.0.1) addresses
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return 'localhost';
}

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

const DEVICE_TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const DEVICE_REFRESH_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

const tokenExpiry = () => new Date(Date.now() + DEVICE_TOKEN_TTL_MS);
const refreshExpiry = () => new Date(Date.now() + DEVICE_REFRESH_TTL_MS);

const deviceAuthReturnFields = {
  id: devices.id,
  token: devices.token,
  tokenExpiresAt: devices.tokenExpiresAt,
  refreshToken: devices.refreshToken,
  refreshTokenExpiresAt: devices.refreshTokenExpiresAt,
  locationId: devices.locationId,
  vendorId: devices.vendorId,
  deviceProfileId: devices.deviceProfileId,
};

async function ensureDeviceAuthFields(device: typeof devices.$inferSelect) {
  const updates: Record<string, any> = {};

  if (!device.tokenExpiresAt) {
    updates.tokenExpiresAt = tokenExpiry();
  }
  if (!device.refreshToken) {
    updates.refreshToken = randomUUID();
  }
  if (!device.refreshTokenExpiresAt) {
    updates.refreshTokenExpiresAt = refreshExpiry();
  }

  if (Object.keys(updates).length === 0) {
    return device;
  }

  const [updated] = await db
    .update(devices)
    .set(updates)
    .where(eq(devices.id, device.id))
    .returning();

  return updated ?? device;
}

async function issueDeviceTokens(device: typeof devices.$inferSelect) {
  const [updated] = await db
    .update(devices)
    .set({
      token: randomUUID(),
      tokenExpiresAt: tokenExpiry(),
      refreshToken: randomUUID(),
      refreshTokenExpiresAt: refreshExpiry(),
    })
    .where(eq(devices.id, device.id))
    .returning(deviceAuthReturnFields);

  return updated;
}

async function findValidDevice(deviceToken: string) {
  const device = await db.query.devices.findFirst({
    where: eq(devices.token, deviceToken),
  });

  if (!device) {
    return null;
  }

  const hydrated = await ensureDeviceAuthFields(device);
  if (hydrated.tokenExpiresAt && hydrated.tokenExpiresAt.getTime() <= Date.now()) {
    return null;
  }

  return hydrated;
}

const buildAuthPayload = (device: any) => ({
  deviceToken: device.token,
  refreshToken: device.refreshToken,
  tokenExpiresAt: device.tokenExpiresAt,
  refreshTokenExpiresAt: device.refreshTokenExpiresAt,
});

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

    const deviceWithNewTokens = await issueDeviceTokens(device);

    // Fetch questions if device has a deviceProfileId
    let questions: any[] = [];
    if (deviceWithNewTokens.deviceProfileId) {
      questions = await db.query.ratingQuestions.findMany({
        where: eq(ratingQuestions.deviceProfileId, deviceWithNewTokens.deviceProfileId),
        with: {
          emojiCollection: {
            columns: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: [asc(ratingQuestions.order)],
      });
    }

    return {
      ...buildAuthPayload(deviceWithNewTokens),
      deviceId: deviceWithNewTokens.id,
      locationId: deviceWithNewTokens.locationId,
      vendorId: deviceWithNewTokens.vendorId,
      deviceProfileId: deviceWithNewTokens.deviceProfileId,
      questions: questions.length > 0 ? questions : normalizeQuestions(null),
    };
  }, {
    body: t.Object({
      pairingToken: t.String({ format: "uuid" }),
      pairingPin: t.String({ length: 6 }),
    }),
  })
  // POST /api/devices/refresh-token - Refresh an expired/expiring device token
  .post("/refresh-token", async ({ body }) => {
    const device = await db.query.devices.findFirst({
      where: eq(devices.token, body.deviceToken),
    });

    if (!device) {
      return errorResponse("Invalid device token", 401);
    }

    const hadRefreshToken = !!device.refreshToken;
    const hydrated = await ensureDeviceAuthFields(device);
    const now = Date.now();

    if (hadRefreshToken) {
      if (!body.refreshToken || hydrated.refreshToken !== body.refreshToken) {
        return errorResponse("Invalid refresh token", 401);
      }
      if (
        hydrated.refreshTokenExpiresAt &&
        hydrated.refreshTokenExpiresAt.getTime() <= now
      ) {
        return errorResponse("Refresh token expired", 401);
      }
    }

    const updated = await issueDeviceTokens(hydrated);

    return {
      ...buildAuthPayload(updated),
      locationId: updated.locationId,
      vendorId: updated.vendorId,
      deviceProfileId: updated.deviceProfileId,
    };
  }, {
    body: t.Object({
      deviceToken: t.String({ format: "uuid" }),
      refreshToken: t.Optional(t.String({ format: "uuid" })),
    }),
  })
  // POST /api/devices/heartbeat - Update device last seen timestamp
  .post("/heartbeat", async ({ body }) => {
    const now = new Date();

    if ("deviceTokens" in body && Array.isArray(body.deviceTokens)) {
      const matchingDevices = await db.query.devices.findMany({
        where: inArray(devices.token, body.deviceTokens),
      });

      const validDevices = matchingDevices.filter((device) => {
        if (!device.tokenExpiresAt) return true;
        return device.tokenExpiresAt.getTime() > now.getTime();
      });

      if (validDevices.length === 0) {
        return errorResponse("No matching devices found", 401);
      }

      const deviceIds = validDevices.map(d => d.id);
      await db
        .update(devices)
        .set({ lastSeenAt: now })
        .where(inArray(devices.id, deviceIds));

      return {
        ok: true,
        updated: validDevices.length,
        total: body.deviceTokens.length,
        expired: matchingDevices.length - validDevices.length,
      };
    }

    if ("deviceToken" in body) {
      const device = await findValidDevice(body.deviceToken);

      if (!device) {
        return errorResponse("Invalid or expired device token", 401);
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

    const device = await findValidDevice(deviceToken);

    if (!device) {
      return errorResponse("Invalid or expired device token", 401);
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

    const baseDevice = await findValidDevice(deviceToken);
    if (!baseDevice) {
      return errorResponse("Invalid or expired device token", 401);
    }

    const device = await db.query.devices.findFirst({
      where: eq(devices.id, baseDevice.id),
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

      console.log(getLocalIp());

      if (profile) {
        // Get API base URL
        // Get API base URL
        const apiBaseUrl = process.env.VERCEL_URL
          ? `https://${process.env.VERCEL_URL}`
          : `http://${getLocalIp()}:3000`;

        const processUrl = (url: string | null | undefined) => {
          if (!url) return null;
          if (url.startsWith("http")) return url;
          return `${apiBaseUrl}${url.startsWith("/") ? "" : "/"}${url}`;
        };

        const processedVendorLogoUrl = processUrl(vendorLogoUrl);

        const processedEmojiMap: Record<number, { fileUrl: string; fileType: "lottie" | "png" } | null> = {
          1: null, 2: null, 3: null, 4: null, 5: null,
        };

        Object.keys(emojiMap).forEach((key) => {
          const k = parseInt(key);
          const item = emojiMap[k as keyof typeof emojiMap];
          if (item) {
            processedEmojiMap[k] = {
              ...item,
              fileUrl: processUrl(item.fileUrl) || item.fileUrl,
            };
          }
        });

        return {
          ...buildAuthPayload(baseDevice),
          vendorLogoUrl: processedVendorLogoUrl,
          emojiPack: emojiPackItems.length > 0 ? processedEmojiMap : null,
          vendorId: device.vendorId,
          deviceProfileId: device.deviceProfileId,
          primaryColor: profile.primaryColor || null,
          questions: normalizeQuestions(null),
        };
      }
    }

    // Get API base URL
    const apiBaseUrl = process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : `http://${getLocalIp()}:3000`;

    const processUrl = (url: string | null | undefined) => {
      if (!url) return null;
      if (url.startsWith("http")) return url;
      return `${apiBaseUrl}${url.startsWith("/") ? "" : "/"}${url}`;
    };

    const processedVendorLogoUrl = processUrl(vendorLogoUrl);

    const processedEmojiMap: Record<number, { fileUrl: string; fileType: "lottie" | "png" } | null> = {
      1: null, 2: null, 3: null, 4: null, 5: null,
    };

    Object.keys(emojiMap).forEach((key) => {
      const k = parseInt(key);
      const item = emojiMap[k as keyof typeof emojiMap];
      if (item) {
        processedEmojiMap[k] = {
          ...item,
          fileUrl: processUrl(item.fileUrl) || item.fileUrl,
        };
      }
    });

    return {
      ...buildAuthPayload(baseDevice),
      vendorLogoUrl: processedVendorLogoUrl,
      emojiPack: emojiPackItems.length > 0 ? processedEmojiMap : null,
      vendorId: device.vendorId,
      deviceProfileId: device.deviceProfileId,
      primaryColor: null,
      questions: normalizeQuestions(null),
    };
  }, {
    query: t.Object({
      deviceToken: t.String({ format: "uuid" }),
    }),
  })
  // GET /api/devices/questions - Get questions assigned to device when provisioned
  .get("/questions", async ({ query }) => {
    const deviceToken = query.deviceToken;
    if (!deviceToken) {
      throw new Error("Device token is required");
    }

    const device = await findValidDevice(deviceToken);

    if (!device) {
      return errorResponse("Invalid or expired device token", 401);
    }

    // If device has a deviceProfileId, get questions from that profile
    if (device.deviceProfileId) {
      const questions = await db.query.ratingQuestions.findMany({
        where: eq(ratingQuestions.deviceProfileId, device.deviceProfileId),
        with: {
          emojiCollection: {
            columns: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: [asc(ratingQuestions.order)],
      });

      return questions;
    }

    // If no device profile, return empty array
    return [];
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

    const device = await findValidDevice(deviceToken);

    if (!device) {
      return errorResponse("Invalid or expired device token", 401);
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
  // POST /api/devices/generate-qr - Generate new QR code (web devices)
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
  // POST /api/devices/generate-android-qr - Generate Android kiosk QR code with device owner provisioning
  .post("/generate-android-qr", async ({ session, body }) => {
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

    // Get API base URL for deep link
    const apiBaseUrl = process.env.NEXTAUTH_URL || process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL || new URL(process.env.NEXTAUTH_URL || "").hostname}`
      : "http://localhost:3000";

    // Create Android deep link with provisioning data
    // Format: rateapp://provision?token=...&pin=...&deviceId=...
    const deepLink = `rateapp://provision?token=${pairingToken}&pin=${pairingPin}&deviceId=${device.id}&locationId=${device.locationId}`;

    // Create Android Enterprise QR format for setup wizard
    // This uses the standard Android Enterprise QR code format (JSON with quoted keys)
    // For automatic app installation, we need:
    // 1. APK download URL (must be publicly accessible HTTPS)
    // 2. APK SHA-256 checksum for verification

    // Get APK download URL from environment or use default
    const apkDownloadUrl = process.env.ANDROID_APK_DOWNLOAD_URL ||
      `${apiBaseUrl}/api/android/apk/download`;

    // Calculate APK checksum if APK path is provided
    let apkChecksum: string | undefined;
    const apkPath = process.env.ANDROID_APK_PATH;
    if (apkPath) {
      try {
        const apkBuffer = await readFile(apkPath);
        apkChecksum = createHash('sha256').update(apkBuffer).digest('hex');
      } catch (error) {
        console.warn("Could not read APK file for checksum:", error);
        // Continue without checksum - device will still try to download
      }
    }

    const androidEnterpriseQR: any = {
      "android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME": "com.example.rate_app/.DeviceAdminReceiver",
      "android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_NAME": "com.example.rate_app",
      "android.app.extra.PROVISIONING_SKIP_ENCRYPTION": false,
      "android.app.extra.PROVISIONING_LEAVE_ALL_SYSTEM_APPS_ENABLED": true,
      "android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE": {
        pairingToken,
        pairingPin,
        deviceId: device.id,
        locationId: device.locationId,
        apiBaseUrl,
      },
    };

    // Add APK download location if provided (required for automatic installation)
    if (apkDownloadUrl) {
      androidEnterpriseQR["android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION"] = apkDownloadUrl;
    }

    // Add checksum if available (recommended for security)
    if (apkChecksum) {
      androidEnterpriseQR["android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_CHECKSUM"] = apkChecksum;
    }

    // Generate QR code with deep link (for in-app scanning)
    const qrCodeDataUrl = await QRCode.toDataURL(deepLink);

    // Generate Android Enterprise QR code (for setup wizard)
    const androidEnterpriseQRString = JSON.stringify(androidEnterpriseQR);
    const androidEnterpriseQRCode = await QRCode.toDataURL(androidEnterpriseQRString);

    const response: any = {
      qrCode: qrCodeDataUrl, // Deep link QR for in-app scanning
      androidEnterpriseQR: androidEnterpriseQRCode, // Android Enterprise QR for setup wizard
      pairingPin,
      pairingToken, // Always include for Android provisioning
      deepLink, // The deep link URL
      expiresAt: pairingTokenExpiresAt,
      deviceOwnerCommand: `adb shell dpm set-device-owner com.example.rate_app/.DeviceAdminReceiver`,
      instructions: {
        inApp: "Scan this QR code in the Android app to provision with device owner rights",
        setupWizard: apkDownloadUrl
          ? "Scan this QR code during device setup wizard. The app will automatically download and install from: " + apkDownloadUrl
          : "⚠️ APK download URL not configured. Set ANDROID_APK_DOWNLOAD_URL environment variable. Scan this QR code during setup wizard, but you'll need to install the app manually first.",
        manual: "Alternatively, use ADB command after installing the app",
        setup: apkDownloadUrl
          ? "1. Factory reset device\n2. During setup wizard, tap screen 6 times to open QR scanner\n3. Scan this QR code\n4. Device will automatically download and install the app"
          : "1. Install app manually first: adb install -r <apk-path>\n2. Factory reset device\n3. During setup wizard, scan QR code\n4. Or use ADB: adb shell dpm set-device-owner com.example.rate_app/.DeviceAdminReceiver",
      },
    };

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
