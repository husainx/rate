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
import { Badge } from "@/components/ui/badge";
import {
  AlertCircle,
  TrendingUp,
  TrendingDown,
  Star,
  Phone,
  RefreshCw,
  BarChart3,
} from "lucide-react";
import { type DateRange } from "react-day-picker";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  ComposedChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell,
} from "@/components/charts/chart-wrapper";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { SentimentGauge } from "@/components/charts/sentiment-gauge";
import { DayOfWeekHeatmap } from "@/components/charts/day-of-week-heatmap";
import { format } from "date-fns";
import { useNotification } from "@/components/providers/notification-context";
import Image from "next/image";

interface Location {
  id: number;
  name: string;
  parentId: number | null;
}

interface AnalyticsData {
  overall: {
    totalCount: number;
    count1: number;
    count2: number;
    count3: number;
    count4: number;
    count5: number;
    lowCount: number;
    contactLowCount: number;
    avgRating: number;
    negativePercent: number;
  };
  dailyTrend: Array<{
    day: string;
    totalCount: number;
    avgRating: number;
    lowCount: number;
    negativePercent: number;
  }>;
  floorStats: Array<{
    locationId: number;
    locationName: string;
    totalCount: number;
    count1: number;
    count2: number;
    count3: number;
    count4: number;
    count5: number;
    lowCount: number;
    contactLowCount: number;
    avgRating: number;
    negativePercent: number;
  }>;
  deviceStats: Array<{
    deviceId: number;
    deviceLabel: string;
    totalCount: number;
    count1: number;
    count2: number;
    count3: number;
    count4: number;
    count5: number;
    lowCount: number;
    avgRating: number;
    negativePercent: number;
  }>;
  worstFloorToday: {
    locationId: number;
    avgRating: number;
    totalCount: number;
  } | null;
  heatmap: Array<{
    locationId: number;
    locationName: string;
    hour: number;
    totalCount: number;
    avgRating: number;
    lowCount: number;
    negativePercent: number;
  }>;
  dayOfWeekHeatmap: Array<{
    dayOfWeek: number;
    dayName: string;
    avgRating: number;
    totalCount: number;
    negativePercent: number;
  }>;
  hourlyTrend: Array<{
    hour: number;
    totalCount: number;
    avgRating: number;
    lowCount: number;
    contactLowCount: number;
    negativePercent: number;
    count1: number;
    count2: number;
    count3: number;
    count4: number;
    count5: number;
  }>;
  hourlyKPIs: {
    peakFeedbackHour: number | null;
    worstRatingHour: number | null;
    ratingStabilityIndex: number;
    feedbackPerHourAvg: number;
    medianResponseRating: number;
  };
}

interface Alert {
  id: number;
  score: number;
  contact: string;
  comment: string | null;
  customerName: string | null;
  createdAt: string;
  locationName: string;
  primaryLocationName: string | null;
  deviceLabel: string;
}

type DateRangePreset = "today" | "yesterday" | "last7" | "last30" | "custom";

