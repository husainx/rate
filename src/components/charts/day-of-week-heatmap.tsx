"use client";

import { useState } from "react";
import { format } from "date-fns";

interface DayOfWeekHeatmapProps {
  data: Array<{
    dayOfWeek: number; // 0 = Sunday, 1 = Monday, etc.
    dayName: string;
    avgRating: number;
    totalCount: number;
    negativePercent: number;
  }>;
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function DayOfWeekHeatmap({ data }: DayOfWeekHeatmapProps) {
  const [hoveredCell, setHoveredCell] = useState<{
    dayName: string;
    rating: number;
    count: number;
    x: number;
    y: number;
  } | null>(null);

  // Create a map for quick lookup
  const dataMap = new Map(
    data.map((item) => [item.dayOfWeek, item])
  );

  // Get color based on rating
  const getColor = (rating: number | undefined, totalCount: number): string => {
    if (!rating || totalCount === 0) {
      return "bg-gray-100"; // No data
    }
    if (rating >= 4.5) return "bg-green-500";
    if (rating >= 4.0) return "bg-green-400";
    if (rating >= 3.5) return "bg-yellow-400";
    if (rating >= 3.0) return "bg-yellow-500";
    if (rating >= 2.5) return "bg-orange-400";
    if (rating >= 2.0) return "bg-orange-500";
    return "bg-red-500";
  };

  // Get text color based on background
  const getTextColor = (rating: number | undefined, totalCount: number): string => {
    if (!rating || totalCount === 0) return "text-gray-400";
    if (rating >= 3.5) return "text-white";
    return "text-white";
  };

  return (
    <div className="relative">
      <div className="grid grid-cols-7 gap-2">
        {DAY_NAMES.map((dayName, dayOfWeek) => {
          const dayData = dataMap.get(dayOfWeek);
          const rating = dayData?.avgRating;
          const count = dayData?.totalCount || 0;
          const color = getColor(rating, count);
          const textColor = getTextColor(rating, count);

          return (
            <div
              key={dayOfWeek}
              className={`relative ${color} ${textColor} rounded-md p-4 text-center transition-all hover:scale-105 cursor-pointer min-h-[80px] flex flex-col items-center justify-center`}
              onMouseEnter={(e) => {
                if (rating !== undefined && count > 0) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHoveredCell({
                    dayName,
                    rating,
                    count,
                    x: rect.left + rect.width / 2,
                    y: rect.top - 10,
                  });
                }
              }}
              onMouseLeave={() => setHoveredCell(null)}
            >
              <div className="text-xs font-medium mb-1">{dayName}</div>
              {rating !== undefined && count > 0 ? (
                <>
                  <div className="text-lg font-bold">{rating.toFixed(1)}</div>
                  <div className="text-xs opacity-80">{count}</div>
                </>
              ) : (
                <div className="text-xs opacity-50">—</div>
              )}
            </div>
          );
        })}
      </div>

      {/* Tooltip */}
      {hoveredCell && (
        <div
          className="fixed z-50 bg-popover border border-border rounded-lg shadow-lg p-3 pointer-events-none"
          style={{
            left: `${hoveredCell.x}px`,
            top: `${hoveredCell.y}px`,
            transform: "translate(-50%, -100%)",
          }}
        >
          <div className="text-sm font-medium">{hoveredCell.dayName}</div>
          <div className="text-xs text-muted-foreground mt-1">
            Avg Rating: {hoveredCell.rating.toFixed(2)}★
          </div>
          <div className="text-xs text-muted-foreground">
            Total: {hoveredCell.count.toLocaleString()} ratings
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="mt-4 flex items-center justify-center gap-2 text-xs">
        <span className="text-muted-foreground">Rating:</span>
        <div className="flex gap-1">
          <div className="w-4 h-4 bg-red-500 rounded" />
          <span>&lt;2.0</span>
        </div>
        <div className="flex gap-1">
          <div className="w-4 h-4 bg-orange-500 rounded" />
          <span>2.0-2.5</span>
        </div>
        <div className="flex gap-1">
          <div className="w-4 h-4 bg-yellow-500 rounded" />
          <span>3.0-3.5</span>
        </div>
        <div className="flex gap-1">
          <div className="w-4 h-4 bg-green-400 rounded" />
          <span>4.0-4.5</span>
        </div>
        <div className="flex gap-1">
          <div className="w-4 h-4 bg-green-500 rounded" />
          <span>&gt;4.5</span>
        </div>
      </div>
    </div>
  );
}
