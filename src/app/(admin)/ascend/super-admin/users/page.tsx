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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  Users,
  Lock,
  Loader2,
  Eye,
  EyeOff,
  AlertCircle,
  Filter,
  X,
  Edit,
  Check,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { adminPath } from "@/lib/config/admin-path";

interface User {
  id: number;
  email: string;
  name: string | null;
  role: string;
  vendorId: number | null;
  vendor?: {
    id: number;
    name: string;
  } | null;
  userVendors?: Array<{
    id: number;
    vendorId: number;
    role: string | null;
    vendor: {
      id: number;
      name: string;
    };
  }>;
  createdAt: string;
}

interface Vendor {
  id: number;
  name: string;
  slug: string;
}

export default function SuperAdminUsersPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [loadingVendors, setLoadingVendors] = useState(true);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [selectedRole, setSelectedRole] = useState<string>("");
  const [vendorRoles, setVendorRoles] = useState<Map<number, string>>(
    new Map()
  );
  const [primaryVendorId, setPrimaryVendorId] = useState<number | null>(null);
  const [updatingUser, setUpdatingUser] = useState(false);
  const [updateError, setUpdateError] = useState("");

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
    }
  }, [session]);

  useEffect(() => {
    // Filter users based on selected vendor
    if (selectedVendorId === "all") {
      setUsers(allUsers);
    } else if (selectedVendorId === "none") {
      setUsers(allUsers.filter((user) => !user.vendorId));
    } else {
      setUsers(
        allUsers.filter(
          (user) => user.vendorId?.toString() === selectedVendorId
        )
      );
    }
  }, [selectedVendorId, allUsers]);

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
      setLoadingVendors(false);
    }
  };

  const fetchUsers = async () => {
    try {
      const res = await fetch("/api/super-admin/users");
      if (res.ok) {
        const data = await res.json();
        const usersData = Array.isArray(data) ? data : [];
        setAllUsers(usersData);
        setUsers(usersData);
      } else {
        const errorData = await res
          .json()
          .catch(() => ({ error: "Unknown error" }));
        console.error("Failed to fetch users:", errorData);
        alert(`Failed to load users: ${errorData.error || "Unknown error"}`);
      }
    } catch (error) {
      console.error("Failed to fetch users:", error);
      alert(
        `Failed to load users: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    } finally {
      setLoading(false);
    }
  };

  const handleOpenPasswordDialog = (user: User) => {
    setSelectedUser(user);
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError("");
    setPasswordDialogOpen(true);
  };

  const handleClosePasswordDialog = () => {
    setPasswordDialogOpen(false);
    setSelectedUser(null);
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError("");
  };

  const handleUpdatePassword = async () => {
    if (!selectedUser) return;

    setPasswordError("");

    // Validation
    if (!newPassword || !confirmPassword) {
      setPasswordError("Both password fields are required");
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError("Password must be at least 8 characters long");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match");
      return;
    }

    setUpdatingPassword(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUserId: selectedUser.id,
          newPassword,
        }),
      });

      if (res.ok) {
        // Success
        handleClosePasswordDialog();
        alert(`Password updated successfully for ${selectedUser.email}`);
      } else {
        const error = await res.json();
        setPasswordError(error.error || "Failed to update password");
      }
    } catch (error) {
      console.error("Failed to update password:", error);
      setPasswordError("Failed to update password");
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleOpenEditDialog = (user: User) => {
    setEditingUser(user);
    setSelectedRole(user.role);

    // Initialize vendor roles from existing userVendors
    const rolesMap = new Map<number, string>();
    if (user.userVendors) {
      user.userVendors.forEach((uv) => {
        rolesMap.set(uv.vendorId, uv.role || "user");
      });
    }
    setVendorRoles(rolesMap);
    setPrimaryVendorId(user.vendorId);
    setUpdateError("");
    setEditDialogOpen(true);
  };

  const handleCloseEditDialog = () => {
    setEditDialogOpen(false);
    setEditingUser(null);
    setSelectedRole("");
    setVendorRoles(new Map());
    setPrimaryVendorId(null);
    setUpdateError("");
  };

  const handleToggleVendor = (vendorId: number) => {
    const newRoles = new Map(vendorRoles);
    if (newRoles.has(vendorId)) {
      newRoles.delete(vendorId);
      if (primaryVendorId === vendorId) {
        const remaining = Array.from(newRoles.keys());
        setPrimaryVendorId(remaining.length > 0 ? remaining[0] : null);
      }
    } else {
      newRoles.set(vendorId, "user"); // Default role
      if (!primaryVendorId) {
        setPrimaryVendorId(vendorId);
      }
    }
    setVendorRoles(newRoles);
  };

  const handleVendorRoleChange = (vendorId: number, role: string) => {
    const newRoles = new Map(vendorRoles);
    newRoles.set(vendorId, role);
    setVendorRoles(newRoles);
  };

  const handleUpdateUser = async () => {
    if (!editingUser) return;

    setUpdateError("");

    // Build vendorRoles array from the map
    const vendorRolesArray = Array.from(vendorRoles.entries()).map(
      ([vendorId, role]) => ({
        vendorId,
        role,
      })
    );

    setUpdatingUser(true);
    try {
      const res = await fetch("/api/super-admin/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: editingUser.id,
          role: selectedRole,
          vendorId: primaryVendorId,
          vendorRoles: vendorRolesArray,
        }),
      });

      if (res.ok) {
        const updatedUser = await res.json();
        // Update the user in the lists
        setAllUsers((prev) =>
          prev.map((u) => (u.id === editingUser.id ? updatedUser : u))
        );
        handleCloseEditDialog();
        fetchUsers(); // Refresh to get updated data
      } else {
        const error = await res.json();
        setUpdateError(error.error || "Failed to update user");
      }
    } catch (error) {
      console.error("Failed to update user:", error);
      setUpdateError("Failed to update user");
    } finally {
      setUpdatingUser(false);
    }
  };

  if (status === "loading" || loading) {
    return (
      <AdminLayout>
        <PageHeader title="User Management" />
        <div className="px-6 py-6">
          <Skeleton className="h-64" />
        </div>
      </AdminLayout>
    );
  }

  if (session?.user?.role !== "super_admin") {
    return null;
  }

  return (
    <AdminLayout>
      <PageHeader title="User Management" />
      <div className="px-6 py-6">
        {/* Filter Section */}
        <Card className="mb-6 border border-border">
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-muted-foreground" />
                <Label htmlFor="vendor-filter" className="text-sm font-medium">
                  Filter by Vendor:
                </Label>
              </div>
              <Select
                value={selectedVendorId}
                onValueChange={setSelectedVendorId}
                disabled={loadingVendors}
              >
                <SelectTrigger id="vendor-filter" className="w-[250px]">
                  <SelectValue placeholder="Select vendor" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Users</SelectItem>
                  <SelectItem value="none">No Vendor (Super Admin)</SelectItem>
                  {vendors.map((vendor) => (
                    <SelectItem key={vendor.id} value={vendor.id.toString()}>
                      {vendor.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedVendorId !== "all" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedVendorId("all")}
                  className="h-8"
                >
                  <X className="h-4 w-4 mr-1" />
                  Clear Filter
                </Button>
              )}
              <div className="ml-auto text-sm text-muted-foreground">
                Showing {users.length} of {allUsers.length} users
              </div>
            </div>
          </CardContent>
        </Card>

        {users.length === 0 ? (
          <Card className="border border-border">
            <CardContent className="py-12 text-center">
              <Users className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">
                {selectedVendorId === "all"
                  ? "No users found"
                  : selectedVendorId === "none"
                  ? "No users without vendor found"
                  : "No users found for selected vendor"}
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card className="border border-border">
            <CardHeader className="border-b border-border">
              <CardTitle>
                {selectedVendorId === "all"
                  ? "All Users"
                  : selectedVendorId === "none"
                  ? "Users Without Vendor"
                  : `Users - ${
                      vendors.find((v) => v.id.toString() === selectedVendorId)
                        ?.name || "Unknown"
                    }`}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border">
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Vendor</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((user) => (
                    <TableRow key={user.id} className="border-b border-border hover:bg-muted/50">
                      <TableCell className="font-medium">
                        {user.name || "—"}
                      </TableCell>
                      <TableCell>{user.email}</TableCell>
                      <TableCell>
                        <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary capitalize">
                          {user.role}
                        </span>
                      </TableCell>
                      <TableCell>
                        {user.userVendors && user.userVendors.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {user.userVendors.map((uv, idx) => (
                              <span
                                key={uv.id}
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                                  uv.vendorId === user.vendorId
                                    ? "bg-primary text-primary-foreground"
                                    : "bg-secondary text-secondary-foreground"
                                }`}
                              >
                                {uv.vendor?.name || `Vendor ${uv.vendorId}`}
                                {uv.role && (
                                  <span className="ml-1 capitalize">
                                    ({uv.role})
                                  </span>
                                )}
                                {uv.vendorId === user.vendorId && (
                                  <span className="ml-1">(Primary)</span>
                                )}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">None</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenEditDialog(user)}
                            className="border-border"
                          >
                            <Edit className="h-4 w-4 mr-2" />
                            Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenPasswordDialog(user)}
                            className="border-border"
                          >
                            <Lock className="h-4 w-4 mr-2" />
                            Password
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        {/* Edit User Dialog */}
        <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit User</DialogTitle>
              <DialogDescription>
                {editingUser && (
                  <>
                    Update role and vendor assignments for{" "}
                    <span className="font-medium">
                      {editingUser.name || editingUser.email}
                    </span>{" "}
                    ({editingUser.email})
                  </>
                )}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-6 py-4">
              {/* Role Selection */}
              <div className="space-y-2">
                <Label htmlFor="role">Role</Label>
                <Select
                  value={selectedRole}
                  onValueChange={setSelectedRole}
                  disabled={updatingUser}
                >
                  <SelectTrigger id="role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="super_admin">Super Admin</SelectItem>
                    <SelectItem value="vendor_admin">Vendor Admin</SelectItem>
                    <SelectItem value="user">User</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Vendor Assignments */}
              <div className="space-y-2">
                <Label>Vendor Assignments & Roles</Label>
                <p className="text-sm text-muted-foreground">
                  Select vendors and set role for each vendor. The first
                  selected vendor will be set as primary.
                </p>
                <div className="border rounded-lg p-4 space-y-3 max-h-96 overflow-y-auto">
                  {vendors.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No vendors available
                    </p>
                  ) : (
                    vendors.map((vendor) => {
                      const isSelected = vendorRoles.has(vendor.id);
                      const isPrimary = primaryVendorId === vendor.id;
                      const vendorRole = vendorRoles.get(vendor.id) || "user";
                      return (
                        <div
                          key={vendor.id}
                          className="flex items-center justify-between p-3 rounded border hover:bg-muted/50"
                        >
                          <div className="flex items-center gap-3 flex-1">
                            <button
                              type="button"
                              onClick={() => handleToggleVendor(vendor.id)}
                              disabled={updatingUser}
                              className="flex items-center gap-2"
                            >
                              <div
                                className={`w-4 h-4 border-2 rounded flex items-center justify-center ${
                                  isSelected
                                    ? "bg-primary border-primary"
                                    : "border-input"
                                }`}
                              >
                                {isSelected && (
                                  <Check className="h-3 w-3 text-primary-foreground" />
                                )}
                              </div>
                            </button>
                            <span className="font-medium flex-1">
                              {vendor.name}
                            </span>
                            {isPrimary && (
                              <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded">
                                Primary
                              </span>
                            )}
                          </div>
                          {isSelected && (
                            <div className="flex items-center gap-2">
                              <Select
                                value={vendorRole}
                                onValueChange={(role) =>
                                  handleVendorRoleChange(vendor.id, role)
                                }
                                disabled={updatingUser}
                              >
                                <SelectTrigger className="w-[140px]">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="vendor_admin">
                                    Vendor Admin
                                  </SelectItem>
                                  <SelectItem value="user">User</SelectItem>
                                </SelectContent>
                              </Select>
                              {!isPrimary && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setPrimaryVendorId(vendor.id)}
                                  disabled={updatingUser}
                                  className="h-8"
                                >
                                  Set Primary
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
                {vendorRoles.size === 0 && (
                  <p className="text-sm text-muted-foreground">
                    No vendors selected. User will have no vendor access.
                  </p>
                )}
              </div>

              {updateError && (
                <div className="flex items-center gap-2 p-3 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-md">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{updateError}</span>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={handleCloseEditDialog}
                disabled={updatingUser}
                className="border-border"
              >
                Cancel
              </Button>
              <Button onClick={handleUpdateUser} disabled={updatingUser}>
                {updatingUser ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Updating...
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4 mr-2" />
                    Update User
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Password Update Dialog */}
        <Dialog open={passwordDialogOpen} onOpenChange={setPasswordDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Update Password</DialogTitle>
              <DialogDescription>
                {selectedUser && (
                  <>
                    Update password for{" "}
                    <span className="font-medium">
                      {selectedUser.name || selectedUser.email}
                    </span>{" "}
                    ({selectedUser.email})
                  </>
                )}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="newPassword">New Password</Label>
                <div className="relative">
                  <Input
                    id="newPassword"
                    type={showNewPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password (min 8 characters)"
                    className="pr-10"
                    disabled={updatingPassword}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                  >
                    {showNewPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Password must be at least 8 characters long
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm New Password</Label>
                <div className="relative">
                  <Input
                    id="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="pr-10"
                    disabled={updatingPassword}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>

              {passwordError && (
                <div className="flex items-center gap-2 p-3 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-md">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{passwordError}</span>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={handleClosePasswordDialog}
                disabled={updatingPassword}
                className="border-border"
              >
                Cancel
              </Button>
              <Button
                onClick={handleUpdatePassword}
                disabled={updatingPassword}
              >
                {updatingPassword ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Updating...
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4 mr-2" />
                    Update Password
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AdminLayout>
  );
}
