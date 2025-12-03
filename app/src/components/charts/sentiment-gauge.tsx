"use client";

import GaugeComponent from "react-gauge-component";

type PointerType = "arrow" | "blob" | "elastic";
type GaugeType = "radial" | "linear" | "semicircle";

interface SentimentGaugeProps {
  score: number; // 0-100
  showValue?: boolean; // Whether to show the value text below the gauge
  pointerType?: PointerType; // Type of pointer to use
  animate?: boolean; // Enable live updates animation
  type?: GaugeType; // Type of gauge to use
}

export function SentimentGauge({
  score,
  showValue = true,
  pointerType = "arrow",
  animate = true,
  type = "semicircle",
}: SentimentGaugeProps) {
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

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center">
      <GaugeComponent
        value={normalizedScore}
        type={type}
        arc={{
          colorArray: ["#ef4444", "#f59e0b", "#eab308", "#84cc16", "#22c55e"],
          subArcs: [
            { limit: 20 },
            { limit: 40 },
            { limit: 60 },
            { limit: 80 },
            { limit: 100 },
          ],
          padding: 0.02,
          width: 0.3,
        }}
        pointer={
          {
            type: pointerType === "elastic" ? "blob" : pointerType,
            color: "#6d31f7", // primary color
            length: pointerType === "elastic" ? 0.7 : 0.8,
            width: pointerType === "elastic" ? 20 : 15,
            animationDelay: 0,
            ...(pointerType === "elastic" && { elastic: true }),
            ...(animate && { animate: true, animationDuration: 2000 }),
          } as any
        }
        labels={{
          valueLabel: {
            formatTextValue: (value: number) =>
              showValue ? value.toFixed(0) : "",
            style: {
              fontSize: showValue ? "40px" : "0px",
              fill: color,
              fontWeight: "bold",
            },
          },
          tickLabels: {
            type: "inner",
            ticks: [
              { value: 20 },
              { value: 40 },
              { value: 60 },
              { value: 80 },
              { value: 100 },
            ],
          },
        }}
        minValue={0}
        maxValue={100}
      />
      {/* Score text positioned below the gauge - only show if showValue is true */}
      {showValue && (
        <div className="absolute text-center w-full" style={{ bottom: "10px" }}>
          <div className="text-5xl font-bold leading-none" style={{ color }}>
            {normalizedScore.toFixed(0)}
          </div>
          <div className="text-base text-muted-foreground mt-2 font-medium">
            {label}
          </div>
        </div>
      )}
    </div>
  );
}
