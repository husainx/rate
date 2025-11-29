/**
 * Admin path configuration for security
 *
 * By default, uses '/ascend' instead of '/admin' for better security.
 * Can be overridden via NEXT_PUBLIC_ADMIN_BASE_PATH environment variable.
 *
 * Note: Uses NEXT_PUBLIC_ prefix so it's available in both client and server components.
 * For server-side only, you can also use ADMIN_BASE_PATH, but NEXT_PUBLIC_ADMIN_BASE_PATH
 * is recommended for consistency.
 *
 * Example: NEXT_PUBLIC_ADMIN_BASE_PATH=/dashboard-xyz123
 */

// Use NEXT_PUBLIC_ prefix so it works in both client and server components
// In Next.js, env vars are replaced at build time, so we need NEXT_PUBLIC_ for client access
export const ADMIN_BASE_PATH =
  process.env.NEXT_PUBLIC_ADMIN_BASE_PATH ||
  (typeof window === 'undefined' ? process.env.ADMIN_BASE_PATH : null) ||
  "/ascend";

/**
 * Helper function to build admin paths
 */
export function adminPath(path: string = ""): string {
  // Ensure path starts with /
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  // Remove leading /admin if present (for migration compatibility)
  const cleanPath = normalizedPath.replace(/^\/admin/, "");
  // Combine with base path
  return `${ADMIN_BASE_PATH}${cleanPath}`;
}

/**
 * Get the login path
 */
export function adminLoginPath(): string {
  return adminPath("/login");
}

/**
 * Get the root admin path
 */
export function adminRootPath(): string {
  return ADMIN_BASE_PATH;
}
