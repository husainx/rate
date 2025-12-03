"use client";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "@/components/charts/chart-wrapper";

interface HourlyRatingChartProps {
  data: Array<{
    hour: number;
    totalCount: number;
    avgRating: number;
    count1: number;
    count2: number;
    count3: number;
    count4: number;
    count5: number;
  }>;
}

export function HourlyRatingChart({ data }: HourlyRatingChartProps) {
  // Create a complete dataset with all 24 hours, filling in missing hours with 0
  const allHours = Array.from({ length: 24 }, (_, i) => i);
  const dataMap = new Map(data.map((d) => [d.hour, d]));

  const chartData = allHours.map((hour) => {
    const hourData = dataMap.get(hour);
    return {
      hour: `${hour}:00`,
      hourNum: hour,
      totalCount: hourData?.totalCount || 0,
      avgRating: hourData?.avgRating || 0,
      count1: hourData?.count1 || 0,
      count2: hourData?.count2 || 0,
      count3: hourData?.count3 || 0,
      count4: hourData?.count4 || 0,
      count5: hourData?.count5 || 0,
    };
  });

  const maxCount = Math.max(...chartData.map((d) => d.totalCount), 1);

  return (
    <div className="w-full h-[400px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
          <XAxis
            dataKey="hour"
            className="text-xs"
            angle={-45}
            textAnchor="end"
            height={80}
            interval={1}
          />
          <YAxis
            yAxisId="left"
            label={{ value: "Count", angle: -90, position: "insideLeft" }}
            className="text-xs"
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            label={{ value: "Avg Rating", angle: 90, position: "insideRight" }}
            domain={[0, 5]}
            className="text-xs"
          />
          <Tooltip
            content={({ active, payload }) => {
              if (active && payload && payload.length > 0) {
                const data = payload[0].payload;
                return (
                  <div className="bg-background border border-border rounded-lg p-3 shadow-lg">
                    <p className="font-semibold mb-2">Hour: {data.hour}</p>
                    <div className="space-y-1 text-sm">
                      <p>Total: {data.totalCount}</p>
                      <p>Avg Rating: {data.avgRating.toFixed(2)}★</p>
                      <div className="pt-2 border-t border-border">
                        <p className="text-xs text-muted-foreground mb-1">Distribution:</p>
                        <div className="space-y-0.5">
                          <p className="text-green-600">5★: {data.count5}</p>
                          <p className="text-lime-600">4★: {data.count4}</p>
                          <p className="text-yellow-600">3★: {data.count3}</p>
                          <p className="text-orange-600">2★: {data.count2}</p>
                          <p className="text-red-600">1★: {data.count1}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }
              return null;
            }}
          />
          <Legend />
          <Bar
            yAxisId="left"
            dataKey="count5"
            stackId="ratings"
            fill="#22c55e"
            name="5★"
            radius={[0, 0, 0, 0]}
          />
          <Bar
            yAxisId="left"
            dataKey="count4"
            stackId="ratings"
            fill="#84cc16"
            name="4★"
            radius={[0, 0, 0, 0]}
          />
          <Bar
            yAxisId="left"
            dataKey="count3"
            stackId="ratings"
            fill="#eab308"
            name="3★"
            radius={[0, 0, 0, 0]}
          />
          <Bar
            yAxisId="left"
            dataKey="count2"
            stackId="ratings"
            fill="#f97316"
            name="2★"
            radius={[0, 0, 0, 0]}
          />
          <Bar
            yAxisId="left"
            dataKey="count1"
            stackId="ratings"
            fill="#ef4444"
            name="1★"
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
