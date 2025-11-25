"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Building2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

interface Vendor {
  id: number;
  name: string;
  slug: string;
  maxLocations: number | null;
  maxDevices: number | null;
  createdAt: string;
  updatedAt: string;
}

export default function VendorsPage() {
  const { data: session } = useSession();
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [loading, setLoading] = useState(true);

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

  return (
    <AdminLayout>
      <PageHeader title="My Vendor" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
        {loading ? (
          <Skeleton className="h-64" />
        ) : !vendor ? (
          <Card>
            <CardContent className="py-12 text-center">
              <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">
                No vendor assigned to your account
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>{vendor.name}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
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
