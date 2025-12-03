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
import { LocationSelector } from "@/components/ui/location-selector";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface Location {
  id: number;
  name: string;
  parentId: number | null;
  type: {
    id: number;
    name: string;
  };
}

interface DeviceProfile {
  id: number;
  name: string;
}

export default function NewDevicePage() {
  const router = useRouter();
  const { selectedVendor } = useVendor();
  const [locations, setLocations] = useState<Location[]>([]);
  const [deviceProfiles, setDeviceProfiles] = useState<DeviceProfile[]>([]);
  const [formData, setFormData] = useState({
    locationId: "",
    label: "",
    deviceProfileId: "__none__",
  });
  const [loading, setLoading] = useState(false);
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (selectedVendor) {
      Promise.all([
        fetch(`/api/locations?vendorId=${selectedVendor.id}`)
          .then((res) => res.json())
          .then((data) => setLocations(data))
          .catch(console.error)
          .finally(() => setLoadingLocations(false)),
        fetch(`/api/device-profiles`)
          .then((res) => res.json())
          .then((data) => setDeviceProfiles(data))
          .catch(console.error)
          .finally(() => setLoadingProfiles(false)),
      ]);
    }
  }, [selectedVendor]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVendor) {
      setError("Please select a vendor");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await fetch(`/api/devices?vendorId=${selectedVendor.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationId: parseInt(formData.locationId),
          label: formData.label,
          deviceProfileId:
            formData.deviceProfileId && formData.deviceProfileId !== "__none__"
              ? parseInt(formData.deviceProfileId)
              : undefined,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to create device");
      }

      const data = await res.json();
      router.push(`/admin/devices?created=${data.device.id}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AdminLayout>
      <PageHeader
        title="New Device"
        backHref="/admin/devices"
        backLabel="Back to Devices"
      />
      <div className="px-6 py-6">
        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>Create New Device</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="location">Location</Label>
                {loadingLocations ? (
                  <Skeleton className="h-10 w-full" />
                ) : (
                  <LocationSelector
                    locations={locations}
                    value={formData.locationId}
                    onValueChange={(value) =>
                      setFormData({ ...formData, locationId: value })
                    }
                    placeholder="Select a location"
                    required
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  Only sub-locations can have devices. Primary level locations
                  cannot have devices.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="label">Device Label</Label>
                <Input
                  id="label"
                  type="text"
                  value={formData.label}
                  onChange={(e) =>
                    setFormData({ ...formData, label: e.target.value })
                  }
                  placeholder="e.g., Front Desk iPad"
                  maxLength={80}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="deviceProfile">Device Profile (optional)</Label>
                {loadingProfiles ? (
                  <Skeleton className="h-10 w-full" />
                ) : (
                  <Select
                    value={formData.deviceProfileId || "__none__"}
                    onValueChange={(value) =>
                      setFormData({ ...formData, deviceProfileId: value })
                    }
                  >
                    <SelectTrigger id="deviceProfile">
                      <SelectValue placeholder="Select a device profile (optional)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">None</SelectItem>
                      {deviceProfiles.map((profile) => (
                        <SelectItem
                          key={profile.id}
                          value={profile.id.toString()}
                        >
                          {profile.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <p className="text-xs text-muted-foreground">
                  Select a profile to customize messages and questions shown on the kiosk. Manage questions in Device Profiles.
                </p>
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
                  <Link href="/admin/devices">Cancel</Link>
                </Button>
                <Button type="submit" disabled={loading} className="flex-1">
                  {loading ? "Creating..." : "Create Device"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}
