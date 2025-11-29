"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Plus,
  Building2,
  Edit,
  Copy,
  Check,
  Eye,
  EyeOff,
  Upload,
  Loader2,
  Folder,
  RefreshCw,
  Image as ImageIcon,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import Image from "next/image";
import { useRef } from "react";
import { adminPath } from "@/lib/config/admin-path";

interface EmojiCollection {
  id: number;
  name: string;
  description: string | null;
}

interface Vendor {
  id: number;
  name: string;
  slug: string;
  maxLocations: number | null;
  maxDevices: number | null;
  logoUrl: string | null;
  emojiPackId: number | null;
  emojiPack: EmojiCollection | null;
  pin: string | null;
  createdAt: string;
  updatedAt: string;
  vendorAdmin?: {
    id: number;
    name: string | null;
    email: string;
  } | null;
}

export default function SuperAdminVendorsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    slug: "",
    maxLocations: "" as string | number,
    maxDevices: "" as string | number,
    emojiPackId: "" as string | number,
    pin: "",
    userOption: "new" as "new" | "existing",
    existingUserId: "" as string | number,
    vendorAdminUserId: "" as string | number,
  });
  const [users, setUsers] = useState<
    Array<{ id: number; name: string | null; email: string; role?: string }>
  >([]);
  const [collections, setCollections] = useState<EmojiCollection[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [createdAdminUser, setCreatedAdminUser] = useState<{
    name: string;
    email: string;
    password?: string;
    role: string;
    existingUser?: boolean;
  } | null>(null);
  const [isCredentialsDialogOpen, setIsCredentialsDialogOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState<number | null>(null);
  const [showPin, setShowPin] = useState(false);
  const [showLogoSelector, setShowLogoSelector] = useState<number | null>(null);
  const [availableLogos, setAvailableLogos] = useState<
    Array<{
      path: string;
      url: string;
      name: string;
      size?: number;
      modified?: Date;
    }>
  >([]);
  const [loadingLogos, setLoadingLogos] = useState(false);
  const fileInputRefs = useRef<{ [key: number]: HTMLInputElement | null }>({});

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
      fetchVendors();
      fetchUsers();
      fetchCollections();
    }
  }, [session]);

  const fetchCollections = async () => {
    try {
      const res = await fetch("/api/emoji-collections");
      if (res.ok) {
        const data = await res.json();
        setCollections(data);
      }
    } catch (error) {
      console.error("Failed to fetch emoji collections:", error);
    }
  };

  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await fetch("/api/super-admin/users");
      if (res.ok) {
        const data = await res.json();
        setUsers(Array.isArray(data) ? data : []);
      }
    } catch (error) {
      console.error("Failed to fetch users:", error);
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchVendors = async () => {
    try {
      const res = await fetch("/api/vendors");
      if (res.ok) {
        const data = await res.json();
        setVendors(Array.isArray(data) ? data : []);
      }
    } catch (error) {
      console.error("Failed to fetch vendors:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenDialog = (vendor?: Vendor) => {
    if (vendor) {
      setEditingVendor(vendor);
      setFormData({
        name: vendor.name,
        slug: vendor.slug,
        maxLocations: vendor.maxLocations ?? "",
        maxDevices: vendor.maxDevices ?? "",
        emojiPackId: vendor.emojiPackId ?? "",
        pin: vendor.pin ?? "",
        userOption: "new",
        existingUserId: "",
        vendorAdminUserId: vendor.vendorAdmin?.id ?? "",
      });
    } else {
      setEditingVendor(null);
      setFormData({
        name: "",
        slug: "",
        maxLocations: "",
        maxDevices: "",
        emojiPackId: "",
        pin: "",
        userOption: "new",
        existingUserId: "",
        vendorAdminUserId: "",
      });
    }
    setIsDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setIsDialogOpen(false);
    setEditingVendor(null);
    setFormData({
      name: "",
      slug: "",
      maxLocations: "",
      maxDevices: "",
      emojiPackId: "",
      pin: "",
      userOption: "new",
      existingUserId: "",
      vendorAdminUserId: "",
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate existing user selection
    if (
      !editingVendor &&
      formData.userOption === "existing" &&
      !formData.existingUserId
    ) {
      alert("Please select an existing user");
      return;
    }

    try {
      const url = "/api/vendors";
      const method = editingVendor ? "PUT" : "POST";
      const body = {
        ...(editingVendor ? { id: editingVendor.id } : {}),
        name: formData.name,
        slug: formData.slug,
        maxLocations:
          formData.maxLocations === "" ? null : Number(formData.maxLocations),
        maxDevices:
          formData.maxDevices === "" ? null : Number(formData.maxDevices),
        emojiPackId:
          formData.emojiPackId === "" ? null : Number(formData.emojiPackId),
        pin: formData.pin === "" ? null : formData.pin,
        ...(!editingVendor
          ? {
              userOption: formData.userOption,
              existingUserId:
                formData.userOption === "existing" && formData.existingUserId
                  ? Number(formData.existingUserId)
                  : undefined,
            }
          : {}),
        ...(editingVendor && formData.vendorAdminUserId
          ? {
              vendorAdminUserId: Number(formData.vendorAdminUserId),
            }
          : {}),
      };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        const data = await res.json();
        await fetchVendors();
        handleCloseDialog();

        // If creating a new vendor, show admin user credentials
        if (!editingVendor && data.adminUser) {
          setCreatedAdminUser(data.adminUser);
          setIsCredentialsDialogOpen(true);
        }
      } else {
        const error = await res.json();
        alert(error.error || "Failed to save vendor");
      }
    } catch (error) {
      console.error("Failed to save vendor:", error);
      alert("Failed to save vendor");
    }
  };

  const generateSlug = (name: string) => {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  };

  const handleNameChange = (name: string) => {
    setFormData({
      ...formData,
      name,
      slug: editingVendor ? formData.slug : generateSlug(name),
    });
  };

  const loadAvailableLogos = async () => {
    setLoadingLogos(true);
    try {
      const res = await fetch("/api/vendor-logos");
      if (res.ok) {
        const logos = await res.json();
        setAvailableLogos(logos);
      } else {
        console.error("Failed to load available logos");
      }
    } catch (error) {
      console.error("Failed to load available logos:", error);
    } finally {
      setLoadingLogos(false);
    }
  };

  const handleSelectLogo = (vendorId: number, logoUrl: string) => {
    setUploadingLogo(vendorId);
    setShowLogoSelector(null);

    fetch("/api/vendors", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: vendorId,
        logoUrl: logoUrl,
      }),
    })
      .then(async (res) => {
        if (res.ok) {
          const data = await res.json();
          setVendors((prev) =>
            prev.map((v) =>
              v.id === vendorId ? { ...v, logoUrl: data.logoUrl } : v
            )
          );
        } else {
          const error = await res.json();
          alert(error.error || "Failed to update logo");
        }
      })
      .catch((error) => {
        console.error("Failed to update logo:", error);
        alert("Failed to update logo");
      })
      .finally(() => {
        setUploadingLogo(null);
      });
  };

  const handleLogoUpload = async (
    vendorId: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingLogo(vendorId);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("vendorId", vendorId.toString());

      const res = await fetch("/api/vendors", {
        method: "POST",
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        // Update the vendor in the list
        setVendors((prev) =>
          prev.map((v) =>
            v.id === vendorId ? { ...v, logoUrl: data.logoUrl } : v
          )
        );
        // Refresh available logos
        loadAvailableLogos();
      } else {
        const error = await res.json();
        alert(error.error || "Failed to upload logo");
      }
    } catch (error) {
      console.error("Failed to upload logo:", error);
      alert("Failed to upload logo");
    } finally {
      setUploadingLogo(null);
      if (fileInputRefs.current[vendorId]) {
        fileInputRefs.current[vendorId]!.value = "";
      }
    }
  };

  const openLogoSelector = (vendorId: number) => {
    setShowLogoSelector(vendorId);
    loadAvailableLogos();
  };

  // Copy button component
  const CopyButton = ({ value }: { value: string }) => {
    const [copied, setCopied] = useState(false);

    const handleCopy = async () => {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    };

    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleCopy}
        className="h-9 w-9 p-0 border-border"
      >
        {copied ? (
          <Check className="h-4 w-4 text-green-600" />
        ) : (
          <Copy className="h-4 w-4" />
        )}
      </Button>
    );
  };

  if (status === "loading" || loading) {
    return (
      <AdminLayout>
        <PageHeader title="Vendor Management" />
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
      <PageHeader title="Vendor Management" />
      <div className="px-6 py-6">
        <div className="flex justify-between items-center mb-6">
          <p className="text-muted-foreground">
            Manage vendors and their associated locations, devices, and ratings.
          </p>
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => handleOpenDialog()}>
                <Plus className="h-4 w-4 mr-2" />
                Add Vendor
              </Button>
            </DialogTrigger>
            <DialogContent>
              <form onSubmit={handleSubmit}>
                <DialogHeader>
                  <DialogTitle>
                    {editingVendor ? "Edit Vendor" : "Create Vendor"}
                  </DialogTitle>
                  <DialogDescription>
                    {editingVendor
                      ? "Update vendor information."
                      : "Create a new vendor to organize locations and devices."}
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="grid gap-2">
                    <Label htmlFor="name">Name</Label>
                    <Input
                      id="name"
                      value={formData.name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      placeholder="Vendor name"
                      required
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="slug">Slug</Label>
                    <Input
                      id="slug"
                      value={formData.slug}
                      onChange={(e) =>
                        setFormData({ ...formData, slug: e.target.value })
                      }
                      placeholder="vendor-slug"
                      pattern="^[a-z0-9-]+$"
                      required
                    />
                    <p className="text-xs text-muted-foreground">
                      Lowercase letters, numbers, and hyphens only
                    </p>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="maxLocations">Max Locations</Label>
                    <Input
                      id="maxLocations"
                      type="number"
                      min="1"
                      value={formData.maxLocations}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          maxLocations: e.target.value || "",
                        })
                      }
                      placeholder="Unlimited (leave empty)"
                    />
                    <p className="text-xs text-muted-foreground">
                      Maximum number of locations this vendor can manage. Leave
                      empty for unlimited.
                    </p>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="maxDevices">Max Devices</Label>
                    <Input
                      id="maxDevices"
                      type="number"
                      min="1"
                      value={formData.maxDevices}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          maxDevices: e.target.value || "",
                        })
                      }
                      placeholder="Unlimited (leave empty)"
                    />
                    <p className="text-xs text-muted-foreground">
                      Maximum number of devices this vendor can manage. Leave
                      empty for unlimited.
                    </p>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="emojiPackId">Emoji Pack</Label>
                    <Select
                      value={
                        formData.emojiPackId
                          ? formData.emojiPackId.toString()
                          : "none"
                      }
                      onValueChange={(value) =>
                        setFormData({
                          ...formData,
                          emojiPackId: value === "none" ? "" : Number(value),
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select an emoji pack" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        {collections.map((collection) => (
                          <SelectItem
                            key={collection.id}
                            value={collection.id.toString()}
                          >
                            {collection.name}
                            {collection.description &&
                              ` - ${collection.description}`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Select an emoji pack to display on this vendor's kiosk
                      ratings. Manage collections in{" "}
                      <a
                        href="/admin/emoji-collections"
                        className="text-primary hover:underline"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Emoji Collections
                      </a>
                      .
                    </p>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="pin">Kiosk Exit PIN</Label>
                    <div className="relative">
                      <Input
                        id="pin"
                        type={showPin ? "text" : "password"}
                        value={formData.pin}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            pin: e.target.value,
                          })
                        }
                        placeholder="Leave empty to disable PIN"
                        maxLength={20}
                        className="pr-10"
                      />
                      {formData.pin && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                          onClick={() => setShowPin(!showPin)}
                        >
                          {showPin ? (
                            <EyeOff className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <Eye className="h-4 w-4 text-muted-foreground" />
                          )}
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      PIN required to exit kiosk mode. Users can click the
                      vendor logo 10 times rapidly to prompt for this PIN. Leave
                      empty to disable PIN requirement.
                    </p>
                  </div>
                  {editingVendor && (
                    <div className="grid gap-2">
                      <Label htmlFor="vendorAdminUserId">Vendor Admin</Label>
                      <Select
                        value={
                          formData.vendorAdminUserId
                            ? formData.vendorAdminUserId.toString()
                            : "none"
                        }
                        onValueChange={(value) =>
                          setFormData({
                            ...formData,
                            vendorAdminUserId:
                              value === "none" ? "" : Number(value),
                          })
                        }
                        disabled={loadingUsers}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select vendor admin" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">None</SelectItem>
                          {users.map((user) => (
                            <SelectItem
                              key={user.id}
                              value={user.id.toString()}
                            >
                              {user.name || user.email} ({user.email})
                              {user.role && ` - ${user.role}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Select a user to assign as vendor admin for this vendor.
                      </p>
                    </div>
                  )}
                  {!editingVendor && (
                    <>
                      <div className="grid gap-2">
                        <Label htmlFor="userOption">Admin User</Label>
                        <Select
                          value={formData.userOption}
                          onValueChange={(value: "new" | "existing") =>
                            setFormData({
                              ...formData,
                              userOption: value,
                              existingUserId:
                                value === "new" ? "" : formData.existingUserId,
                            })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="new">Create New User</SelectItem>
                            <SelectItem value="existing">
                              Use Existing User
                            </SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                          Choose to create a new vendor admin user or associate
                          an existing user with this vendor.
                        </p>
                      </div>
                      {formData.userOption === "existing" && (
                        <div className="grid gap-2">
                          <Label htmlFor="existingUserId">Select User</Label>
                          <Select
                            value={formData.existingUserId.toString()}
                            onValueChange={(value) =>
                              setFormData({
                                ...formData,
                                existingUserId: value ? Number(value) : "",
                              })
                            }
                            disabled={loadingUsers}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select a user" />
                            </SelectTrigger>
                            <SelectContent>
                              {users.map((user) => (
                                <SelectItem
                                  key={user.id}
                                  value={user.id.toString()}
                                >
                                  {user.name || user.email} ({user.email})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {users.length === 0 && !loadingUsers && (
                            <p className="text-xs text-muted-foreground">
                              No users available. Create a new user instead.
                            </p>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleCloseDialog}
                    className="border-border"
                  >
                    Cancel
                  </Button>
                  <Button type="submit">
                    {editingVendor ? "Update" : "Create"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          {/* Credentials Dialog */}
          <Dialog
            open={isCredentialsDialogOpen}
            onOpenChange={setIsCredentialsDialogOpen}
          >
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Vendor Admin User Created</DialogTitle>
                <DialogDescription>
                  A vendor admin user has been created. Please save these
                  credentials securely.
                </DialogDescription>
              </DialogHeader>
              {createdAdminUser && (
                <div className="space-y-4 py-4">
                  <div className="grid gap-2">
                    <Label className="text-sm font-medium">Name</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        value={createdAdminUser.name}
                        readOnly
                        className="font-mono text-sm"
                      />
                      <CopyButton value={createdAdminUser.name} />
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label className="text-sm font-medium">Email</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        value={createdAdminUser.email}
                        readOnly
                        className="font-mono text-sm"
                      />
                      <CopyButton value={createdAdminUser.email} />
                    </div>
                  </div>
                  {createdAdminUser.password && (
                    <div className="grid gap-2">
                      <Label className="text-sm font-medium">Password</Label>
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Input
                            value={createdAdminUser.password}
                            readOnly
                            type={showPassword ? "text" : "password"}
                            className="font-mono text-sm pr-10"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                            onClick={() => setShowPassword(!showPassword)}
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                        <CopyButton value={createdAdminUser.password} />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        This password is only shown once. Please save it
                        securely.
                      </p>
                    </div>
                  )}
                  {createdAdminUser.existingUser && (
                    <div className="rounded-md bg-muted p-3">
                      <p className="text-sm text-muted-foreground">
                        This user has been associated with the vendor. No
                        password is needed as the user already exists.
                      </p>
                    </div>
                  )}
                  <div className="grid gap-2">
                    <Label className="text-sm font-medium">Role</Label>
                    <Input
                      value={createdAdminUser.role}
                      readOnly
                      className="font-mono text-sm"
                    />
                  </div>
                </div>
              )}
              <DialogFooter>
                <Button onClick={() => setIsCredentialsDialogOpen(false)}>
                  Close
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...Array(6)].map((_, i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
        ) : vendors.length === 0 ? (
          <Card className="border border-border">
            <CardContent className="py-12 text-center">
              <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">No vendors found</p>
              <Button className="mt-4" onClick={() => handleOpenDialog()}>
                <Plus className="h-4 w-4 mr-2" />
                Create First Vendor
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {vendors.map((vendor) => (
              <Card key={vendor.id} className="border border-border">
                <CardHeader className="border-b border-border">
                  <CardTitle className="flex items-center justify-between">
                    <span>{vendor.name}</span>
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenDialog(vendor)}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {/* Logo Section */}
                    <div className="space-y-2">
                      <Label className="text-sm">Logo</Label>
                      <div className="flex items-center gap-4">
                        <div className="relative w-20 h-20 rounded-lg overflow-hidden bg-muted border-2 border-border flex items-center justify-center">
                          {vendor.logoUrl ? (
                            <Image
                              src={vendor.logoUrl}
                              alt={vendor.name}
                              fill
                              className="object-cover"
                            />
                          ) : (
                            <Building2 className="h-10 w-10 text-muted-foreground" />
                          )}
                        </div>
                        <div className="flex-1 space-y-2">
                          <input
                            ref={(el) => {
                              fileInputRefs.current[vendor.id] = el;
                            }}
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleLogoUpload(vendor.id, e)}
                            className="hidden"
                            id={`logo-upload-${vendor.id}`}
                          />
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                fileInputRefs.current[vendor.id]?.click()
                              }
                              disabled={uploadingLogo === vendor.id}
                              className="flex-1"
                            >
                              {uploadingLogo === vendor.id ? (
                                <>
                                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                  Uploading...
                                </>
                              ) : (
                                <>
                                  <Upload className="h-4 w-4 mr-2" />
                                  Upload
                                </>
                              )}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openLogoSelector(vendor.id)}
                              disabled={uploadingLogo === vendor.id}
                              className="flex-1"
                            >
                              <Folder className="h-4 w-4 mr-2" />
                              Select
                            </Button>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            JPG, PNG or GIF. Max 5MB.
                          </p>
                        </div>
                      </div>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Slug</p>
                      <p className="font-mono text-sm">{vendor.slug}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">
                        Max Locations
                      </p>
                      <p className="text-sm font-medium">
                        {vendor.maxLocations === null
                          ? "Unlimited"
                          : vendor.maxLocations}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">
                        Max Devices
                      </p>
                      <p className="text-sm font-medium">
                        {vendor.maxDevices === null
                          ? "Unlimited"
                          : vendor.maxDevices}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">
                        Emoji Pack
                      </p>
                      <p className="text-sm font-medium">
                        {vendor.emojiPack
                          ? vendor.emojiPack.name
                          : "Not assigned"}
                      </p>
                      {vendor.emojiPack?.description && (
                        <p className="text-xs text-muted-foreground">
                          {vendor.emojiPack.description}
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Created</p>
                      <p className="text-sm">
                        {new Date(vendor.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    {vendor.vendorAdmin && (
                      <div>
                        <p className="text-sm text-muted-foreground">
                          Vendor Admin
                        </p>
                        <p className="text-sm font-medium">
                          {vendor.vendorAdmin.name || vendor.vendorAdmin.email}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {vendor.vendorAdmin.email}
                        </p>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Logo Selector Dialog */}
      <Dialog
        open={showLogoSelector !== null}
        onOpenChange={(open) => !open && setShowLogoSelector(null)}
      >
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Folder className="h-5 w-5" />
                Select Logo from /uploads/vendors
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={loadAvailableLogos}
                disabled={loadingLogos}
                className="h-8"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loadingLogos ? "animate-spin" : ""}`}
                />
              </Button>
            </DialogTitle>
            <DialogDescription>
              Select a logo from the uploaded files in /uploads/vendors folder
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {loadingLogos ? (
              <div className="flex items-center justify-center p-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : availableLogos.length === 0 ? (
              <p className="text-sm text-muted-foreground p-4 text-center border border-border rounded-md">
                No logo files found in /uploads/vendors folder
              </p>
            ) : (
              <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-3 max-h-96 overflow-y-auto p-3 border border-border rounded-md bg-muted/30">
                {availableLogos.map((logo, index) => (
                  <button
                    key={index}
                    type="button"
                    onClick={() => {
                      if (showLogoSelector !== null) {
                        handleSelectLogo(showLogoSelector, logo.url);
                      }
                    }}
                    disabled={uploadingLogo !== null}
                    className="relative aspect-square border-2 rounded p-2 transition-all border-border hover:border-primary hover:bg-primary/10 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    title={logo.name}
                  >
                    <Image
                      src={logo.url}
                      alt={logo.name}
                      fill
                      className="object-contain rounded"
                    />
                  </button>
                ))}
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              {availableLogos.length} logo file(s) found. Click on a logo to
              select it.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowLogoSelector(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
