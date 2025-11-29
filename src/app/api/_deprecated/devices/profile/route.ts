/**
 * DEPRECATED: This route is now handled by Elysia at /api/devices/profile
 * See: src/lib/elysia/routes/
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { devices, deviceProfiles, emojiCollections, emojiItems } from "@/lib/db/schema";
import { z } from "zod";
import { eq, sql } from "drizzle-orm";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 10; // Kiosk routes should be fast

// Cache for emoji_collections table existence check
let emojiCollectionsTableExistsCache: boolean | null = null;
let emojiCollectionsTableCacheTime: number = 0;
const EMOJI_COLLECTIONS_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

const getProfileSchema = z.object({
  deviceToken: z.string().uuid(),
});

// Helper function to check if emoji_collections table exists (with caching)
async function checkEmojiCollectionsTableExists(): Promise<boolean> {
  const now = Date.now();
  // Return cached value if still valid
  if (emojiCollectionsTableExistsCache !== null && (now - emojiCollectionsTableCacheTime) < EMOJI_COLLECTIONS_CACHE_TTL) {
    return emojiCollectionsTableExistsCache;
  }

  try {
    await db.execute(sql`SELECT 1 FROM "emoji_collections" LIMIT 1`);
    emojiCollectionsTableExistsCache = true;
    emojiCollectionsTableCacheTime = now;
    return true;
  } catch (error: any) {
    // Table doesn't exist (error code 42P01)
    if (error?.code === "42P01" || error?.cause?.code === "42P01") {
      emojiCollectionsTableExistsCache = false;
      emojiCollectionsTableCacheTime = now;
      return false;
    }
    // Other error, assume table exists to avoid breaking queries
    emojiCollectionsTableExistsCache = true;
    emojiCollectionsTableCacheTime = now;
    return true;
  }
}

// GET - Get device profile by device token (for kiosk)
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const deviceToken = searchParams.get("deviceToken");

  if (!deviceToken) {
    return NextResponse.json({ error: "Device token is required" }, { status: 400 });
  }

  const parsed = getProfileSchema.safeParse({ deviceToken });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid device token" }, { status: 422 });
  }

  // Check if emoji_collections table exists
  const emojiCollectionsExists = await checkEmojiCollectionsTableExists();

  // Optimized: Use indexed token lookup instead of loading all devices
  const device = await db.query.devices.findFirst({
    where: eq(devices.token, parsed.data.deviceToken),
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
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }

  // Get vendor logo
  const vendorLogoUrl = (device.vendor as { logoUrl?: string | null } | null)?.logoUrl || null;

  // Get emoji pack items if vendor has one assigned
  const vendor = device.vendor as any;
  const emojiPack = vendor?.emojiPack;
  const emojiPackItems = emojiPack?.items || [];

  // Map emoji items by rating number (1-5) to order value
  // Rating 1 (worst) maps to order 4 (last emoji), Rating 5 (best) maps to order 0 (first emoji)
  // This reverses the order so best emoji shows for best rating
  const emojiMap: Record<number, { fileUrl: string; fileType: "lottie" | "png" } | null> = {
    1: null,
    2: null,
    3: null,
    4: null,
    5: null,
  };

  // Map each rating (1-5) to the emoji item in reverse order
  // Rating 1 (worst) -> Order 4 (worst emoji), Rating 5 (best) -> Order 0 (best emoji)
  for (let rating = 1; rating <= 5; rating++) {
    const targetOrder = 5 - rating; // Rating 1 -> order 4, Rating 2 -> order 3, ..., Rating 5 -> order 0

    // Try to find item by order value first
    let item = emojiPackItems.find((item: any) => item.order === targetOrder);

    // If not found by order, use reversed array index as fallback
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

  // If device has a profile, fetch it
  if (device.deviceProfileId) {
    const profile = await db.query.deviceProfiles.findFirst({
      where: eq(deviceProfiles.id, device.deviceProfileId),
    });

    if (profile) {
      return NextResponse.json({
        preRatingMessage: profile.preRatingMessage,
        postRatingMessage: profile.postRatingMessage,
        vendorLogoUrl,
        emojiPack: emojiPackItems.length > 0 ? emojiMap : null,
        vendorId: device.vendorId,
      });
    }
  }

  // Return empty messages if no profile, but still include vendor logo and emoji pack
  return NextResponse.json({
    preRatingMessage: null,
    postRatingMessage: null,
    vendorLogoUrl,
    emojiPack: emojiPackItems.length > 0 ? emojiMap : null,
    vendorId: device.vendorId,
  });
}
*/
