"use client";

import { useState, useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Building2, Upload, Loader2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import Image from "next/image";

interface Vendor {
  id: number;
  name: string;
  slug: string;
  maxLocations: number | null;
  maxDevices: number | null;
  logoUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export default function VendorsPage() {
  const { data: session } = useSession();
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchVendor();
  }, [session]);

  const fetchVendor = async () => {
    try {
      // Get current user's vendor
      const vendorId = session?.user?.vendorId;
      if (!vendorId) {
        setLoading(false);
        return;
      }

      const res = await fetch("/api/vendors");
      if (res.ok) {
        const data = await res.json();
        const vendors = Array.isArray(data) ? data : [];
        const userVendor = vendors.find(
          (v: Vendor) => v.id.toString() === vendorId
        );
        setVendor(userVendor || null);
      }
    } catch (error) {
      console.error("Failed to fetch vendor:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !vendor) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/vendors", {
        method: "POST",
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        setVendor((prev) =>
          prev ? { ...prev, logoUrl: data.logoUrl } : null
        );
      } else {
        const error = await res.json();
        alert(error.error || "Failed to upload logo");
      }
    } catch (error) {
      console.error("Failed to upload logo:", error);
      alert("Failed to upload logo");
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  return (
    <AdminLayout>
      <PageHeader title="My Vendor" />
      <div className="px-6 py-6">
        {loading ? (
          <Skeleton className="h-64" />
        ) : !vendor ? (
          <Card className="border border-border">
            <CardContent className="py-12 text-center">
              <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">
                No vendor assigned to your account
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card className="border border-border">
            <CardHeader className="border-b border-border">
              <CardTitle>{vendor.name}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {/* Logo Section */}
                <div className="space-y-2">
                  <Label className="text-sm">Logo</Label>
                  <div className="flex items-center gap-4">
                    <div className="relative w-24 h-24 rounded-lg overflow-hidden bg-muted border-2 border-border flex items-center justify-center">
                      {vendor.logoUrl ? (
                        <Image
                          src={vendor.logoUrl}
                          alt={vendor.name}
                          fill
                          className="object-cover"
                        />
                      ) : (
                        <Building2 className="h-12 w-12 text-muted-foreground" />
                      )}
                    </div>
                    <div className="flex-1">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="hidden"
                        id="vendor-logo-upload"
                      />
                      <Button
                        variant="outline"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                        className="w-full sm:w-auto"
                      >
                        {uploading ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            Uploading...
                          </>
                        ) : (
                          <>
                            <Upload className="h-4 w-4 mr-2" />
                            {vendor.logoUrl ? "Update Logo" : "Upload Logo"}
                          </>
                        )}
                      </Button>
                      <p className="text-xs text-muted-foreground mt-1">
                        JPG, PNG or GIF. Max size 5MB.
                      </p>
                    </div>
                  </div>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Slug</p>
                  <p className="font-mono text-sm">{vendor.slug}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Max Locations</p>
                  <p className="text-sm font-medium">
                    {vendor.maxLocations === null
                      ? "Unlimited"
                      : vendor.maxLocations}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Max Devices</p>
                  <p className="text-sm font-medium">
                    {vendor.maxDevices === null
                      ? "Unlimited"
                      : vendor.maxDevices}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Created</p>
                  <p className="text-sm">
                    {new Date(vendor.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}
