import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function generatePairingPin(): string {
  // Generate 6-8 digit PIN
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Determines if a device is online based on its last seen timestamp.
 * A device is considered online if it was seen within the specified timeout period.
 *
 * @param lastSeenAt - The last seen timestamp (Date, string, or null)
 * @param timeoutMinutes - Number of minutes before a device is considered offline (default: 10)
 * @returns true if the device is online, false otherwise
 */
export function isDeviceOnline(
  lastSeenAt: Date | string | null,
  timeoutMinutes: number = 10
): boolean {
  // If device has never been seen, it's offline
  if (!lastSeenAt) {
    return false;
  }

  // Convert to Date if it's a string
  const lastSeen = typeof lastSeenAt === "string" ? new Date(lastSeenAt) : lastSeenAt;

  // Calculate the time difference in milliseconds
  const now = new Date();
  const diffMs = now.getTime() - lastSeen.getTime();
  const diffMinutes = diffMs / (1000 * 60);

  // Device is online if it was seen within the timeout period
  return diffMinutes <= timeoutMinutes;
}
