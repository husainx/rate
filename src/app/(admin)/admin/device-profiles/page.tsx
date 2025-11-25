"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import { useVendor } from "@/components/providers/vendor-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

interface DeviceProfile {
  id: number;
  name: string;
  preRatingMessage: string | null;
  postRatingMessage: string | null;
  createdAt: string;
}

export default function DeviceProfilesPage() {
  const { data: session } = useSession();
  const { selectedVendor } = useVendor();
  const [profiles, setProfiles] = useState<DeviceProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editData, setEditData] = useState({
    name: "",
    preRatingMessage: "",
    postRatingMessage: "",
  });
  const [newData, setNewData] = useState({
    name: "",
    preRatingMessage: "",
    postRatingMessage: "",
  });
  const [error, setError] = useState("");
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const lastFetchedVendorRef = useRef<number | null>(null);

  const fetchProfiles = useCallback(async () => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      setProfiles([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const res = await fetch("/api/device-profiles");
      const data = await res.json();
      setProfiles(data);
    } catch (error) {
      console.error("Failed to fetch device profiles:", error);
      setProfiles([]);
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
        setProfiles([]);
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
      setProfiles([]);
      setLoading(false);
      return;
    }

    // Only fetch if the session vendor changed
    if (sessionVendorId !== lastFetchedVendorRef.current) {
      lastFetchedVendorRef.current = sessionVendorId;
      fetchProfiles();
    }
  }, [session?.user?.selectedVendorId, fetchProfiles]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError("");

    try {
      const res = await fetch("/api/device-profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newData.name,
          preRatingMessage: newData.preRatingMessage || undefined,
          postRatingMessage: newData.postRatingMessage || undefined,
        }),
      });

      if (!res.ok) {
        let errorMessage = "Failed to create device profile";
        try {
          const contentType = res.headers.get("content-type");
          if (contentType && contentType.includes("application/json")) {
            const data = await res.json();
            errorMessage = data.error || errorMessage;
          } else {
            const text = await res.text();
            errorMessage = text || errorMessage;
          }
        } catch (parseError) {
          errorMessage = res.statusText || errorMessage;
        }
        throw new Error(errorMessage);
      }

      setNewData({ name: "", preRatingMessage: "", postRatingMessage: "" });
      setShowAddDialog(false);
      fetchProfiles();
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    } finally {
      setCreating(false);
    }
  };

  const handleUpdate = async (id: number) => {
    setError("");

    try {
      const res = await fetch("/api/device-profiles", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          name: editData.name,
          preRatingMessage: editData.preRatingMessage || undefined,
          postRatingMessage: editData.postRatingMessage || undefined,
        }),
      });

      if (!res.ok) {
        let errorMessage = "Failed to update device profile";
        try {
          const contentType = res.headers.get("content-type");
          if (contentType && contentType.includes("application/json")) {
            const data = await res.json();
            errorMessage = data.error || errorMessage;
          } else {
            const text = await res.text();
            errorMessage = text || errorMessage;
          }
        } catch (parseError) {
          errorMessage = res.statusText || errorMessage;
        }
        throw new Error(errorMessage);
      }

      setEditingId(null);
      setEditData({ name: "", preRatingMessage: "", postRatingMessage: "" });
      fetchProfiles();
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to delete this device profile?")) {
      return;
    }

    setError("");

    try {
      const res = await fetch(`/api/device-profiles?id=${id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        let errorMessage = "Failed to delete device profile";
        try {
          const contentType = res.headers.get("content-type");
          if (contentType && contentType.includes("application/json")) {
            const data = await res.json();
            errorMessage = data.error || errorMessage;
          } else {
            const text = await res.text();
            errorMessage = text || errorMessage;
          }
        } catch (parseError) {
          errorMessage = res.statusText || errorMessage;
        }
        throw new Error(errorMessage);
      }

      fetchProfiles();
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    }
  };

  const startEdit = (profile: DeviceProfile) => {
    setEditingId(profile.id);
    setEditData({
      name: profile.name,
      preRatingMessage: profile.preRatingMessage || "",
      postRatingMessage: profile.postRatingMessage || "",
    });
    setError("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditData({ name: "", preRatingMessage: "", postRatingMessage: "" });
    setError("");
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Device Profiles"
        backHref="/admin/dashboard"
        backLabel="Back to Dashboard"
        action={
          <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
            <DialogTrigger asChild>
              <Button
                onClick={() => {
                  setShowAddDialog(true);
                  setError("");
                  setNewData({ name: "", preRatingMessage: "", postRatingMessage: "" });
                }}
              >
                Add Profile
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Add New Device Profile</DialogTitle>
                <DialogDescription>
                  Create a device profile with custom messages to show before and after rating.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleAdd} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="newProfileName">Profile Name</Label>
                  <Input
                    id="newProfileName"
                    type="text"
                    value={newData.name}
                    onChange={(e) => setNewData({ ...newData, name: e.target.value })}
                    maxLength={120}
                    required
                    autoFocus
                    placeholder="e.g., Standard Profile"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="newPreRatingMessage">Pre-Rating Message (optional)</Label>
                  <Textarea
                    id="newPreRatingMessage"
                    value={newData.preRatingMessage}
                    onChange={(e) => setNewData({ ...newData, preRatingMessage: e.target.value })}
                    placeholder="Message to show before the customer rates..."
                    rows={3}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="newPostRatingMessage">Post-Rating Message (optional)</Label>
                  <Textarea
                    id="newPostRatingMessage"
                    value={newData.postRatingMessage}
                    onChange={(e) => setNewData({ ...newData, postRatingMessage: e.target.value })}
                    placeholder="Message to show after the customer submits a rating..."
                    rows={3}
                  />
                </div>
                {error && (
                  <div className="bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
                    {error}
                  </div>
                )}
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowAddDialog(false);
                      setNewData({ name: "", preRatingMessage: "", postRatingMessage: "" });
                      setError("");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={creating}>
                    {creating ? "Creating..." : "Create Profile"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      />
      <div className="px-6 py-6">
        {error && !showAddDialog && (
          <div className="mb-4 bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
            {error}
          </div>
        )}
        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>All Device Profiles</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="space-y-2 p-6">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border">
                    <TableHead>Name</TableHead>
                    <TableHead>Pre-Rating Message</TableHead>
                    <TableHead>Post-Rating Message</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {profiles.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        className="text-center text-muted-foreground py-8"
                      >
                        No device profiles found
                      </TableCell>
                    </TableRow>
                  ) : (
                    profiles.map((profile) => (
                      <TableRow key={profile.id} className="border-b border-border hover:bg-muted/50">
                        <TableCell className="font-medium">
                          {editingId === profile.id ? (
                            <Input
                              type="text"
                              value={editData.name}
                              onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                              maxLength={120}
                              autoFocus
                              className="max-w-xs"
                            />
                          ) : (
                            profile.name
                          )}
                        </TableCell>
                        <TableCell className="max-w-xs">
                          {editingId === profile.id ? (
                            <Textarea
                              value={editData.preRatingMessage}
                              onChange={(e) => setEditData({ ...editData, preRatingMessage: e.target.value })}
                              rows={2}
                              className="text-sm"
                            />
                          ) : (
                            <span className="text-sm text-muted-foreground">
                              {profile.preRatingMessage || "(none)"}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="max-w-xs">
                          {editingId === profile.id ? (
                            <Textarea
                              value={editData.postRatingMessage}
                              onChange={(e) => setEditData({ ...editData, postRatingMessage: e.target.value })}
                              rows={2}
                              className="text-sm"
                            />
                          ) : (
                            <span className="text-sm text-muted-foreground">
                              {profile.postRatingMessage || "(none)"}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {editingId === profile.id ? (
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="default"
                                onClick={() => handleUpdate(profile.id)}
                              >
                                Save
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={cancelEdit}
                                className="border-border"
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => startEdit(profile)}
                                className="border-border"
                              >
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleDelete(profile.id)}
                                className="border-border text-destructive hover:text-destructive hover:bg-destructive/10"
                              >
                                Delete
                              </Button>
                            </div>
                          )}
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
