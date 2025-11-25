"use client";

import { useMemo } from "react";
import {
  SearchableSelect,
  SearchableSelectOption,
} from "@/components/ui/searchable-select";

interface Location {
  id: number;
  name: string;
  parentId: number | null;
  type: {
    id: number;
    name: string;
  };
}

interface LocationSelectorProps {
  locations: Location[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  allowPrimaryLocations?: boolean;
  currentLocationId?: number; // For edit mode - allows showing current location even if primary
  emptyMessage?: string;
  className?: string;
  required?: boolean;
}

export function LocationSelector({
  locations,
  value,
  onValueChange,
  placeholder = "Select a location",
  allowPrimaryLocations = false,
  currentLocationId,
  emptyMessage = "No sub-locations available. Create sub-locations first.",
  className,
  required = false,
}: LocationSelectorProps) {
  // Helper function to get parent location name
  const getParentLocationName = (location: Location): string | null => {
    if (!location.parentId) return null;
    const parent = locations.find((loc) => loc.id === location.parentId);
    return parent ? parent.name : null;
  };

  // Convert locations to SearchableSelect options
  const options: SearchableSelectOption<Location>[] = useMemo(() => {
    return locations
      .filter((loc) => {
        // Filter by eligibility
        return (
          allowPrimaryLocations ||
          loc.parentId !== null ||
          (currentLocationId !== undefined && loc.id === currentLocationId)
        );
      })
      .map((loc) => {
        const parentName = getParentLocationName(loc);
        const isPrimary = loc.parentId === null && !allowPrimaryLocations;

        return {
          value: loc.id.toString(),
          label: loc.name,
          searchableText: parentName || undefined,
          data: loc,
          badge: isPrimary ? "Primary - not recommended" : undefined,
        };
      });
  }, [locations, allowPrimaryLocations, currentLocationId]);

  return (
    <SearchableSelect
      options={options}
      value={value}
      onValueChange={onValueChange}
      placeholder={placeholder}
      searchPlaceholder="Search locations..."
      emptyMessage={emptyMessage}
      noResultsMessage="No locations found."
      className={className}
      required={required}
    />
  );
}
