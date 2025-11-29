"use client";

import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
} from "@/components/charts/chart-wrapper";
import type { PieSectorDataItem } from "recharts";

interface SentimentGaugeProps {
  score: number; // 0-100
}

const NEEDLE_BASE_RADIUS_PX = 5;
const NEEDLE_COLOR = "#6b7280";

interface NeedleProps extends PieSectorDataItem {
  score: number;
}

const Needle = ({
  cx,
  cy,
  midAngle,
  innerRadius,
  outerRadius,
}: NeedleProps) => {
  if (
    typeof cx !== "number" ||
    typeof cy !== "number" ||
    typeof midAngle !== "number"
  )
    return null;

  const needleBaseCenterX = cx;
  const needleBaseCenterY = cy;
  const needleLength =
    (innerRadius || 0) + ((outerRadius || 0) - (innerRadius || 0)) / 2;

  return (
    <g>
      <circle
        cx={needleBaseCenterX}
        cy={needleBaseCenterY}
        r={NEEDLE_BASE_RADIUS_PX}
        fill={NEEDLE_COLOR}
        stroke="none"
      />
      <path
        d={`M${needleBaseCenterX},${needleBaseCenterY}l${needleLength},0`}
        strokeWidth={2}
        stroke={NEEDLE_COLOR}
        fill={NEEDLE_COLOR}
        style={{
          transform: `rotate(-${midAngle}deg)`,
          transformOrigin: `${needleBaseCenterX}px ${needleBaseCenterY}px`,
        }}
      />
    </g>
  );
};

export function SentimentGauge({ score }: SentimentGaugeProps) {
  // Clamp score between 0 and 100
  const normalizedScore = Math.max(0, Math.min(100, score));

  // Color based on score
  const getColor = (score: number): string => {
    if (score >= 80) return "#22c55e"; // green
    if (score >= 60) return "#84cc16"; // light green
    if (score >= 40) return "#eab308"; // yellow
    if (score >= 20) return "#f59e0b"; // orange
    return "#ef4444"; // red
  };

  const color = getColor(normalizedScore);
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

  // Create segments for the gauge (5 segments: 0-20, 20-40, 40-60, 60-80, 80-100)
  const segments = [
    { name: "Critical", value: 20, fill: "#ef4444" },
    { name: "Poor", value: 20, fill: "#f59e0b" },
    { name: "Fair", value: 20, fill: "#eab308" },
    { name: "Good", value: 20, fill: "#84cc16" },
    { name: "Excellent", value: 20, fill: "#22c55e" },
  ];

  // Create needle data - use a very small value to create a tiny sector at the exact score position
  // This ensures the midAngle of the active sector is at the correct position
  // We split the data so the first tiny segment is at the score position
  const epsilon = 0.01; // Very small value to create a tiny sector
  const needleData = [
    { name: "before", value: normalizedScore - epsilon, fill: "transparent" },
    { name: "needle", value: epsilon * 2, fill: "transparent" }, // Tiny sector at score position
    {
      name: "after",
      value: 100 - normalizedScore - epsilon,
      fill: "transparent",
    },
  ];

  return (
    <div className="flex flex-col items-center justify-center relative w-full h-[200px]">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          {/* Background segments */}
          <Pie
            data={segments}
            cx="50%"
            cy="100%"
            startAngle={180}
            endAngle={0}
            innerRadius="60%"
            outerRadius="80%"
            cornerRadius="50%"
            paddingAngle={2}
            dataKey="value"
            stroke="none"
            isAnimationActive={true}
            animationDuration={1000}
          >
            {segments.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.fill} />
            ))}
          </Pie>
          {/* Needle indicator - this pie is used to position the needle */}
          <Pie
            data={needleData}
            cx="50%"
            cy="100%"
            startAngle={180}
            endAngle={0}
            innerRadius="60%"
            outerRadius="80%"
            dataKey="value"
            stroke="none"
            isAnimationActive={true}
            animationDuration={1000}
            activeShape={(props: PieSectorDataItem) => (
              <Needle {...props} score={normalizedScore} />
            )}
          />
          <Tooltip defaultIndex={1} content={() => null} active />
        </PieChart>
      </ResponsiveContainer>
      {/* Score text positioned below the gauge */}
      <div className="absolute text-center w-full" style={{ bottom: "10px" }}>
        <div className="text-4xl font-bold leading-none" style={{ color }}>
          {normalizedScore.toFixed(0)}
        </div>
        <div className="text-sm text-muted-foreground mt-2 font-medium">
          {label}
        </div>
      </div>
    </div>
  );
}
