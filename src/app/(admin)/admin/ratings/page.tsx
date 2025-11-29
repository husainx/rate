"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  AlertTriangle,
} from "lucide-react";
import { type DateRange } from "react-day-picker";
import { useNotification } from "@/components/providers/notification-context";

interface Rating {
  id: number;
  score: number;
  comment: string | null;
  customerName: string | null;
  contact: string | null;
  createdAt: string;
  device?: {
    label: string;
  };
  location?: {
    name: string;
    id: number;
    parentId: number | null;
  };
}

interface Location {
  id: number;
  name: string;
  parentId: number | null;
  type?: {
    name: string;
  };
}

type FilterPreset =
  | "all"
  | "today"
  | "thisWeek"
  | "thisMonth"
  | "lastWeek"
  | "lastMonth"
  | "custom";

interface PaginationInfo {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

// CSV export utility
function exportToCSV(
  data: Rating[],
  filename: string,
  includeContact: boolean = true,
  onError?: (message: string) => void
) {
  if (data.length === 0) {
    if (onError) {
      onError("No data to export");
    } else {
      alert("No data to export");
    }
    return;
  }

  const headers = [
    "ID",
    "Date",
    "Location",
    "Device",
    "Score",
    "Customer Name",
    ...(includeContact ? ["Contact"] : []),
    "Comment",
  ];

  const rows = data.map((rating) => {
    const baseRow = [
      rating.id.toString(),
      new Date(rating.createdAt).toLocaleString(),
      rating.location?.name || "Unknown",
      rating.device?.label || "Unknown",
      rating.score.toString(),
      rating.customerName || "",
    ];
    if (includeContact) {
      baseRow.push(rating.contact || "");
    }
    baseRow.push(rating.comment || "");
    return baseRow;
  });

  const csvContent = [
    headers.join(","),
    ...rows.map((row) =>
      row
        .map((cell) => {
          // Escape commas and quotes in cell content
          const cellStr = String(cell || "");
          if (
            cellStr.includes(",") ||
            cellStr.includes('"') ||
            cellStr.includes("\n")
          ) {
            return `"${cellStr.replace(/"/g, '""')}"`;
          }
          return cellStr;
        })
        .join(",")
    ),
  ].join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", filename);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export default function RatingsPage() {
  const { selectedVendor } = useVendor();
  const { data: session } = useSession();
  const { showError, showWarning, showInfo } = useNotification();
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterPreset, setFilterPreset] = useState<FilterPreset>("all");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<PaginationInfo>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  });
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState({
    current: 0,
    total: 0,
  });
  const lastFetchedVendorRef = useRef<number | null>(null);

  // Export modal state
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportDateRange, setExportDateRange] = useState<DateRange | undefined>(
    undefined
  );
  const [exportLocationId, setExportLocationId] = useState<string>("all");
  const [exportSubLocationId, setExportSubLocationId] = useState<string>("all");
  const [exportContactOnly, setExportContactOnly] = useState(false);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [confirmExportOpen, setConfirmExportOpen] = useState(false);
  const [pendingExportDays, setPendingExportDays] = useState<number | null>(
    null
  );

  const getDateRange = (
    preset: FilterPreset
  ): { start: string; end: string } | null => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (preset) {
      case "today":
        return {
          start: today.toISOString().split("T")[0],
          end: today.toISOString().split("T")[0],
        };
      case "thisWeek": {
        const dayOfWeek = today.getDay();
        const start = new Date(today);
        start.setDate(today.getDate() - dayOfWeek);
        return {
          start: start.toISOString().split("T")[0],
          end: today.toISOString().split("T")[0],
        };
      }
      case "thisMonth": {
        const start = new Date(today.getFullYear(), today.getMonth(), 1);
        return {
          start: start.toISOString().split("T")[0],
          end: today.toISOString().split("T")[0],
        };
      }
      case "lastWeek": {
        const dayOfWeek = today.getDay();
        const weekStart = new Date(today);
        weekStart.setDate(today.getDate() - dayOfWeek - 7);
        const weekEnd = new Date(today);
        weekEnd.setDate(today.getDate() - dayOfWeek - 1);
        return {
          start: weekStart.toISOString().split("T")[0],
          end: weekEnd.toISOString().split("T")[0],
        };
      }
      case "lastMonth": {
        const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        const end = new Date(today.getFullYear(), today.getMonth(), 0);
        return {
          start: start.toISOString().split("T")[0],
          end: end.toISOString().split("T")[0],
        };
      }
      case "custom":
        if (dateRange?.from && dateRange?.to) {
          return {
            start: dateRange.from.toISOString().split("T")[0],
            end: dateRange.to.toISOString().split("T")[0],
          };
        }
        return null;
      default:
        return null;
    }
  };

  const fetchRatings = useCallback(async () => {
    // Use session's selectedVendorId as the source of truth for API calls
    // This ensures we fetch data for the vendor that the API will see
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      setRatings([]);
      setPagination({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const dateRange =
        filterPreset !== "all" ? getDateRange(filterPreset) : null;
      const params = new URLSearchParams();

      // Only add date filters if we have a valid date range
      if (dateRange) {
        params.append("startDate", dateRange.start);
        params.append("endDate", dateRange.end);
      }

      // Add pagination params
      params.append("page", page.toString());
      params.append("limit", "20");

      const queryString = params.toString();
      const url = queryString ? `/api/ratings?${queryString}` : "/api/ratings";
      const res = await fetch(url);
      const response = await res.json();

      if (res.ok && response.data && response.pagination) {
        setRatings(Array.isArray(response.data) ? response.data : []);
        setPagination(response.pagination);
      } else if (res.ok && Array.isArray(response)) {
        // Fallback for old API format
        setRatings(response);
        setPagination({
          page: 1,
          limit: 20,
          total: response.length,
          totalPages: 1,
        });
      } else {
        console.error(
          "Failed to fetch ratings:",
          response.error || "Unknown error"
        );
        setRatings([]);
        setPagination({
          page: 1,
          limit: 20,
          total: 0,
          totalPages: 0,
        });
      }
    } catch (error) {
      console.error("Failed to fetch ratings:", error);
      setRatings([]);
      setPagination({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      });
    } finally {
      setLoading(false);
    }
  }, [session?.user?.selectedVendorId, filterPreset, dateRange, page]);

  useEffect(() => {
    setPage(1); // Reset to first page when filters change
  }, [filterPreset, dateRange, session?.user?.selectedVendorId]);

  // Clear data immediately when client-side vendor changes (for UX)
  useEffect(() => {
    if (selectedVendor?.id) {
      // Client selected a new vendor - clear old data immediately while waiting for session sync
      const sessionVendorId = session?.user?.selectedVendorId
        ? parseInt(session.user.selectedVendorId)
        : null;

      // If client vendor doesn't match session vendor yet, we're in transition
      if (sessionVendorId !== selectedVendor.id) {
        setRatings([]);
        setPagination({
          page: 1,
          limit: 20,
          total: 0,
          totalPages: 0,
        });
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
      setRatings([]);
      setPagination({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      });
      setLoading(false);
      return;
    }

    // Only fetch if the session vendor changed
    if (sessionVendorId !== lastFetchedVendorRef.current) {
      lastFetchedVendorRef.current = sessionVendorId;
      setPage(1); // Reset page when vendor changes
      fetchRatings();
    }
  }, [session?.user?.selectedVendorId, fetchRatings]);

  // Fetch data when filters/pagination change (but vendor is stable)
  useEffect(() => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    // Only fetch if we have a vendor and it matches what we last fetched
    if (sessionVendorId && sessionVendorId === lastFetchedVendorRef.current) {
      fetchRatings();
    }
  }, [
    filterPreset,
    dateRange,
    page,
    session?.user?.selectedVendorId,
    fetchRatings,
  ]);

  const handlePresetChange = (preset: FilterPreset) => {
    setFilterPreset(preset);
    if (preset !== "custom") {
      setDateRange(undefined);
    }
  };

  // Fetch locations for export modal
  const fetchLocations = useCallback(async () => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      setLocations([]);
      return;
    }

    setLoadingLocations(true);
    try {
      const res = await fetch("/api/locations");
      if (res.ok) {
        const data = await res.json();
        setLocations(Array.isArray(data) ? data : []);
      }
    } catch (error) {
      console.error("Failed to fetch locations:", error);
      setLocations([]);
    } finally {
      setLoadingLocations(false);
    }
  }, [session?.user?.selectedVendorId]);

  // Fetch locations when modal opens
  useEffect(() => {
    if (exportModalOpen) {
      fetchLocations();
    }
  }, [exportModalOpen, fetchLocations]);

  // Get parent locations (locations without parentId)
  const parentLocations = useMemo(() => {
    return locations.filter((loc) => loc.parentId === null);
  }, [locations]);

  // Get sub-locations for selected parent location
  const subLocations = useMemo(() => {
    if (exportLocationId === "all") return [];
    const parentId = parseInt(exportLocationId);
    return locations.filter((loc) => loc.parentId === parentId);
  }, [locations, exportLocationId]);

  // Fetch all ratings for export with chunked processing for large date ranges
  const fetchAllRatingsForExport = useCallback(
    async (
      exportDateRange?: DateRange,
      locationId?: string,
      subLocationId?: string,
      contactOnly?: boolean,
      onProgress?: (progress: number, total: number) => void
    ): Promise<Rating[]> => {
      const sessionVendorId = session?.user?.selectedVendorId
        ? parseInt(session.user.selectedVendorId)
        : null;

      if (!sessionVendorId) {
        return [];
      }

      try {
        const baseParams = new URLSearchParams();

        // Add date filters if provided
        if (exportDateRange?.from && exportDateRange?.to) {
          baseParams.append(
            "startDate",
            exportDateRange.from.toISOString().split("T")[0]
          );
          baseParams.append(
            "endDate",
            exportDateRange.to.toISOString().split("T")[0]
          );
        }

        // Determine which location IDs to filter by
        let targetLocationIds: number[] = [];

        if (subLocationId && subLocationId !== "all") {
          targetLocationIds = [parseInt(subLocationId)];
        } else if (locationId && locationId !== "all") {
          const parentId = parseInt(locationId);
          const subLocs = locations.filter((loc) => loc.parentId === parentId);
          if (subLocs.length > 0) {
            targetLocationIds = subLocs.map((loc) => loc.id);
          } else {
            targetLocationIds = [parentId];
          }
        }

        // Use chunked fetching for large datasets
        const CHUNK_SIZE = 1000; // Fetch 1000 records at a time
        let allRatings: Rating[] = [];
        let totalFetched = 0;

        // Get total count for progress tracking
        let totalCount = 0;
        if (targetLocationIds.length > 0) {
          // Sum up counts for all locations
          const countPromises = targetLocationIds.map(async (locId) => {
            const countParams = new URLSearchParams(baseParams);
            countParams.append("locationId", locId.toString());
            countParams.append("limit", "1");
            countParams.append("page", "1");

            const res = await fetch(`/api/ratings?${countParams.toString()}`);
            const response = await res.json();
            return response.pagination?.total || 0;
          });
          const counts = await Promise.all(countPromises);
          totalCount = counts.reduce((sum, count) => sum + count, 0);
        } else {
          // Get total count for all ratings
          const countParams = new URLSearchParams(baseParams);
          countParams.append("limit", "1");
          countParams.append("page", "1");

          const countRes = await fetch(
            `/api/ratings?${countParams.toString()}`
          );
          const countResponse = await countRes.json();
          totalCount = countResponse.pagination?.total || 0;
        }

        if (totalCount === 0) {
          return [];
        }

        // Fetch ratings in chunks
        if (targetLocationIds.length > 0) {
          // Fetch for each location separately with pagination
          for (const locId of targetLocationIds) {
            let currentPage = 1;
            let hasMore = true;

            while (hasMore) {
              const locationParams = new URLSearchParams(baseParams);
              locationParams.append("locationId", locId.toString());
              locationParams.append("limit", CHUNK_SIZE.toString());
              locationParams.append("page", currentPage.toString());

              const res = await fetch(
                `/api/ratings?${locationParams.toString()}`
              );
              const response = await res.json();

              let chunkRatings: Rating[] = [];
              if (response.data && Array.isArray(response.data)) {
                chunkRatings = response.data;
              } else if (Array.isArray(response)) {
                chunkRatings = response;
              }

              if (chunkRatings.length === 0) {
                hasMore = false;
              } else {
                // Remove duplicates
                const uniqueRatings = new Map<number, Rating>();
                chunkRatings.forEach((rating) => {
                  if (!allRatings.find((r) => r.id === rating.id)) {
                    uniqueRatings.set(rating.id, rating);
                  }
                });
                allRatings.push(...Array.from(uniqueRatings.values()));

                totalFetched += chunkRatings.length;
                if (onProgress) {
                  onProgress(totalFetched, totalCount);
                }

                if (chunkRatings.length < CHUNK_SIZE) {
                  hasMore = false;
                } else {
                  currentPage++;
                  // Add small delay to prevent overwhelming the server
                  await new Promise((resolve) => setTimeout(resolve, 50));
                }
              }
            }
          }
        } else {
          // Fetch all ratings with pagination
          let currentPage = 1;
          let hasMore = true;

          while (hasMore) {
            const params = new URLSearchParams(baseParams);
            params.append("limit", CHUNK_SIZE.toString());
            params.append("page", currentPage.toString());

            const res = await fetch(`/api/ratings?${params.toString()}`);
            const response = await res.json();

            let chunkRatings: Rating[] = [];
            if (response.data && Array.isArray(response.data)) {
              chunkRatings = response.data;
            } else if (Array.isArray(response)) {
              chunkRatings = response;
            }

            if (chunkRatings.length === 0) {
              hasMore = false;
            } else {
              allRatings.push(...chunkRatings);
              totalFetched += chunkRatings.length;
              if (onProgress) {
                onProgress(totalFetched, totalCount);
              }

              if (chunkRatings.length < CHUNK_SIZE) {
                hasMore = false;
              } else {
                currentPage++;
                // Add small delay to prevent overwhelming the server
                await new Promise((resolve) => setTimeout(resolve, 50));
              }
            }
          }
        }

        // Filter by contact only if needed
        if (contactOnly) {
          allRatings = allRatings.filter(
            (rating) => rating.contact && rating.contact.trim() !== ""
          );
        }

        // Sort by date (newest first)
        allRatings.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );

        return allRatings;
      } catch (error) {
        console.error("Failed to fetch ratings for export:", error);
        return [];
      }
    },
    [session?.user?.selectedVendorId, locations]
  );

  // Handle opening export modal
  const handleOpenExportModal = () => {
    setExportModalOpen(true);
    // Reset export options
    setExportDateRange(undefined);
    setExportLocationId("all");
    setExportSubLocationId("all");
    setExportContactOnly(false);
  };

  // Calculate days in date range
  const getDaysInRange = (from: Date, to: Date): number => {
    const diffTime = Math.abs(to.getTime() - from.getTime());
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  // Handle export to CSV from modal
  const handleExportCSV = async () => {
    if (!exportDateRange?.from || !exportDateRange?.to) {
      showWarning("Please select a date range");
      return;
    }

    const daysInRange = getDaysInRange(
      exportDateRange.from,
      exportDateRange.to
    );

    // Warn user if date range is large
    if (daysInRange > 7) {
      setPendingExportDays(daysInRange);
      setConfirmExportOpen(true);
      return;
    }

    // Proceed with export
    await proceedWithExport();
  };

  // Proceed with export after confirmation
  const proceedWithExport = async () => {
    if (!exportDateRange?.from || !exportDateRange?.to) {
      return;
    }

    setConfirmExportOpen(false);
    setExporting(true);
    setExportProgress({ current: 0, total: 0 });

    try {
      const allRatings = await fetchAllRatingsForExport(
        exportDateRange,
        exportLocationId,
        exportSubLocationId,
        exportContactOnly,
        (current, total) => {
          setExportProgress({ current, total });
        }
      );

      if (allRatings.length === 0) {
        showInfo("No ratings to export with the selected filters");
        setExporting(false);
        setExportProgress({ current: 0, total: 0 });
        return;
      }

      const dateStr = `${exportDateRange.from.toISOString().split("T")[0]}_to_${
        exportDateRange.to.toISOString().split("T")[0]
      }`;

      let locationStr = "";
      if (exportSubLocationId !== "all") {
        const subLoc = locations.find(
          (loc) => loc.id.toString() === exportSubLocationId
        );
        locationStr = subLoc ? `_${subLoc.name.replace(/\s+/g, "_")}` : "";
      } else if (exportLocationId !== "all") {
        const parentLoc = locations.find(
          (loc) => loc.id.toString() === exportLocationId
        );
        locationStr = parentLoc
          ? `_${parentLoc.name.replace(/\s+/g, "_")}`
          : "";
      }

      const contactStr = exportContactOnly ? "_contact_only" : "";
      const filename = `ratings_export_${dateStr}${locationStr}${contactStr}.csv`;

      // Always include contact column in the export
      exportToCSV(allRatings, filename, true, (msg) => showError(msg));
      setExportModalOpen(false);
      setExportProgress({ current: 0, total: 0 });
    } catch (error) {
      console.error("Error exporting ratings:", error);
      showError("Failed to export ratings. Please try again.");
    } finally {
      setExporting(false);
      setExportProgress({ current: 0, total: 0 });
    }
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Ratings"
        backHref="/admin/analytics"
        backLabel="Dashboard"
      />
      <div className="px-6 py-6">
        <Card className="mb-6 border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>Filter Ratings</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div>
                <Label className="mb-2 block">Quick Filters</Label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant={filterPreset === "all" ? "default" : "outline"}
                    size="sm"
                    onClick={() => handlePresetChange("all")}
                    className={filterPreset !== "all" ? "border-border" : ""}
                  >
                    All Time
                  </Button>
                  <Button
                    variant={filterPreset === "today" ? "default" : "outline"}
                    size="sm"
                    onClick={() => handlePresetChange("today")}
                    className={filterPreset !== "today" ? "border-border" : ""}
                  >
                    Today
                  </Button>
                  <Button
                    variant={
                      filterPreset === "thisWeek" ? "default" : "outline"
                    }
                    size="sm"
                    onClick={() => handlePresetChange("thisWeek")}
                    className={
                      filterPreset !== "thisWeek" ? "border-border" : ""
                    }
                  >
                    This Week
                  </Button>
                  <Button
                    variant={
                      filterPreset === "thisMonth" ? "default" : "outline"
                    }
                    size="sm"
                    onClick={() => handlePresetChange("thisMonth")}
                    className={
                      filterPreset !== "thisMonth" ? "border-border" : ""
                    }
                  >
                    This Month
                  </Button>
                  <Button
                    variant={
                      filterPreset === "lastWeek" ? "default" : "outline"
                    }
                    size="sm"
                    onClick={() => handlePresetChange("lastWeek")}
                    className={
                      filterPreset !== "lastWeek" ? "border-border" : ""
                    }
                  >
                    Last Week
                  </Button>
                  <Button
                    variant={
                      filterPreset === "lastMonth" ? "default" : "outline"
                    }
                    size="sm"
                    onClick={() => handlePresetChange("lastMonth")}
                    className={
                      filterPreset !== "lastMonth" ? "border-border" : ""
                    }
                  >
                    Last Month
                  </Button>
                  <Button
                    variant={filterPreset === "custom" ? "default" : "outline"}
                    size="sm"
                    onClick={() => handlePresetChange("custom")}
                    className={filterPreset !== "custom" ? "border-border" : ""}
                  >
                    Custom Range
                  </Button>
                </div>
              </div>
              {filterPreset === "custom" && (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <Label>Date Range</Label>
                    <DateRangePicker
                      dateRange={dateRange}
                      onSelect={setDateRange}
                      placeholder="Select date range"
                    />
                  </div>
                </>
              )}
              <Separator />
              <div className="flex items-center justify-end">
                <Button
                  onClick={handleOpenExportModal}
                  disabled={pagination.total === 0}
                  variant="outline"
                  className="border-border"
                >
                  <Download className="h-4 w-4 mr-2" />
                  Export to CSV
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>All Ratings</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="space-y-4 p-6">
                {[...Array(5)].map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border">
                    <TableHead>Score</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Comment</TableHead>
                    <TableHead>Device</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ratings.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="text-center text-muted-foreground py-8"
                      >
                        No ratings found
                      </TableCell>
                    </TableRow>
                  ) : (
                    ratings.map((rating) => (
                      <TableRow
                        key={rating.id}
                        className="border-b border-border hover:bg-muted/50"
                      >
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="text-2xl">
                              {rating.score === 5
                                ? "😊"
                                : rating.score === 4
                                ? "🙂"
                                : rating.score === 3
                                ? "😐"
                                : rating.score === 2
                                ? "😕"
                                : "😢"}
                            </span>
                            <span className="font-semibold">
                              {rating.score}/5
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>
                            <div className="font-medium">
                              {rating.customerName || "Anonymous"}
                            </div>
                            {rating.contact && (
                              <div className="text-xs text-muted-foreground">
                                {rating.contact}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-xs">
                          <div className="truncate">
                            {rating.comment || (
                              <span className="text-muted-foreground">-</span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {rating.device?.label || "Unknown"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {rating.location?.name || "Unknown"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {new Date(rating.createdAt).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            )}
            {!loading && pagination.totalPages > 1 && (
              <div className="flex items-center justify-between mt-4">
                <div className="text-sm text-muted-foreground">
                  Showing{" "}
                  {ratings.length > 0 ? (page - 1) * pagination.limit + 1 : 0}{" "}
                  to {Math.min(page * pagination.limit, pagination.total)} of{" "}
                  {pagination.total} ratings
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="border-border"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </Button>
                  <div className="flex items-center gap-1">
                    {Array.from(
                      { length: Math.min(5, pagination.totalPages) },
                      (_, i) => {
                        let pageNum: number;
                        if (pagination.totalPages <= 5) {
                          pageNum = i + 1;
                        } else if (page <= 3) {
                          pageNum = i + 1;
                        } else if (page >= pagination.totalPages - 2) {
                          pageNum = pagination.totalPages - 4 + i;
                        } else {
                          pageNum = page - 2 + i;
                        }
                        return (
                          <Button
                            key={pageNum}
                            variant={page === pageNum ? "default" : "outline"}
                            size="sm"
                            onClick={() => setPage(pageNum)}
                            className={`w-10 ${
                              page !== pageNum ? "border-border" : ""
                            }`}
                          >
                            {pageNum}
                          </Button>
                        );
                      }
                    )}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPage((p) => Math.min(pagination.totalPages, p + 1))
                    }
                    disabled={page === pagination.totalPages}
                    className="border-border"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Export Modal */}
      <Dialog open={exportModalOpen} onOpenChange={setExportModalOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Export Ratings Report</DialogTitle>
            <DialogDescription>
              Configure your export options below. Select a date range and
              optionally filter by location.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="export-date-range">Date Range *</Label>
              <DateRangePicker
                dateRange={exportDateRange}
                onSelect={setExportDateRange}
                placeholder="Select date range"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="export-location">Location</Label>
              <Select
                value={exportLocationId}
                onValueChange={(value) => {
                  setExportLocationId(value);
                  setExportSubLocationId("all"); // Reset sub-location when parent changes
                }}
                disabled={loadingLocations}
              >
                <SelectTrigger id="export-location">
                  <SelectValue placeholder="All Locations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Locations</SelectItem>
                  {parentLocations.map((location) => (
                    <SelectItem
                      key={location.id}
                      value={location.id.toString()}
                    >
                      {location.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {exportLocationId !== "all" && subLocations.length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="export-sub-location">Sub Location</Label>
                <Select
                  value={exportSubLocationId}
                  onValueChange={setExportSubLocationId}
                >
                  <SelectTrigger id="export-sub-location">
                    <SelectValue placeholder="All Sub Locations" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Sub Locations</SelectItem>
                    {subLocations.map((location) => (
                      <SelectItem
                        key={location.id}
                        value={location.id.toString()}
                      >
                        {location.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="export-contact-only"
                checked={exportContactOnly}
                onChange={(e) => setExportContactOnly(e.target.checked)}
                className="h-4 w-4 rounded border-input text-primary focus:ring-2 focus:ring-ring focus:ring-offset-2 cursor-pointer"
              />
              <Label
                htmlFor="export-contact-only"
                className="text-sm font-normal cursor-pointer"
              >
                Export ratings with contact information only
              </Label>
            </div>
          </div>
          {exporting && exportProgress.total > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  Exporting ratings...
                </span>
                <span className="text-muted-foreground">
                  {exportProgress.current} / {exportProgress.total}
                </span>
              </div>
              <div className="w-full bg-secondary rounded-full h-2">
                <div
                  className="bg-primary h-2 rounded-full transition-all duration-300"
                  style={{
                    width: `${
                      (exportProgress.current / exportProgress.total) * 100
                    }%`,
                  }}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setExportModalOpen(false);
                setExportProgress({ current: 0, total: 0 });
              }}
              disabled={exporting}
            >
              Cancel
            </Button>
            <Button
              onClick={handleExportCSV}
              disabled={
                exporting || !exportDateRange?.from || !exportDateRange?.to
              }
            >
              {exporting ? "Exporting..." : "Export"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Export Confirmation Dialog */}
      <Dialog open={confirmExportOpen} onOpenChange={setConfirmExportOpen}>
        <DialogContent className="sm:max-w-[450px]">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex-shrink-0 p-2 rounded-full bg-amber-100 dark:bg-amber-900/30">
                <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <DialogTitle>Large Export Warning</DialogTitle>
                <DialogDescription className="mt-1">
                  Confirm export of large date range
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <div className="py-4">
            <p className="text-sm text-foreground">
              You are exporting{" "}
              <span className="font-semibold">{pendingExportDays} days</span> of
              data.
            </p>
            <p className="text-sm text-muted-foreground mt-2">
              This may take a while. Please do not close the page.
            </p>
            <p className="text-sm text-muted-foreground mt-2">
              Do you want to continue?
            </p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmExportOpen(false);
                setPendingExportDays(null);
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={proceedWithExport}
              className="bg-amber-600 hover:bg-amber-700 text-white"
            >
              Continue Export
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
