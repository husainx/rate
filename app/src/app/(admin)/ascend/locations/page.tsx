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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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

interface LocationType {
  id: number;
  name: string;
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

  // Modal state
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    typeId: "",
    parentId: "none",
  });
  const [locationTypes, setLocationTypes] = useState<LocationType[]>([]);
  const [loadingTypes, setLoadingTypes] = useState(true);
  const [creatingLocation, setCreatingLocation] = useState(false);
  const [createError, setCreateError] = useState("");
  const [showAddTypeDialog, setShowAddTypeDialog] = useState(false);
  const [newTypeName, setNewTypeName] = useState("");
  const [creatingType, setCreatingType] = useState(false);
  const [typeError, setTypeError] = useState("");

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

  // Fetch location types when modal opens
  const fetchLocationTypes = useCallback(async () => {
    try {
      setLoadingTypes(true);
      const res = await fetch("/api/location-types");
      const data = await res.json();
      setLocationTypes(data);
      if (data.length > 0 && !formData.typeId) {
        setFormData((prev) => ({ ...prev, typeId: data[0].id.toString() }));
      }
    } catch (error) {
      console.error("Failed to fetch location types:", error);
    } finally {
      setLoadingTypes(false);
    }
  }, [formData.typeId]);

  useEffect(() => {
    if (showAddDialog && selectedVendor) {
      fetchLocationTypes();
    }
  }, [showAddDialog, selectedVendor, fetchLocationTypes]);

  const handleCreateType = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingType(true);
    setTypeError("");

    try {
      const res = await fetch("/api/location-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newTypeName }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create location type");
      }

      const newType = await res.json();
      setNewTypeName("");
      setShowAddTypeDialog(false);

      // Refresh types list
      await fetchLocationTypes();

      // Select the newly created type
      setFormData((prev) => ({ ...prev, typeId: newType.id.toString() }));
    } catch (err: any) {
      setTypeError(err.message);
    } finally {
      setCreatingType(false);
    }
  };

  const handleCreateLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVendor) {
      setCreateError("Please select a vendor");
      return;
    }

    setCreatingLocation(true);
    setCreateError("");

    try {
      const res = await fetch(`/api/locations?vendorId=${selectedVendor.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.name,
          typeId: parseInt(formData.typeId),
          parentId:
            formData.parentId && formData.parentId !== "none"
              ? parseInt(formData.parentId)
              : undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create location");
      }

      // Reset form and close modal
      setFormData({ name: "", typeId: "", parentId: "none" });
      setShowAddDialog(false);

      // Refresh locations list
      await fetchLocations();
    } catch (err: any) {
      setCreateError(err.message);
    } finally {
      setCreatingLocation(false);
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
                <span className="w-5" />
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
          <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
            <DialogTrigger asChild>
              <Button
                onClick={() => {
                  setShowAddDialog(true);
                  setCreateError("");
                  setFormData({ name: "", typeId: "", parentId: "none" });
                }}
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Location
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Add New Location</DialogTitle>
                <DialogDescription>
                  Create a new location for your organization.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreateLocation} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    type="text"
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    maxLength={120}
                    required
                    autoFocus
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="type">Type</Label>
                    <Dialog
                      open={showAddTypeDialog}
                      onOpenChange={setShowAddTypeDialog}
                    >
                      <DialogTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setShowAddTypeDialog(true);
                            setTypeError("");
                            setNewTypeName("");
                          }}
                        >
                          + Add Type
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>Add New Location Type</DialogTitle>
                          <DialogDescription>
                            Create a new location type that can be used for
                            locations.
                          </DialogDescription>
                        </DialogHeader>
                        <form onSubmit={handleCreateType} className="space-y-4">
                          <div className="space-y-2">
                            <Label htmlFor="newTypeName">Name</Label>
                            <Input
                              id="newTypeName"
                              type="text"
                              value={newTypeName}
                              onChange={(e) => setNewTypeName(e.target.value)}
                              maxLength={40}
                              required
                              autoFocus
                              placeholder="Enter type name"
                            />
                          </div>
                          {typeError && (
                            <div className="bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
                              {typeError}
                            </div>
                          )}
                          <DialogFooter>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                setShowAddTypeDialog(false);
                                setNewTypeName("");
                                setTypeError("");
                              }}
                            >
                              Cancel
                            </Button>
                            <Button type="submit" disabled={creatingType}>
                              {creatingType ? "Creating..." : "Create Type"}
                            </Button>
                          </DialogFooter>
                        </form>
                      </DialogContent>
                    </Dialog>
                  </div>
                  {loadingTypes ? (
                    <Skeleton className="h-10 w-full" />
                  ) : (
                    <Select
                      value={formData.typeId}
                      onValueChange={(value) =>
                        setFormData({ ...formData, typeId: value })
                      }
                      required
                    >
                      <SelectTrigger id="type">
                        <SelectValue placeholder="Select a type" />
                      </SelectTrigger>
                      <SelectContent>
                        {locationTypes.map((type) => (
                          <SelectItem key={type.id} value={type.id.toString()}>
                            {type.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="parent">Parent Location (optional)</Label>
                  <Select
                    value={formData.parentId}
                    onValueChange={(value) =>
                      setFormData({ ...formData, parentId: value })
                    }
                  >
                    <SelectTrigger id="parent">
                      <SelectValue placeholder="None (Top-level location)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        None (Top-level location)
                      </SelectItem>
                      {locations
                        .filter((location) => location.parentId === null)
                        .map((location) => (
                          <SelectItem
                            key={location.id}
                            value={location.id.toString()}
                          >
                            {location.name} ({location.type.name})
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                {createError && (
                  <div className="bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
                    {createError}
                  </div>
                )}
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowAddDialog(false);
                      setFormData({ name: "", typeId: "", parentId: "none" });
                      setCreateError("");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={creatingLocation}>
                    {creatingLocation ? "Creating..." : "Create Location"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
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
