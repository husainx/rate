import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface Vendor {
  id: number;
  name: string;
  slug: string;
  maxLocations?: number | null;
  maxDevices?: number | null;
  logoUrl?: string | null;
}

interface VendorState {
  selectedVendor: Vendor | null;
  setSelectedVendor: (vendor: Vendor | null) => void;
}

export const useVendorStore = create<VendorState>()(
  persist(
    (set) => ({
      selectedVendor: null,
      setSelectedVendor: (vendor) => set({ selectedVendor: vendor }),
    }),
    {
      name: "vendor-storage",
    }
  )
);
