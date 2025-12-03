/**
 * Shared helper function for validating vendor access across API routes
 * Security hardened and performance optimized
 */
import { db } from "@/lib/db";
import { userVendors } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import type { Session } from "next-auth";

export interface VendorAccessResult {
  vendorId: number | null;
  error?: string;
}

/**
 * Safely parses a string to integer, returns null if invalid
 */
function safeParseInt(value: string | undefined | null): number | null {
  if (!value) return null;
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) || !Number.isFinite(parsed) ? null : parsed;
}

/**
 * Gets and validates the selected vendor ID from session
 * Handles cookie fallback, auto-selection, and auto-correction for invalid vendors
 *
 * Performance: Single database query for vendor associations
 * Security: No sensitive data logged, proper input validation
 */
export async function getSelectedVendorId(session: Session): Promise<VendorAccessResult> {
  // Validate session structure
  if (!session?.user?.id || !session?.user?.role) {
    return { vendorId: null, error: "Invalid session" };
  }

  const isSuperAdmin = session.user.role === "super_admin";
  const isVendorAdmin = session.user.role === "vendor_admin";
  const isUser = session.user.role === "user";
  const userId = safeParseInt(session.user.id);

  if (!userId) {
    return { vendorId: null, error: "Invalid user ID" };
  }

  // Get selected vendor ID - prioritize session, then cookie, then primary vendorId
  let selectedVendorId: number | null = null;

  if (session.user.selectedVendorId) {
    selectedVendorId = safeParseInt(session.user.selectedVendorId);
  }

  // Fallback to cookie (in case session hasn't refreshed yet)
  if (!selectedVendorId) {
    try {
      const cookieStore = await cookies();
      const cookieVendorId = cookieStore.get("selectedVendorId")?.value;
      selectedVendorId = safeParseInt(cookieVendorId);
    } catch {
      // Cookie might not be available in all contexts, continue to fallback
    }
  }

  // Final fallback to primary vendorId
  if (!selectedVendorId && session.user.vendorId) {
    selectedVendorId = safeParseInt(session.user.vendorId);
  }

  // Super admin can access any vendor
  if (isSuperAdmin) {
    if (selectedVendorId) {
      return { vendorId: selectedVendorId };
    }
    // Super admin without selected vendor - return null but no error (they can see all)
    return { vendorId: null };
  }

  // For vendor_admin and user roles, get allowed vendors in a single query
  if (isVendorAdmin || isUser) {
    // Single database query for all vendor associations
    const userVendorAssociations = await db.query.userVendors.findMany({
      where: eq(userVendors.userId, userId),
      columns: {
        vendorId: true,
      },
    });

    // Build set of allowed vendor IDs
    const allowedVendorIds = new Set<number>();
    const userPrimaryVendorId = safeParseInt(session.user.vendorId);

    if (userPrimaryVendorId) {
      allowedVendorIds.add(userPrimaryVendorId);
    }

    for (const assoc of userVendorAssociations) {
      allowedVendorIds.add(assoc.vendorId);
    }

    // No vendors associated at all
    if (allowedVendorIds.size === 0) {
      return { vendorId: null, error: "No vendor access configured for this user" };
    }

    // If no selectedVendorId yet, auto-select
    if (!selectedVendorId) {
      // If user has exactly one vendor, use it
      if (allowedVendorIds.size === 1) {
        return { vendorId: Array.from(allowedVendorIds)[0] };
      }
      // Use primary vendorId if available
      if (userPrimaryVendorId) {
        return { vendorId: userPrimaryVendorId };
      }
      // Use first association
      if (userVendorAssociations.length > 0) {
        return { vendorId: userVendorAssociations[0].vendorId };
      }
      return { vendorId: null, error: "No vendor selected. Please select a vendor first." };
    }

    // Validate selectedVendorId is in allowed list
    if (allowedVendorIds.has(selectedVendorId)) {
      return { vendorId: selectedVendorId };
    }

    // Selected vendor not in allowed list - auto-correct
    if (allowedVendorIds.size === 1) {
      return { vendorId: Array.from(allowedVendorIds)[0] };
    }
    if (userPrimaryVendorId) {
      return { vendorId: userPrimaryVendorId };
    }
    if (userVendorAssociations.length > 0) {
      return { vendorId: userVendorAssociations[0].vendorId };
    }

    return { vendorId: null, error: "You do not have access to the selected vendor" };
  }

  // Regular admin role - can only access their own vendor
  const userVendorId = safeParseInt(session.user.vendorId);

  if (!userVendorId) {
    return { vendorId: null, error: "No vendor assigned to this user" };
  }

  // If no vendor selected, use primary
  if (!selectedVendorId) {
    return { vendorId: userVendorId };
  }

  // Verify selected matches user's vendor
  if (userVendorId !== selectedVendorId) {
    // Auto-correct to user's vendor
    return { vendorId: userVendorId };
  }

  return { vendorId: selectedVendorId };
}

/**
 * Cache for vendor access results within a single request
 * Uses WeakMap to avoid memory leaks
 */
const requestCache = new WeakMap<object, Map<string, VendorAccessResult>>();

/**
 * Gets vendor access with request-level caching
 * Use this when multiple API handlers might call getSelectedVendorId
 */
export async function getSelectedVendorIdCached(
  session: Session,
  requestContext: object
): Promise<VendorAccessResult> {
  let cache = requestCache.get(requestContext);

  if (!cache) {
    cache = new Map();
    requestCache.set(requestContext, cache);
  }

  const cacheKey = `vendor-access-${session.user?.id}`;
  const cached = cache.get(cacheKey);

  if (cached) {
    return cached;
  }

  const result = await getSelectedVendorId(session);
  cache.set(cacheKey, result);

  return result;
}

/**
 * Validates that a user has access to a specific vendor
 * Returns true if access is allowed, false otherwise
 */
export async function hasVendorAccess(
  session: Session,
  targetVendorId: number
): Promise<boolean> {
  const result = await getSelectedVendorId(session);

  // Super admin can access any vendor
  if (session.user?.role === "super_admin") {
    return true;
  }

  // For other roles, check if the result allows the target vendor
  if (result.error) {
    return false;
  }

  // Get user's allowed vendors
  const userId = safeParseInt(session.user?.id);
  if (!userId) return false;

  const userVendorAssociations = await db.query.userVendors.findMany({
    where: eq(userVendors.userId, userId),
    columns: { vendorId: true },
  });

  const allowedVendorIds = new Set<number>();
  const userPrimaryVendorId = safeParseInt(session.user?.vendorId);

  if (userPrimaryVendorId) {
    allowedVendorIds.add(userPrimaryVendorId);
  }

  for (const assoc of userVendorAssociations) {
    allowedVendorIds.add(assoc.vendorId);
  }

  return allowedVendorIds.has(targetVendorId);
}
