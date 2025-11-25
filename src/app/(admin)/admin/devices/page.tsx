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
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, QrCode, Power, LogOut, Edit } from "lucide-react";

interface Device {
  id: number;
  label: string;
  locationId: number;
  pairingCode: string;
  active: boolean;
  lastSeenAt: string | null;
  location?: {
    name: string;
  };
}

export default function DevicesPage() {
  const { selectedVendor } = useVendor();
  const { data: session } = useSession();
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingQR, setGeneratingQR] = useState<number | null>(null);
  const [qrData, setQrData] = useState<{
    deviceId: number;
    qrCode: string;
    pin: string;
  } | null>(null);
  const lastFetchedVendorRef = useRef<number | null>(null);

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
        alert(
          "Device token reset. The device will need to re-pair when it next tries to use the kiosk."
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

  return (
    <AdminLayout>
      <PageHeader
        title="Devices"
        backHref="/admin/dashboard"
        backLabel="Dashboard"
        action={
          <Button asChild>
            <Link href="/admin/devices/new">
              <Plus className="h-4 w-4 mr-2" />
              Add Device
            </Link>
          </Button>
        }
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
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
          </DialogContent>
        </Dialog>

        <Card>
          <CardHeader>
            <CardTitle>All Devices</CardTitle>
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
                  <TableRow>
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
                        className="text-center text-muted-foreground"
                      >
                        No devices found
                      </TableCell>
                    </TableRow>
                  ) : (
                    devices.map((device) => (
                      <TableRow key={device.id}>
                        <TableCell className="font-medium">
                          {device.label}
                        </TableCell>
                        <TableCell>
                          {device.location?.name || "Unknown"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={device.active ? "default" : "secondary"}
                          >
                            {device.active ? "Active" : "Inactive"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {device.lastSeenAt
                            ? new Date(device.lastSeenAt).toLocaleString()
                            : "Never"}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button variant="outline" size="sm" asChild>
                              <Link href={`/admin/devices/edit/${device.id}`}>
                                <Edit className="h-4 w-4 mr-2" />
                                Edit
                              </Link>
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleGenerateQR(device.id)}
                              disabled={generatingQR === device.id}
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
                            >
                              <Power className="h-4 w-4 mr-2" />
                              {device.active ? "Deactivate" : "Activate"}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleExitKiosk(device.id)}
                              title="Exit kiosk mode (forces re-pair)"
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
