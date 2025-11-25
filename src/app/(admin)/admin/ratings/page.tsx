"use client";

import { useState, useEffect, useCallback, useRef } from "react";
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
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type DateRange } from "react-day-picker";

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

export default function RatingsPage() {
  const { selectedVendor } = useVendor();
  const { data: session } = useSession();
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
  const lastFetchedVendorRef = useRef<number | null>(null);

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

  return (
    <AdminLayout>
      <PageHeader
        title="Ratings"
        backHref="/admin/dashboard"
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
                    className={filterPreset !== "thisWeek" ? "border-border" : ""}
                  >
                    This Week
                  </Button>
                  <Button
                    variant={
                      filterPreset === "thisMonth" ? "default" : "outline"
                    }
                    size="sm"
                    onClick={() => handlePresetChange("thisMonth")}
                    className={filterPreset !== "thisMonth" ? "border-border" : ""}
                  >
                    This Month
                  </Button>
                  <Button
                    variant={
                      filterPreset === "lastWeek" ? "default" : "outline"
                    }
                    size="sm"
                    onClick={() => handlePresetChange("lastWeek")}
                    className={filterPreset !== "lastWeek" ? "border-border" : ""}
                  >
                    Last Week
                  </Button>
                  <Button
                    variant={
                      filterPreset === "lastMonth" ? "default" : "outline"
                    }
                    size="sm"
                    onClick={() => handlePresetChange("lastMonth")}
                    className={filterPreset !== "lastMonth" ? "border-border" : ""}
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
                      <TableRow key={rating.id} className="border-b border-border hover:bg-muted/50">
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
                            className={`w-10 ${page !== pageNum ? "border-border" : ""}`}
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
    </AdminLayout>
  );
}
