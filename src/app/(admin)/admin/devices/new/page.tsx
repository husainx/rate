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

interface Location {
  id: number;
  name: string;
  type: {
    id: number;
    name: string;
  };
}

export default function NewDevicePage() {
  const router = useRouter();
  const { selectedVendor } = useVendor();
  const [locations, setLocations] = useState<Location[]>([]);
  const [formData, setFormData] = useState({
    locationId: "",
    label: "",
  });
  const [loading, setLoading] = useState(false);
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (selectedVendor) {
      fetch(`/api/locations?vendorId=${selectedVendor.id}`)
        .then((res) => res.json())
        .then((data) => setLocations(data))
        .catch(console.error)
        .finally(() => setLoadingLocations(false));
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
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
        <Card>
          <CardHeader>
            <CardTitle>Create New Device</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="location">Location</Label>
                {loadingLocations ? (
                  <Skeleton className="h-10 w-full" />
                ) : (
                  <Select
                    value={formData.locationId}
                    onValueChange={(value) =>
                      setFormData({ ...formData, locationId: value })
                    }
                    required
                  >
                    <SelectTrigger id="location">
                      <SelectValue placeholder="Select a location" />
                    </SelectTrigger>
                    <SelectContent>
                      {locations.map((loc) => (
                        <SelectItem key={loc.id} value={loc.id.toString()}>
                          {loc.name} ({loc.type.name})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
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
