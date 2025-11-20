import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function generatePairingPin(): string {
  // Generate 6-8 digit PIN
  return Math.floor(100000 + Math.random() * 900000).toString();
}
