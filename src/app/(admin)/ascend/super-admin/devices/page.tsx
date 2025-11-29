"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { adminPath } from "@/lib/config/admin-path";
import {
  QrCode,
  Power,
  LogOut,
  Edit,
  AlertCircle,
  Copy,
  Check,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useVendor } from "@/components/providers/vendor-context";
import { isDeviceOnline } from "@/lib/utils";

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
    vendor?: {
      name: string;
    };
  };
}

export default function SuperAdminDevicesPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const {
    selectedVendor,
    setSelectedVendor,
    vendors,
    loading: vendorsLoading,
  } = useVendor();
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [generatingQR, setGeneratingQR] = useState<number | null>(null);
  const [qrData, setQrData] = useState<{
    deviceId: number;
    qrCode: string;
    pin: string;
    pairingToken?: string;
  } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push(adminPath("/login"));
    }
    if (status === "authenticated" && session?.user?.role !== "super_admin") {
      router.push(adminPath("/super-admin/dashboard"));
    }
  }, [session, status, router]);

  useEffect(() => {
    if (session?.user?.role === "super_admin" && selectedVendor) {
      fetchDevices();
    } else if (
      session?.user?.role === "super_admin" &&
      !selectedVendor &&
      !vendorsLoading
    ) {
      setLoading(false);
    }
  }, [session, selectedVendor, vendorsLoading]);

  const fetchDevices = async () => {
    if (!selectedVendor) return;

    setLoading(true);
    try {
      const res = await fetch(
        `/api/super-admin/devices?vendorId=${selectedVendor.id}`
      );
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
  };

  const handleGenerateQR = async (deviceId: number) => {
    setGeneratingQR(deviceId);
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
    } catch (error) {
      console.error("Failed to generate QR:", error);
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
        alert(
          data.message ||
            "Device token reset. The device will exit kiosk mode immediately."
        );
        fetchDevices();
      } else {
        const data = await res.json();
        alert(data.error || "Failed to reset device token");
      }
    } catch (error) {
      console.error("Failed to reset device token:", error);
      alert("Failed to reset device token");
    }
  };

  const handleCopyToken = async (token: string) => {
    await navigator.clipboard.writeText(token);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
  };

  const handleRefreshHeartbeat = async () => {
    if (!selectedVendor) return;

    setRefreshing(true);
    console.log(
      "[Super Admin] Starting heartbeat check - pinging devices for vendor:",
      selectedVendor.id
    );
    try {
      // First, ping all devices to request immediate heartbeat
      const pingRes = await fetch(
        `/api/devices/ping?vendorId=${selectedVendor.id}`,
        {
          method: "POST",
        }
      );

      if (pingRes.ok) {
        const pingData = await pingRes.json();
        console.log(
          `[Super Admin] Pinged ${pingData.pinged} devices:`,
          pingData
        );

        // Wait a few seconds for devices to respond, then check status
        console.log(
          "[Super Admin] Waiting 5 seconds for devices to respond..."
        );
        await new Promise((resolve) => setTimeout(resolve, 5000)); // Wait 5 seconds (increased for better detection)
        console.log("[Super Admin] Checking device status...");
      } else {
        console.error("[Super Admin] Ping request failed:", pingRes.status);
      }

      // Then check the updated status
      const res = await fetch(
        `/api/devices/status?vendorId=${selectedVendor.id}`
      );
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

  if (status === "loading" || vendorsLoading) {
    return (
      <AdminLayout>
        <PageHeader title="Vendor Devices" />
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
      <PageHeader
        title="Vendor Devices"
        action={
          <Button
            variant="outline"
            onClick={handleRefreshHeartbeat}
            disabled={refreshing || loading || !selectedVendor}
          >
            <RefreshCw
              className={`h-4 w-4 mr-2 ${refreshing ? "animate-spin" : ""}`}
            />
            Check Heartbeat
          </Button>
        }
      />
      <div className="px-6 py-6">
        {/* Vendor Selection */}
        <Card className="mb-6 border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>Select Vendor</CardTitle>
          </CardHeader>
          <CardContent>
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
          </CardContent>
        </Card>

        <Dialog open={!!qrData} onOpenChange={() => setQrData(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>QR Code & PIN for Device</DialogTitle>
              <DialogDescription>
                Scan QR code and enter PIN on device setup page
              </DialogDescription>
            </DialogHeader>
            {qrData && (
              <div className="flex gap-6 items-start">
                <div>
                  <img
                    src={qrData.qrCode}
                    alt="QR Code"
                    className="w-48 h-48 border rounded"
                  />
                </div>
                <div className="space-y-4">
                  {qrData.pairingToken && (
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">
                        Pairing Token:
                      </p>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-mono font-bold break-all">
                          {qrData.pairingToken}
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopyToken(qrData.pairingToken!)}
                          className="h-9 w-9 p-0 flex-shrink-0"
                        >
                          {copiedToken ? (
                            <Check className="h-4 w-4 text-green-600" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                  <div>
                    <p className="text-sm text-muted-foreground mb-2">PIN:</p>
                    <p className="text-2xl font-mono font-bold">{qrData.pin}</p>
                  </div>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {!selectedVendor ? (
          <Card className="border border-border">
            <CardContent className="py-12 text-center">
              <AlertCircle className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">
                Please select a vendor to view devices
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card className="border border-border">
            <CardHeader className="border-b border-border">
              <div className="flex items-center justify-between">
                <CardTitle>{selectedVendor.name} - Devices</CardTitle>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRefreshHeartbeat}
                  disabled={refreshing || loading}
                >
                  <RefreshCw
                    className={`h-4 w-4 mr-2 ${
                      refreshing ? "animate-spin" : ""
                    }`}
                  />
                  {refreshing ? "Checking..." : "Check Heartbeat"}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-4">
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
                      <TableHead>Status</TableHead>
                      <TableHead>Last Seen</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {devices.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={5}
                          className="text-center text-muted-foreground py-8"
                        >
                          No devices found for this vendor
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
                            <div className="flex flex-col gap-1">
                              <Badge
                                variant={
                                  device.active ? "default" : "secondary"
                                }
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
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleGenerateQR(device.id)}
                                disabled={generatingQR === device.id}
                                className="border-border"
                              >
                                <QrCode className="h-4 w-4 mr-2" />
                                {generatingQR === device.id
                                  ? "Generating..."
                                  : "QR Code"}
                              </Button>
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
        )}
      </div>
    </AdminLayout>
  );
}
