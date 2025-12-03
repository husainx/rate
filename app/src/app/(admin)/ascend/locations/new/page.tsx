"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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

interface LocationType {
  id: number;
  name: string;
}

export default function NewLocationPage() {
  const router = useRouter();
  const { selectedVendor } = useVendor();
  const [formData, setFormData] = useState({
    name: "",
    typeId: "",
    parentId: "none",
  });
  const [locations, setLocations] = useState<Location[]>([]);
  const [locationTypes, setLocationTypes] = useState<LocationType[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [loadingTypes, setLoadingTypes] = useState(true);
  const [error, setError] = useState("");
  const [showAddTypeDialog, setShowAddTypeDialog] = useState(false);
  const [newTypeName, setNewTypeName] = useState("");
  const [creatingType, setCreatingType] = useState(false);
  const [typeError, setTypeError] = useState("");

  useEffect(() => {
    if (selectedVendor) {
      fetchLocations();
      fetchLocationTypes();
    }
  }, [selectedVendor]);

  const fetchLocations = async () => {
    if (!selectedVendor) return;

    try {
      const res = await fetch(`/api/locations?vendorId=${selectedVendor.id}`);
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
      if (data.length > 0 && !formData.typeId) {
        setFormData((prev) => ({ ...prev, typeId: data[0].id.toString() }));
      }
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
    if (!selectedVendor) {
      setError("Please select a vendor");
      return;
    }

    setLoading(true);
    setError("");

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
        throw new Error("Failed to create location");
      }

      router.push(adminPath("/locations"));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AdminLayout>
      <PageHeader
        title="New Location"
        backHref={adminPath("/locations")}
        backLabel="Back to Locations"
      />
      <div className="px-6 py-6">
        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>Create New Location</CardTitle>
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
                  <Link href={adminPath("/locations")}>Cancel</Link>
                </Button>
                <Button type="submit" disabled={loading} className="flex-1">
                  {loading ? "Creating..." : "Create Location"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}
