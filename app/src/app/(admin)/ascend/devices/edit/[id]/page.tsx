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
import { LocationSelector } from "@/components/ui/location-selector";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { adminPath } from "@/lib/config/admin-path";

interface Location {
  id: number;
  name: string;
  parentId: number | null;
  type: {
    id: number;
    name: string;
  };
}

interface Device {
  id: number;
  label: string;
  locationId: number;
  active: boolean;
  deviceProfileId: number | null;
}

interface DeviceProfile {
  id: number;
  name: string;
}

export default function EditDevicePage() {
  const router = useRouter();
  const params = useParams();
  const deviceId = params.id as string;

  const [device, setDevice] = useState<Device | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [deviceProfiles, setDeviceProfiles] = useState<DeviceProfile[]>([]);
  const [formData, setFormData] = useState({
    locationId: "",
    label: "",
    deviceProfileId: "",
  });
  const [loading, setLoading] = useState(false);
  const [loadingDevice, setLoadingDevice] = useState(true);
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchDevice();
    fetchLocations();
    fetchDeviceProfiles();
  }, [deviceId]);

  const fetchDevice = async () => {
    try {
      const res = await fetch("/api/devices");
      if (!res.ok) throw new Error("Failed to fetch devices");
      const devices = await res.json();
      const foundDevice = devices.find(
        (d: Device) => d.id === parseInt(deviceId)
      );
      if (!foundDevice) {
        setError("Device not found");
        return;
      }
      setDevice(foundDevice);
      setFormData({
        locationId: foundDevice.locationId.toString(),
        label: foundDevice.label,
        deviceProfileId: foundDevice.deviceProfileId?.toString() || "__none__",
      });
    } catch (error) {
      console.error("Failed to fetch device:", error);
      setError("Failed to load device");
    } finally {
      setLoadingDevice(false);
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

  const fetchDeviceProfiles = async () => {
    try {
      const res = await fetch("/api/device-profiles");
      const data = await res.json();
      setDeviceProfiles(data);
    } catch (error) {
      console.error("Failed to fetch device profiles:", error);
    } finally {
      setLoadingProfiles(false);
    }
  };


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/devices", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: parseInt(deviceId),
          locationId: parseInt(formData.locationId),
          label: formData.label,
          deviceProfileId: formData.deviceProfileId && formData.deviceProfileId !== "__none__" ? parseInt(formData.deviceProfileId) : null,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update device");
      }

      router.push(adminPath("/devices"));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (loadingDevice) {
    return (
      <AdminLayout>
        <PageHeader
          title="Edit Device"
          backHref="/admin/devices"
          backLabel="Back to Devices"
        />
        <div className="px-6 py-6">
          <Card className="border border-border">
            <CardHeader className="border-b border-border">
              <CardTitle>Edit Device</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            </CardContent>
          </Card>
        </div>
      </AdminLayout>
    );
  }

  if (!device) {
    return (
      <AdminLayout>
        <PageHeader
          title="Edit Device"
          backHref="/admin/devices"
          backLabel="Back to Devices"
        />
        <div className="px-6 py-6">
          <Card className="border border-border">
            <CardHeader className="border-b border-border">
              <CardTitle>Edit Device</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
                {error || "Device not found"}
              </div>
              <div className="mt-4">
                <Button asChild variant="outline" className="border-border">
                  <Link href="/admin/devices">Back to Devices</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <PageHeader
        title="Edit Device"
        backHref="/admin/devices"
        backLabel="Back to Devices"
      />
      <div className="px-6 py-6">
        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>Edit Device</CardTitle>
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
                    currentLocationId={device?.locationId}
                    required
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  Only sub-locations can have devices. Primary level locations cannot have devices.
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
                        <SelectItem key={profile.id} value={profile.id.toString()}>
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
                  {loading ? "Updating..." : "Update Device"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}
