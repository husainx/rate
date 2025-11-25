# Batching Heartbeat Requests

## Current Implementation

The heartbeat endpoint now supports both **single** and **batch** requests:

### Single Request (Current - Backward Compatible)
```javascript
// Each device sends its own heartbeat
fetch("/api/devices/heartbeat", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ deviceToken: "uuid-here" }),
});
```

### Batch Request (New)
```javascript
// Send multiple device heartbeats in one request
fetch("/api/devices/heartbeat", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    deviceTokens: ["uuid-1", "uuid-2", "uuid-3"]
  }),
});
```

## Batching Strategies

### Strategy 1: Client-Side Batching (Recommended for Multiple Devices)
If you have a central service or admin panel that needs to check multiple devices:

```javascript
// Example: Batch check from admin panel
const deviceTokens = devices.map(d => d.token);
const response = await fetch("/api/devices/heartbeat", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ deviceTokens }),
});
```

**Benefits:**
- Reduces API calls from N to 1
- Single database transaction
- Lower Vercel function invocations

### Strategy 2: Increase Heartbeat Interval
Instead of every 30 seconds, increase to 60-120 seconds:

```javascript
// In kiosk/page.tsx
setInterval(() => {
  // Send heartbeat
}, 60000); // 60 seconds instead of 30
```

**Benefits:**
- 50% reduction in requests (60s interval)
- Still responsive enough for most use cases
- Simple change, no architecture changes needed

### Strategy 3: Queue-Based Batching (Advanced)
Use a message queue to collect heartbeats and process in batches:

1. Devices send heartbeats to a queue (e.g., Redis, Vercel Queue)
2. Background worker processes queue every 30-60 seconds
3. Batch updates database in one transaction

**Benefits:**
- Maximum efficiency
- Can handle thousands of devices
- More complex to implement

## Cost Comparison

### Current (30s interval, 10 devices):
- 20 requests/minute
- 28,800 requests/day
- 864,000 requests/month
- **Cost: Free (within Hobby plan limit)**

### With 60s interval (10 devices):
- 10 requests/minute
- 14,400 requests/day
- 432,000 requests/month
- **Cost: Free (50% reduction)**

### With 300s interval (5 minutes, 10 devices):
- 2 requests/minute
- 2,880 requests/day
- 86,400 requests/month
- **Cost: Free (90% reduction)**
- **Devices show offline after 5 minutes of inactivity**

### With 600s interval (10 minutes, 10 devices):
- 1 request/minute
- 1,440 requests/day
- 43,200 requests/month
- **Cost: Free (95% reduction)**
- **Devices show offline after 10 minutes of inactivity**

### With Batching (10 devices, batched every 30s):
- 2 requests/minute (1 batch per 30s)
- 2,880 requests/day
- 86,400 requests/month
- **Cost: Free (90% reduction)**

## Scaling Examples

### 50 devices with 300s interval:
- 10 requests/minute
- 14,400 requests/day
- 432,000 requests/month
- **Cost: Free**

### 50 devices with 600s interval:
- 5 requests/minute
- 7,200 requests/day
- 216,000 requests/month
- **Cost: Free**

### 100 devices with 300s interval:
- 20 requests/minute
- 28,800 requests/day
- 864,000 requests/month
- **Cost: Free (at Hobby plan limit)**

### 100 devices with 600s interval:
- 10 requests/minute
- 14,400 requests/day
- 432,000 requests/month
- **Cost: Free (well within limits)**

## Recommendation

For most use cases, **Strategy 2** (increasing interval to 60 seconds) is the simplest and most effective:
- Easy to implement
- Significant cost reduction
- Still provides good real-time status
- No architecture changes needed

For high-scale deployments (100+ devices), consider **Strategy 3** (queue-based batching).
