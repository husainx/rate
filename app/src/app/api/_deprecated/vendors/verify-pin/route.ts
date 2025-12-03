/**
 * DEPRECATED: This route is now handled by Elysia at /api/vendors/verify-pin
 * See: src/lib/elysia/routes/
 * This file is kept for reference but is no longer used.
 */

/*
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { vendors } from "@/lib/db/schema";
import { z } from "zod";
import { eq } from "drizzle-orm";

const verifyPinSchema = z.object({
  vendorId: z.number().int().positive(),
  pin: z.string().min(1),
});

// POST - Verify vendor PIN
export async function POST(req: Request) {
  try {
    const parsed = verifyPinSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid payload", details: parsed.error.errors },
        { status: 422 }
      );
    }

    const { vendorId, pin } = parsed.data;

    // Get vendor
    const vendor = await db.query.vendors.findFirst({
      where: eq(vendors.id, vendorId),
    });

    if (!vendor) {
      return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
    }

    // Check if vendor has a PIN set
    if (!vendor.pin) {
      return NextResponse.json(
        { valid: false, error: "No PIN set for this vendor" },
        { status: 200 }
      );
    }

    // Verify PIN (simple string comparison, trim whitespace)
    const isValid = vendor.pin.trim() === pin.trim();

    if (!isValid) {
      console.log("[PIN Verification] PIN mismatch:", {
        vendorId,
        vendorPinLength: vendor.pin.length,
        providedPinLength: pin.length,
        vendorPin: vendor.pin,
        providedPin: pin,
      });
    }

    return NextResponse.json({ valid: isValid });
  } catch (error) {
    console.error("Error verifying PIN:", error);
    return NextResponse.json(
      { error: "Failed to verify PIN" },
      { status: 500 }
    );
  }
}
*/
