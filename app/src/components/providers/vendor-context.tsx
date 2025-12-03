"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useCallback,
  useState,
  useRef,
} from "react";
import { useSession } from "next-auth/react";
import { useVendorStore, type Vendor } from "@/stores/vendor-store";
import { useVendors } from "@/hooks/use-vendors";

interface VendorContextType {
  selectedVendor: Vendor | null;
  setSelectedVendor: (vendor: Vendor | null) => void;
  vendors: Vendor[];
  loading: boolean;
  refreshKey: number; // Key that changes when vendor changes to trigger refetches
}

const VendorContext = createContext<VendorContextType | undefined>(undefined);

export function VendorProvider({ children }: { children: React.ReactNode }) {
  const { data: session, update: updateSession } = useSession();
  const { data: vendors = [], isLoading, isError } = useVendors();
  const { selectedVendor, setSelectedVendor } = useVendorStore();
  const [refreshKey, setRefreshKey] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [hasInitialized, setHasInitialized] = useState(false);

  // Sync selected vendor to JWT via API
  const syncVendorToJWT = useCallback(
    async (vendor: Vendor | null) => {
      if (!vendor || !session?.user || isSyncing) return;

      setIsSyncing(true);
      try {
        // First, set the cookie via API
        const res = await fetch("/api/profile/selected-vendor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ vendorId: vendor.id }),
        });

        if (res.ok) {
          // Wait a moment to ensure cookie is set before updating session
          // This ensures the JWT callback can read the new cookie value
          await new Promise((resolve) => setTimeout(resolve, 50));

          // Trigger session update - this will call the JWT callback with trigger: "update"
          // The JWT callback will read the cookie we just set
          await updateSession();

          // Track that we've synced this vendor to prevent loops
          lastSyncedVendorIdRef.current = vendor.id;

          // refreshKey will be updated by the effect that watches session.selectedVendorId
        } else {
          const errorData = await res.json().catch(() => ({}));
          console.error(
            "Failed to sync selected vendor to JWT:",
            errorData.error || res.statusText
          );
        }
      } catch (error) {
        console.error("Error syncing selected vendor to JWT:", error);
      } finally {
        setIsSyncing(false);
      }
    },
    [session, updateSession, isSyncing]
  );

  // Wrapper for setSelectedVendor - sync is handled separately to avoid loops
  const handleSetSelectedVendor = useCallback(
    (vendor: Vendor | null) => {
      setSelectedVendor(vendor);
    },
    [setSelectedVendor]
  );

  // Initialize vendor selection - prioritize session, then localStorage, then first vendor
  useEffect(() => {
    if (
      !hasInitialized &&
      !isLoading &&
      !isSyncing &&
      vendors.length > 0 &&
      (session?.user?.role === "super_admin" ||
        session?.user?.role === "vendor_admin" ||
        session?.user?.role === "user")
    ) {
      let vendorToSelect: Vendor | null = null;

      // 1. Prioritize session's selectedVendorId (but only if it's in the allowed vendors list)
      if (session?.user?.selectedVendorId) {
        const sessionVendorId = parseInt(session.user.selectedVendorId);
        const vendorFromSession = vendors.find((v) => v.id === sessionVendorId);
        if (vendorFromSession) {
          vendorToSelect = vendorFromSession;
        } else {
          console.warn(
            `[VendorContext] Session has selectedVendorId ${sessionVendorId} but it's not in allowed vendors list. Ignoring.`
          );
        }
      }

      // 2. If zustand has a vendor, check if it's still in the allowed vendors list
      if (!vendorToSelect && selectedVendor) {
        const vendorStillAllowed = vendors.find((v) => v.id === selectedVendor.id);
        if (vendorStillAllowed) {
          vendorToSelect = vendorStillAllowed;
        } else {
          console.warn(
            `[VendorContext] Zustand has vendor ${selectedVendor.id} but it's not in allowed vendors list. Ignoring.`
          );
        }
      }

      // 3. Fallback to localStorage (for backward compatibility, but validate it's allowed)
      if (!vendorToSelect) {
        const savedVendorId = localStorage.getItem("selectedVendorId");
        if (savedVendorId) {
          const vendorId = parseInt(savedVendorId);
          if (!isNaN(vendorId)) {
            const vendorFromLocalStorage = vendors.find((v) => v.id === vendorId);
            if (vendorFromLocalStorage) {
              vendorToSelect = vendorFromLocalStorage;
            } else {
              console.warn(
                `[VendorContext] localStorage has vendorId ${vendorId} but it's not in allowed vendors list. Clearing.`
              );
              // Clear invalid vendor from localStorage
              localStorage.removeItem("selectedVendorId");
            }
          }
        }
      }

      // 4. Final fallback: use first vendor from allowed vendors list
      // This is safe because the vendors array is already filtered by the API
      if (!vendorToSelect && vendors.length > 0) {
        vendorToSelect = vendors[0];
        console.log(
          `[VendorContext] No vendor selected, using first allowed vendor: ${vendorToSelect.name} (ID: ${vendorToSelect.id})`
        );
      }

      if (vendorToSelect) {
        // Just set in zustand - don't trigger sync during initialization
        setSelectedVendor(vendorToSelect);
        setHasInitialized(true);
      }
    }
  }, [
    vendors,
    isLoading,
    selectedVendor,
    session,
    isSyncing,
    hasInitialized,
    setSelectedVendor,
  ]);

  // Track last synced vendor ID to prevent loops
  const lastSyncedVendorIdRef = useRef<number | null>(null);

  // Sync zustand with session when session changes after initialization (but not during user changes)
  useEffect(() => {
    if (
      hasInitialized &&
      !isLoading &&
      !isSyncing &&
      !userChangedVendorRef.current &&
      vendors.length > 0 &&
      session?.user?.selectedVendorId
    ) {
      const sessionVendorId = parseInt(session.user.selectedVendorId);

      // Only update if session vendor changed and differs from what we last synced
      if (lastSyncedVendorIdRef.current !== sessionVendorId) {
        const vendorFromSession = vendors.find((v) => v.id === sessionVendorId);

        // If session has a vendor that differs from zustand, update zustand (session is source of truth)
        if (vendorFromSession && selectedVendor?.id !== sessionVendorId) {
          lastSyncedVendorIdRef.current = sessionVendorId;
          setSelectedVendor(vendorFromSession);
        } else if (vendorFromSession) {
          // Even if zustand matches, update the ref to prevent re-running
          lastSyncedVendorIdRef.current = sessionVendorId;
        }
      }
    }
  }, [
    session?.user?.selectedVendorId,
    hasInitialized,
    isLoading,
    isSyncing,
    vendors,
    selectedVendor?.id, // Only depend on ID, not the whole object
    setSelectedVendor,
  ]);

  // Update selected vendor when vendors list changes (in case vendor was updated)
  useEffect(() => {
    if (selectedVendor && vendors.length > 0 && !isSyncing) {
      const updatedVendor = vendors.find((v) => v.id === selectedVendor.id);
      if (updatedVendor) {
        // Only update if the vendor data actually changed
        if (
          updatedVendor.name !== selectedVendor.name ||
          updatedVendor.slug !== selectedVendor.slug
        ) {
          // Skip sync - just updating vendor metadata
          setSelectedVendor(updatedVendor);
        }
      }
    }
  }, [vendors, selectedVendor, isSyncing, setSelectedVendor]);

  const loading = isLoading;

  // Sync selected vendor when user explicitly changes it (not from session updates)
  // This effect should NOT run when session updates, only when zustand store changes
  // We use a ref to track if the change came from user action
  const userChangedVendorRef = useRef(false);

  // Reset lastSyncedVendorId when user explicitly changes vendor
  const resetLastSyncedVendor = useCallback(() => {
    lastSyncedVendorIdRef.current = null;
  }, []);

  useEffect(() => {
    if (
      selectedVendor &&
      session?.user &&
      !isSyncing &&
      userChangedVendorRef.current
    ) {
      const sessionSelectedVendorId = session.user.selectedVendorId
        ? parseInt(session.user.selectedVendorId)
        : null;

      if (sessionSelectedVendorId !== selectedVendor.id) {
        syncVendorToJWT(selectedVendor);
      }
      userChangedVendorRef.current = false;
    }
  }, [
    selectedVendor?.id,
    session?.user?.selectedVendorId,
    syncVendorToJWT,
    session,
    isSyncing,
  ]);

  // Override handleSetSelectedVendor to track user changes and trigger sync
  const handleSetSelectedVendorWithTracking = useCallback(
    (vendor: Vendor | null) => {
      userChangedVendorRef.current = true;
      resetLastSyncedVendor(); // Reset so session sync effect can track the new vendor
      handleSetSelectedVendor(vendor);
      // Sync will be triggered by the effect that watches selectedVendor
    },
    [handleSetSelectedVendor, resetLastSyncedVendor]
  );

  // Track previous session vendor to only refresh when it actually changes
  const prevSessionVendorIdRef = useRef<number | null>(null);

  // Update refresh key when session's selectedVendorId changes (after JWT sync)
  useEffect(() => {
    if (session?.user?.selectedVendorId && hasInitialized) {
      const currentSessionVendorId = parseInt(session.user.selectedVendorId);
      if (prevSessionVendorIdRef.current !== currentSessionVendorId) {
        prevSessionVendorIdRef.current = currentSessionVendorId;
        setRefreshKey((prev) => prev + 1);
      }
    } else if (!session?.user?.selectedVendorId) {
      prevSessionVendorIdRef.current = null;
    }
  }, [session?.user?.selectedVendorId, hasInitialized]);

  return (
    <VendorContext.Provider
      value={{
        selectedVendor,
        setSelectedVendor: handleSetSelectedVendorWithTracking,
        vendors,
        loading,
        refreshKey,
      }}
    >
      {children}
    </VendorContext.Provider>
  );
}

export function useVendor() {
  const context = useContext(VendorContext);
  if (context === undefined) {
    throw new Error("useVendor must be used within a VendorProvider");
  }
  return context;
}
