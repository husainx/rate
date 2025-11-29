"use client";

import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import { useVendor } from "@/components/providers/vendor-context";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Edit, ChevronRight, ChevronDown } from "lucide-react";
import { adminPath } from "@/lib/config/admin-path";

interface Location {
  id: number;
  name: string;
  typeId: number;
  parentId: number | null;
  type: {
    id: number;
    name: string;
  };
}

interface LocationWithChildren extends Location {
  children: LocationWithChildren[];
}

export default function LocationsPage() {
  const { selectedVendor } = useVendor();
  const { data: session } = useSession();
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedLocations, setExpandedLocations] = useState<Set<number>>(
    new Set()
  );
  const lastFetchedVendorRef = useRef<number | null>(null);

  const fetchLocations = useCallback(async () => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      setLocations([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const res = await fetch("/api/locations");
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        setLocations(data);
      } else {
        console.error(
          "Failed to fetch locations:",
          data.error || "Unknown error"
        );
        setLocations([]);
      }
    } catch (error) {
      console.error("Failed to fetch locations:", error);
      setLocations([]);
    } finally {
      setLoading(false);
    }
  }, [session?.user?.selectedVendorId]);

  // Clear data immediately when client-side vendor changes (for UX)
  useEffect(() => {
    if (selectedVendor?.id) {
      const sessionVendorId = session?.user?.selectedVendorId
        ? parseInt(session.user.selectedVendorId)
        : null;

      // If client vendor doesn't match session vendor yet, we're in transition
      if (sessionVendorId !== selectedVendor.id) {
        setLocations([]);
        setLoading(true);
      }
    }
  }, [selectedVendor?.id, session?.user?.selectedVendorId]);

  // Fetch data when session's selectedVendorId changes (after sync is complete)
  useEffect(() => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      // No vendor in session, clear everything
      lastFetchedVendorRef.current = null;
      setLocations([]);
      setLoading(false);
      return;
    }

    // Only fetch if the session vendor changed
    if (sessionVendorId !== lastFetchedVendorRef.current) {
      lastFetchedVendorRef.current = sessionVendorId;
      fetchLocations();
    }
  }, [session?.user?.selectedVendorId, fetchLocations]);

  // Build tree structure from flat list
  const locationTree = useMemo(() => {
    const locationMap = new Map<number, LocationWithChildren>();
    const rootLocations: LocationWithChildren[] = [];

    // First pass: create all location nodes
    locations.forEach((location) => {
      locationMap.set(location.id, { ...location, children: [] });
    });

    // Second pass: build parent-child relationships
    locations.forEach((location) => {
      const locationWithChildren = locationMap.get(location.id)!;
      if (location.parentId === null) {
        rootLocations.push(locationWithChildren);
      } else {
        const parent = locationMap.get(location.parentId);
        if (parent) {
          parent.children.push(locationWithChildren);
        }
      }
    });

    return rootLocations;
  }, [locations]);

  const toggleExpand = (locationId: number) => {
    setExpandedLocations((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(locationId)) {
        newSet.delete(locationId);
      } else {
        newSet.add(locationId);
      }
      return newSet;
    });
  };

  // Recursive component to render tree
  const renderLocationRow = (
    location: LocationWithChildren,
    depth: number = 0
  ): React.ReactElement => {
    const indent = depth * 24; // 24px per level
    const hasChildren = location.children.length > 0;
    const isExpanded = expandedLocations.has(location.id);
    const indentAdjustment = hasChildren ? 0 : 24; // Adjust indent if no children

    return (
      <>
        <TableRow key={location.id} className="border-b border-border hover:bg-muted/50">
          <TableCell
            className="font-medium"
            style={{ paddingLeft: `${24 + indent - indentAdjustment}px` }}
          >
            <div className="flex items-center gap-2">
              {hasChildren ? (
                <button
                  onClick={() => toggleExpand(location.id)}
                  className="p-0.5 hover:bg-muted rounded transition-colors"
                  aria-label={isExpanded ? "Collapse" : "Expand"}
                >
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  )}
                </button>
              ) : (
                <span className="w-5" /> // Spacer for alignment
              )}
              {depth > 0 && !hasChildren && (
                <span className="inline-block mr-2 text-muted-foreground">
                  └─
                </span>
              )}
              <span>{location.name}</span>
            </div>
          </TableCell>
          <TableCell>
            <span className="px-2 py-1 text-xs rounded-full bg-secondary text-secondary-foreground">
              {location.type.name}
            </span>
          </TableCell>
          <TableCell className="text-right">
            <Button variant="outline" size="sm" asChild className="border-border">
              <Link href={adminPath(`/locations/edit/${location.id}`)}>
                <Edit className="h-4 w-4 mr-2" />
                Edit
              </Link>
            </Button>
          </TableCell>
        </TableRow>
        {hasChildren && isExpanded && (
          <>
            {location.children.map((child) => renderLocationRow(child, depth + 1))}
          </>
        )}
      </>
    );
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Locations"
        backHref="/admin/analytics"
        backLabel="Dashboard"
        action={
          <Button asChild>
            <Link href="/admin/locations/new">
              <Plus className="h-4 w-4 mr-2" />
              Add Location
            </Link>
          </Button>
        }
      />
      <div className="px-6 py-6">
        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>All Locations</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="space-y-4 p-6">
                {[...Array(3)].map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border">
                    <TableHead>Name</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {locationTree.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={3}
                        className="text-center text-muted-foreground py-8"
                      >
                        No locations found
                      </TableCell>
                    </TableRow>
                  ) : (
                    locationTree.map((location) =>
                      renderLocationRow(location, 0)
                    )
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}
