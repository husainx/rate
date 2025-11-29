/**
 * Admin path configuration for security
 *
 * By default, uses '/ascend' instead of '/admin' for better security.
 * Can be overridden via ADMIN_BASE_PATH environment variable.
 *
 * Example: ADMIN_BASE_PATH=/dashboard-xyz123
 */

export const ADMIN_BASE_PATH = process.env.ADMIN_BASE_PATH || "/ascend";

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
