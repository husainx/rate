"use client";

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
  DialogTrigger,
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
  Plus,
  Lock,
  Loader2,
  Eye,
  EyeOff,
  AlertCircle,
  Edit,
  Trash2,
  Check,
  Copy,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useNotification } from "@/components/providers/notification-context";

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

export default function VendorAdminUsersPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const { showError, showSuccess } = useNotification();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  // Create user form
  const [createFormData, setCreateFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    role: "user" as "vendor_admin" | "user",
  });
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [showCreateConfirmPassword, setShowCreateConfirmPassword] =
    useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [createError, setCreateError] = useState("");

  // Edit user form
  const [editFormData, setEditFormData] = useState({
    name: "",
    role: "user" as "vendor_admin" | "user",
  });
  const [updatingUser, setUpdatingUser] = useState(false);
  const [updateError, setUpdateError] = useState("");

  // Password form
  const [passwordData, setPasswordData] = useState({
    newPassword: "",
    confirmPassword: "",
  });
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  // Delete confirmation
  const [deletingUser, setDeletingUser] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/admin/login");
    }
    if (
      status === "authenticated" &&
      session?.user?.role !== "vendor_admin"
    ) {
      router.push("/admin/analytics");
    }
  }, [session, status, router]);

  useEffect(() => {
    if (session?.user?.role === "vendor_admin") {
      fetchUsers();
    }
  }, [session]);

  const fetchUsers = async () => {
    try {
      const res = await fetch("/api/vendor-admin/users");
      if (res.ok) {
        const data = await res.json();
        setUsers(Array.isArray(data) ? data : []);
      } else {
        const errorData = await res.json().catch(() => ({ error: "Unknown error" }));
        console.error("Failed to fetch users:", errorData);
        showError(`Failed to load users: ${errorData.error || "Unknown error"}`);
      }
    } catch (error) {
      console.error("Failed to fetch users:", error);
      showError(
        `Failed to load users: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreateDialog = () => {
    setCreateFormData({
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
      role: "user",
    });
    setCreateError("");
    setCreateDialogOpen(true);
  };

  const handleCloseCreateDialog = () => {
    setCreateDialogOpen(false);
    setCreateFormData({
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
      role: "user",
    });
    setCreateError("");
  };

  const handleCreateUser = async () => {
    setCreateError("");

    if (!createFormData.email || !createFormData.password) {
      setCreateError("Email and password are required");
      return;
    }

    if (createFormData.password.length < 8) {
      setCreateError("Password must be at least 8 characters long");
      return;
    }

    if (createFormData.password !== createFormData.confirmPassword) {
      setCreateError("Passwords do not match");
      return;
    }

    setCreatingUser(true);
    try {
      const res = await fetch("/api/vendor-admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: createFormData.name || undefined,
          email: createFormData.email,
          password: createFormData.password,
          role: createFormData.role,
        }),
      });

      if (res.ok) {
        handleCloseCreateDialog();
        fetchUsers();
        showSuccess("User created successfully");
      } else {
        const error = await res.json();
        setCreateError(error.error || "Failed to create user");
      }
    } catch (error) {
      console.error("Failed to create user:", error);
      setCreateError("Failed to create user");
    } finally {
      setCreatingUser(false);
    }
  };

  const handleOpenEditDialog = (user: User) => {
    setEditingUser(user);
    setEditFormData({
      name: user.name || "",
      role: (user.role === "vendor_admin" ? "vendor_admin" : "user") as
        | "vendor_admin"
        | "user",
    });
    setUpdateError("");
    setEditDialogOpen(true);
  };

  const handleCloseEditDialog = () => {
    setEditDialogOpen(false);
    setEditingUser(null);
    setEditFormData({
      name: "",
      role: "user",
    });
    setUpdateError("");
  };

  const handleUpdateUser = async () => {
    if (!editingUser) return;

    setUpdateError("");
    setUpdatingUser(true);
    try {
      const res = await fetch("/api/vendor-admin/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: editingUser.id,
          name: editFormData.name || null,
          role: editFormData.role,
        }),
      });

      if (res.ok) {
        handleCloseEditDialog();
        fetchUsers();
        showSuccess("User updated successfully");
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

  const handleOpenPasswordDialog = (user: User) => {
    setSelectedUser(user);
    setPasswordData({
      newPassword: "",
      confirmPassword: "",
    });
    setPasswordError("");
    setPasswordDialogOpen(true);
  };

  const handleClosePasswordDialog = () => {
    setPasswordDialogOpen(false);
    setSelectedUser(null);
    setPasswordData({
      newPassword: "",
      confirmPassword: "",
    });
    setPasswordError("");
  };

  const handleUpdatePassword = async () => {
    if (!selectedUser) return;

    setPasswordError("");

    if (!passwordData.newPassword || !passwordData.confirmPassword) {
      setPasswordError("Both password fields are required");
      return;
    }

    if (passwordData.newPassword.length < 8) {
      setPasswordError("Password must be at least 8 characters long");
      return;
    }

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setPasswordError("Passwords do not match");
      return;
    }

    setUpdatingPassword(true);
    try {
      const res = await fetch("/api/vendor-admin/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedUser.id,
          password: passwordData.newPassword,
        }),
      });

      if (res.ok) {
        handleClosePasswordDialog();
        showSuccess(`Password updated successfully for ${selectedUser.email}`);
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

  const handleOpenDeleteDialog = (user: User) => {
    setSelectedUser(user);
    setDeleteDialogOpen(true);
  };

  const handleCloseDeleteDialog = () => {
    setDeleteDialogOpen(false);
    setSelectedUser(null);
  };

  const handleDeleteUser = async () => {
    if (!selectedUser) return;

    setDeletingUser(true);
    try {
      const res = await fetch(
        `/api/vendor-admin/users?userId=${selectedUser.id}`,
        {
          method: "DELETE",
        }
      );

      if (res.ok) {
        handleCloseDeleteDialog();
        fetchUsers();
        showSuccess("User removed from vendor successfully");
      } else {
        const error = await res.json();
        showError(error.error || "Failed to remove user");
      }
    } catch (error) {
      console.error("Failed to remove user:", error);
      showError("Failed to remove user");
    } finally {
      setDeletingUser(false);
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

  if (session?.user?.role !== "vendor_admin") {
    return null;
  }

  return (
    <AdminLayout>
      <PageHeader title="User Management" />
      <div className="px-6 py-6">
        <div className="flex justify-between items-center mb-6">
          <p className="text-muted-foreground">
            Manage users for your vendor. You can create, edit, and remove users
            associated with your vendor.
          </p>
          <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={handleOpenCreateDialog}>
                <Plus className="h-4 w-4 mr-2" />
                Add User
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create New User</DialogTitle>
                <DialogDescription>
                  Create a new user for your vendor. The user will be
                  automatically associated with your vendor.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="create-name">Name (Optional)</Label>
                  <Input
                    id="create-name"
                    value={createFormData.name}
                    onChange={(e) =>
                      setCreateFormData({
                        ...createFormData,
                        name: e.target.value,
                      })
                    }
                    placeholder="User name"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="create-email">Email *</Label>
                  <Input
                    id="create-email"
                    type="email"
                    value={createFormData.email}
                    onChange={(e) =>
                      setCreateFormData({
                        ...createFormData,
                        email: e.target.value,
                      })
                    }
                    placeholder="user@example.com"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="create-password">Password *</Label>
                  <div className="relative">
                    <Input
                      id="create-password"
                      type={showCreatePassword ? "text" : "password"}
                      value={createFormData.password}
                      onChange={(e) =>
                        setCreateFormData({
                          ...createFormData,
                          password: e.target.value,
                        })
                      }
                      placeholder="Minimum 8 characters"
                      className="pr-10"
                      required
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                      onClick={() =>
                        setShowCreatePassword(!showCreatePassword)
                      }
                    >
                      {showCreatePassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="create-confirm-password">
                    Confirm Password *
                  </Label>
                  <div className="relative">
                    <Input
                      id="create-confirm-password"
                      type={showCreateConfirmPassword ? "text" : "password"}
                      value={createFormData.confirmPassword}
                      onChange={(e) =>
                        setCreateFormData({
                          ...createFormData,
                          confirmPassword: e.target.value,
                        })
                      }
                      placeholder="Confirm password"
                      className="pr-10"
                      required
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                      onClick={() =>
                        setShowCreateConfirmPassword(!showCreateConfirmPassword)
                      }
                    >
                      {showCreateConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="create-role">Role</Label>
                  <Select
                    value={createFormData.role}
                    onValueChange={(value: "vendor_admin" | "user") =>
                      setCreateFormData({
                        ...createFormData,
                        role: value,
                      })
                    }
                  >
                    <SelectTrigger id="create-role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">User</SelectItem>
                      <SelectItem value="vendor_admin">Vendor Admin</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {createError && (
                  <div className="flex items-center gap-2 p-3 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-md">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{createError}</span>
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCloseCreateDialog}
                  disabled={creatingUser}
                  className="border-border"
                >
                  Cancel
                </Button>
                <Button onClick={handleCreateUser} disabled={creatingUser}>
                  {creatingUser ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4 mr-2" />
                      Create User
                    </>
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        {users.length === 0 ? (
          <Card className="border border-border">
            <CardContent className="py-12 text-center">
              <Users className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">No users found</p>
              <Button className="mt-4" onClick={handleOpenCreateDialog}>
                <Plus className="h-4 w-4 mr-2" />
                Create First User
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="border border-border">
            <CardHeader className="border-b border-border">
              <CardTitle>Users</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border">
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((user) => (
                    <TableRow
                      key={user.id}
                      className="border-b border-border hover:bg-muted/50"
                    >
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
                        {new Date(user.createdAt).toLocaleDateString()}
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
                          {parseInt(session?.user?.id || "0") !== user.id && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenDeleteDialog(user)}
                              className="border-border text-destructive hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4 mr-2" />
                              Remove
                            </Button>
                          )}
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
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit User</DialogTitle>
              <DialogDescription>
                {editingUser && (
                  <>
                    Update information for{" "}
                    <span className="font-medium">
                      {editingUser.name || editingUser.email}
                    </span>{" "}
                    ({editingUser.email})
                  </>
                )}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="edit-name">Name</Label>
                <Input
                  id="edit-name"
                  value={editFormData.name}
                  onChange={(e) =>
                    setEditFormData({
                      ...editFormData,
                      name: e.target.value,
                    })
                  }
                  placeholder="User name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-role">Role</Label>
                <Select
                  value={editFormData.role}
                  onValueChange={(value: "vendor_admin" | "user") =>
                    setEditFormData({
                      ...editFormData,
                      role: value,
                    })
                  }
                  disabled={updatingUser}
                >
                  <SelectTrigger id="edit-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="user">User</SelectItem>
                    <SelectItem value="vendor_admin">Vendor Admin</SelectItem>
                  </SelectContent>
                </Select>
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
        <Dialog
          open={passwordDialogOpen}
          onOpenChange={setPasswordDialogOpen}
        >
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
                    value={passwordData.newPassword}
                    onChange={(e) =>
                      setPasswordData({
                        ...passwordData,
                        newPassword: e.target.value,
                      })
                    }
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
                    value={passwordData.confirmPassword}
                    onChange={(e) =>
                      setPasswordData({
                        ...passwordData,
                        confirmPassword: e.target.value,
                      })
                    }
                    placeholder="Confirm new password"
                    className="pr-10"
                    disabled={updatingPassword}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                    onClick={() =>
                      setShowConfirmPassword(!showConfirmPassword)
                    }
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

        {/* Delete User Dialog */}
        <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Remove User from Vendor</DialogTitle>
              <DialogDescription>
                {selectedUser && (
                  <>
                    Are you sure you want to remove{" "}
                    <span className="font-medium">
                      {selectedUser.name || selectedUser.email}
                    </span>{" "}
                    ({selectedUser.email}) from your vendor? This will remove
                    their access to your vendor's resources.
                  </>
                )}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={handleCloseDeleteDialog}
                disabled={deletingUser}
                className="border-border"
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={handleDeleteUser}
                disabled={deletingUser}
              >
                {deletingUser ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Removing...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4 mr-2" />
                    Remove User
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
