"use client";

import { useState, useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Building2, Upload, Loader2, Smile, Eye, EyeOff, Check } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import Image from "next/image";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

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
}

export default function VendorsPage() {
  const { data: session } = useSession();
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [collections, setCollections] = useState<EmojiCollection[]>([]);
  const [updatingPack, setUpdatingPack] = useState(false);
  const [pin, setPin] = useState("");
  const [updatingPin, setUpdatingPin] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [pinUpdateSuccess, setPinUpdateSuccess] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchVendor();
    fetchCollections();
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
        if (userVendor) {
          setPin(userVendor.pin || "");
        }
      }
    } catch (error) {
      console.error("Failed to fetch vendor:", error);
    } finally {
      setLoading(false);
    }
  };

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

  const handleEmojiPackChange = async (collectionId: string | null) => {
    if (!vendor) return;

    // Only super admins can assign emoji packs
    if (session?.user?.role !== "super_admin") {
      alert("Only super admins can assign emoji packs");
      return;
    }

    setUpdatingPack(true);
    try {
      const res = await fetch("/api/vendors", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: vendor.id,
          emojiPackId: collectionId ? parseInt(collectionId) : null,
        }),
      });

      if (res.ok) {
        const updated = await res.json();
        setVendor((prev) =>
          prev
            ? {
                ...prev,
                emojiPackId: updated.emojiPackId,
                emojiPack: updated.emojiPack,
              }
            : null
        );
      } else {
        const error = await res.json();
        alert(error.error || "Failed to update emoji pack");
      }
    } catch (error) {
      console.error("Failed to update emoji pack:", error);
      alert("Failed to update emoji pack");
    } finally {
      setUpdatingPack(false);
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

  const handlePinUpdate = async () => {
    if (!vendor) return;

    setUpdatingPin(true);
    try {
      const res = await fetch("/api/vendors", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: vendor.id,
          pin: pin === "" ? null : pin,
        }),
      });

      if (res.ok) {
        const updated = await res.json();
        setVendor((prev) =>
          prev
            ? {
                ...prev,
                pin: updated.pin,
              }
            : null
        );
        setPinUpdateSuccess(true);
        setTimeout(() => setPinUpdateSuccess(false), 3000);
      } else {
        const error = await res.json();
        alert(error.error || "Failed to update PIN");
      }
    } catch (error) {
      console.error("Failed to update PIN:", error);
      alert("Failed to update PIN");
    } finally {
      setUpdatingPin(false);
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
                {/* PIN Section */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm">Kiosk Exit PIN</Label>
                    {vendor.pin && (
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <div className="h-2 w-2 rounded-full bg-green-500"></div>
                        PIN is set
                      </span>
                    )}
                    {!vendor.pin && (
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <div className="h-2 w-2 rounded-full bg-gray-400"></div>
                        No PIN set
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Input
                        type={showPin ? "text" : "password"}
                        value={pin}
                        onChange={(e) => {
                          setPin(e.target.value);
                          setPinUpdateSuccess(false);
                        }}
                        placeholder="Leave empty to disable PIN"
                        maxLength={20}
                        disabled={updatingPin}
                        className="pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                        onClick={() => setShowPin(!showPin)}
                        disabled={updatingPin || !pin}
                      >
                        {showPin ? (
                          <EyeOff className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <Eye className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </div>
                    <Button
                      onClick={handlePinUpdate}
                      disabled={updatingPin || (pin === (vendor.pin || ""))}
                      className="min-w-[120px]"
                    >
                      {updatingPin ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Updating...
                        </>
                      ) : pinUpdateSuccess ? (
                        <>
                          <Check className="h-4 w-4 mr-2" />
                          Updated!
                        </>
                      ) : (
                        "Update PIN"
                      )}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    PIN required to exit kiosk mode. Users can click the vendor logo 10 times rapidly to prompt for this PIN. Leave empty to disable PIN requirement.
                  </p>
                </div>
                {/* Emoji Pack Section */}
                <div className="space-y-2">
                  <Label className="text-sm">Emoji Pack</Label>
                  {session?.user?.role === "super_admin" ? (
                    <>
                      <Select
                        value={vendor.emojiPackId?.toString() || ""}
                        onValueChange={handleEmojiPackChange}
                        disabled={updatingPack}
                      >
                        <SelectTrigger className="w-full sm:w-auto">
                          <SelectValue placeholder="Select an emoji pack">
                            {vendor.emojiPack
                              ? vendor.emojiPack.name
                              : "No emoji pack assigned"}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="">None</SelectItem>
                          {collections.map((collection) => (
                            <SelectItem key={collection.id} value={collection.id.toString()}>
                              {collection.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {vendor.emojiPack && (
                        <p className="text-xs text-muted-foreground">
                          {vendor.emojiPack.description || "No description"}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        Manage emoji collections in{" "}
                        <a
                          href="/admin/emoji-collections"
                          className="text-primary hover:underline"
                        >
                          Emoji Collections
                        </a>
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-medium">
                        {vendor.emojiPack
                          ? vendor.emojiPack.name
                          : "No emoji pack assigned"}
                      </p>
                      {vendor.emojiPack && (
                        <p className="text-xs text-muted-foreground">
                          {vendor.emojiPack.description || "No description"}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        Contact super admin to change emoji pack assignment
                      </p>
                    </>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}
