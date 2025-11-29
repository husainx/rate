"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { adminPath } from "@/lib/config/admin-path";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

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

interface LocationType {
  id: number;
  name: string;
}

export default function EditLocationPage() {
  const router = useRouter();
  const params = useParams();
  const locationId = params.id as string;

  const [location, setLocation] = useState<Location | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [locationTypes, setLocationTypes] = useState<LocationType[]>([]);
  const [formData, setFormData] = useState({
    name: "",
    typeId: "",
    parentId: "none",
  });
  const [loading, setLoading] = useState(false);
  const [loadingLocation, setLoadingLocation] = useState(true);
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [loadingTypes, setLoadingTypes] = useState(true);
  const [error, setError] = useState("");
  const [showAddTypeDialog, setShowAddTypeDialog] = useState(false);
  const [newTypeName, setNewTypeName] = useState("");
  const [creatingType, setCreatingType] = useState(false);
  const [typeError, setTypeError] = useState("");

  useEffect(() => {
    fetchLocation();
    fetchLocations();
    fetchLocationTypes();
  }, [locationId]);

  const fetchLocation = async () => {
    try {
      const res = await fetch("/api/locations");
      if (!res.ok) throw new Error("Failed to fetch locations");
      const locations = await res.json();
      const foundLocation = locations.find(
        (l: Location) => l.id === parseInt(locationId)
      );
      if (!foundLocation) {
        setError("Location not found");
        return;
      }
      setLocation(foundLocation);
      setFormData({
        name: foundLocation.name,
        typeId: foundLocation.typeId.toString(),
        parentId: foundLocation.parentId?.toString() || "none",
      });
    } catch (error) {
      console.error("Failed to fetch location:", error);
      setError("Failed to load location");
    } finally {
      setLoadingLocation(false);
    }
  };

  const fetchLocations = async () => {
    try {
      const res = await fetch("/api/locations");
      const data = await res.json();
      setLocations(data);
    } catch (error) {
      console.error("Failed to fetch locations:", error);
    } finally {
      setLoadingLocations(false);
    }
  };

  const fetchLocationTypes = async () => {
    try {
      const res = await fetch("/api/location-types");
      const data = await res.json();
      setLocationTypes(data);
    } catch (error) {
      console.error("Failed to fetch location types:", error);
    } finally {
      setLoadingTypes(false);
    }
  };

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/locations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: parseInt(locationId),
          name: formData.name,
          typeId: parseInt(formData.typeId),
          parentId:
            formData.parentId && formData.parentId !== "none"
              ? parseInt(formData.parentId)
              : null,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update location");
      }

      router.push(adminPath("/locations"));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (loadingLocation) {
    return (
      <AdminLayout>
        <PageHeader
          title="Edit Location"
          backHref="/admin/locations"
          backLabel="Back to Locations"
        />
        <div className="px-6 py-6">
          <Card className="border border-border">
            <CardHeader className="border-b border-border">
              <CardTitle>Edit Location</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            </CardContent>
          </Card>
        </div>
      </AdminLayout>
    );
  }

  if (!location) {
    return (
      <AdminLayout>
        <PageHeader
          title="Edit Location"
          backHref="/admin/locations"
          backLabel="Back to Locations"
        />
        <div className="px-6 py-6">
          <Card className="border border-border">
            <CardHeader className="border-b border-border">
              <CardTitle>Edit Location</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
                {error || "Location not found"}
              </div>
              <div className="mt-4">
                <Button asChild variant="outline" className="border-border">
                  <Link href="/admin/locations">Back to Locations</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </AdminLayout>
    );
  }

  // Filter out the current location and its children from parent options to prevent circular references
  const getValidParents = () => {
    const excludeIds = new Set<number>([parseInt(locationId)]);

    // Recursively collect all child IDs
    const collectChildren = (parentId: number) => {
      locations.forEach((loc) => {
        if (loc.parentId === parentId) {
          excludeIds.add(loc.id);
          collectChildren(loc.id);
        }
      });
    };
    collectChildren(parseInt(locationId));

    return locations.filter(
      (loc) => !excludeIds.has(loc.id) && loc.parentId === null
    );
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Edit Location"
        backHref="/admin/locations"
        backLabel="Back to Locations"
      />
      <div className="px-6 py-6">
        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>Edit Location</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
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
                {loadingLocations ? (
                  <Skeleton className="h-10 w-full" />
                ) : (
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
                      {getValidParents().map((loc) => (
                        <SelectItem key={loc.id} value={loc.id.toString()}>
                          {loc.name} ({loc.type.name})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
              {error && (
                <div className="bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
                  {error}
                </div>
              )}
              <div className="flex gap-4">
                <Button
                  type="button"
                  variant="outline"
                  asChild
                  className="flex-1"
                >
                  <Link href="/admin/locations">Cancel</Link>
                </Button>
                <Button type="submit" disabled={loading} className="flex-1">
                  {loading ? "Updating..." : "Update Location"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}
