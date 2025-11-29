# Analytics Dashboard Guide

User-facing reference for the admin analytics dashboard (`src/app/(admin)/admin/analytics/page.tsx`). It explains what each card shows, how figures are calculated, and where the data comes from.

## Data Sources and Refresh
- Metrics are aggregated from the ratings table into `feedback_daily_device_stats` and `feedback_hourly_device_stats` (see `src/lib/jobs/refreshDailyFeedbackStats.ts` and `src/lib/jobs/refreshHourlyFeedbackStats.ts`).
- The **Refresh Stats** button triggers `/api/cron/refresh-daily-stats` and `/api/cron/refresh-hourly-stats` for the currently selected date range, then reloads the dashboard. Use it if new ratings were ingested and you need fresh aggregates.
- Location filters map to `primary_location_id` (primary location/hospital) and `secondary_location_id` (sub-location/floor).

## Filters
- **Primary Location**: limits all data to one parent location. Needed to see sub-location tables and the hourly heatmap.
- **Sub Location**: narrows data to one floor/department. Enables the device-level table.
- **Date range** presets (today, last 7, last 30) or custom range drive every chart and KPI.

## Top KPI Cards (overall)
All formulas use the filtered aggregates returned by `/api/analytics`.
- **Average Rating**: weighted average `SUM(avg_rating * total_count) / SUM(total_count)` (1–5 scale).
- **Total Feedback**: `SUM(total_count)` ratings in range.
- **Negative Feedback %**: `(SUM(low_count) / SUM(total_count)) * 100`, where `low_count` = ratings with score 1 or 2.
- **Contactable Complaints**: `SUM(contact_low_count)` where score <= 2 and contact info is present.
- **Worst Sub Location**: lowest average rating among secondary locations for today; if no data today, uses the selected date range. Shown only when data exists.

## Hourly KPIs (Hourly tab)
Derived from hourly aggregates in the selected range.
- **Peak Feedback Hour**: hour with the maximum `total_count`.
- **Worst Rating Hour**: hour with the lowest `avg_rating` (hours with zero ratings are ignored).
- **Rating Stability Index**: standard deviation of hourly `avg_rating` values (unweighted).
- **Feedback per Hour Avg**: `SUM(total_count) / number_of_hour_rows` (averages across returned hourly buckets).
- **Median Response Rating**: median built from the hourly count distribution (expands count_1..count_5 into a list and takes the median).

## Hourly Visuals and Alerts
- **Hourly Rating Trendline**: plots `avg_rating` by hour of day.
- **Hourly Count Chart**: plots `total_count` by hour; tooltip also shows the hour’s `avg_rating` with color thresholds (<3 red, 3–3.9 yellow, 4+ green).
- **Hourly Rating Heatmap**: average rating and volume by hour and sub-location (requires a primary location). Colors follow the same rating thresholds. Negative % per cell = `low_count / total_count * 100`.
- **Threshold Alerts**: lists hours where `avg_rating < 3.0` and `total_count >= 5`, showing negative % and contactable complaints for that hour.
- **Correlation Indicators**: combined chart of feedback count vs. average rating per hour.

## Daily Tab
- **Daily Rating Trend**: `avg_rating` per day with a 7-day moving average (mean of the current day plus previous six days).
- **Daily Rating Distribution**: total counts and share per score using overall counts (count_1..count_5 and total_count).
- **Location Wise Performance**: per sub-location rollup (requires a primary location). Columns use `avg_rating`, `total_count`, `negative_percent = low_count / total_count * 100`, and `contact_low_count` for alert badges.
- **Daily Sentiment Score**: composite 0–100 score = `(avg_rating / 5 * 60) + (40 - (negative_percent / 100 * 40))`, capped to [0, 100]. Heavier weight on average rating, penalty for negative %.
- **Daily Repeat Pattern**: day-of-week heatmap from daily stats; each cell shows `avg_rating` and `negative_percent`.
- **Insights & Achievements** (logic in `getInsights()`):
  - Day-over-day rating change > +0.1 or < -0.1 stars.
  - Negative % improved vs. previous day.
  - Best-performing sub-location with `avg_rating >= 4.5`.
  - Zero negative ratings overall.
  - High volume (`total_count > 100`).
  - Underperformers (`avg_rating < 3.0` with `total_count >= 5`).

## Device-Level View and Alerts
- **Device-Level View**: appears when a sub-location is selected. For each device: `avg_rating`, `total_count`, `negative_percent = low_count / total_count * 100`.
- **Alerts / Action List**: pulls directly from raw ratings where `score <= 2` **and** contact info is present. Filters follow the selected date range and locations. Displays location/device labels, timestamp, contact, and comment if provided.

## Interpretation Tips
- Negative % focuses on 1–2 star responses; a drop usually signals service recovery.
- High Stability Index means ratings swing across hours; pair it with Threshold Alerts to find the problematic windows.
- If numbers look stale after importing data, hit **Refresh Stats** with the desired date window to rebuild aggregates before reviewing charts.
