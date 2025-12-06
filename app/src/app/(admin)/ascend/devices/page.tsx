"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import { useVendor } from "@/components/providers/vendor-context";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { adminPath } from "@/lib/config/admin-path";
import {
  Plus,
  QrCode,
  Power,
  LogOut,
  Edit,
  Copy,
  Check,
  RefreshCw,
  Smartphone,
  Globe,
} from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { isDeviceOnline } from "@/lib/utils";
import { useNotification } from "@/components/providers/notification-context";

interface Device {
  id: number;
  label: string;
  locationId: number;
  pairingCode: string;
  active: boolean;
  lastSeenAt: string | null;
  isOnline?: boolean; // Cached online status from ping check
  location?: {
    name: string;
  };
  deviceProfile?: {
    id: number;
    name: string;
  } | null;
}

interface Location {
  id: number;
  name: string;
  parentId: number | null;
  type: {
    id: number;
    name: string;
  };
}

interface DeviceProfile {
  id: number;
  name: string;
}

export default function DevicesPage() {
  const { showError, showSuccess } = useNotification();
  const { selectedVendor } = useVendor();
  const { data: session } = useSession();
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingQR, setGeneratingQR] = useState<number | null>(null);
  const [qrData, setQrData] = useState<{
    deviceId: number;
    qrCode: string;
    pin: string;
    pairingToken?: string;
  } | null>(null);
  const [androidQrData, setAndroidQrData] = useState<{
    deviceId: number;
    qrCode: string;
    androidEnterpriseQR: string;
    pin: string;
    pairingToken: string;
    deepLink: string;
    deviceOwnerCommand: string;
    instructions: {
      inApp: string;
      setupWizard: string;
      manual: string;
    };
  } | null>(null);
  const [qrType, setQrType] = useState<"web" | "android">("web");
  const [copiedDeviceId, setCopiedDeviceId] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const lastFetchedVendorRef = useRef<number | null>(null);

  // Modal state
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [formData, setFormData] = useState({
    locationId: "",
    label: "",
    deviceProfileId: "__none__",
  });
  const [locations, setLocations] = useState<Location[]>([]);
  const [deviceProfiles, setDeviceProfiles] = useState<DeviceProfile[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [creatingDevice, setCreatingDevice] = useState(false);
  const [createError, setCreateError] = useState("");

  const fetchDevices = useCallback(async () => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      setDevices([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const res = await fetch("/api/devices");
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        setDevices(data);
      } else {
        console.error(
          "Failed to fetch devices:",
          data.error || "Unknown error"
        );
        setDevices([]);
      }
    } catch (error) {
      console.error("Failed to fetch devices:", error);
      setDevices([]);
    } finally {
      setLoading(false);
    }
  }, [session?.user?.selectedVendorId]);

  // Clear data immediately when client-side vendor changes (for UX)
  useEffect(() => {
    if (selectedVendor?.id) {
      const sessionVendorId = session?.user?.selectedVendorId
        ? parseInt(session.user.selectedVendorId)
        : null;

      // If client vendor doesn't match session vendor yet, we're in transition
      if (sessionVendorId !== selectedVendor.id) {
        setDevices([]);
        setLoading(true);
      }
    }
  }, [selectedVendor?.id, session?.user?.selectedVendorId]);

  // Fetch data when session's selectedVendorId changes (after sync is complete)
  useEffect(() => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      // No vendor in session, clear everything
      lastFetchedVendorRef.current = null;
      setDevices([]);
      setLoading(false);
      return;
    }

    // Only fetch if the session vendor changed
    if (sessionVendorId !== lastFetchedVendorRef.current) {
      lastFetchedVendorRef.current = sessionVendorId;
      fetchDevices();
    }
  }, [session?.user?.selectedVendorId, fetchDevices]);

  // Fetch locations and device profiles when modal opens
  useEffect(() => {
    if (showAddDialog && selectedVendor) {
      Promise.all([
        fetch(`/api/locations?vendorId=${selectedVendor.id}`)
          .then((res) => res.json())
          .then((data) => setLocations(data))
          .catch(console.error)
          .finally(() => setLoadingLocations(false)),
        fetch(`/api/device-profiles`)
          .then((res) => res.json())
          .then((data) => setDeviceProfiles(data))
          .catch(console.error)
          .finally(() => setLoadingProfiles(false)),
      ]);
    }
  }, [showAddDialog, selectedVendor]);

  const handleCreateDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVendor) {
      setCreateError("Please select a vendor");
      return;
    }

    setCreatingDevice(true);
    setCreateError("");

    try {
      const res = await fetch(`/api/devices?vendorId=${selectedVendor.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationId: parseInt(formData.locationId),
          label: formData.label,
          deviceProfileId:
            formData.deviceProfileId && formData.deviceProfileId !== "__none__"
              ? parseInt(formData.deviceProfileId)
              : undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create device");
      }

      // Reset form and close modal
      setFormData({ locationId: "", label: "", deviceProfileId: "__none__" });
      setShowAddDialog(false);

      // Refresh devices list
      await fetchDevices();
    } catch (err: any) {
      setCreateError(err.message);
    } finally {
      setCreatingDevice(false);
    }
  };

  const handleGenerateQR = async (deviceId: number) => {
    setGeneratingQR(deviceId);
    setQrType("web");
    try {
      const res = await fetch("/api/devices/generate-qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
      const data = await res.json();
      setQrData({
        deviceId,
        qrCode: data.qrCode,
        pin: data.pairingPin,
        pairingToken: data.pairingToken,
      });
      setAndroidQrData(null);
    } catch (error) {
      console.error("Failed to generate QR:", error);
    } finally {
      setGeneratingQR(null);
    }
  };

  const handleGenerateAndroidQR = async (deviceId: number) => {
    setGeneratingQR(deviceId);
    setQrType("android");
    try {
      const res = await fetch("/api/devices/generate-android-qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
      const data = await res.json();
      setAndroidQrData({
        deviceId,
        qrCode: data.qrCode,
        androidEnterpriseQR: data.androidEnterpriseQR,
        pin: data.pairingPin,
        pairingToken: data.pairingToken,
        deepLink: data.deepLink,
        deviceOwnerCommand: data.deviceOwnerCommand,
        instructions: data.instructions,
      });
      setQrData(null);
    } catch (error) {
      console.error("Failed to generate Android QR:", error);
    } finally {
      setGeneratingQR(null);
    }
  };

  const toggleDeviceActive = async (
    deviceId: number,
    currentActive: boolean
  ) => {
    try {
      const res = await fetch("/api/devices", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: deviceId, active: !currentActive }),
      });
      if (res.ok) {
        fetchDevices();
      }
    } catch (error) {
      console.error("Failed to update device:", error);
    }
  };

  const handleExitKiosk = async (deviceId: number) => {
    if (
      !confirm(
        "This will reset the device token and force the device to exit kiosk mode and re-pair. Continue?"
      )
    ) {
      return;
    }

    try {
      const res = await fetch("/api/devices/reset-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
      if (res.ok) {
        const data = await res.json();
        showSuccess(
          data.message ||
            "Device token reset. The device will exit kiosk mode immediately."
        );
        fetchDevices();
      } else {
        const data = await res.json();
        showError(data.error || "Failed to reset device token");
      }
    } catch (error) {
      console.error("Failed to reset device token:", error);
      showError("Failed to reset device token");
    }
  };

  const handleCopyDeviceId = async (deviceId: number) => {
    try {
      await navigator.clipboard.writeText(deviceId.toString());
      setCopiedDeviceId(true);
      setTimeout(() => setCopiedDeviceId(false), 2000);
    } catch (error) {
      console.error("Failed to copy device ID:", error);
    }
  };

  const handleRefreshHeartbeat = async () => {
    setRefreshing(true);
    console.log("[Admin] Starting heartbeat check - pinging devices...");
    try {
      // First, ping all devices to request immediate heartbeat
      const pingRes = await fetch("/api/devices/ping", {
        method: "POST",
      });

      if (pingRes.ok) {
        const pingData = await pingRes.json();
        console.log(`[Admin] Pinged ${pingData.pinged} devices:`, pingData);

        // Wait a few seconds for devices to respond, then check status
        console.log("[Admin] Waiting 5 seconds for devices to respond...");
        await new Promise((resolve) => setTimeout(resolve, 5000)); // Wait 5 seconds (increased for better detection)
        console.log("[Admin] Checking device status...");
      } else {
        console.error("[Admin] Ping request failed:", pingRes.status);
      }

      // Then check the updated status
      const res = await fetch("/api/devices/status");
      if (res.ok) {
        const statuses = await res.json();
        // Update lastSeenAt and isOnline for existing devices based on active connectivity check
        setDevices((prevDevices) =>
          prevDevices.map((device) => {
            const status = statuses.find(
              (s: {
                id: number;
                lastSeenAt: string | null;
                isActive?: boolean;
              }) => s.id === device.id
            );
            if (status) {
              return {
                ...device,
                lastSeenAt: status.lastSeenAt,
                isOnline:
                  status.isActive !== undefined
                    ? status.isActive
                    : isDeviceOnline(status.lastSeenAt),
              };
            }
            return device;
          })
        );
      } else {
        console.error("Failed to refresh device status");
      }
    } catch (error) {
      console.error("Failed to refresh device status:", error);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Devices"
        backHref="/admin/analytics"
        backLabel="Dashboard"
        action={
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={handleRefreshHeartbeat}
              disabled={refreshing || loading}
            >
              <RefreshCw
                className={`h-4 w-4 mr-2 ${refreshing ? "animate-spin" : ""}`}
              />
              Check Heartbeat
            </Button>
            <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
              <DialogTrigger asChild>
                <Button
                  onClick={() => {
                    setShowAddDialog(true);
                    setCreateError("");
                    setFormData({ locationId: "", label: "", deviceProfileId: "__none__" });
                  }}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Device
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Add New Device</DialogTitle>
                  <DialogDescription>
                    Create a new device for your organization.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleCreateDevice} className="space-y-4">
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
                        required
                      />
                    )}
                    <p className="text-xs text-muted-foreground">
                      Only sub-locations can have devices. Primary level locations
                      cannot have devices.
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
                      autoFocus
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
                            <SelectItem
                              key={profile.id}
                              value={profile.id.toString()}
                            >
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
                  {createError && (
                    <div className="bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
                      {createError}
                    </div>
                  )}
                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setShowAddDialog(false);
                        setFormData({ locationId: "", label: "", deviceProfileId: "__none__" });
                        setCreateError("");
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" disabled={creatingDevice}>
                      {creatingDevice ? "Creating..." : "Create Device"}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        }
      />
      <div className="px-6 py-6">
        <Dialog open={!!qrData || !!androidQrData} onOpenChange={() => {
          setQrData(null);
          setAndroidQrData(null);
        }}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>QR Code & PIN for Device</DialogTitle>
              <DialogDescription>
                {qrData ? "Scan QR code and enter PIN on device setup page" : "Android kiosk provisioning with device owner rights"}
              </DialogDescription>
            </DialogHeader>
            {qrData && (
              <div className="flex gap-6 items-start">
                <div>
                  <img
                    src={qrData.qrCode}
                    alt="QR Code"
                    className="w-48 h-48 border border-border rounded"
                  />
                </div>
                <div className="space-y-4">
                  <div>
                    <p className="text-sm text-muted-foreground mb-2">
                      Device ID:
                    </p>
                    <div className="flex items-center gap-2">
                      <p className="text-2xl font-mono font-bold">
                        {qrData.deviceId}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleCopyDeviceId(qrData.deviceId)}
                        className="h-9 w-9 p-0"
                      >
                        {copiedDeviceId ? (
                          <Check className="h-4 w-4 text-green-600" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground mb-2">PIN:</p>
                    <p className="text-2xl font-mono font-bold">{qrData.pin}</p>
                  </div>
                </div>
              </div>
            )}
            {androidQrData && (
              <Tabs value={qrType} onValueChange={(v) => setQrType(v as "web" | "android")}>
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="android">In-App QR</TabsTrigger>
                  <TabsTrigger value="setup">Setup Wizard QR</TabsTrigger>
                </TabsList>
                <TabsContent value="android" className="space-y-4">
                  <div className="flex gap-6 items-start">
                    <div>
                      <img
                        src={androidQrData.qrCode}
                        alt="Android QR Code"
                        className="w-48 h-48 border border-border rounded"
                      />
                    </div>
                    <div className="space-y-4 flex-1">
                      <div>
                        <p className="text-sm text-muted-foreground mb-2">
                          Device ID:
                        </p>
                        <div className="flex items-center gap-2">
                          <p className="text-2xl font-mono font-bold">
                            {androidQrData.deviceId}
                          </p>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleCopyDeviceId(androidQrData.deviceId)}
                            className="h-9 w-9 p-0"
                          >
                            {copiedDeviceId ? (
                              <Check className="h-4 w-4 text-green-600" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground mb-2">PIN:</p>
                        <p className="text-2xl font-mono font-bold">{androidQrData.pin}</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground mb-2">Deep Link:</p>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-mono break-all">{androidQrData.deepLink}</p>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => navigator.clipboard.writeText(androidQrData.deepLink)}
                            className="h-9 w-9 p-0"
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <div className="bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-md p-3">
                        <p className="text-sm text-blue-900 dark:text-blue-100">
                          {androidQrData.instructions.inApp}
                        </p>
                      </div>
                    </div>
                  </div>
                </TabsContent>
                <TabsContent value="setup" className="space-y-4">
                  <div className="flex gap-6 items-start">
                    <div>
                      <img
                        src={androidQrData.androidEnterpriseQR}
                        alt="Android Enterprise QR Code"
                        className="w-48 h-48 border border-border rounded"
                      />
                    </div>
                    <div className="space-y-4 flex-1">
                      <div className="bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800 rounded-md p-3">
                        <p className="text-sm text-yellow-900 dark:text-yellow-100 font-semibold mb-2">
                          Setup Wizard QR Code
                        </p>
                        <p className="text-sm text-yellow-800 dark:text-yellow-200">
                          {androidQrData.instructions.setupWizard}
                        </p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground mb-2">Device Owner Command (Alternative):</p>
                        <div className="flex items-center gap-2">
                          <code className="text-xs bg-muted px-2 py-1 rounded flex-1">
                            {androidQrData.deviceOwnerCommand}
                          </code>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => navigator.clipboard.writeText(androidQrData.deviceOwnerCommand)}
                            className="h-9 w-9 p-0"
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <div className="bg-muted rounded-md p-3">
                        <p className="text-sm text-muted-foreground">
                          {androidQrData.instructions.manual}
                        </p>
                      </div>
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            )}
          </DialogContent>
        </Dialog>

        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <div className="flex items-center justify-between">
              <CardTitle>All Devices</CardTitle>
              <Button
                variant="outline"
                size="sm"
                onClick={handleRefreshHeartbeat}
                disabled={refreshing || loading}
              >
                <RefreshCw
                  className={`h-4 w-4 mr-2 ${refreshing ? "animate-spin" : ""}`}
                />
                {refreshing ? "Checking..." : "Check Heartbeat"}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="space-y-4 p-6">
                {[...Array(3)].map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border">
                    <TableHead>Label</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Profile</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Last Seen</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {devices.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="text-center text-muted-foreground py-8"
                      >
                        No devices found
                      </TableCell>
                    </TableRow>
                  ) : (
                    devices.map((device) => (
                      <TableRow
                        key={device.id}
                        className="border-b border-border hover:bg-muted/50"
                      >
                        <TableCell className="font-medium">
                          {device.label}
                        </TableCell>
                        <TableCell>
                          {device.location?.name || "Unknown"}
                        </TableCell>
                        <TableCell>
                          {device.deviceProfile ? (
                            <Badge variant="outline" className="font-normal">
                              {device.deviceProfile.name}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground text-sm">No profile</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <Badge
                              variant={device.active ? "default" : "secondary"}
                            >
                              {device.active ? "Active" : "Inactive"}
                            </Badge>
                            <Badge
                              variant={
                                (
                                  device.isOnline !== undefined
                                    ? device.isOnline
                                    : isDeviceOnline(device.lastSeenAt)
                                )
                                  ? "default"
                                  : "outline"
                              }
                              className={
                                (
                                  device.isOnline !== undefined
                                    ? device.isOnline
                                    : isDeviceOnline(device.lastSeenAt)
                                )
                                  ? "bg-green-600 hover:bg-green-700"
                                  : "bg-gray-500 hover:bg-gray-600"
                              }
                            >
                              {(
                                device.isOnline !== undefined
                                  ? device.isOnline
                                  : isDeviceOnline(device.lastSeenAt)
                              )
                                ? "Online"
                                : "Offline"}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {device.lastSeenAt
                            ? new Date(device.lastSeenAt).toLocaleString()
                            : "Never"}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              asChild
                              className="border-border"
                            >
                              <Link href={adminPath(`/devices/edit/${device.id}`)}>
                                <Edit className="h-4 w-4 mr-2" />
                                Edit
                              </Link>
                            </Button>
                            <div className="flex gap-1">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleGenerateQR(device.id)}
                                disabled={generatingQR === device.id}
                                className="border-border"
                                title="Generate QR for Web Devices"
                              >
                                <Globe className="h-4 w-4 mr-1" />
                                {generatingQR === device.id
                                  ? "Generating..."
                                  : "Web QR"}
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleGenerateAndroidQR(device.id)}
                                disabled={generatingQR === device.id}
                                className="border-border"
                                title="Generate QR for Android Kiosk with Device Owner"
                              >
                                <Smartphone className="h-4 w-4 mr-1" />
                                {generatingQR === device.id
                                  ? "Generating..."
                                  : "Android QR"}
                              </Button>
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                toggleDeviceActive(device.id, device.active)
                              }
                              className="border-border"
                            >
                              <Power className="h-4 w-4 mr-2" />
                              {device.active ? "Deactivate" : "Activate"}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleExitKiosk(device.id)}
                              title="Exit kiosk mode (forces re-pair)"
                              className="border-border"
                            >
                              <LogOut className="h-4 w-4 mr-2" />
                              Exit Kiosk
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}
