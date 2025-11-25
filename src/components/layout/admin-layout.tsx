"use client";

import { useState } from "react";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useVendor } from "@/components/providers/vendor-context";
import { ProfileModal } from "@/components/layout/profile-modal";
import {
  LayoutDashboard,
  MapPin,
  Smartphone,
  Star,
  LogOut,
  Tag,
  FileText,
  Building2,
  Users,
  User,
} from "lucide-react";

interface AdminLayoutProps {
  children: React.ReactNode;
}

const superAdminNavigation = [
  {
    name: "Super Admin",
    href: "/admin/super-admin/dashboard",
    icon: LayoutDashboard,
  },
  { name: "Vendors", href: "/admin/super-admin/vendors", icon: Building2 },
  { name: "Users", href: "/admin/super-admin/users", icon: Users },
  { name: "Locations", href: "/admin/super-admin/locations", icon: MapPin },
  { name: "Devices", href: "/admin/super-admin/devices", icon: Smartphone },
];

const vendorAdminNavigation = [
  { name: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
  { name: "Devices", href: "/admin/devices", icon: Smartphone },
  { name: "Locations", href: "/admin/locations", icon: MapPin },
  { name: "Location Types", href: "/admin/location-types", icon: Tag },
  { name: "Ratings", href: "/admin/ratings", icon: Star },
  { name: "Reports", href: "/admin/reports", icon: FileText },
];

export function AdminLayout({ children }: AdminLayoutProps) {
  const { data: session } = useSession();
  const {
    selectedVendor,
    setSelectedVendor,
    vendors,
    loading: vendorLoading,
  } = useVendor();
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const isSuperAdmin = session?.user?.role === "super_admin";
  const navigation = isSuperAdmin
    ? superAdminNavigation
    : vendorAdminNavigation;
  const dashboardHref = isSuperAdmin
    ? "/admin/super-admin/dashboard"
    : "/admin/dashboard";

  // Show vendor selector if user has multiple vendors (and not super admin)
  const showVendorSelector =
    !isSuperAdmin && vendors.length > 1 && !vendorLoading;

  return (
    <div className="min-h-screen bg-background">
      <nav className="border-b bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <div className="flex items-center gap-8">
              <Link href={dashboardHref} className="text-xl font-bold">
                EYE CARE | CRP
              </Link>
              <div className="hidden md:flex items-center gap-1">
                {navigation.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Button key={item.name} variant="ghost" asChild>
                      <Link
                        href={item.href}
                        className="flex items-center gap-2"
                      >
                        <Icon className="h-4 w-4" />
                        {item.name}
                      </Link>
                    </Button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center gap-4">
              {showVendorSelector && (
                <Select
                  value={selectedVendor?.id.toString() || ""}
                  onValueChange={(value) => {
                    const vendor = vendors.find(
                      (v) => v.id.toString() === value
                    );
                    if (vendor) {
                      setSelectedVendor(vendor);
                    }
                  }}
                >
                  <SelectTrigger className="w-[200px]">
                    <SelectValue placeholder="Select Vendor">
                      {selectedVendor?.name || "Select Vendor"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {vendors.map((vendor) => (
                      <SelectItem key={vendor.id} value={vendor.id.toString()}>
                        {vendor.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Button
                variant="ghost"
                onClick={() => setProfileModalOpen(true)}
                className="flex items-center gap-2"
              >
                <User className="h-4 w-4" />
                Profile
              </Button>
              <Button variant="ghost" onClick={() => signOut()}>
                <LogOut className="h-4 w-4 mr-2" />
                Sign Out
              </Button>
            </div>
          </div>
        </div>
      </nav>
      <main>{children}</main>
      <ProfileModal
        open={profileModalOpen}
        onOpenChange={setProfileModalOpen}
      />
    </div>
  );
}
