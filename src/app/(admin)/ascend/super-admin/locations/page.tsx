"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { Edit, AlertCircle } from "lucide-react";
import Link from "next/link";
import { useVendor } from "@/components/providers/vendor-context";
import { adminPath } from "@/lib/config/admin-path";

interface Location {
  id: number;
  name: string;
  typeId: number;
  parentId: number | null;
  vendorId: number;
  type: {
    id: number;
    name: string;
  };
  vendor: {
    id: number;
    name: string;
  };
}

interface LocationWithChildren extends Location {
  children: LocationWithChildren[];
}

export default function SuperAdminLocationsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const {
    selectedVendor,
    setSelectedVendor,
    vendors,
    loading: vendorsLoading,
  } = useVendor();
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push(adminPath("/login"));
    }
    if (status === "authenticated" && session?.user?.role !== "super_admin") {
      router.push(adminPath("/super-admin/dashboard"));
    }
  }, [session, status, router]);

  useEffect(() => {
    if (session?.user?.role === "super_admin" && selectedVendor) {
      fetchLocations();
    } else if (
      session?.user?.role === "super_admin" &&
      !selectedVendor &&
      !vendorsLoading
    ) {
      setLoading(false);
    }
  }, [session, selectedVendor, vendorsLoading]);

  const fetchLocations = async () => {
    if (!selectedVendor) return;

    setLoading(true);
    try {
      const res = await fetch(
        `/api/super-admin/locations?vendorId=${selectedVendor.id}`
      );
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
  };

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

  // Recursive component to render tree
  const renderLocationRow = (
    location: LocationWithChildren,
    depth: number = 0
  ): React.ReactElement => {
    const indent = depth * 24; // 24px per level
    return (
      <>
        <TableRow key={location.id} className="border-b border-border hover:bg-muted/50">
          <TableCell
            className="font-medium"
            style={{ paddingLeft: `${24 + indent}px` }}
          >
            {depth > 0 && (
              <span className="inline-block mr-2 text-muted-foreground">
                └─
              </span>
            )}
            {location.name}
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
        {location.children.map((child) => renderLocationRow(child, depth + 1))}
      </>
    );
  };

  if (status === "loading" || vendorsLoading) {
    return (
      <AdminLayout>
        <PageHeader title="Vendor Locations" />
        <div className="px-6 py-6">
          <p>Loading...</p>
        </div>
      </AdminLayout>
    );
  }

  if (session?.user?.role !== "super_admin") {
    return null;
  }

  return (
    <AdminLayout>
      <PageHeader title="Vendor Locations" />
      <div className="px-6 py-6">
        {/* Vendor Selection */}
        <Card className="mb-6 border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>Select Vendor</CardTitle>
          </CardHeader>
          <CardContent>
            <Select
              value={selectedVendor?.id.toString() || ""}
              onValueChange={(value) => {
                const vendor = vendors.find((v) => v.id.toString() === value);
                if (vendor) {
                  setSelectedVendor(vendor);
                }
              }}
            >
              <SelectTrigger className="w-[300px]">
                <SelectValue placeholder="Select a vendor" />
              </SelectTrigger>
              <SelectContent>
                {vendors.map((vendor) => (
                  <SelectItem key={vendor.id} value={vendor.id.toString()}>
                    {vendor.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        {!selectedVendor ? (
          <Card className="border border-border">
            <CardContent className="py-12 text-center">
              <AlertCircle className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">
                Please select a vendor to view locations
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card className="border border-border">
            <CardHeader className="border-b border-border">
              <CardTitle>{selectedVendor.name} - Locations</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-4">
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
                          No locations found for this vendor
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
        )}
      </div>
    </AdminLayout>
  );
}
