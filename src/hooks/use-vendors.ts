import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import type { Vendor } from "@/stores/vendor-store";

async function fetchVendors(): Promise<Vendor[]> {
  const res = await fetch("/api/vendors");
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || "Failed to fetch vendors");
  }
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export function useVendors() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ["vendors"],
    queryFn: fetchVendors,
    enabled:
      !!session?.user &&
      (session.user.role === "super_admin" ||
        session.user.role === "vendor_admin" ||
        session.user.role === "user"),
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes (formerly cacheTime)
  });
}
