"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { useVendor } from "@/components/providers/vendor-context";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Download, Filter } from "lucide-react";
import { type DateRange } from "react-day-picker";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "@/components/charts/chart-wrapper";

interface Rating {
  id: number;
  score: number;
  comment?: string | null;
  customerName?: string | null;
  contact?: string | null;
  createdAt: string;
  location?: { id: number; name: string };
  device?: { id: number; label: string };
}

interface Location {
  id: number;
  name: string;
  parentId?: number | null;
}

const COLORS = [
  "#0088FE",
  "#00C49F",
  "#FFBB28",
  "#FF8042",
  "#8884d8",
  "#82ca9d",
];

// CSV export utility
function exportToCSV(data: Rating[], filename: string) {
  if (data.length === 0) {
    alert("No data to export");
    return;
  }

  const headers = [
    "ID",
    "Date",
    "Location",
    "Device",
    "Score",
    "Customer Name",
    "Contact",
    "Comment",
  ];

  const rows = data.map((rating) => [
    rating.id.toString(),
    new Date(rating.createdAt).toLocaleString(),
    rating.location?.name || "Unknown",
    rating.device?.label || "Unknown",
    rating.score.toString(),
    rating.customerName || "",
    rating.contact || "",
    rating.comment || "",
  ]);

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

export default function ReportsPage() {
  const { selectedVendor } = useVendor();
  const { data: session } = useSession();
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<string>("all");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [isFiltering, setIsFiltering] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const lastFetchedVendorRef = useRef<number | null>(null);

  // Fetch locations
  const fetchLocations = useCallback(async () => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      setLocations([]);
      return;
    }

    try {
      const res = await fetch("/api/locations");
      const data = await res.json();
      const locationsArray = Array.isArray(data) ? data : [];
      setLocations(locationsArray);
    } catch (error) {
      console.error("Error fetching locations:", error);
      setLocations([]);
    }
  }, [session?.user?.selectedVendorId]);

  // Fetch ratings based on filters
  const fetchRatings = useCallback(async () => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      setRatings([]);
      setIsFiltering(false);
      setLoading(false);
      return;
    }

    setIsFiltering(true);
    try {
      const params = new URLSearchParams();

      if (selectedLocation && selectedLocation !== "all") {
        params.append("locationId", selectedLocation);
      }

      if (dateRange?.from) {
        params.append("startDate", dateRange.from.toISOString().split("T")[0]);
      }

      if (dateRange?.to) {
        params.append("endDate", dateRange.to.toISOString().split("T")[0]);
      }

      // Fetch all ratings (no pagination for reports)
      params.append("limit", "10000");
      params.append("page", "1");

      const queryString = params.toString();
      const url = queryString ? `/api/ratings?${queryString}` : "/api/ratings";
      const response = await fetch(url);
      const result = await response.json();

      const ratingsData = Array.isArray(result?.data)
        ? result.data
        : Array.isArray(result)
        ? result
        : [];

      setRatings(ratingsData);
    } catch (error) {
      console.error("Error fetching ratings:", error);
      setRatings([]);
    } finally {
      setIsFiltering(false);
      setLoading(false);
    }
  }, [session?.user?.selectedVendorId, selectedLocation, dateRange]);

  // Clear data immediately when client-side vendor changes (for UX)
  useEffect(() => {
    if (selectedVendor?.id) {
      const sessionVendorId = session?.user?.selectedVendorId
        ? parseInt(session.user.selectedVendorId)
        : null;

      // If client vendor doesn't match session vendor yet, we're in transition
      if (sessionVendorId !== selectedVendor.id) {
        setRatings([]);
        setLocations([]);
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
      setLocations([]);
      setLoading(false);
      return;
    }

    // Only fetch if the session vendor changed
    if (mounted && sessionVendorId !== lastFetchedVendorRef.current) {
      lastFetchedVendorRef.current = sessionVendorId;
      fetchLocations();
      fetchRatings();
    }
  }, [mounted, session?.user?.selectedVendorId, fetchLocations, fetchRatings]);

  // Apply filters
  const handleApplyFilters = () => {
    setLoading(true);
    fetchRatings();
  };

  // Reset filters
  const handleResetFilters = () => {
    setSelectedLocation("all");
    setDateRange(undefined);
    setLoading(true);
    setTimeout(() => {
      fetchRatings();
    }, 100);
  };

  // Export to CSV
  const handleExportCSV = () => {
    const dateStr =
      dateRange?.from && dateRange?.to
        ? `${dateRange.from.toISOString().split("T")[0]}_to_${
            dateRange.to.toISOString().split("T")[0]
          }`
        : "all_dates";
    const locationStr =
      selectedLocation === "all"
        ? "all_locations"
        : locations
            .find((l) => l.id.toString() === selectedLocation)
            ?.name.replace(/\s+/g, "_") || "selected_location";
    const filename = `ratings_report_${locationStr}_${dateStr}.csv`;
    exportToCSV(ratings, filename);
  };

  // Chart data processing functions
  const getRatingsOverTime = () => {
    if (!mounted || !Array.isArray(ratings) || ratings.length === 0) return [];

    // Determine date range for chart
    const startDate =
      dateRange?.from || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = dateRange?.to || new Date();

    const days = Math.ceil(
      (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    const numDays = Math.min(Math.max(days, 1), 90); // Limit to 90 days max

    return Array.from({ length: numDays }, (_, i) => {
      const date = new Date(startDate);
      date.setDate(date.getDate() + i);
      const dateStr = date.toISOString().split("T")[0];

      const dayRatings = ratings.filter(
        (r) => r.createdAt?.split("T")[0] === dateStr
      );

      return {
        date: date.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }),
        ratings: dayRatings.length,
        average:
          dayRatings.length > 0
            ? Number(
                (
                  dayRatings.reduce((sum, r) => sum + r.score, 0) /
                  dayRatings.length
                ).toFixed(2)
              )
            : 0,
      };
    });
  };

  const getScoreDistribution = () => {
    if (!Array.isArray(ratings) || ratings.length === 0) return [];
    return [1, 2, 3, 4, 5].map((score) => ({
      score: `${score} Star${score > 1 ? "s" : ""}`,
      count: ratings.filter((r) => r.score === score).length,
    }));
  };

  const getRatingsByLocation = () => {
    if (!Array.isArray(ratings) || ratings.length === 0) return [];
    const locationMap = new Map<
      string,
      { count: number; totalScore: number }
    >();

    ratings.forEach((r) => {
      const locationName = r.location?.name || "Unknown";
      const existing = locationMap.get(locationName) || {
        count: 0,
        totalScore: 0,
      };
      locationMap.set(locationName, {
        count: existing.count + 1,
        totalScore: existing.totalScore + r.score,
      });
    });

    return Array.from(locationMap.entries())
      .map(([name, data]) => ({
        name,
        count: data.count,
        average:
          data.count > 0
            ? Number((data.totalScore / data.count).toFixed(2))
            : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  };

  const getRatingsByLocationPie = () => {
    if (!Array.isArray(ratings) || ratings.length === 0) return [];
    const locationMap = new Map<string, number>();

    ratings.forEach((r) => {
      const locationName = r.location?.name || "Unknown";
      locationMap.set(locationName, (locationMap.get(locationName) || 0) + 1);
    });

    return Array.from(locationMap.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  };

  const getHourlyDistribution = () => {
    if (!Array.isArray(ratings) || ratings.length === 0) return [];
    const hourlyMap = new Map<number, number>();

    ratings.forEach((r) => {
      const hour = new Date(r.createdAt).getHours();
      hourlyMap.set(hour, (hourlyMap.get(hour) || 0) + 1);
    });

    return Array.from({ length: 24 }, (_, i) => ({
      hour: `${i}:00`,
      count: hourlyMap.get(i) || 0,
    }));
  };

  // Calculate summary stats
  const stats = {
    totalRatings: ratings.length,
    averageScore:
      ratings.length > 0
        ? Number(
            (
              ratings.reduce((sum, r) => sum + r.score, 0) / ratings.length
            ).toFixed(2)
          )
        : 0,
    fiveStar: ratings.filter((r) => r.score === 5).length,
    oneStar: ratings.filter((r) => r.score === 1).length,
  };

  return (
    <AdminLayout>
      <PageHeader title="Reports" />
      <div className="px-6 py-6">
        {/* Filters Section */}
        <Card className="mb-6 border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle className="flex items-center gap-2">
              <Filter className="h-5 w-5" />
              Filters
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
              <div className="space-y-2">
                <Label htmlFor="location">Location</Label>
                <Select
                  value={selectedLocation}
                  onValueChange={setSelectedLocation}
                >
                  <SelectTrigger id="location">
                    <SelectValue placeholder="Select location" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Locations</SelectItem>
                    {locations.map((location) => (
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
              <div className="space-y-2">
                <Label htmlFor="date-range">Date Range</Label>
                <DateRangePicker
                  dateRange={dateRange}
                  onSelect={setDateRange}
                  placeholder="Select date range"
                />
              </div>
              <div className="space-y-2 flex items-end">
                <div className="flex gap-2 w-full">
                  <Button
                    onClick={handleApplyFilters}
                    className="flex-1"
                    disabled={isFiltering}
                  >
                    {isFiltering ? "Applying..." : "Apply Filters"}
                  </Button>
                  <Button
                    onClick={handleResetFilters}
                    variant="outline"
                    disabled={isFiltering}
                    className="border-border"
                  >
                    Reset
                  </Button>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between pt-4 border-t">
              <div className="text-sm text-muted-foreground">
                Showing {ratings.length} rating{ratings.length !== 1 ? "s" : ""}
              </div>
              <Button onClick={handleExportCSV} disabled={ratings.length === 0}>
                <Download className="h-4 w-4 mr-2" />
                Export to CSV
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Summary Stats */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
            <Card className="border border-border">
              <CardHeader className="pb-2 border-b border-border">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Total Ratings
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{stats.totalRatings}</div>
              </CardContent>
            </Card>
            <Card className="border border-border">
              <CardHeader className="pb-2 border-b border-border">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Average Score
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">
                  {stats.averageScore.toFixed(1)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">Out of 5.0</p>
              </CardContent>
            </Card>
            <Card className="border border-border">
              <CardHeader className="pb-2 border-b border-border">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  5 Star Ratings
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{stats.fiveStar}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {stats.totalRatings > 0
                    ? `${((stats.fiveStar / stats.totalRatings) * 100).toFixed(
                        1
                      )}%`
                    : "0%"}
                </p>
              </CardContent>
            </Card>
            <Card className="border border-border">
              <CardHeader className="pb-2 border-b border-border">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  1 Star Ratings
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{stats.oneStar}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {stats.totalRatings > 0
                    ? `${((stats.oneStar / stats.totalRatings) * 100).toFixed(
                        1
                      )}%`
                    : "0%"}
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Charts Section */}
        {!loading && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Ratings Over Time */}
            <Card className="border border-border">
              <CardHeader className="border-b border-border">
                <CardTitle>Ratings Over Time</CardTitle>
              </CardHeader>
              <CardContent>
                {ratings.length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <LineChart data={getRatingsOverTime()}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="date" />
                      <YAxis yAxisId="left" />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        domain={[0, 5]}
                      />
                      <Tooltip />
                      <Legend />
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey="ratings"
                        stroke="#0088FE"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                        name="Count"
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="average"
                        stroke="#FF8042"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                        name="Avg Score"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                    No ratings data available
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Score Distribution */}
            <Card className="border border-border">
              <CardHeader className="border-b border-border">
                <CardTitle>Score Distribution</CardTitle>
              </CardHeader>
              <CardContent>
                {ratings.length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={getScoreDistribution()}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="score" />
                      <YAxis />
                      <Tooltip />
                      <Bar dataKey="count" fill="#00C49F" />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                    No ratings data available
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Ratings by Location - Pie Chart */}
            <Card className="border border-border">
              <CardHeader className="border-b border-border">
                <CardTitle>Ratings by Location</CardTitle>
              </CardHeader>
              <CardContent>
                {getRatingsByLocationPie().length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <PieChart>
                      <Pie
                        data={getRatingsByLocationPie()}
                        cx="50%"
                        cy="50%"
                        labelLine={false}
                        label={({ name, percent }) =>
                          `${name}: ${
                            percent ? (percent * 100).toFixed(0) : 0
                          }%`
                        }
                        outerRadius={80}
                        fill="#8884d8"
                        dataKey="value"
                      >
                        {getRatingsByLocationPie().map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={COLORS[index % COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                    No location data available
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Hourly Distribution */}
            <Card className="border border-border">
              <CardHeader className="border-b border-border">
                <CardTitle>Ratings by Hour of Day</CardTitle>
              </CardHeader>
              <CardContent>
                {ratings.length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={getHourlyDistribution()}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="hour" />
                      <YAxis />
                      <Tooltip />
                      <Bar dataKey="count" fill="#8884d8" />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                    No ratings data available
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Top Locations by Rating Count and Average */}
            <Card className="lg:col-span-2 border border-border">
              <CardHeader className="border-b border-border">
                <CardTitle>Top Locations - Count & Average Score</CardTitle>
              </CardHeader>
              <CardContent>
                {getRatingsByLocation().length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={getRatingsByLocation()}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        dataKey="name"
                        angle={-45}
                        textAnchor="end"
                        height={100}
                      />
                      <YAxis yAxisId="left" />
                      <YAxis yAxisId="right" orientation="right" />
                      <Tooltip />
                      <Legend />
                      <Bar
                        yAxisId="left"
                        dataKey="count"
                        fill="#0088FE"
                        name="Rating Count"
                      />
                      <Bar
                        yAxisId="right"
                        dataKey="average"
                        fill="#00C49F"
                        name="Average Score"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                    No location data available
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
