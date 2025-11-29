"use client";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20;

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Building2, Users, MapPin, Smartphone } from "lucide-react";
import Link from "next/link";
import { useVendor } from "@/components/providers/vendor-context";
import { adminPath } from "@/lib/config/admin-path";

interface Vendor {
  id: number;
  name: string;
  slug: string;
  maxLocations: number | null;
  maxDevices: number | null;
  createdAt: string;
}

interface VendorStats {
  totalVendors: number;
  totalUsers: number;
  totalLocations: number;
  totalDevices: number;
}

interface SelectedVendorStats {
  locations: number;
  devices: number;
  users: number;
  ratings: number;
}

export default function SuperAdminDashboardPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const {
    selectedVendor,
    setSelectedVendor,
    vendors,
    loading: vendorsLoading,
  } = useVendor();
  const [stats, setStats] = useState<VendorStats>({
    totalVendors: 0,
    totalUsers: 0,
    totalLocations: 0,
    totalDevices: 0,
  });
  const [vendorStats, setVendorStats] = useState<SelectedVendorStats>({
    locations: 0,
    devices: 0,
    users: 0,
    ratings: 0,
  });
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
    if (session?.user?.role === "super_admin") {
      fetchData();
    }
  }, [session]);

  useEffect(() => {
    if (selectedVendor && session?.user?.role === "super_admin") {
      fetchVendorStats();
    }
  }, [selectedVendor, session]);

  const fetchData = async () => {
    try {
      const [usersRes, locationsRes, devicesRes] = await Promise.all([
        fetch("/api/super-admin/users"),
        fetch("/api/super-admin/locations"),
        fetch("/api/super-admin/devices"),
      ]);

      const usersData = await usersRes.json();
      const locationsData = await locationsRes.json();
      const devicesData = await devicesRes.json();

      setStats({
        totalVendors: vendors.length,
        totalUsers: Array.isArray(usersData) ? usersData.length : 0,
        totalLocations: Array.isArray(locationsData) ? locationsData.length : 0,
        totalDevices: Array.isArray(devicesData) ? devicesData.length : 0,
      });
    } catch (error) {
      console.error("Failed to fetch dashboard data:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchVendorStats = async () => {
    if (!selectedVendor) return;

    try {
      const [locationsRes, devicesRes, usersRes, ratingsRes] =
        await Promise.all([
          fetch(`/api/super-admin/locations?vendorId=${selectedVendor.id}`),
          fetch(`/api/super-admin/devices?vendorId=${selectedVendor.id}`),
          fetch(`/api/super-admin/users?vendorId=${selectedVendor.id}`),
          fetch(`/api/ratings?vendorId=${selectedVendor.id}`),
        ]);

      const locationsData = await locationsRes.json();
      const devicesData = await devicesRes.json();
      const usersData = await usersRes.json();
      const ratingsData = await ratingsRes.json();

      setVendorStats({
        locations: Array.isArray(locationsData) ? locationsData.length : 0,
        devices: Array.isArray(devicesData) ? devicesData.length : 0,
        users: Array.isArray(usersData) ? usersData.length : 0,
        ratings: Array.isArray(ratingsData) ? ratingsData.length : 0,
      });
    } catch (error) {
      console.error("Failed to fetch vendor stats:", error);
    }
  };

  if (status === "loading" || loading || vendorsLoading) {
    return (
      <AdminLayout>
        <PageHeader title="Super Admin Dashboard" />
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
      <PageHeader title="Super Admin Dashboard" />
      <div className="px-6 py-6">
        {/* Vendor Selection */}
        <Card className="mb-8 border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>Select Vendor</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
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
              {selectedVendor && (
                <div className="text-sm text-muted-foreground">
                  Managing:{" "}
                  <span className="font-medium">{selectedVendor.name}</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Overall Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <Card className="border border-border">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 border-b border-border">
              <CardTitle className="text-sm font-medium">
                Total Vendors
              </CardTitle>
              <Building2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalVendors}</div>
            </CardContent>
          </Card>
          <Card className="border border-border">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 border-b border-border">
              <CardTitle className="text-sm font-medium">Total Users</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalUsers}</div>
            </CardContent>
          </Card>
          <Card className="border border-border">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 border-b border-border">
              <CardTitle className="text-sm font-medium">
                Total Locations
              </CardTitle>
              <MapPin className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalLocations}</div>
            </CardContent>
          </Card>
          <Card className="border border-border">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 border-b border-border">
              <CardTitle className="text-sm font-medium">
                Total Devices
              </CardTitle>
              <Smartphone className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalDevices}</div>
            </CardContent>
          </Card>
        </div>

        {/* Selected Vendor Stats */}
        {selectedVendor && (
          <Card className="mb-8 border border-border">
            <CardHeader className="border-b border-border">
              <CardTitle>{selectedVendor.name} Statistics</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <div>
                  <p className="text-sm text-muted-foreground mb-1">
                    Locations
                  </p>
                  <p className="text-2xl font-bold">{vendorStats.locations}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Devices</p>
                  <p className="text-2xl font-bold">{vendorStats.devices}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Users</p>
                  <p className="text-2xl font-bold">{vendorStats.users}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Ratings</p>
                  <p className="text-2xl font-bold">{vendorStats.ratings}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Quick Actions */}
        <Card className="mb-8 border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>Quick Actions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <Button asChild>
                <Link href="/admin/super-admin/vendors">
                  <Building2 className="h-4 w-4 mr-2" />
                  Manage Vendors
                </Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/admin/super-admin/users">
                  <Users className="h-4 w-4 mr-2" />
                  Manage Users
                </Link>
              </Button>
              {selectedVendor && (
                <>
                  <Button asChild variant="outline" className="border-border">
                    <Link href="/admin/super-admin/locations">
                      <MapPin className="h-4 w-4 mr-2" />
                      Manage Locations
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="border-border">
                    <Link href="/admin/super-admin/devices">
                      <Smartphone className="h-4 w-4 mr-2" />
                      Manage Devices
                    </Link>
                  </Button>
                </>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Recent Vendors */}
        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>Vendors Overview</CardTitle>
          </CardHeader>
          <CardContent>
            {vendors.length === 0 ? (
              <p className="text-muted-foreground">No vendors found</p>
            ) : (
              <div className="space-y-4">
                {vendors.slice(0, 5).map((vendor) => (
                  <div
                    key={vendor.id}
                    className="flex items-center justify-between p-4 border border-border rounded-lg"
                  >
                    <div>
                      <p className="font-medium">{vendor.name}</p>
                      <p className="text-sm text-muted-foreground">
                        Slug: {vendor.slug}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Max Locations: {vendor.maxLocations ?? "Unlimited"} |
                        Max Devices: {vendor.maxDevices ?? "Unlimited"}
                      </p>
                    </div>
                    <Button asChild variant="outline" size="sm" className="border-border">
                      <Link href={`/admin/super-admin/vendors`}>View</Link>
                    </Button>
                  </div>
                ))}
                {vendors.length > 5 && (
                  <Button asChild variant="outline" className="w-full border-border">
                    <Link href="/admin/super-admin/vendors">
                      View All Vendors
                    </Link>
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}
