"use client";

// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 20;

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useVendor } from "@/components/providers/vendor-context";
import { Plus, Smartphone, MapPin, Star } from "lucide-react";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  AreaChart,
  Area,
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
  createdAt: string;
  location?: { id: number; name: string };
  device?: { id: number; label: string };
}

interface Device {
  id: number;
  label: string;
  active: boolean;
  location?: { id: number; name: string };
}

interface Location {
  id: number;
  name: string;
  parentId?: number | null;
  parent?: { id: number; name: string } | null;
}

const COLORS = [
  "#0088FE",
  "#00C49F",
  "#FFBB28",
  "#FF8042",
  "#8884d8",
  "#82ca9d",
];

export default function DashboardPage() {
  const { selectedVendor } = useVendor();
  const { data: session } = useSession();
  const [stats, setStats] = useState({
    totalRatings: 0,
    averageScore: 0,
    activeDevices: 0,
    locations: 0,
  });
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [mounted, setMounted] = useState(false);
  const lastFetchedVendorRef = useRef<number | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Clear data immediately when client-side vendor changes (for UX)
  useEffect(() => {
    if (selectedVendor?.id) {
      const sessionVendorId = session?.user?.selectedVendorId
        ? parseInt(session.user.selectedVendorId)
        : null;

      // If client vendor doesn't match session vendor yet, we're in transition
      if (sessionVendorId !== selectedVendor.id) {
        setRatings([]);
        setDevices([]);
        setLocations([]);
        setStats({
          totalRatings: 0,
          averageScore: 0,
          activeDevices: 0,
          locations: 0,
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
      setDevices([]);
      setLocations([]);
      setStats({
        totalRatings: 0,
        averageScore: 0,
        activeDevices: 0,
        locations: 0,
      });
      setLoading(false);
      return;
    }

    // Only fetch if the session vendor changed
    if (sessionVendorId !== lastFetchedVendorRef.current) {
      lastFetchedVendorRef.current = sessionVendorId;
      setLoading(true);

      // Fetch dashboard stats
      Promise.all([
        fetch("/api/ratings").then((res) => res.json()),
        fetch("/api/devices").then((res) => res.json()),
        fetch("/api/locations").then((res) => res.json()),
      ])
        .then(([ratingsResponse, devicesData, locationsData]) => {
          // Ratings API returns { data: [...], pagination: {...} }
          const ratingsData = Array.isArray(ratingsResponse?.data)
            ? ratingsResponse.data
            : Array.isArray(ratingsResponse)
            ? ratingsResponse
            : [];

          // Ensure devices and locations are arrays
          const devicesArray = Array.isArray(devicesData) ? devicesData : [];
          const locationsArray = Array.isArray(locationsData)
            ? locationsData
            : [];

          setRatings(ratingsData);
          setDevices(devicesArray);
          setLocations(locationsArray);

          const total = ratingsData.length;
          const avg =
            total > 0
              ? ratingsData.reduce(
                  (sum: number, r: Rating) => sum + r.score,
                  0
                ) / total
              : 0;
          const active = devicesArray.filter((d: Device) => d.active).length;
          setStats({
            totalRatings: total,
            averageScore: avg,
            activeDevices: active,
            locations: locationsArray.length,
          });
        })
        .catch((error) => {
          console.error("Error fetching dashboard data:", error);
          // Set empty arrays on error
          setRatings([]);
          setDevices([]);
          setLocations([]);
        })
        .finally(() => setLoading(false));
    }
  }, [session?.user?.selectedVendorId]);

  // Process data for charts
  const getRatingsOverTime = () => {
    if (!mounted || !Array.isArray(ratings)) return [];

    const last30Days = Array.from({ length: 30 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - (29 - i));
      return date.toISOString().split("T")[0];
    });

    return last30Days.map((date) => {
      const count = ratings.filter(
        (r) => r.createdAt?.split("T")[0] === date
      ).length;
      const dateObj = new Date(date + "T00:00:00");
      return {
        date: dateObj.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }),
        ratings: count,
      };
    });
  };

  const getScoreDistribution = () => {
    if (!Array.isArray(ratings)) return [];
    const distribution = [1, 2, 3, 4, 5].map((score) => ({
      score: `${score} Star${score > 1 ? "s" : ""}`,
      count: ratings.filter((r) => r.score === score).length,
    }));
    return distribution;
  };

  const getRatingsByLocation = () => {
    if (!Array.isArray(ratings)) return [];
    const locationMap = new Map<string, number>();
    ratings.forEach((r) => {
      const locationName = r.location?.name || "Unknown";
      locationMap.set(locationName, (locationMap.get(locationName) || 0) + 1);
    });
    return Array.from(locationMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  };

  const getAverageScoreTrend = () => {
    if (!mounted || !Array.isArray(ratings)) return [];

    const last30Days = Array.from({ length: 30 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - (29 - i));
      return date.toISOString().split("T")[0];
    });

    return last30Days.map((date) => {
      const dayRatings = ratings.filter(
        (r) => r.createdAt?.split("T")[0] === date
      );
      const avg =
        dayRatings.length > 0
          ? dayRatings.reduce((sum, r) => sum + r.score, 0) / dayRatings.length
          : 0;
      const dateObj = new Date(date + "T00:00:00");
      return {
        date: dateObj.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }),
        average: Number(avg.toFixed(2)),
      };
    });
  };

  const getRatingsByLocationPie = () => {
    if (!Array.isArray(ratings)) return [];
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

  const getRatingsByParentLocation = () => {
    if (!Array.isArray(ratings) || !Array.isArray(locations)) return [];

    // Create a map of location ID to parent location name
    const locationToParentName = new Map<number, string>();

    // First, find all top-level locations (those without parents)
    const topLevelLocations = locations.filter((loc) => !loc.parentId);

    locations.forEach((loc) => {
      if (loc.parentId) {
        // Find the parent location
        const parent = locations.find((p) => p.id === loc.parentId);
        locationToParentName.set(loc.id, parent?.name || "Unknown Parent");
      } else {
        // Top-level location - use its own name
        locationToParentName.set(loc.id, loc.name);
      }
    });

    // Group ratings by parent location
    const parentMap = new Map<string, { count: number; totalScore: number }>();

    ratings.forEach((r) => {
      if (!r.location) return;

      const parentName = locationToParentName.get(r.location.id) || "Unknown";

      const existing = parentMap.get(parentName) || { count: 0, totalScore: 0 };
      parentMap.set(parentName, {
        count: existing.count + 1,
        totalScore: existing.totalScore + r.score,
      });
    });

    return Array.from(parentMap.entries())
      .map(([name, data]) => ({
        name,
        count: data.count,
        average:
          data.count > 0
            ? Number((data.totalScore / data.count).toFixed(2))
            : 0,
      }))
      .sort((a, b) => b.count - a.count);
  };

  return (
    <AdminLayout>
      <PageHeader title="Dashboard" />
      <div className="px-6 py-6">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <StatCard
              title="Total Ratings"
              value={stats.totalRatings}
              description="All time customer ratings"
            />
            <StatCard
              title="Average Score"
              value={stats.averageScore.toFixed(1)}
              description="Out of 5.0"
            />
            <StatCard
              title="Active Devices"
              value={stats.activeDevices}
              description="Currently online"
            />
            <StatCard
              title="Locations"
              value={stats.locations}
              description="Total locations"
            />
          </div>
        )}

        {/* Charts Section */}
        {!loading && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
            {/* Ratings Over Time */}
            <Card className="border border-border">
              <CardHeader className="border-b border-border">
                <CardTitle>Ratings Over Time (Last 30 Days)</CardTitle>
              </CardHeader>
              <CardContent>
                {ratings.length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <AreaChart data={getRatingsOverTime()}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="date" />
                      <YAxis />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="ratings"
                        stroke="#0088FE"
                        fill="#0088FE"
                        fillOpacity={0.6}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                    No ratings data available yet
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
                    No ratings data available yet
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Average Score Trend */}
            <Card className="border border-border">
              <CardHeader className="border-b border-border">
                <CardTitle>Average Score Trend (Last 30 Days)</CardTitle>
              </CardHeader>
              <CardContent>
                {ratings.length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <LineChart data={getAverageScoreTrend()}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="date" />
                      <YAxis domain={[0, 5]} />
                      <Tooltip />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="average"
                        stroke="#FF8042"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                        name="Average Score"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                    No ratings data available yet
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

            {/* Ratings by Location - Bar Chart */}
            <Card className="lg:col-span-2 border border-border">
              <CardHeader className="border-b border-border">
                <CardTitle>Top Locations by Rating Count</CardTitle>
              </CardHeader>
              <CardContent>
                {getRatingsByLocation().length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={getRatingsByLocation()} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis type="number" />
                      <YAxis dataKey="name" type="category" width={150} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#8884d8" />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                    No location data available
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Parent Locations Comparison */}
            <Card className="lg:col-span-2 border border-border">
              <CardHeader className="border-b border-border">
                <CardTitle>Parent Locations Comparison</CardTitle>
              </CardHeader>
              <CardContent>
                {getRatingsByParentLocation().length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={getRatingsByParentLocation()}>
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
                    No parent location data available
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>Quick Actions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Button asChild>
                <Link href="/admin/devices/new">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Device
                </Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/admin/locations/new">
                  <MapPin className="h-4 w-4 mr-2" />
                  Add Location
                </Link>
              </Button>
              <Button asChild variant="outline" className="border-border">
                <Link href="/admin/ratings">
                  <Star className="h-4 w-4 mr-2" />
                  View All Ratings
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}
