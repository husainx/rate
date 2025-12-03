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
import { Badge } from "@/components/ui/badge";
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
  ChevronDown,
  ChevronUp,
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
  answers?: Array<{
    questionId: number;
    questionText: string | null;
    questionType: string | null;
    answerValue: string;
    displayValue?: string;
    answerData: any;
    questionOptions?: string[] | null;
  }>;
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
  onError?: (message: string) => void,
  exportType: "all" | "device" | "profile" = "all",
  allQuestions?: Array<{ id: number; questionText: string; order: number }>
) {
  if (data.length === 0) {
    if (onError) {
      onError("No data to export");
    } else {
      alert("No data to export");
    }
    return;
  }

  // Use all questions if provided, otherwise collect from ratings
  let questionHeaders: Array<{ id: number; text: string; order: number }>;
  if (allQuestions && allQuestions.length > 0) {
    // Use all questions, sorted by order
    questionHeaders = allQuestions
      .map((q) => ({ id: q.id, text: q.questionText, order: q.order || 0 }))
      .sort((a, b) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.text.localeCompare(b.text);
      });
  } else {
    // Fallback: collect unique question texts from ratings
    const questionTextSet = new Set<string>();
    data.forEach((rating) => {
      rating.answers?.forEach((answer) => {
        if (answer.questionText) {
          questionTextSet.add(answer.questionText);
        }
      });
    });
    questionHeaders = Array.from(questionTextSet)
      .sort()
      .map((text, index) => ({ id: index, text, order: index }));
  }

  // Add grouping column based on export type
  const groupingHeader =
    exportType === "device"
      ? "Device Group"
      : exportType === "profile"
      ? "Profile Group"
      : null;

  const headers = [
    "Date",
    "Location",
    "Device",
    ...(groupingHeader ? [groupingHeader] : []),
    "Average Score",
    "Customer Name",
    ...(includeContact ? ["Contact"] : []),
    "Comment",
    ...questionHeaders.map((q) => `Question: ${q.text}`),
  ];

  const rows = data.map((rating) => {
    // Determine grouping value
    let groupingValue = "";
    if (exportType === "device") {
      groupingValue = rating.device?.label || "Unknown Device";
    } else if (exportType === "profile") {
      // Try to get profile from rating's _deviceProfileName property (set during export)
      // or use a default
      groupingValue = (rating as any)._deviceProfileName || "Unknown Profile";
    }

    // Format date consistently as YYYY-MM-DD HH:MM:SS
    const formatDateForExport = (dateString: string): string => {
      const date = new Date(dateString);
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      const hours = String(date.getHours()).padStart(2, "0");
      const minutes = String(date.getMinutes()).padStart(2, "0");
      const seconds = String(date.getSeconds()).padStart(2, "0");
      return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
    };

    const baseRow = [
      formatDateForExport(rating.createdAt),
      rating.location?.name || "Unknown",
      rating.device?.label || "Unknown",
    ];

    if (groupingHeader) {
      baseRow.push(groupingValue);
    }

    // Calculate average score from all rating-type questions
    let averageScore = rating.score; // Fallback to rating.score
    if (rating.answers && rating.answers.length > 0) {
      const ratingAnswers = rating.answers.filter(
        (a) => a.questionType === "rating"
      );
      if (ratingAnswers.length > 0) {
        const scores = ratingAnswers
          .map((a) => {
            const score = parseInt(a.answerValue || a.displayValue || "0");
            return isNaN(score) || score < 1 || score > 5 ? null : score;
          })
          .filter((score): score is number => score !== null);

        if (scores.length > 0) {
          const sum = scores.reduce((acc, score) => acc + score, 0);
          averageScore = sum / scores.length;
        }
      }
    }

    baseRow.push(
      averageScore.toFixed(2), // Show average score with 2 decimal places
      rating.customerName || ""
    );

    if (includeContact) {
      baseRow.push(rating.contact || "");
    }
    baseRow.push(rating.comment || "");

    // Add question answers - match by question text or question ID
    questionHeaders.forEach((questionHeader) => {
      const answer = rating.answers?.find(
        (a) =>
          a.questionText === questionHeader.text ||
          (questionHeader.id && a.questionId === questionHeader.id)
      );
      if (!answer) {
        baseRow.push("");
        return;
      }

      // Format answer based on question type for better CSV readability
      let displayAnswer: string = "";

      if (answer.questionType === "rating") {
        // For rating questions, ALWAYS use answerValue directly (never displayValue which might be a date)
        // Extract the numeric score from answerValue
        const rawAnswerValue = answer.answerValue || "";
        const scoreStr = String(rawAnswerValue).trim();

        // Extract just the number - handle various formats
        // Remove any non-numeric characters except digits
        const numericOnly = scoreStr.replace(/[^\d]/g, "");
        const score = numericOnly ? parseInt(numericOnly) : NaN;

        if (!isNaN(score) && score >= 1 && score <= 5) {
          // Just show the numeric score (e.g., "5" instead of "5/5")
          displayAnswer = String(score);
        } else {
          // If we can't extract a valid score, check if it's already formatted as "X/5"
          const formattedMatch = scoreStr.match(/^(\d+)\/5$/);
          if (formattedMatch) {
            displayAnswer = formattedMatch[1]; // Extract just the number
          } else {
            // Last resort: try to extract from displayValue but be careful
            const displayVal = answer.displayValue;
            if (displayVal !== undefined && displayVal !== null) {
              const displayStr = String(displayVal).trim();
              const displayNumeric = displayStr.replace(/[^\d]/g, "");
              const displayScore = displayNumeric
                ? parseInt(displayNumeric)
                : NaN;
              if (
                !isNaN(displayScore) &&
                displayScore >= 1 &&
                displayScore <= 5
              ) {
                displayAnswer = String(displayScore);
              } else {
                displayAnswer = "";
              }
            } else {
              displayAnswer = "";
            }
          }
        }
      } else {
        // For non-rating questions, use displayValue if available, otherwise answerValue
        if (answer.displayValue !== undefined && answer.displayValue !== null) {
          const displayVal = answer.displayValue;
          if (
            displayVal &&
            typeof displayVal === "object" &&
            "toISOString" in displayVal &&
            typeof (displayVal as any).toISOString === "function"
          ) {
            displayAnswer = (displayVal as any).toISOString();
          } else {
            displayAnswer = String(displayVal);
          }
        } else if (
          answer.answerValue !== undefined &&
          answer.answerValue !== null
        ) {
          const answerVal = answer.answerValue;
          if (
            answerVal &&
            typeof answerVal === "object" &&
            "toISOString" in answerVal &&
            typeof (answerVal as any).toISOString === "function"
          ) {
            displayAnswer = (answerVal as any).toISOString();
          } else {
            displayAnswer = String(answerVal);
          }
        }
      }

      if (answer.questionType === "yes_no") {
        const lowerAnswer = displayAnswer.toLowerCase().trim();
        displayAnswer =
          lowerAnswer === "yes" || lowerAnswer === "true" || lowerAnswer === "1"
            ? "Yes"
            : "No";
      } else if (answer.questionType === "text") {
        displayAnswer = displayAnswer || "(empty)";
      } else {
        // For multiple_choice and other types, ensure it's a string
        displayAnswer = String(displayAnswer || "");
      }

      baseRow.push(displayAnswer);
    });

    return baseRow;
  });

  const csvContent = [
    headers.join(","),
    ...rows.map((row) =>
      row
        .map((cell) => {
          // Escape commas and quotes in cell content
          // Ensure cell is converted to string and not interpreted as date
          let cellStr = String(cell || "");

          // Remove tab prefix if present (we added it earlier, but CSV quoting will handle it)
          if (cellStr.startsWith("\t")) {
            cellStr = cellStr.substring(1);
          }

          // Detect date-like patterns that Excel might auto-format
          const looksLikeDate =
            /^\d{1,2}-[A-Za-z]{3}/.test(cellStr) || // "05-May" format
            /^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(cellStr) || // "05/04/2024" format
            /^\d{1,2}-\d{1,2}-\d{2,4}/.test(cellStr); // "05-04-2024" format

          // For numeric scores (1-5), use Excel formula to force text to prevent date formatting
          // Format: ="5" forces Excel to treat it as text
          const isNumericScore = /^[1-5]$/.test(cellStr);

          // For values that might be interpreted as dates, use Excel formula to force text
          if (
            isNumericScore ||
            looksLikeDate ||
            (cellStr.includes("/") && !cellStr.includes(" "))
          ) {
            // Use Excel formula syntax to force text: ="5"
            return `="${cellStr.replace(/"/g, '""')}"`;
          }

          // Always quote if it contains special characters
          if (
            cellStr.includes(",") ||
            cellStr.includes('"') ||
            cellStr.includes("\n") ||
            cellStr.includes("-") // Dates often have dashes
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
  const [exportType, setExportType] = useState<"all" | "device" | "profile">(
    "all"
  );
  const [exportDeviceId, setExportDeviceId] = useState<string>("all");
  const [exportDeviceProfileId, setExportDeviceProfileId] =
    useState<string>("all");
  const [locations, setLocations] = useState<Location[]>([]);
  const [devices, setDevices] = useState<
    Array<{ id: number; label: string; deviceProfileId?: number }>
  >([]);
  const [deviceProfiles, setDeviceProfiles] = useState<
    Array<{ id: number; name: string }>
  >([]);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [loadingDeviceProfiles, setLoadingDeviceProfiles] = useState(false);
  const [confirmExportOpen, setConfirmExportOpen] = useState(false);
  const [pendingExportDays, setPendingExportDays] = useState<number | null>(
    null
  );
  const [expandedRatings, setExpandedRatings] = useState<Set<number>>(
    new Set()
  );

  // Helper function to format date in local timezone as YYYY-MM-DD
  const formatLocalDate = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const getDateRange = (
    preset: FilterPreset
  ): { start: string; end: string } | null => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (preset) {
      case "today":
        return {
          start: formatLocalDate(today),
          end: formatLocalDate(today),
        };
      case "thisWeek": {
        const dayOfWeek = today.getDay();
        const start = new Date(today);
        start.setDate(today.getDate() - dayOfWeek);
        return {
          start: formatLocalDate(start),
          end: formatLocalDate(today),
        };
      }
      case "thisMonth": {
        const start = new Date(today.getFullYear(), today.getMonth(), 1);
        return {
          start: formatLocalDate(start),
          end: formatLocalDate(today),
        };
      }
      case "lastWeek": {
        const dayOfWeek = today.getDay();
        const weekStart = new Date(today);
        weekStart.setDate(today.getDate() - dayOfWeek - 7);
        const weekEnd = new Date(today);
        weekEnd.setDate(today.getDate() - dayOfWeek - 1);
        return {
          start: formatLocalDate(weekStart),
          end: formatLocalDate(weekEnd),
        };
      }
      case "lastMonth": {
        const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        const end = new Date(today.getFullYear(), today.getMonth(), 0);
        return {
          start: formatLocalDate(start),
          end: formatLocalDate(end),
        };
      }
      case "custom":
        if (dateRange?.from && dateRange?.to) {
          return {
            start: formatLocalDate(dateRange.from),
            end: formatLocalDate(dateRange.to),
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

  // Fetch devices for export modal
  const fetchDevices = useCallback(async () => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      setDevices([]);
      return;
    }

    setLoadingDevices(true);
    try {
      const res = await fetch("/api/devices");
      if (res.ok) {
        const data = await res.json();
        setDevices(
          Array.isArray(data)
            ? data.map((d: any) => ({
                id: d.id,
                label: d.label,
                deviceProfileId: d.deviceProfileId,
              }))
            : []
        );
      }
    } catch (error) {
      console.error("Failed to fetch devices:", error);
      setDevices([]);
    } finally {
      setLoadingDevices(false);
    }
  }, [session?.user?.selectedVendorId]);

  // Fetch device profiles for export modal
  const fetchDeviceProfiles = useCallback(async () => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      setDeviceProfiles([]);
      return;
    }

    setLoadingDeviceProfiles(true);
    try {
      const res = await fetch("/api/device-profiles");
      if (res.ok) {
        const data = await res.json();
        setDeviceProfiles(
          Array.isArray(data)
            ? data.map((p: any) => ({ id: p.id, name: p.name }))
            : []
        );
      }
    } catch (error) {
      console.error("Failed to fetch device profiles:", error);
      setDeviceProfiles([]);
    } finally {
      setLoadingDeviceProfiles(false);
    }
  }, [session?.user?.selectedVendorId]);

  // Fetch data when modal opens
  useEffect(() => {
    if (exportModalOpen) {
      fetchLocations();
      fetchDevices();
      fetchDeviceProfiles();
    }
  }, [exportModalOpen, fetchLocations, fetchDevices, fetchDeviceProfiles]);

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
      onProgress?: (progress: number, total: number) => void,
      deviceId?: string,
      deviceProfileId?: string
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

        // Add device filter if provided
        if (deviceId && deviceId !== "all") {
          baseParams.append("deviceId", deviceId);
        }

        // Add device profile filter if provided
        if (deviceProfileId && deviceProfileId !== "all") {
          baseParams.append("deviceProfileId", deviceProfileId);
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
    setExportType("all");
    setExportDeviceId("all");
    setExportDeviceProfileId("all");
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
      // Determine device and profile filters based on export type
      const deviceFilter =
        exportType === "device" && exportDeviceId !== "all"
          ? exportDeviceId
          : undefined;
      const profileFilter =
        exportType === "profile" && exportDeviceProfileId !== "all"
          ? exportDeviceProfileId
          : undefined;

      const allRatings = await fetchAllRatingsForExport(
        exportDateRange,
        exportLocationId,
        exportSubLocationId,
        exportContactOnly,
        (current, total) => {
          setExportProgress({ current, total });
        },
        deviceFilter,
        profileFilter
      );

      // If exporting by device or profile, enrich ratings with grouping info
      let enrichedRatings = allRatings;
      if (exportType === "profile") {
        // Fetch device information to get profile names
        try {
          // Get unique device labels from ratings
          const deviceLabels = [
            ...new Set(allRatings.map((r) => r.device?.label).filter(Boolean)),
          ];

          if (deviceLabels.length > 0 && devices.length > 0) {
            // Create maps for quick lookup
            const deviceMap = new Map(devices.map((d) => [d.label, d]));
            const profileMap = new Map(
              deviceProfiles.map((p) => [p.id, p.name])
            );

            // Enrich ratings with profile names by matching device labels
            enrichedRatings = allRatings.map((rating) => {
              const deviceLabel = rating.device?.label;
              if (deviceLabel) {
                const deviceWithProfile = devices.find(
                  (d) => d.label === deviceLabel
                );
                const profileId = deviceWithProfile?.deviceProfileId;
                const profileName = profileId
                  ? profileMap.get(profileId)
                  : null;

                return {
                  ...rating,
                  _deviceProfileName: profileName || "Unknown Profile",
                };
              }
              return {
                ...rating,
                _deviceProfileName: "Unknown Profile",
              };
            });
          } else {
            // No device labels found, use default
            enrichedRatings = allRatings.map((rating) => ({
              ...rating,
              _deviceProfileName: "Unknown Profile",
            }));
          }
        } catch (error) {
          console.error("Error enriching ratings with profile info:", error);
          // Fallback to default
          enrichedRatings = allRatings.map((rating) => ({
            ...rating,
            _deviceProfileName: "Unknown Profile",
          }));
        }
      }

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

      // Fetch all questions for the vendor's device profiles
      let allQuestions: Array<{
        id: number;
        questionText: string;
        order: number;
      }> = [];
      try {
        const sessionVendorId = session?.user?.selectedVendorId
          ? parseInt(session.user.selectedVendorId)
          : null;

        if (sessionVendorId) {
          // Get all device profiles for the vendor
          const profilesRes = await fetch("/api/device-profiles");
          if (profilesRes.ok) {
            const profiles = await profilesRes.json();
            const profileIds = Array.isArray(profiles)
              ? profiles.map((p: any) => p.id)
              : [];

            // Fetch questions for each profile
            const questionPromises = profileIds.map(
              async (profileId: number) => {
                try {
                  const questionsRes = await fetch(
                    `/api/rating-questions?deviceProfileId=${profileId}`
                  );
                  if (questionsRes.ok) {
                    const questions = await questionsRes.json();
                    return Array.isArray(questions) ? questions : [];
                  }
                  return [];
                } catch (error) {
                  console.error(
                    `Error fetching questions for profile ${profileId}:`,
                    error
                  );
                  return [];
                }
              }
            );

            const questionArrays = await Promise.all(questionPromises);
            allQuestions = questionArrays.flat().map((q: any) => ({
              id: q.id,
              questionText: q.questionText || "",
              order: q.order || 0,
            }));
          }
        }
      } catch (error) {
        console.error("Error fetching all questions:", error);
        // Continue with export even if questions fetch fails
      }

      const contactStr = exportContactOnly ? "_contact_only" : "";
      const exportTypeStr = exportType !== "all" ? `_${exportType}` : "";
      const deviceStr =
        exportType === "device" && exportDeviceId !== "all"
          ? `_device-${exportDeviceId}`
          : "";
      const profileStr =
        exportType === "profile" && exportDeviceProfileId !== "all"
          ? `_profile-${exportDeviceProfileId}`
          : "";
      const filename = `ratings_export_${dateStr}${locationStr}${exportTypeStr}${deviceStr}${profileStr}${contactStr}.csv`;

      // Always include contact column in the export, pass all questions
      exportToCSV(
        enrichedRatings,
        filename,
        true,
        (msg) => showError(msg),
        exportType,
        allQuestions
      );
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
        action={
          <Button
            onClick={handleOpenExportModal}
            disabled={pagination.total === 0}
          >
            <Download className="h-4 w-4 mr-2" />
            Export to CSV
          </Button>
        }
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
                    <TableHead>Questions</TableHead>
                    <TableHead>Device</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ratings.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={7}
                        className="text-center text-muted-foreground py-8"
                      >
                        No ratings found
                      </TableCell>
                    </TableRow>
                  ) : (
                    ratings.map((rating) => {
                      const isExpanded = expandedRatings.has(rating.id);
                      const hasAnswers =
                        rating.answers && rating.answers.length > 0;
                      return (
                        <>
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
                                  <span className="text-muted-foreground">
                                    -
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell>
                              {hasAnswers ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    const newExpanded = new Set(
                                      expandedRatings
                                    );
                                    if (isExpanded) {
                                      newExpanded.delete(rating.id);
                                    } else {
                                      newExpanded.add(rating.id);
                                    }
                                    setExpandedRatings(newExpanded);
                                  }}
                                  className="h-auto p-1"
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="h-4 w-4 mr-1" />
                                  ) : (
                                    <ChevronDown className="h-4 w-4 mr-1" />
                                  )}
                                  {rating.answers?.length || 0} question
                                  {(rating.answers?.length || 0) !== 1
                                    ? "s"
                                    : ""}
                                </Button>
                              ) : (
                                <span className="text-muted-foreground text-sm">
                                  -
                                </span>
                              )}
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
                          {isExpanded && hasAnswers && (
                            <TableRow>
                              <TableCell colSpan={7} className="bg-muted/30">
                                <div className="space-y-3 py-3">
                                  {(rating.answers || []).map((answer, idx) => {
                                    // Use displayValue if available (for multiple choice with resolved option text), otherwise use answerValue
                                    const displayAnswer =
                                      answer.displayValue !== undefined
                                        ? answer.displayValue
                                        : answer.answerValue;

                                    // Format answer based on question type
                                    let formattedAnswer = displayAnswer;
                                    if (answer.questionType === "rating") {
                                      const score = parseInt(displayAnswer);
                                      if (
                                        !isNaN(score) &&
                                        score >= 1 &&
                                        score <= 5
                                      ) {
                                        formattedAnswer = `${score}/5`;
                                      }
                                    } else if (
                                      answer.questionType === "yes_no"
                                    ) {
                                      formattedAnswer =
                                        displayAnswer === "yes" ||
                                        displayAnswer === "true" ||
                                        displayAnswer === "1"
                                          ? "Yes"
                                          : "No";
                                    } else if (
                                      answer.questionType === "multiple_choice"
                                    ) {
                                      // displayValue should already be the option text
                                      formattedAnswer = displayAnswer;
                                    } else if (answer.questionType === "text") {
                                      formattedAnswer =
                                        displayAnswer || "(empty)";
                                    }

                                    return (
                                      <div
                                        key={idx}
                                        className="border-l-2 border-primary pl-4 py-2"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="flex-1">
                                            <div className="font-medium text-sm text-foreground">
                                              {answer.questionText ||
                                                `Question ${answer.questionId}`}
                                            </div>
                                            <div className="text-sm text-muted-foreground mt-1">
                                              <span className="font-medium">
                                                Answer:
                                              </span>{" "}
                                              <span className="text-foreground">
                                                {formattedAnswer}
                                              </span>
                                            </div>
                                          </div>
                                          {answer.questionType && (
                                            <Badge
                                              variant="outline"
                                              className="text-xs shrink-0"
                                            >
                                              {answer.questionType.replace(
                                                "_",
                                                " "
                                              )}
                                            </Badge>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </TableCell>
                            </TableRow>
                          )}
                        </>
                      );
                    })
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
              optionally filter by location, device, or profile.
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

            <div className="space-y-2">
              <Label htmlFor="export-type">Group By</Label>
              <Select
                value={exportType}
                onValueChange={(value) => {
                  setExportType(value as "all" | "device" | "profile");
                  setExportDeviceId("all");
                  setExportDeviceProfileId("all");
                }}
              >
                <SelectTrigger id="export-type">
                  <SelectValue placeholder="No Grouping" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">No Grouping</SelectItem>
                  <SelectItem value="device">Group by Device</SelectItem>
                  <SelectItem value="profile">Group by Profile</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {exportType === "device" && (
              <div className="space-y-2">
                <Label htmlFor="export-device">Device (Optional)</Label>
                <Select
                  value={exportDeviceId}
                  onValueChange={setExportDeviceId}
                  disabled={loadingDevices}
                >
                  <SelectTrigger id="export-device">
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
            )}

            {exportType === "profile" && (
              <div className="space-y-2">
                <Label htmlFor="export-profile">
                  Device Profile (Optional)
                </Label>
                <Select
                  value={exportDeviceProfileId}
                  onValueChange={setExportDeviceProfileId}
                  disabled={loadingDeviceProfiles}
                >
                  <SelectTrigger id="export-profile">
                    <SelectValue placeholder="All Profiles" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Profiles</SelectItem>
                    {deviceProfiles.map((profile) => (
                      <SelectItem
                        key={profile.id}
                        value={profile.id.toString()}
                      >
                        {profile.name}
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