// Heatmap Visualization Component
function HeatmapVisualization({
  data,
}: {
  data: Array<{
    locationId: number;
    locationName: string;
    hour: number;
    totalCount: number;
    avgRating: number;
    lowCount: number;
    negativePercent: number;
  }>;
}) {
  const [hoveredCell, setHoveredCell] = useState<{
    locationName: string;
    hour: number;
    rating: number | undefined;
    count: number;
    x: number;
    y: number;
  } | null>(null);

  // Group data by location
  const locationMap = new Map<
    number,
    {
      name: string;
      hours: Map<
        number,
        { avgRating: number; totalCount: number; negativePercent: number }
      >;
    }
  >();

  data.forEach((item) => {
    if (!locationMap.has(item.locationId)) {
      locationMap.set(item.locationId, {
        name: item.locationName,
        hours: new Map(),
      });
    }
    const location = locationMap.get(item.locationId)!;
    location.hours.set(item.hour, {
      avgRating: item.avgRating,
      totalCount: item.totalCount,
      negativePercent: item.negativePercent,
    });
  });

  const locations = Array.from(locationMap.entries())
    .map(([id, data]) => ({ id, ...data }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const hours = Array.from({ length: 24 }, (_, i) => i);

  // Get color based on rating thresholds (matching theme):
  // 🔴 <3.0 = Critical (red)
  // 🟡 3.0-3.9 = Needs observation (yellow/orange)
  // 🟢 4.0+ = Healthy (green)
  const getColor = (
    rating: number | undefined,
    totalCount: number | undefined
  ): string => {
    if (!rating || !totalCount || totalCount === 0) {
      return "bg-gray-100 dark:bg-gray-800"; // No data
    }
    if (rating < 3.0) {
      return "bg-red-500"; // Critical
    } else if (rating >= 3.0 && rating < 4.0) {
      return "bg-yellow-500"; // Needs observation
    } else {
      return "bg-green-500"; // Healthy (4.0+)
    }
  };

  // Get text color based on background
  const getTextColor = (rating: number | undefined): string => {
    if (!rating) return "text-gray-400";
    if (rating >= 3.5) return "text-white";
    return "text-white";
  };

  return (
    <div className="overflow-x-auto">
      <div className="inline-block min-w-full">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="p-2 text-left text-sm font-medium border-b sticky left-0 bg-background z-10">
                Sub Location
              </th>
              {hours.map((hour) => (
                <th
                  key={hour}
                  className="p-2 text-center text-xs font-medium border-b min-w-[40px]"
                >
                  {hour.toString().padStart(2, "0")}:00
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {locations.map((location) => (
              <tr key={location.id}>
                <td className="p-2 text-sm font-medium border-b sticky left-0 bg-background z-10 whitespace-nowrap">
                  {location.name}
                </td>
                {hours.map((hour) => {
                  const hourData = location.hours.get(hour);
                  const rating = hourData?.avgRating;
                  const count = hourData?.totalCount || 0;
                  return (
                    <td
                      key={hour}
                      className={`p-1 text-center border-b ${getColor(
                        rating,
                        count
                      )} ${getTextColor(rating)} text-xs relative cursor-help`}
                      onMouseEnter={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setHoveredCell({
                          locationName: location.name,
                          hour,
                          rating,
                          count,
                          x: rect.left + rect.width / 2,
                          y: rect.top - 10,
                        });
                      }}
                      onMouseLeave={() => setHoveredCell(null)}
                    >
                      {rating ? rating.toFixed(1) : "-"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hoveredCell && (
        <div
          className="fixed z-50 px-3 py-2 text-sm bg-popover border rounded-md shadow-lg pointer-events-none"
          style={{
            left: `${hoveredCell.x}px`,
            top: `${hoveredCell.y}px`,
            transform: "translate(-50%, -100%)",
          }}
        >
          <div className="font-medium">{hoveredCell.locationName}</div>
          <div className="text-xs text-muted-foreground">
            {hoveredCell.hour.toString().padStart(2, "0")}:00
          </div>
          <div className="text-xs mt-1">
            <span className="font-medium">Rating:</span>{" "}
            {hoveredCell.rating?.toFixed(1) || "N/A"}
          </div>
          <div className="text-xs">
            <span className="font-medium">Count:</span> {hoveredCell.count}
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-col gap-3 text-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-red-500 rounded"></div>
              <span>&lt;3.0 (Critical)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-yellow-500 rounded"></div>
              <span>3.0-3.9 (Needs observation)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-green-500 rounded"></div>
              <span>4.0+ (Healthy)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-gray-100 dark:bg-gray-800 rounded"></div>
              <span>No data</span>
            </div>
          </div>
        </div>
        <div className="text-muted-foreground text-center">
          Hover over cells to see rating and count details
        </div>
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const { selectedVendor } = useVendor();
  const { data: session } = useSession();
  const { showSuccess, showError } = useNotification();
  const [analyticsData, setAnalyticsData] = useState<AnalyticsData | null>(
    null
  );
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [devices, setDevices] = useState<Array<{ id: number; label: string }>>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [selectedHospital, setSelectedHospital] = useState<string>("all");
  const [selectedFloor, setSelectedFloor] = useState<string>("all");
  const [selectedDevice, setSelectedDevice] = useState<string>("all");
  const [dateRangePreset, setDateRangePreset] =
    useState<DateRangePreset>("last7");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [refreshingStats, setRefreshingStats] = useState(false);
  const [activeTab, setActiveTab] = useState<"hourly" | "daily">("hourly");
  const lastFetchedVendorRef = useRef<number | null>(null);
  const [emojiItems, setEmojiItems] = useState<
    Array<{
      id: number;
      name: string;
      fileUrl: string;
      fileType: string;
      order: number;
    }>
  >([]);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Calculate date range from preset
  const getDateRangeFromPreset = useCallback(
    (preset: DateRangePreset): { startDate: string; endDate: string } => {
      const endDate = new Date();
      endDate.setHours(23, 59, 59, 999);
      const startDate = new Date();

      switch (preset) {
        case "today":
          startDate.setHours(0, 0, 0, 0);
          break;
        case "yesterday":
          startDate.setDate(startDate.getDate() - 1);
          startDate.setHours(0, 0, 0, 0);
          endDate.setDate(endDate.getDate() - 1);
          endDate.setHours(23, 59, 59, 999);
          break;
        case "last7":
          startDate.setDate(startDate.getDate() - 7);
          startDate.setHours(0, 0, 0, 0);
          break;
        case "last30":
          startDate.setDate(startDate.getDate() - 30);
          startDate.setHours(0, 0, 0, 0);
          break;
        case "custom":
          if (dateRange?.from && dateRange?.to) {
            return {
              startDate: dateRange.from.toISOString().split("T")[0],
              endDate: dateRange.to.toISOString().split("T")[0],
            };
          }
          // Fallback to last 7 days if custom but no range selected
          startDate.setDate(startDate.getDate() - 7);
          startDate.setHours(0, 0, 0, 0);
          break;
      }

      return {
        startDate: startDate.toISOString().split("T")[0],
        endDate: endDate.toISOString().split("T")[0],
      };
    },
    [dateRange]
  );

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

  // Fetch devices filtered by sub location
  const fetchDevices = useCallback(async () => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId || !selectedFloor || selectedFloor === "all") {
      setDevices([]);
      setSelectedDevice("all");
      return;
    }

    try {
      const res = await fetch("/api/devices");
      const data = await res.json();
      const devicesArray = Array.isArray(data) ? data : [];
      // Filter devices by selected sub location
      const filteredDevices = devicesArray.filter(
        (d: any) => d.locationId && d.locationId.toString() === selectedFloor
      );
      setDevices(
        filteredDevices.map((d: any) => ({ id: d.id, label: d.label }))
      );
    } catch (error) {
      console.error("Error fetching devices:", error);
      setDevices([]);
    }
  }, [session?.user?.selectedVendorId, selectedFloor]);

  // Fetch analytics data
  const fetchAnalytics = useCallback(async () => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      setAnalyticsData(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { startDate, endDate } = getDateRangeFromPreset(dateRangePreset);
      const params = new URLSearchParams({
        startDate,
        endDate,
      });

      if (selectedHospital && selectedHospital !== "all") {
        params.append("primaryLocationId", selectedHospital);
      }
      if (selectedFloor && selectedFloor !== "all") {
        params.append("secondaryLocationId", selectedFloor);
      }
      if (selectedDevice && selectedDevice !== "all") {
        params.append("deviceId", selectedDevice);
      }

      const response = await fetch(`/api/analytics?${params.toString()}`);
      const data = await response.json();
      setAnalyticsData(data);
    } catch (error) {
      console.error("Error fetching analytics:", error);
      setAnalyticsData(null);
    } finally {
      setLoading(false);
    }
  }, [
    session?.user?.selectedVendorId,
    selectedHospital,
    selectedFloor,
    dateRangePreset,
    getDateRangeFromPreset,
  ]);

  // Fetch alerts
  const fetchAlerts = useCallback(async () => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) return;

    try {
      const { startDate, endDate } = getDateRangeFromPreset(dateRangePreset);
      const params = new URLSearchParams({
        startDate,
        endDate,
        limit: "50",
      });

      if (selectedHospital && selectedHospital !== "all") {
        params.append("primaryLocationId", selectedHospital);
      }
      if (selectedFloor && selectedFloor !== "all") {
        params.append("secondaryLocationId", selectedFloor);
      }
      if (selectedDevice && selectedDevice !== "all") {
        params.append("deviceId", selectedDevice);
      }

      const response = await fetch(
        `/api/analytics/alerts?${params.toString()}`
      );
      const data = await response.json();
      setAlerts(data.alerts || []);
    } catch (error) {
      console.error("Error fetching alerts:", error);
      setAlerts([]);
    }
  }, [
    session?.user?.selectedVendorId,
    selectedHospital,
    selectedFloor,
    selectedDevice,
    dateRangePreset,
    getDateRangeFromPreset,
  ]);

  // Clear data when vendor changes
  useEffect(() => {
    if (selectedVendor?.id) {
      const sessionVendorId = session?.user?.selectedVendorId
        ? parseInt(session.user.selectedVendorId)
        : null;

      if (sessionVendorId !== selectedVendor.id) {
        setAnalyticsData(null);
        setAlerts([]);
        setLocations([]);
        setDevices([]);
        setLoading(true);
      }
    }
  }, [selectedVendor?.id, session?.user?.selectedVendorId]);

  // Fetch data when session vendor changes
  useEffect(() => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      lastFetchedVendorRef.current = null;
      setAnalyticsData(null);
      setAlerts([]);
      setLocations([]);
      setLoading(false);
      return;
    }

    if (mounted && sessionVendorId !== lastFetchedVendorRef.current) {
      lastFetchedVendorRef.current = sessionVendorId;
      fetchLocations();
      fetchAnalytics();
      fetchAlerts();
    }
  }, [
    mounted,
    session?.user?.selectedVendorId,
    fetchLocations,
    fetchDevices,
    fetchAnalytics,
    fetchAlerts,
  ]);

  // Manual filter apply handler
  const handleApplyFilters = useCallback(() => {
    if (mounted && lastFetchedVendorRef.current) {
      fetchAnalytics();
      fetchAlerts();
    }
  }, [mounted, fetchAnalytics, fetchAlerts]);

  // Fetch devices when sub location changes and reset device selection
  useEffect(() => {
    if (mounted && lastFetchedVendorRef.current) {
      if (selectedFloor && selectedFloor !== "all") {
        fetchDevices();
      } else {
        setDevices([]);
        setSelectedDevice("all");
      }
    }
  }, [mounted, selectedFloor, fetchDevices]);

  // Get primary locations (no parent)
  const hospitals = locations.filter((loc) => !loc.parentId);

  // Get sub locations (have parent)
  const floors =
    selectedHospital && selectedHospital !== "all"
      ? locations.filter((loc) => loc.parentId === Number(selectedHospital))
      : [];

  // Reset sub location when primary location changes
  useEffect(() => {
    if (
      selectedHospital === "all" ||
      !floors.find((f) => f.id.toString() === selectedFloor)
    ) {
      setSelectedFloor("all");
    }
  }, [selectedHospital, floors, selectedFloor]);

  // Fetch emoji items for vendor
  const fetchEmojiItems = useCallback(async () => {
    if (!selectedVendor?.id) {
      setEmojiItems([]);
      return;
    }

    try {
      // Fetch vendor with emoji pack
      const res = await fetch("/api/vendors");
      const vendors = await res.json();
      const vendor = Array.isArray(vendors)
        ? vendors.find((v: any) => v.id === selectedVendor.id)
        : null;

      if (vendor?.emojiPackId) {
        // Fetch emoji items for the collection
        const itemsRes = await fetch(
          `/api/emoji-items?collectionId=${vendor.emojiPackId}`
        );
        const items = await itemsRes.json();
        setEmojiItems(Array.isArray(items) ? items : []);
      } else {
        setEmojiItems([]);
      }
    } catch (error) {
      console.error("Error fetching emoji items:", error);
      setEmojiItems([]);
    }
  }, [selectedVendor?.id]);

  // Fetch emoji items when vendor changes
  useEffect(() => {
    fetchEmojiItems();
  }, [fetchEmojiItems]);

  // Get emoji for rating (rating 1 = order 4, rating 5 = order 0)
  const getEmojiForRating = (rating: number) => {
    if (emojiItems.length === 0) return null;
    const targetOrder = 5 - rating; // Rating 1 -> order 4, Rating 5 -> order 0
    const item = emojiItems.find((item) => item.order === targetOrder);
    // Fallback to reversed array index if order doesn't match
    if (!item && emojiItems.length >= rating) {
      const reversedIndex = emojiItems.length - rating;
      return emojiItems[reversedIndex] || null;
    }
    return item || null;
  };

  // Get rating distribution data
  const getRatingDistribution = () => {
    if (!analyticsData?.overall) return [];
    const {
      count1 = 0,
      count2 = 0,
      count3 = 0,
      count4 = 0,
      count5 = 0,
      totalCount = 0,
    } = analyticsData.overall;

    const ratings = [5, 4, 3, 2, 1]; // Reverse order: best to worst
    const counts = [count5, count4, count3, count2, count1];

    return ratings.map((rating, index) => {
      const emoji = getEmojiForRating(rating);
      const count = counts[index];
      const percent =
        totalCount > 0 ? ((count / totalCount) * 100).toFixed(1) : "0";

      return {
        rating,
        count,
        percent,
        emoji: emoji
          ? {
              fileUrl: emoji.fileUrl,
              fileType: emoji.fileType,
              name: emoji.name,
            }
          : null,
        label: emoji ? emoji.name : `Rating ${rating}`,
      };
    });
  };

  // Get color for rating badge
  const getRatingColor = (rating: number): string => {
    if (rating >= 4.3) return "bg-green-100 text-green-800 border-green-300";
    if (rating >= 3.5) return "bg-yellow-100 text-yellow-800 border-yellow-300";
    return "bg-red-100 text-red-800 border-red-300";
  };

  // Get color for negative percent badge
  const getNegativePercentColor = (percent: number): string => {
    if (percent < 10) return "bg-green-100 text-green-800 border-green-300";
    if (percent < 25) return "bg-yellow-100 text-yellow-800 border-yellow-300";
    return "bg-red-100 text-red-800 border-red-300";
  };

  // Get worst sub location name
  const getWorstFloorName = (): string => {
    if (!analyticsData?.worstFloorToday) return "N/A";
    const locationId = analyticsData.worstFloorToday.locationId;
    if (!locationId) return "N/A";
    const floor = locations.find((l) => l.id === locationId);
    return floor?.name || `Sub Location ${locationId}`;
  };

  // Calculate sentiment score (0-100 composite metric)
  const calculateSentimentScore = (): number => {
    if (!analyticsData?.overall) return 0;
    const { avgRating, negativePercent, totalCount } = analyticsData.overall;
    if (totalCount === 0) return 0;

    // Weighted formula: (avgRating/5 * 60) + (1 - negativePercent/100 * 40)
    // This gives more weight to average rating but penalizes high negative percentage
    const ratingScore = (avgRating / 5) * 60;
    const negativePenalty = (negativePercent / 100) * 40;
    const score = ratingScore + (40 - negativePenalty);
    return Math.max(0, Math.min(100, score));
  };

  // Calculate 7-day moving average for trend
  const getDailyTrendWithMovingAverage = () => {
    if (!analyticsData?.dailyTrend) return [];
    const trend = analyticsData.dailyTrend;
    return trend.map((item, index) => {
      // Calculate 7-day moving average
      const startIdx = Math.max(0, index - 6);
      const window = trend.slice(startIdx, index + 1);
      const movingAvg =
        window.reduce((sum, d) => sum + d.avgRating, 0) / window.length;
      return {
        ...item,
        movingAvg: Number(movingAvg.toFixed(2)),
      };
    });
  };

  // Generate insights and achievements
  const getInsights = () => {
    if (!analyticsData) return { insights: [], achievements: [] };
    const insights: string[] = [];
    const achievements: string[] = [];

    // Compare with previous day
    if (analyticsData.dailyTrend.length >= 2) {
      const today =
        analyticsData.dailyTrend[analyticsData.dailyTrend.length - 1];
      const yesterday =
        analyticsData.dailyTrend[analyticsData.dailyTrend.length - 2];
      const ratingChange = today.avgRating - yesterday.avgRating;
      const percentChange = (
        (ratingChange / yesterday.avgRating) *
        100
      ).toFixed(1);

      if (ratingChange > 0.1) {
        insights.push(`Rating increased ${percentChange}% vs yesterday`);
      } else if (ratingChange < -0.1) {
        insights.push(
          `Rating decreased ${Math.abs(Number(percentChange))}% vs yesterday`
        );
      }

      if (today.negativePercent < yesterday.negativePercent) {
        insights.push(
          `Negative ratings decreased by ${(
            yesterday.negativePercent - today.negativePercent
          ).toFixed(1)}%`
        );
      }
    }

    // Check for best improvement
    if (analyticsData.floorStats.length > 0) {
      const bestLocation = analyticsData.floorStats.reduce((best, current) =>
        current.avgRating > best.avgRating ? current : best
      );
      if (bestLocation.avgRating >= 4.5) {
        achievements.push(
          `🏅 ${
            bestLocation.locationName
          } achieved ${bestLocation.avgRating.toFixed(1)}★ rating`
        );
      }
    }

    // Check for zero negative ratings
    if (
      analyticsData.overall.negativePercent === 0 &&
      analyticsData.overall.totalCount > 0
    ) {
      achievements.push("🎉 Perfect day! Zero negative ratings");
    }

    // Check for most feedback collected
    if (analyticsData.overall.totalCount > 100) {
      achievements.push(
        `📊 Collected ${analyticsData.overall.totalCount} feedback entries today`
      );
    }

    // Check for consistent underperformance
    if (analyticsData.floorStats.length > 0) {
      const underperformers = analyticsData.floorStats.filter(
        (f) => f.avgRating < 3.0 && f.totalCount >= 5
      );
      if (underperformers.length > 0) {
        insights.push(
          `${
            underperformers[0].locationName
          } consistently underperformed (${underperformers[0].avgRating.toFixed(
            1
          )}★)`
        );
      }
    }

    return { insights, achievements };
  };

  // Refresh aggregated stats (both daily and hourly)
  const handleRefreshStats = async () => {
    setRefreshingStats(true);
    setLoading(true); // Show loading state while refreshing
    try {
      const { startDate, endDate } = getDateRangeFromPreset(dateRangePreset);

      // Calculate hour range from date range for hourly stats
      // Convert YYYY-MM-DD to hour timestamps
      const [startYear, startMonth, startDay] = startDate
        .split("-")
        .map(Number);
      const startHour = new Date(
        startYear,
        startMonth - 1,
        startDay,
        0,
        0,
        0,
        0
      );

      const [endYear, endMonth, endDay] = endDate.split("-").map(Number);
      const endHour = new Date(endYear, endMonth - 1, endDay, 23, 59, 59, 999);

      console.log("[Refresh Stats] Calling refresh APIs with:", {
        startDate,
        endDate,
        startHour: startHour.toISOString(),
        endHour: endHour.toISOString(),
      });

      // Call both daily and hourly refresh APIs in parallel
      const [dailyResponse, hourlyResponse] = await Promise.all([
        fetch(`/api/cron/refresh-daily-stats?from=${startDate}&to=${endDate}`),
        fetch(
          `/api/cron/refresh-hourly-stats?from=${startHour.toISOString()}&to=${endHour.toISOString()}`
        ),
      ]);

      // Check daily response
      if (!dailyResponse.ok) {
        const errorText = await dailyResponse.text();
        throw new Error(
          `Daily stats refresh failed! status: ${dailyResponse.status}, body: ${errorText}`
        );
      }

      // Check hourly response
      if (!hourlyResponse.ok) {
        const errorText = await hourlyResponse.text();
        throw new Error(
          `Hourly stats refresh failed! status: ${hourlyResponse.status}, body: ${errorText}`
        );
      }

      const [dailyData, hourlyData] = await Promise.all([
        dailyResponse.json(),
        hourlyResponse.json(),
      ]);

      console.log("[Refresh Stats] API responses:", {
        daily: dailyData,
        hourly: hourlyData,
      });

      if (dailyData.success && hourlyData.success) {
        // Wait a moment to ensure database transactions are committed
        await new Promise((resolve) => setTimeout(resolve, 1000));

        // Force refresh the analytics data after updating stats
        console.log("[Refresh Stats] Refreshing analytics data...");
        setAnalyticsData(null); // Clear old data first
        await fetchAnalytics();

        // Also refresh alerts since they depend on the same data
        console.log("[Refresh Stats] Refreshing alerts...");
        await fetchAlerts();

        // Show success notification
        showSuccess("Successfully refreshed stats", ["Analytics data updated"]);
      } else {
        const errors = [];
        if (!dailyData.success)
          errors.push(`Daily: ${dailyData.error || "Unknown error"}`);
        if (!hourlyData.success)
          errors.push(`Hourly: ${hourlyData.error || "Unknown error"}`);
        throw new Error(`Failed to refresh stats: ${errors.join(", ")}`);
      }
    } catch (error) {
      console.error("Error refreshing stats:", error);
      showError("Failed to refresh stats", [
        error instanceof Error ? error.message : "Unknown error",
      ]);
    } finally {
      setRefreshingStats(false);
      setLoading(false);
    }
  };

  return (
    <AdminLayout>
      <PageHeader title="Analytics Dashboard" />
      <div className="px-6 py-6 space-y-6">
        {/* Global Controls */}
        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <div className="flex items-center justify-between">
              <CardTitle>Filters</CardTitle>
              <Button
                onClick={handleRefreshStats}
                disabled={refreshingStats}
                variant="outline"
                size="sm"
                className="border-border"
              >
                <RefreshCw
                  className={`h-4 w-4 mr-2 ${
                    refreshingStats ? "animate-spin" : ""
                  }`}
                />
                {refreshingStats ? "Refreshing..." : "Refresh Stats"}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-6">
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              <div className="space-y-2">
                <Label htmlFor="hospital">Primary Location</Label>
                <Select
                  value={selectedHospital}
                  onValueChange={setSelectedHospital}
                >
                  <SelectTrigger id="hospital">
                    <SelectValue placeholder="All Primary Locations" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Primary Locations</SelectItem>
                    {hospitals.map((hospital) => (
                      <SelectItem
                        key={hospital.id}
                        value={hospital.id.toString()}
                      >
                        {hospital.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="floor">Sub Location</Label>
                <Select
                  value={selectedFloor}
                  onValueChange={setSelectedFloor}
                  disabled={!selectedHospital || selectedHospital === "all"}
                >
                  <SelectTrigger id="floor">
                    <SelectValue placeholder="All Sub Locations" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Sub Locations</SelectItem>
                    {floors.map((floor) => (
                      <SelectItem key={floor.id} value={floor.id.toString()}>
                        {floor.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="device">Device</Label>
                <Select
                  value={selectedDevice}
                  onValueChange={setSelectedDevice}
                  disabled={!selectedFloor || selectedFloor === "all"}
                >
                  <SelectTrigger id="device">
                    <SelectValue placeholder="All Devices" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Devices</SelectItem>
                    {devices.map((device) => (
                      <SelectItem key={device.id} value={device.id.toString()}>
                        {device.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="date-range">Date Range</Label>
                <Select
                  value={dateRangePreset}
                  onValueChange={(v) =>
                    setDateRangePreset(v as DateRangePreset)
                  }
                >
                  <SelectTrigger id="date-range">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="today">Today</SelectItem>
                    <SelectItem value="yesterday">Yesterday</SelectItem>
                    <SelectItem value="last7">Last 7 days</SelectItem>
                    <SelectItem value="last30">Last 30 days</SelectItem>
                    <SelectItem value="custom">Custom</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {dateRangePreset === "custom" && (
                <div className="space-y-2">
                  <Label>Custom Range</Label>
                  <DateRangePicker
                    dateRange={dateRange}
                    onSelect={setDateRange}
                    placeholder="Select date range"
                  />
                </div>
              )}
            </div>
            <div className="mt-4 flex justify-end">
              <Button onClick={handleApplyFilters} disabled={loading}>
                Apply Filters
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* KPI Cards - Only show if there's data */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
        ) : analyticsData?.overall && analyticsData.overall.totalCount > 0 ? (
          <div
            className={`grid grid-cols-1 md:grid-cols-2 ${
              analyticsData.worstFloorToday &&
              analyticsData.worstFloorToday.totalCount > 0
                ? "lg:grid-cols-5"
                : "lg:grid-cols-4"
            } gap-6`}
          >
            <Card className="border border-border">
              <CardHeader className="pb-2 border-b border-border">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Average Rating
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <div className="text-3xl font-bold">
                  {analyticsData.overall.avgRating.toFixed(1)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {(() => {
                    const parts = [];
                    if (selectedHospital && selectedHospital !== "all") {
                      const hospital = hospitals.find(
                        (h) => h.id.toString() === selectedHospital
                      );
                      if (hospital) parts.push(hospital.name);
                    }
                    if (selectedFloor && selectedFloor !== "all") {
                      const floor = floors.find(
                        (f) => f.id.toString() === selectedFloor
                      );
                      if (floor) parts.push(floor.name);
                    }
                    const dateLabel =
                      dateRangePreset === "today"
                        ? "today"
                        : dateRangePreset === "yesterday"
                        ? "yesterday"
                        : dateRangePreset === "last7"
                        ? "last 7 days"
                        : dateRangePreset === "last30"
                        ? "last 30 days"
                        : "selected range";
                    if (parts.length > 0) {
                      return `${parts.join(" → ")} (${dateLabel})`;
                    }
                    return dateLabel;
                  })()}
                </p>
              </CardContent>
            </Card>

            <Card className="border border-border">
              <CardHeader className="pb-2 border-b border-border">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Total Feedback
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <div className="text-3xl font-bold">
                  {analyticsData.overall.totalCount.toLocaleString()}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Total ratings
                </p>
              </CardContent>
            </Card>

            <Card className="border border-border">
              <CardHeader className="pb-2 border-b border-border">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Negative Feedback %
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <div className="text-3xl font-bold">
                  {analyticsData.overall.negativePercent.toFixed(1)}%
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  1–2 star ratings
                </p>
              </CardContent>
            </Card>

            <Card className="border border-border">
              <CardHeader className="pb-2 border-b border-border">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Contactable Complaints
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <div className="text-3xl font-bold">
                  {analyticsData.overall.contactLowCount}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Low ratings with phone number
                </p>
              </CardContent>
            </Card>

            {/* Worst Sub Location - Only show if data exists */}
            {analyticsData.worstFloorToday &&
            analyticsData.worstFloorToday.totalCount > 0 ? (
              <Card className="border border-border">
                <CardHeader className="pb-2 border-b border-border">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Worst Sub Location
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-4">
                  <div className="text-3xl font-bold">
                    {analyticsData.worstFloorToday.avgRating.toFixed(1)}★
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {getWorstFloorName()}
                  </p>
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : !loading && analyticsData?.overall ? (
          <Card className="border border-border">
            <CardContent className="pt-6">
              <div className="text-center py-8 text-muted-foreground">
                No data available for the selected filters. Try adjusting your
                date range or location filters.
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Tabs for Hourly and Daily Analytics */}
        {!loading && analyticsData?.overall && (
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as "hourly" | "daily")}
          >
            <TabsList className="grid w-full max-w-md grid-cols-2">
              <TabsTrigger value="hourly">Hourly Analytics</TabsTrigger>
              <TabsTrigger value="daily">Daily Analytics</TabsTrigger>
            </TabsList>

            {/* Hourly Tab Content */}
            <TabsContent value="hourly" className="space-y-6">
              {/* Hourly KPIs */}
              {analyticsData?.hourlyKPIs && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                  <Card className="border border-border">
                    <CardHeader className="pb-2 border-b border-border">
                      <CardTitle className="text-sm font-medium text-muted-foreground">
                        Peak Feedback Hour
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-4">
                      <div className="text-2xl font-bold">
                        {analyticsData.hourlyKPIs.peakFeedbackHour !== null
                          ? `${analyticsData.hourlyKPIs.peakFeedbackHour
                              .toString()
                              .padStart(2, "0")}:00`
                          : "N/A"}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Highest volume hour
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="border border-border">
                    <CardHeader className="pb-2 border-b border-border">
                      <CardTitle className="text-sm font-medium text-muted-foreground">
                        Worst Rating Hour
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-4">
                      <div className="text-2xl font-bold">
                        {analyticsData.hourlyKPIs.worstRatingHour !== null
                          ? `${analyticsData.hourlyKPIs.worstRatingHour
                              .toString()
                              .padStart(2, "0")}:00`
                          : "N/A"}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Lowest rating hour
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="border border-border">
                    <CardHeader className="pb-2 border-b border-border">
                      <CardTitle className="text-sm font-medium text-muted-foreground">
                        Rating Stability Index
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-4">
                      <div className="text-2xl font-bold">
                        {analyticsData.hourlyKPIs.ratingStabilityIndex.toFixed(
                          2
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Variance across hours
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="border border-border">
                    <CardHeader className="pb-2 border-b border-border">
                      <CardTitle className="text-sm font-medium text-muted-foreground">
                        Feedback per Hour Avg
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-4">
                      <div className="text-2xl font-bold">
                        {analyticsData.hourlyKPIs.feedbackPerHourAvg.toFixed(1)}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Operational pacing
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="border border-border">
                    <CardHeader className="pb-2 border-b border-border">
                      <CardTitle className="text-sm font-medium text-muted-foreground">
                        Median Response Rating
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-4">
                      <div className="text-2xl font-bold">
                        {analyticsData.hourlyKPIs.medianResponseRating.toFixed(
                          1
                        )}
                        ★
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Reduces outlier effect
                      </p>
                    </CardContent>
                  </Card>
                </div>
              )}

              {/* Hourly Charts Row */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Hourly Rating Trendline */}
                <Card className="border border-border">
                  <CardHeader className="border-b border-border">
                    <CardTitle>Hourly Rating Trendline</CardTitle>
                    <p className="text-sm text-muted-foreground mt-1">
                      Average rating by hour of day
                    </p>
                  </CardHeader>
                  <CardContent>
                    {analyticsData?.hourlyTrend &&
                    analyticsData.hourlyTrend.length > 0 ? (
                      <ResponsiveContainer width="100%" height={300}>
                        <LineChart
                          data={analyticsData.hourlyTrend.map((h) => ({
                            hour: h.hour,
                            rating: h.avgRating,
                            label: `${h.hour.toString().padStart(2, "0")}:00`,
                          }))}
                        >
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis
                            dataKey="hour"
                            tickFormatter={(value) =>
                              `${value.toString().padStart(2, "0")}:00`
                            }
                          />
                          <YAxis domain={[0, 5]} />
                          <Tooltip
                            formatter={(value: any) => [
                              Number(value).toFixed(2),
                              "Avg Rating",
                            ]}
                            labelFormatter={(value) => `${value}:00`}
                          />
                          <Line
                            type="monotone"
                            dataKey="rating"
                            stroke="#0088FE"
                            strokeWidth={2}
                            dot={{ r: 4 }}
                            name="Average Rating"
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                        No hourly trend data available
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Hourly Count Chart */}
                <Card className="border border-border">
                  <CardHeader className="border-b border-border">
                    <CardTitle>Hourly Count Chart</CardTitle>
                    <p className="text-sm text-muted-foreground mt-1">
                      Volume of feedback per hour
                    </p>
                  </CardHeader>
                  <CardContent>
                    {analyticsData?.hourlyTrend &&
                    analyticsData.hourlyTrend.length > 0 ? (
                      <ResponsiveContainer width="100%" height={300}>
                        <BarChart
                          data={analyticsData.hourlyTrend.map((h) => ({
                            hour: h.hour,
                            count: h.totalCount,
                            rating: h.avgRating,
                            label: `${h.hour.toString().padStart(2, "0")}:00`,
                          }))}
                        >
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis
                            dataKey="hour"
                            tickFormatter={(value) =>
                              `${value.toString().padStart(2, "0")}:00`
                            }
                          />
                          <YAxis />
                          <Tooltip
                            formatter={(
                              value: any,
                              name: string,
                              props: any
                            ) => {
                              if (name === "count") {
                                return [
                                  `${Number(value).toLocaleString()} feedback`,
                                  "Count",
                                ];
                              }
                              return [
                                `${Number(value).toFixed(2)}★`,
                                "Avg Rating",
                              ];
                            }}
                            labelFormatter={(value) => `${value}:00`}
                            content={({ active, payload }) => {
                              if (active && payload && payload.length > 0) {
                                const data = payload[0].payload;
                                return (
                                  <div className="bg-background border rounded-lg shadow-lg p-3">
                                    <p className="font-semibold mb-2">
                                      {data.label}
                                    </p>
                                    <p className="text-sm">
                                      <span className="font-medium">
                                        Count:
                                      </span>{" "}
                                      {data.count.toLocaleString()}
                                    </p>
                                    <p className="text-sm">
                                      <span className="font-medium">
                                        Avg Rating:
                                      </span>{" "}
                                      {data.rating?.toFixed(2) || "N/A"}★
                                    </p>
                                    <div className="flex items-center gap-2 mt-2">
                                      <div
                                        className={`w-3 h-3 rounded ${
                                          data.rating < 3.0
                                            ? "bg-red-500"
                                            : data.rating < 4.0
                                            ? "bg-yellow-500"
                                            : "bg-green-500"
                                        }`}
                                      ></div>
                                      <p className="text-xs text-muted-foreground">
                                        {data.rating < 3.0
                                          ? "Critical"
                                          : data.rating < 4.0
                                          ? "Needs observation"
                                          : "Healthy"}
                                      </p>
                                    </div>
                                  </div>
                                );
                              }
                              return null;
                            }}
                          />
                          <Bar dataKey="count" fill="#22c55e">
                            {analyticsData.hourlyTrend.map((entry, index) => {
                              // Color based on rating thresholds:
                              // 🔴 <3.0 = Critical (red)
                              // 🟡 3.0-3.9 = Needs observation (yellow/orange)
                              // 🟢 4.0+ = Healthy (green)
                              const rating = entry.avgRating || 0;
                              let color = "#22c55e"; // default green (4.0+)
                              if (rating < 3.0) {
                                color = "#ef4444"; // red - Critical
                              } else if (rating >= 3.0 && rating < 4.0) {
                                color = "#f59e0b"; // orange/yellow - Needs observation
                              }
                              // else rating >= 4.0 stays green
                              return (
                                <Cell key={`cell-${index}`} fill={color} />
                              );
                            })}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                        No hourly count data available
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Enhanced Hourly Rating Heatmap */}
              {analyticsData &&
                selectedHospital &&
                selectedHospital !== "all" &&
                analyticsData.heatmap &&
                analyticsData.heatmap.length > 0 && (
                  <Card className="border border-border">
                    <CardHeader className="border-b border-border">
                      <CardTitle>Hourly Rating Heatmap</CardTitle>
                      <div className="flex items-center justify-between mt-1">
                        <p className="text-sm text-muted-foreground">
                          Average rating by hour and sub location with color
                          coding
                        </p>
                        {analyticsData.heatmap &&
                          analyticsData.heatmap.length > 0 && (
                            <p className="text-xs text-muted-foreground">
                              Total in heatmap:{" "}
                              {analyticsData.heatmap
                                .reduce((sum, item) => sum + item.totalCount, 0)
                                .toLocaleString()}{" "}
                              ratings
                            </p>
                          )}
                      </div>
                    </CardHeader>
                    <CardContent>
                      {analyticsData.heatmap &&
                      analyticsData.heatmap.length > 0 ? (
                        <HeatmapVisualization data={analyticsData.heatmap} />
                      ) : (
                        <div className="text-center py-8 text-muted-foreground">
                          No heatmap data available. Make sure you have ratings
                          data for the selected primary location and date range.
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

              {/* Threshold Alerts */}
              <Card className="border border-border">
                <CardHeader className="border-b border-border">
                  <CardTitle className="flex items-center gap-2">
                    <AlertCircle className="h-5 w-5" />
                    Threshold Alerts
                  </CardTitle>
                  <p className="text-sm text-muted-foreground mt-1">
                    Hours with ratings below threshold (3.0)
                  </p>
                </CardHeader>
                <CardContent>
                  {analyticsData?.hourlyTrend ? (
                    (() => {
                      const criticalHours = analyticsData.hourlyTrend.filter(
                        (h) => h.avgRating < 3.0 && h.totalCount >= 5
                      );
                      return criticalHours.length > 0 ? (
                        <div className="space-y-3 max-h-[400px] overflow-y-auto">
                          {criticalHours.map((hour, idx) => (
                            <div
                              key={idx}
                              className="border rounded-lg p-3 hover:bg-muted/50 transition-colors"
                            >
                              <div className="flex items-start justify-between mb-2">
                                <div>
                                  <div className="font-medium">
                                    {hour.hour.toString().padStart(2, "0")}:00 -{" "}
                                    {(hour.hour + 1)
                                      .toString()
                                      .padStart(2, "0")}
                                    :00
                                  </div>
                                  <div className="text-sm text-muted-foreground">
                                    {hour.totalCount} ratings
                                  </div>
                                </div>
                                <Badge className="bg-red-100 text-red-800 border-red-300">
                                  {hour.avgRating.toFixed(1)}★
                                </Badge>
                              </div>
                              <div className="text-sm text-muted-foreground mb-2">
                                Negative: {hour.negativePercent.toFixed(1)}% (
                                {hour.lowCount} low ratings)
                              </div>
                              {hour.contactLowCount > 0 && (
                                <div className="flex items-center gap-2 text-sm">
                                  <Phone className="h-4 w-4" />
                                  <span className="font-medium">
                                    {hour.contactLowCount} contactable
                                    complaints
                                  </span>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-center py-8 text-muted-foreground">
                          No critical hours detected. All hours are performing
                          above threshold.
                        </div>
                      );
                    })()
                  ) : (
                    <div className="text-center py-8 text-muted-foreground">
                      No hourly data available
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Correlation Indicators */}
              <Card className="border border-border">
                <CardHeader className="border-b border-border">
                  <CardTitle>Correlation Indicators</CardTitle>
                  <p className="text-sm text-muted-foreground mt-1">
                    Feedback count vs rating correlation (More people = more bad
                    ratings?)
                  </p>
                </CardHeader>
                <CardContent>
                  {analyticsData?.hourlyTrend &&
                  analyticsData.hourlyTrend.length > 0 ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <ComposedChart
                        data={analyticsData.hourlyTrend
                          .filter((h) => h.totalCount > 0)
                          .map((h) => ({
                            hour: h.hour,
                            count: h.totalCount,
                            rating: h.avgRating,
                            label: `${h.hour.toString().padStart(2, "0")}:00`,
                          }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis
                          dataKey="hour"
                          tickFormatter={(value) =>
                            `${value.toString().padStart(2, "0")}:00`
                          }
                        />
                        <YAxis
                          yAxisId="left"
                          label={{
                            value: "Count",
                            angle: -90,
                            position: "insideLeft",
                          }}
                        />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          domain={[0, 5]}
                          label={{
                            value: "Rating",
                            angle: 90,
                            position: "insideRight",
                          }}
                        />
                        <Tooltip
                          formatter={(value: any, name: string) => [
                            name === "count"
                              ? Number(value).toLocaleString()
                              : Number(value).toFixed(2),
                            name === "count" ? "Feedback Count" : "Avg Rating",
                          ]}
                          labelFormatter={(value) => `${value}:00`}
                        />
                        <Legend />
                        <Bar
                          yAxisId="left"
                          dataKey="count"
                          fill="#0088FE"
                          name="Feedback Count"
                          opacity={0.7}
                        />
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="rating"
                          stroke="#22c55e"
                          strokeWidth={2}
                          dot={{ r: 4 }}
                          name="Avg Rating"
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                      No correlation data available
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Daily Tab Content */}
            <TabsContent value="daily" className="space-y-6">
              {/* Charts Row */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Daily Rating Trend */}
                <Card className="border border-border">
                  <CardHeader className="border-b border-border">
                    <CardTitle>Daily Rating Trend</CardTitle>
                    <p className="text-sm text-muted-foreground mt-1">
                      Last 30 days with 7-day moving average
                    </p>
                  </CardHeader>
                  <CardContent>
                    {analyticsData.dailyTrend &&
                    analyticsData.dailyTrend.length > 0 ? (
                      <ResponsiveContainer width="100%" height={300}>
                        <LineChart data={getDailyTrendWithMovingAverage()}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis
                            dataKey="day"
                            tickFormatter={(value) =>
                              format(new Date(value), "MMM dd")
                            }
                          />
                          <YAxis domain={[0, 5]} />
                          <Tooltip
                            formatter={(value: any, name: string) => [
                              Number(value).toFixed(2),
                              name === "avgRating" ? "Avg Rating" : "7-Day Avg",
                            ]}
                            labelFormatter={(value) =>
                              format(new Date(value), "MMM dd, yyyy")
                            }
                          />
                          <Legend />
                          <Line
                            type="monotone"
                            dataKey="avgRating"
                            stroke="#0088FE"
                            strokeWidth={2}
                            dot={{ r: 4 }}
                            name="Average Rating"
                          />
                          <Line
                            type="monotone"
                            dataKey="movingAvg"
                            stroke="#22c55e"
                            strokeWidth={2}
                            strokeDasharray="5 5"
                            dot={false}
                            name="7-Day Moving Average"
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                        No trend data available
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Daily Rating Distribution */}
                <Card className="border border-border">
                  <CardHeader className="border-b border-border">
                    <CardTitle>Daily Rating Distribution</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {getRatingDistribution().length > 0 ? (
                      <>
                        <ResponsiveContainer width="100%" height={300}>
                          <BarChart
                            data={getRatingDistribution()}
                            layout="vertical"
                            margin={{ top: 5, right: 30, left: 80, bottom: 5 }}
                          >
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke="#e5e7eb"
                            />
                            <XAxis
                              type="number"
                              tick={{ fill: "#6b7280", fontSize: 12 }}
                              tickFormatter={(value) => value.toLocaleString()}
                            />
                            <YAxis
                              dataKey="label"
                              type="category"
                              width={120}
                              tick={{ fill: "#6b7280", fontSize: 11 }}
                            />
                            <Tooltip
                              formatter={(
                                value: any,
                                name: string,
                                props: any
                              ) => [
                                `${
                                  props.payload.percent
                                }% (${value.toLocaleString()})`,
                                "Count",
                              ]}
                              contentStyle={{
                                backgroundColor: "#fff",
                                border: "1px solid #e5e7eb",
                                borderRadius: "6px",
                                padding: "8px 12px",
                              }}
                            />
                            <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                              {getRatingDistribution().map((entry, index) => {
                                // Colors in reverse order: green (best) to red (worst)
                                const colors = [
                                  "#22c55e", // Rating 5 - green
                                  "#84cc16", // Rating 4 - lime
                                  "#eab308", // Rating 3 - yellow
                                  "#f59e0b", // Rating 2 - amber
                                  "#ef4444", // Rating 1 - red
                                ];
                                return (
                                  <Cell
                                    key={`cell-${index}`}
                                    fill={colors[index]}
                                  />
                                );
                              })}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                        <div className="flex items-center gap-4">
                          {getRatingDistribution().map((item) => {
                            // Colors in reverse order: green (best) to red (worst)
                            const colors = [
                              "#22c55e", // Rating 5 - green
                              "#84cc16", // Rating 4 - lime
                              "#eab308", // Rating 3 - yellow
                              "#f59e0b", // Rating 2 - amber
                              "#ef4444", // Rating 1 - red
                            ];
                            const bgColors = [
                              "bg-green-50 border-green-200", // Rating 5
                              "bg-lime-50 border-lime-200", // Rating 4
                              "bg-yellow-50 border-yellow-200", // Rating 3
                              "bg-amber-50 border-amber-200", // Rating 2
                              "bg-red-50 border-red-200", // Rating 1
                            ];
                            // Map rating to index: 5->0, 4->1, 3->2, 2->3, 1->4
                            const index = 5 - item.rating;
                            const hasEmoji = !!item.emoji;
                            return (
                              <div
                                key={item.rating}
                                className={`flex-1 flex flex-col items-center gap-2 p-4 rounded-lg ${
                                  hasEmoji ? `${bgColors[index]} border` : ""
                                }`}
                              >
                                {item.emoji ? (
                                  <div className="relative w-12 h-12 flex-shrink-0">
                                    {item.emoji.fileType === "lottie" ? (
                                      <div className="w-full h-full flex items-center justify-center">
                                        <span className="text-3xl">🎭</span>
                                      </div>
                                    ) : (
                                      <Image
                                        src={item.emoji.fileUrl}
                                        alt={
                                          item.emoji.name ||
                                          `Rating ${item.rating}`
                                        }
                                        fill
                                        className="object-contain"
                                        unoptimized
                                      />
                                    )}
                                  </div>
                                ) : null}
                                <div className="text-center">
                                  <div className="font-medium text-sm text-foreground">
                                    {item.emoji
                                      ? item.emoji.name
                                      : `Rating ${item.rating}`}
                                  </div>
                                </div>
                                <div className="text-center">
                                  <div
                                    className="font-semibold text-lg"
                                    style={{ color: colors[index] }}
                                  >
                                    {item.percent}%
                                  </div>
                                  <div className="text-xs text-muted-foreground">
                                    {item.count.toLocaleString()}{" "}
                                    {item.count === 1 ? "rating" : "ratings"}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    ) : (
                      <div className="h-32 flex items-center justify-center text-muted-foreground">
                        No rating data available
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Location Wise Performance / Device Wise Performance and Sentiment Score */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Location Wise Performance - shown when no sub-location is selected */}
                {!selectedFloor || selectedFloor === "all" ? (
                  <Card className="border border-border lg:col-span-2">
                    <CardHeader className="border-b border-border">
                      <CardTitle>Location Wise Performance</CardTitle>
                      <p className="text-sm text-muted-foreground mt-1">
                        Daily snapshot by sub-location
                      </p>
                    </CardHeader>
                    <CardContent>
                      {analyticsData.floorStats &&
                      selectedHospital &&
                      selectedHospital !== "all" &&
                      analyticsData.floorStats.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full">
                            <thead>
                              <tr className="border-b">
                                <th className="text-left p-2 font-medium">
                                  Sub Location
                                </th>
                                <th className="text-right p-2 font-medium">
                                  Avg Rating
                                </th>
                                <th className="text-right p-2 font-medium">
                                  Total
                                </th>
                                <th className="text-right p-2 font-medium">
                                  Negative %
                                </th>
                                <th className="text-right p-2 font-medium">
                                  Alerts
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {analyticsData.floorStats.map((floor) => (
                                <tr
                                  key={floor.locationId}
                                  className="border-b hover:bg-muted/50 cursor-pointer"
                                  onClick={() =>
                                    setSelectedFloor(
                                      floor.locationId.toString()
                                    )
                                  }
                                >
                                  <td className="p-2">{floor.locationName}</td>
                                  <td className="text-right p-2">
                                    <Badge
                                      className={getRatingColor(
                                        floor.avgRating
                                      )}
                                    >
                                      {floor.avgRating.toFixed(1)}★
                                    </Badge>
                                  </td>
                                  <td className="text-right p-2">
                                    {floor.totalCount.toLocaleString()}
                                  </td>
                                  <td className="text-right p-2">
                                    <Badge
                                      className={getNegativePercentColor(
                                        floor.negativePercent
                                      )}
                                    >
                                      {floor.negativePercent.toFixed(1)}%
                                    </Badge>
                                  </td>
                                  <td className="text-right p-2">
                                    {floor.contactLowCount > 0 && (
                                      <Badge className="bg-red-100 text-red-800 border-red-300">
                                        {floor.contactLowCount}
                                      </Badge>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="text-center py-8 text-muted-foreground">
                          Select a primary location to view sub-location
                          performance
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ) : (
                  /* Device Wise Performance - shown when sub-location is selected */
                  <Card className="border border-border lg:col-span-2">
                    <CardHeader className="border-b border-border">
                      <CardTitle>Device Wise Performance</CardTitle>
                      <p className="text-sm text-muted-foreground mt-1">
                        Daily snapshot by device
                      </p>
                    </CardHeader>
                    <CardContent>
                      {analyticsData.deviceStats &&
                      analyticsData.deviceStats.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full">
                            <thead>
                              <tr className="border-b">
                                <th className="text-left p-2 font-medium">
                                  Device
                                </th>
                                <th className="text-right p-2 font-medium">
                                  Avg Rating
                                </th>
                                <th className="text-right p-2 font-medium">
                                  Total
                                </th>
                                <th className="text-right p-2 font-medium">
                                  Negative %
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {analyticsData.deviceStats.map((device) => (
                                <tr
                                  key={device.deviceId}
                                  className="border-b hover:bg-muted/50"
                                >
                                  <td className="p-2">{device.deviceLabel}</td>
                                  <td className="text-right p-2">
                                    <Badge
                                      className={getRatingColor(
                                        device.avgRating
                                      )}
                                    >
                                      {device.avgRating.toFixed(1)}★
                                    </Badge>
                                  </td>
                                  <td className="text-right p-2">
                                    {device.totalCount.toLocaleString()}
                                  </td>
                                  <td className="text-right p-2">
                                    <Badge
                                      className={getNegativePercentColor(
                                        device.negativePercent
                                      )}
                                    >
                                      {device.negativePercent.toFixed(1)}%
                                    </Badge>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="text-center py-8 text-muted-foreground">
                          No device data available for the selected sub-location
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Daily Sentiment Score */}
                <Card className="border border-border">
                  <CardHeader className="border-b border-border">
                    <CardTitle>Daily Sentiment Score</CardTitle>
                    <p className="text-sm text-muted-foreground mt-1">
                      Composite metric from ratings
                    </p>
                  </CardHeader>
                  <CardContent className="py-8">
                    {analyticsData?.overall &&
                    analyticsData.overall.totalCount > 0 ? (
                      <div className="flex flex-row items-center justify-center gap-8">
                        {/* Meter */}
                        <div className="flex-shrink-0">
                          <SentimentGauge
                            score={calculateSentimentScore()}
                            showValue={false}
                            type="semicircle"
                          />
                        </div>

                        {/* Value Display */}
                        <div className="flex flex-col items-center justify-center gap-3 pl-6 border-l border-border">
                          {(() => {
                            const score = calculateSentimentScore();
                            const normalizedScore = Math.max(
                              0,
                              Math.min(100, score)
                            );
                            const getColor = (score: number): string => {
                              if (score >= 80) return "#22c55e";
                              if (score >= 60) return "#84cc16";
                              if (score >= 40) return "#eab308";
                              if (score >= 20) return "#f59e0b";
                              return "#ef4444";
                            };
                            const label =
                              normalizedScore >= 80
                                ? "Excellent"
                                : normalizedScore >= 60
                                ? "Good"
                                : normalizedScore >= 40
                                ? "Fair"
                                : normalizedScore >= 20
                                ? "Poor"
                                : "Critical";
                            const color = getColor(normalizedScore);
                            return (
                              <>
                                <div className="flex flex-col items-center gap-1">
                                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                    Sentiment Score
                                  </div>
                                  <div
                                    className="text-6xl font-bold leading-none"
                                    style={{ color }}
                                  >
                                    {normalizedScore.toFixed(0)}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <div
                                    className="w-3 h-3 rounded-full"
                                    style={{ backgroundColor: color }}
                                  />
                                  <div className="text-lg font-semibold text-foreground">
                                    {label}
                                  </div>
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center py-12">
                        <div className="text-center">
                          <p className="text-muted-foreground text-base">
                            No ratings available
                          </p>
                          <p className="text-muted-foreground text-sm mt-2">
                            Sentiment score will appear once ratings are
                            collected
                          </p>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Daily Repeat Pattern and Insights */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Daily Repeat Pattern */}
                <Card className="border border-border">
                  <CardHeader className="border-b border-border">
                    <CardTitle>Daily Repeat Pattern</CardTitle>
                    <p className="text-sm text-muted-foreground mt-1">
                      Average rating by day of week (last 2-4 weeks)
                    </p>
                  </CardHeader>
                  <CardContent>
                    {analyticsData.dayOfWeekHeatmap &&
                    analyticsData.dayOfWeekHeatmap.length > 0 ? (
                      <DayOfWeekHeatmap data={analyticsData.dayOfWeekHeatmap} />
                    ) : (
                      <div className="text-center py-8 text-muted-foreground">
                        No day-of-week data available
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Insight Widgets */}
                <Card className="border border-border">
                  <CardHeader className="border-b border-border pb-4">
                    <CardTitle className="text-lg">
                      Insights & Achievements
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-6">
                    {(() => {
                      const { insights, achievements } = getInsights();
                      return (
                        <div className="space-y-6">
                          {insights.length > 0 && (
                            <div className="space-y-3">
                              <div className="flex items-center gap-2 pb-2 border-b border-border">
                                <div className="p-1.5 rounded-md bg-blue-500/10">
                                  <AlertCircle className="h-4 w-4 text-blue-500" />
                                </div>
                                <h4 className="text-sm font-semibold">
                                  Automated Highlights
                                </h4>
                              </div>
                              <div className="space-y-2.5">
                                {insights.map((insight, idx) => {
                                  const isPositive =
                                    insight
                                      .toLowerCase()
                                      .includes("increased") ||
                                    (insight
                                      .toLowerCase()
                                      .includes("decreased") &&
                                      insight
                                        .toLowerCase()
                                        .includes("negative"));
                                  const isNegative =
                                    insight
                                      .toLowerCase()
                                      .includes("decreased") &&
                                    !insight.toLowerCase().includes("negative");
                                  return (
                                    <div
                                      key={idx}
                                      className={`flex items-start gap-3 p-3 rounded-lg border transition-colors ${
                                        isPositive
                                          ? "bg-green-500/5 border-green-500/20 hover:bg-green-500/10"
                                          : isNegative
                                          ? "bg-red-500/5 border-red-500/20 hover:bg-red-500/10"
                                          : "bg-muted/30 border-border/50 hover:bg-muted/50"
                                      }`}
                                    >
                                      <div
                                        className={`mt-0.5 flex-shrink-0 ${
                                          isPositive
                                            ? "text-green-500"
                                            : isNegative
                                            ? "text-red-500"
                                            : "text-blue-500"
                                        }`}
                                      >
                                        {isPositive ? (
                                          <TrendingUp className="h-4 w-4" />
                                        ) : isNegative ? (
                                          <TrendingDown className="h-4 w-4" />
                                        ) : (
                                          <AlertCircle className="h-4 w-4" />
                                        )}
                                      </div>
                                      <p className="text-sm text-foreground leading-relaxed flex-1">
                                        {insight}
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          {achievements.length > 0 && (
                            <div className="space-y-3">
                              {insights.length > 0 && (
                                <div className="border-t border-border pt-4"></div>
                              )}
                              <div className="flex items-center gap-2 pb-2 border-b border-border">
                                <div className="p-1.5 rounded-md bg-yellow-500/10">
                                  <Star className="h-4 w-4 text-yellow-500 fill-yellow-500" />
                                </div>
                                <h4 className="text-sm font-semibold">
                                  Achievements
                                </h4>
                              </div>
                              <div className="space-y-2.5">
                                {achievements.map((achievement, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-start gap-3 p-3 rounded-lg bg-gradient-to-r from-yellow-500/5 to-yellow-500/10 border border-yellow-500/20 hover:from-yellow-500/10 hover:to-yellow-500/15 transition-colors"
                                  >
                                    <div className="mt-0.5 flex-shrink-0">
                                      <BarChart3 className="h-4 w-4 text-yellow-500" />
                                    </div>
                                    <p className="text-sm text-foreground leading-relaxed flex-1">
                                      {achievement}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          {insights.length === 0 &&
                            achievements.length === 0 && (
                              <div className="text-center py-12">
                                <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-muted mb-3">
                                  <AlertCircle className="h-6 w-6 text-muted-foreground" />
                                </div>
                                <p className="text-sm text-muted-foreground">
                                  No insights available yet
                                </p>
                                <p className="text-xs text-muted-foreground mt-1">
                                  Insights will appear as data accumulates
                                </p>
                              </div>
                            )}
                        </div>
                      );
                    })()}
                  </CardContent>
                </Card>
              </div>
            </TabsContent>
          </Tabs>
        )}

        {/* Alerts Row */}
        {!loading && analyticsData && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Alerts / Action List */}
            <Card className="border border-border">
              <CardHeader className="border-b border-border">
                <CardTitle className="flex items-center gap-2">
                  <AlertCircle className="h-5 w-5" />
                  Alerts / Action List
                </CardTitle>
              </CardHeader>
              <CardContent>
                {alerts.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    No alerts. All ratings are above 2 stars or missing contact
                    information.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[500px] overflow-y-auto">
                    {alerts.map((alert) => (
                      <div
                        key={alert.id}
                        className="border rounded-lg p-3 hover:bg-muted/50 transition-colors"
                      >
                        <div className="flex items-start justify-between mb-2">
                          <div>
                            <div className="font-medium">
                              {alert.primaryLocationName &&
                                `${alert.primaryLocationName} – `}
                              {alert.locationName}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              {alert.deviceLabel}
                            </div>
                          </div>
                          <Badge className="bg-red-100 text-red-800 border-red-300">
                            ⭐{alert.score}
                          </Badge>
                        </div>
                        <div className="text-sm text-muted-foreground mb-2">
                          {format(
                            new Date(alert.createdAt),
                            "MMM dd, yyyy 'at' HH:mm"
                          )}
                        </div>
                        {alert.contact && (
                          <div className="flex items-center gap-2 text-sm">
                            <Phone className="h-4 w-4" />
                            <span className="font-mono">{alert.contact}</span>
                          </div>
                        )}
                        {alert.comment && (
                          <div className="mt-2 text-sm italic text-muted-foreground">
                            "{alert.comment}"
                          </div>
                        )}
                      </div>
                    ))}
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
