"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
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
import { adminPath } from "@/lib/config/admin-path";
import { useTheme } from "@/components/providers/theme-provider";
import Image from "next/image";
import {
  LayoutDashboard,
  MapPin,
  Smartphone,
  Star,
  LogOut,
  Tag,
  Building2,
  Users,
  User,
  Palette,
  Smile,
  Settings,
  BarChart3,
} from "lucide-react";

interface AdminLayoutProps {
  children: React.ReactNode;
}

const superAdminNavigation = [
  {
    name: "Super Admin",
    href: adminPath("/super-admin/dashboard"),
    icon: LayoutDashboard,
  },
  { name: "Vendors", href: adminPath("/super-admin/vendors"), icon: Building2 },
  { name: "Users", href: adminPath("/super-admin/users"), icon: Users },
  {
    name: "Locations",
    href: adminPath("/super-admin/locations"),
    icon: MapPin,
  },
  {
    name: "Devices",
    href: adminPath("/super-admin/devices"),
    icon: Smartphone,
  },
  {
    name: "Emoji Collections",
    href: adminPath("/emoji-collections"),
    icon: Smile,
  },
];

const vendorAdminNavigation = [
  { name: "Dashboard", href: adminPath("/analytics"), icon: LayoutDashboard },
  { name: "Users", href: adminPath("/users"), icon: Users },
  { name: "Devices", href: adminPath("/devices"), icon: Smartphone },
  { name: "Locations", href: adminPath("/locations"), icon: MapPin },
  { name: "Location Types", href: adminPath("/location-types"), icon: Tag },
  {
    name: "Device Profiles",
    href: adminPath("/device-profiles"),
    icon: Palette,
  },
  { name: "Ratings", href: adminPath("/ratings"), icon: Star },
  { name: "Settings", href: adminPath("/settings"), icon: Settings },
];

export function AdminLayout({ children }: AdminLayoutProps) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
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
    ? adminPath("/super-admin/dashboard")
    : adminPath("/analytics");

  // Show vendor selector if user has multiple vendors (and not super admin)
  const showVendorSelector =
    !isSuperAdmin && vendors.length > 1 && !vendorLoading;

  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar - Fixed to viewport */}
      <aside className="fixed left-0 top-0 h-screen w-64 bg-sidebar border-r border-sidebar-border flex flex-col z-40">
        {/* Vendor Logo Section - Top */}
        <div className="p-4 border-b border-sidebar-border flex-shrink-0 flex flex-col items-center justify-center">
          {selectedVendor?.logoUrl ? (
            <div className="relative w-32 h-32 rounded-lg overflow-hidden bg-sidebar-accent border-2 border-sidebar-border flex items-center justify-center mb-2">
              <Image
                src={selectedVendor.logoUrl}
                alt={selectedVendor.name || "Vendor logo"}
                fill
                className="object-contain p-2"
                style={{
                  filter:
                    resolvedTheme === "dark"
                      ? "brightness(0) invert(1)"
                      : "none",
                }}
              />
            </div>
          ) : (
            <div className="w-32 h-32 rounded-lg bg-sidebar-accent border-2 border-sidebar-border flex items-center justify-center mb-2">
              <Building2 className="h-16 w-16 text-sidebar-foreground/50" />
            </div>
          )}
          {/* CFBS Text - Below Logo */}
          <p className="text-sm font-medium text-sidebar-foreground/70">CFBS</p>
        </div>

        {/* User Info Section */}
        <div className="p-4 border-b border-sidebar-border flex-shrink-0">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-8 h-8 rounded-full bg-sidebar-accent flex items-center justify-center">
              <User className="h-4 w-4 text-sidebar-foreground" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-sidebar-foreground truncate">
                {session?.user?.name || "User"}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {session?.user?.email || ""}
              </p>
            </div>
          </div>
          {showVendorSelector && (
            <div className="mt-3">
              <Select
                value={selectedVendor?.id.toString() || ""}
                onValueChange={(value) => {
                  const vendor = vendors.find((v) => v.id.toString() === value);
                  if (vendor) {
                    setSelectedVendor(vendor);
                  }
                }}
              >
                <SelectTrigger className="w-full h-8 text-xs bg-sidebar-accent border-sidebar-border">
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
            </div>
          )}
        </div>

        {/* Navigation - Scrollable */}
        <nav className="flex-1 p-2 space-y-1 overflow-y-auto min-h-0">
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Button
                key={item.name}
                variant="ghost"
                asChild
                className={`w-full justify-start ${
                  isActive
                    ? "bg-sidebar-accent text-sidebar-foreground"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
                }`}
              >
                <Link href={item.href} className="flex items-center gap-2">
                  <Icon className="h-4 w-4" />
                  {item.name}
                </Link>
              </Button>
            );
          })}
        </nav>

        {/* Bottom Actions */}
        <div className="p-2 border-t border-sidebar-border space-y-1 flex-shrink-0">
          <Button
            variant="ghost"
            onClick={() => setProfileModalOpen(true)}
            className="w-full justify-start text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            <User className="h-4 w-4 mr-2" />
            Profile
          </Button>
          <Button
            variant="ghost"
            onClick={() => signOut()}
            className="w-full justify-start text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            <LogOut className="h-4 w-4 mr-2" />
            Sign Out
          </Button>
        </div>
      </aside>

      {/* Main Content - Offset for fixed sidebar */}
      <div className="flex-1 flex flex-col min-w-0 ml-64 h-screen overflow-hidden">
        <main className="flex-1 overflow-y-auto">{children}</main>
      </div>

      <ProfileModal
        open={profileModalOpen}
        onOpenChange={setProfileModalOpen}
      />
    </div>
  );
}
