"use client";

import { useState, useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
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
import { LottieAnimation } from "@/components/ui/lottie-animation";
import { Upload, Plus, Trash2, Edit, Image as ImageIcon, Loader2, RefreshCw, Folder } from "lucide-react";
import Image from "next/image";
import { adminPath } from "@/lib/config/admin-path";

interface EmojiItem {
  id: number;
  name: string;
  fileUrl: string;
  fileType: "lottie" | "png";
  order: number;
  createdAt: string;
}

interface EmojiCollection {
  id: number;
  name: string;
  description: string | null;
  vendorId: number | null;
  vendor: {
    id: number;
    name: string;
  } | null;
  items: EmojiItem[];
  createdAt: string;
  updatedAt: string;
}

export default function EmojiCollectionsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [collections, setCollections] = useState<EmojiCollection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showItemDialog, setShowItemDialog] = useState(false);
  const [selectedCollection, setSelectedCollection] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [newCollection, setNewCollection] = useState({
    name: "",
    description: "",
  });
  const [newItem, setNewItem] = useState({
    name: "",
    order: 0,
  });
  const [uploadedFiles, setUploadedFiles] = useState<string[]>([]);
  const [availableFiles, setAvailableFiles] = useState<Array<{
    path: string;
    url: string;
    name: string;
    type: "lottie" | "png";
    size?: number;
    modified?: Date;
  }>>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push(adminPath("/login"));
    }
    if (status === "authenticated" && session?.user?.role !== "super_admin") {
      router.push(adminPath("/analytics"));
    }
  }, [session, status, router]);

  useEffect(() => {
    if (session?.user?.role === "super_admin") {
      fetchCollections();
    }
  }, [session]);

  const fetchCollections = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/emoji-collections");
      if (res.ok) {
        const data = await res.json();
        setCollections(data);
      } else {
        setError("Failed to fetch emoji collections");
      }
    } catch (error) {
      console.error("Failed to fetch emoji collections:", error);
      setError("Failed to fetch emoji collections");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError("");

    try {
      const res = await fetch("/api/emoji-collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newCollection.name,
          description: newCollection.description || null,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create collection");
      }

      setNewCollection({ name: "", description: "" });
      setShowAddDialog(false);
      fetchCollections();
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteCollection = async (id: number) => {
    if (!confirm("Are you sure you want to delete this collection? All emoji items will be deleted.")) {
      return;
    }

    try {
      const res = await fetch(`/api/emoji-collections?id=${id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete collection");
      }

      fetchCollections();
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    }
  };

  const handleUploadEmoji = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedCollection) return;

    setUploading(true);
    setError("");

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("collectionId", selectedCollection.toString());
      formData.append("name", newItem.name || file.name);
      formData.append("order", newItem.order.toString());

      const res = await fetch("/api/emoji-items", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to upload emoji");
      }

      setNewItem({ name: "", order: 0 });
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      fetchCollections();
      loadAvailableFiles(); // Refresh available files
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    } finally {
      setUploading(false);
    }
  };

  const handleSelectExistingFile = async (fileUrl: string, fileName: string, fileType: "lottie" | "png") => {
    if (!selectedCollection || !newItem.name) {
      setError("Please enter an emoji name first");
      return;
    }

    setUploading(true);
    setError("");

    try {
      const res = await fetch("/api/emoji-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collectionId: selectedCollection,
          name: newItem.name,
          fileUrl: fileUrl,
          fileType: fileType,
          order: newItem.order,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to add emoji");
      }

      setNewItem({ name: "", order: 0 });
      fetchCollections();
      loadAvailableFiles(); // Refresh available files
      setError(""); // Clear any errors
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteItem = async (itemId: number) => {
    if (!confirm("Are you sure you want to delete this emoji?")) {
      return;
    }

    try {
      const res = await fetch(`/api/emoji-items?id=${itemId}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete emoji");
      }

      fetchCollections();
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    }
  };

  const openItemDialog = (collectionId: number) => {
    setSelectedCollection(collectionId);
    // Auto-set order to the next available number (number of existing items)
    const collection = collections.find((c) => c.id === collectionId);
    const nextOrder = collection?.items.length || 0;
    setNewItem({ name: "", order: nextOrder });
    setShowItemDialog(true);
    setError("");
  };

  const loadUploadedFiles = async () => {
    if (!selectedCollection) return;

    try {
      const res = await fetch(`/api/emoji-items?collectionId=${selectedCollection}`);
      if (res.ok) {
        const items = await res.json();
        setUploadedFiles(items.map((item: EmojiItem) => item.fileUrl));
      }
    } catch (error) {
      console.error("Failed to load uploaded files:", error);
    }
  };

  const loadAvailableFiles = async () => {
    setLoadingFiles(true);
    try {
      const res = await fetch("/api/emoji-files");
      if (res.ok) {
        const files = await res.json();
        setAvailableFiles(files);
      } else {
        setError("Failed to load available emoji files");
      }
    } catch (error) {
      console.error("Failed to load available files:", error);
      setError("Failed to load available emoji files");
    } finally {
      setLoadingFiles(false);
    }
  };

  useEffect(() => {
    if (showItemDialog && selectedCollection) {
      loadUploadedFiles();
      loadAvailableFiles();
    }
  }, [showItemDialog, selectedCollection]);

  return (
    <AdminLayout>
      <PageHeader
        title="Emoji Collections"
        backHref="/admin/analytics"
        backLabel="Back to Dashboard"
        action={
          <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
            <DialogTrigger asChild>
              <Button
                onClick={() => {
                  setShowAddDialog(true);
                  setError("");
                  setNewCollection({ name: "", description: "" });
                }}
              >
                <Plus className="h-4 w-4 mr-2" />
                New Collection
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create Emoji Collection</DialogTitle>
                <DialogDescription>
                  Create a new collection to organize your emoji files (Lottie or PNG).
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreateCollection} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="collectionName">Collection Name</Label>
                  <Input
                    id="collectionName"
                    type="text"
                    value={newCollection.name}
                    onChange={(e) => setNewCollection({ ...newCollection, name: e.target.value })}
                    maxLength={120}
                    required
                    autoFocus
                    placeholder="e.g., Happy Faces"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="collectionDescription">Description (optional)</Label>
                  <Textarea
                    id="collectionDescription"
                    value={newCollection.description}
                    onChange={(e) => setNewCollection({ ...newCollection, description: e.target.value })}
                    placeholder="Describe this collection..."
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
                      setNewCollection({ name: "", description: "" });
                      setError("");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={creating}>
                    {creating ? "Creating..." : "Create Collection"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      />
      <div className="px-6 py-6">
        {error && !showAddDialog && !showItemDialog && (
          <div className="mb-4 bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
            {error}
          </div>
        )}
        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : collections.length === 0 ? (
          <Card className="border border-border">
            <CardContent className="py-12 text-center">
              <p className="text-muted-foreground">No emoji collections found</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {collections.map((collection) => (
              <Card key={collection.id} className="border border-border">
                <CardHeader className="border-b border-border">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle>{collection.name}</CardTitle>
                      {collection.description && (
                        <p className="text-sm text-muted-foreground mt-1">{collection.description}</p>
                      )}
                      {collection.vendor && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Vendor: {collection.vendor.name}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openItemDialog(collection.id)}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Emoji
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleDeleteCollection(collection.id)}
                        className="text-destructive hover:text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-4">
                  {collection.items.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      No emoji items in this collection
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                      {collection.items.map((item) => (
                        <div
                          key={item.id}
                          className="relative group border border-border rounded-lg p-3 hover:bg-muted/50 transition-colors"
                        >
                          <div className="aspect-square flex items-center justify-center mb-2">
                            {item.fileType === "lottie" ? (
                              <LottieAnimation
                                src={item.fileUrl}
                                className="w-full h-full"
                                loop={true}
                                autoplay={true}
                              />
                            ) : (
                              <Image
                                src={item.fileUrl}
                                alt={item.name}
                                fill
                                className="object-contain"
                              />
                            )}
                          </div>
                          <p className="text-xs text-center font-medium truncate">{item.name}</p>
                          <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-6 w-6 p-0"
                              onClick={() => handleDeleteItem(item.id)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Add Emoji Dialog */}
      <Dialog open={showItemDialog} onOpenChange={setShowItemDialog}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Emoji to Collection</DialogTitle>
            <DialogDescription>
              Upload a new emoji file (Lottie or PNG) or select from already uploaded files.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="itemName">Emoji Name</Label>
              <Input
                id="itemName"
                type="text"
                value={newItem.name}
                onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
                maxLength={120}
                placeholder="e.g., Happy Face"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="itemOrder">Display Order (Rating Number)</Label>
              <Input
                id="itemOrder"
                type="number"
                value={newItem.order}
                onChange={(e) => setNewItem({ ...newItem, order: parseInt(e.target.value) || 0 })}
                min={0}
                max={4}
              />
              <p className="text-xs text-muted-foreground">
                Order 0 = Rating 5 (best), Order 1 = Rating 4, ..., Order 4 = Rating 1 (worst).
                Upload emojis from best to worst (left to right). First emoji (order 0) shows for Rating 5, last emoji (order 4) shows for Rating 1.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Upload New File</Label>
              <div className="flex items-center gap-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".lottie,.png,image/png,application/json"
                  onChange={handleUploadEmoji}
                  className="hidden"
                  id="emoji-file-upload"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading || !selectedCollection}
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
                      Choose File
                    </>
                  )}
                </Button>
                <p className="text-xs text-muted-foreground">
                  Lottie (.lottie) or PNG (.png) files. Max 10MB for Lottie, 5MB for PNG.
                </p>
              </div>
            </div>
            {error && (
              <div className="bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
                {error}
              </div>
            )}
            {selectedCollection && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="flex items-center gap-2">
                      <Folder className="h-4 w-4" />
                      Select from Uploaded Files in /uploads/emoji
                    </Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={loadAvailableFiles}
                      disabled={loadingFiles}
                      className="h-8"
                    >
                      <RefreshCw className={`h-4 w-4 ${loadingFiles ? "animate-spin" : ""}`} />
                    </Button>
                  </div>
                  {loadingFiles ? (
                    <div className="flex items-center justify-center p-8">
                      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                  ) : availableFiles.length === 0 ? (
                    <p className="text-sm text-muted-foreground p-4 text-center border border-border rounded-md">
                      No emoji files found in /uploads/emoji folder
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3 max-h-96 overflow-y-auto p-3 border border-border rounded-md bg-muted/30">
                        {availableFiles.map((file, index) => {
                          const isAlreadyInCollection = collections
                            .find((c) => c.id === selectedCollection)
                            ?.items.some((item) => item.fileUrl === file.url);

                          const folderPath = file.path.includes("/")
                            ? file.path.substring(0, file.path.lastIndexOf("/"))
                            : "root";

                          return (
                            <div key={index} className="flex flex-col">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isAlreadyInCollection && newItem.name) {
                                    handleSelectExistingFile(file.url, file.name, file.type);
                                  }
                                }}
                                disabled={isAlreadyInCollection || uploading || !newItem.name}
                                className={`relative aspect-square border-2 rounded p-2 transition-all ${
                                  isAlreadyInCollection
                                    ? "border-muted bg-muted/50 opacity-50 cursor-not-allowed"
                                    : "border-border hover:border-primary hover:bg-primary/10 cursor-pointer"
                                } ${uploading || !newItem.name ? "opacity-50 cursor-not-allowed" : ""}`}
                                title={isAlreadyInCollection ? "Already in collection" : `${file.name} (${folderPath})`}
                              >
                                {file.type === "lottie" ? (
                                  <LottieAnimation
                                    src={file.url}
                                    className="w-full h-full"
                                    loop={true}
                                    autoplay={false}
                                  />
                                ) : (
                                  <Image
                                    src={file.url}
                                    alt={file.name}
                                    fill
                                    className="object-contain"
                                  />
                                )}
                                {isAlreadyInCollection && (
                                  <div className="absolute inset-0 flex items-center justify-center bg-background/80 rounded">
                                    <span className="text-xs text-muted-foreground">Added</span>
                                  </div>
                                )}
                              </button>
                              <p className="text-xs text-muted-foreground mt-1 truncate" title={file.name}>
                                {file.name}
                              </p>
                              {folderPath !== "root" && (
                                <p className="text-xs text-muted-foreground/70 truncate" title={folderPath}>
                                  /{folderPath}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {availableFiles.length} file(s) found in /uploads/emoji (including subfolders).
                        Click on an emoji to add it to the collection.
                        Files already in this collection are disabled. Enter an emoji name above first.
                      </p>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setShowItemDialog(false);
                setSelectedCollection(null);
                setNewItem({ name: "", order: 0 });
                setError("");
              }}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
