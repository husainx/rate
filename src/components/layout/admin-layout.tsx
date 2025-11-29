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
    href: "/admin/super-admin/dashboard",
    icon: LayoutDashboard,
  },
  { name: "Vendors", href: "/admin/super-admin/vendors", icon: Building2 },
  { name: "Users", href: "/admin/super-admin/users", icon: Users },
  { name: "Locations", href: "/admin/super-admin/locations", icon: MapPin },
  { name: "Devices", href: "/admin/super-admin/devices", icon: Smartphone },
  { name: "Emoji Collections", href: "/admin/emoji-collections", icon: Smile },
];

const vendorAdminNavigation = [
  { name: "Dashboard", href: "/admin/analytics", icon: LayoutDashboard },
  { name: "Users", href: "/admin/users", icon: Users },
  { name: "Devices", href: "/admin/devices", icon: Smartphone },
  { name: "Locations", href: "/admin/locations", icon: MapPin },
  { name: "Location Types", href: "/admin/location-types", icon: Tag },
  { name: "Device Profiles", href: "/admin/device-profiles", icon: Palette },
  { name: "Ratings", href: "/admin/ratings", icon: Star },
  { name: "Settings", href: "/admin/settings", icon: Settings },
];

export function AdminLayout({ children }: AdminLayoutProps) {
  const { data: session } = useSession();
  const pathname = usePathname();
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
    : "/admin/analytics";

  // Show vendor selector if user has multiple vendors (and not super admin)
  const showVendorSelector =
    !isSuperAdmin && vendors.length > 1 && !vendorLoading;

  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar - Fixed to viewport */}
      <aside className="fixed left-0 top-0 h-screen w-64 bg-sidebar border-r border-sidebar-border flex flex-col z-40">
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
