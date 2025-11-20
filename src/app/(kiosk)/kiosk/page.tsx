"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

const STORAGE_KEY = "deviceToken";

export default function KioskPage() {
  const router = useRouter();
  const [deviceToken, setDeviceToken] = useState<string | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedback, setFeedback] = useState({
    customerName: "",
    contact: "",
    comment: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [queuedRatings, setQueuedRatings] = useState<any[]>([]);

  useEffect(() => {
    const token = localStorage.getItem(STORAGE_KEY);
    if (!token) {
      router.push("/kiosk/setup");
      return;
    }
    setDeviceToken(token);

    // Load queued ratings from localStorage
    const queued = localStorage.getItem("queuedRatings");
    if (queued) {
      setQueuedRatings(JSON.parse(queued));
    }

    // Start heartbeat interval
    const heartbeatInterval = setInterval(() => {
      fetch("/api/devices/heartbeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceToken: token }),
      })
        .then((res) => {
          if (res.status === 401) {
            // Token is invalid, exit kiosk mode
            localStorage.removeItem(STORAGE_KEY);
            localStorage.removeItem("queuedRatings");
            router.push("/kiosk/setup");
          }
        })
        .catch(console.error);
    }, 30000); // Every 30 seconds

    return () => clearInterval(heartbeatInterval);
  }, [router]);

  useEffect(() => {
    // Try to submit queued ratings when online
    if (queuedRatings.length > 0 && deviceToken && navigator.onLine) {
      queuedRatings.forEach(async (rating) => {
        try {
          const response = await fetch("/api/ratings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...rating, deviceToken }),
          });
          if (response.ok) {
            setQueuedRatings((prev) => prev.filter((r) => r !== rating));
          } else if (response.status === 401) {
            // Token is invalid, exit kiosk mode
            localStorage.removeItem(STORAGE_KEY);
            localStorage.removeItem("queuedRatings");
            router.push("/kiosk/setup");
          }
        } catch (error) {
          console.error("Failed to submit queued rating:", error);
        }
      });
      localStorage.setItem("queuedRatings", JSON.stringify(queuedRatings));
    }
  }, [queuedRatings, deviceToken, router]);

  const handleScoreClick = (selectedScore: number) => {
    setScore(selectedScore);
    if (selectedScore < 5) {
      setShowFeedback(true);
    } else {
      submitRating(selectedScore);
    }
  };

  const submitRating = async (ratingScore: number) => {
    if (!deviceToken) return;

    setSubmitting(true);
    const payload = {
      deviceToken,
      score: ratingScore,
      comment: feedback.comment || undefined,
      customerName: feedback.customerName || undefined,
      contact: feedback.contact || undefined,
    };

    try {
      const response = await fetch("/api/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        // Success - reset form
        setScore(null);
        setShowFeedback(false);
        setFeedback({ customerName: "", contact: "", comment: "" });
      } else if (response.status === 401) {
        // Token is invalid, exit kiosk mode
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem("queuedRatings");
        router.push("/kiosk/setup");
      } else {
        // Queue for retry if offline or error
        if (!navigator.onLine || !response.ok) {
          const queued = [...queuedRatings, payload];
          setQueuedRatings(queued);
          localStorage.setItem("queuedRatings", JSON.stringify(queued));
        }
      }
    } catch (error) {
      // Only queue if it's a network error, not an auth error
      if (error instanceof Error && error.message.includes("401")) {
        // Token is invalid, exit kiosk mode
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem("queuedRatings");
        router.push("/kiosk/setup");
      } else {
        // Queue for retry
        const queued = [...queuedRatings, payload];
        setQueuedRatings(queued);
        localStorage.setItem("queuedRatings", JSON.stringify(queued));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitFeedback = () => {
    if (score !== null) {
      submitRating(score);
    }
  };

  const handleExitKiosk = () => {
    if (
      confirm(
        "Are you sure you want to exit kiosk mode? This will clear the device pairing."
      )
    ) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem("queuedRatings");
      router.push("/kiosk/setup");
    }
  };

  if (!deviceToken) {
    return null;
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-8 bg-gradient-to-br from-blue-50 to-indigo-100 relative">
      <button
        onClick={handleExitKiosk}
        className="absolute top-4 right-4 p-3 bg-white/80 hover:bg-white rounded-lg shadow-md transition-all hover:shadow-lg flex items-center gap-2 text-gray-700 hover:text-gray-900 z-10"
        aria-label="Exit kiosk mode"
      >
        <LogOut className="h-5 w-5" />
        <span className="text-sm font-medium">Exit</span>
      </button>
      <div className="max-w-4xl w-full">
        {!showFeedback ? (
          <>
            <h1 className="text-5xl font-bold text-center mb-4 text-gray-800">
              How was your experience?
            </h1>
            <p className="text-2xl text-center mb-12 text-gray-600">
              Please rate your visit
            </p>
            <div className="grid grid-cols-5 gap-6">
              {[1, 2, 3, 4, 5].map((num) => (
                <button
                  key={num}
                  onClick={() => handleScoreClick(num)}
                  disabled={submitting}
                  className="aspect-square bg-white rounded-2xl shadow-lg hover:shadow-xl transition-all transform hover:scale-105 active:scale-95 flex flex-col items-center justify-center text-6xl font-bold text-gray-700 hover:bg-blue-50 focus:outline-none focus:ring-4 focus:ring-blue-300 min-h-[200px]"
                  aria-label={`Rate ${num} out of 5`}
                >
                  {num === 5
                    ? "😊"
                    : num === 4
                    ? "🙂"
                    : num === 3
                    ? "😐"
                    : num === 2
                    ? "😕"
                    : "😢"}
                  <span className="text-4xl mt-2">{num}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="bg-white rounded-2xl shadow-xl p-8 max-w-2xl mx-auto">
            <h2 className="text-3xl font-bold mb-6 text-gray-800">
              Tell us more
            </h2>
            <div className="space-y-6">
              <div>
                <label className="block text-lg font-medium mb-2 text-gray-700">
                  Name (optional)
                </label>
                <input
                  type="text"
                  value={feedback.customerName}
                  onChange={(e) =>
                    setFeedback({ ...feedback, customerName: e.target.value })
                  }
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg text-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  maxLength={120}
                />
              </div>
              <div>
                <label className="block text-lg font-medium mb-2 text-gray-700">
                  Contact (optional)
                </label>
                <input
                  type="text"
                  value={feedback.contact}
                  onChange={(e) =>
                    setFeedback({ ...feedback, contact: e.target.value })
                  }
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg text-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  maxLength={160}
                />
              </div>
              <div>
                <label className="block text-lg font-medium mb-2 text-gray-700">
                  Comments (optional)
                </label>
                <textarea
                  value={feedback.comment}
                  onChange={(e) =>
                    setFeedback({ ...feedback, comment: e.target.value })
                  }
                  rows={4}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg text-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  maxLength={1000}
                />
              </div>
              <div className="flex gap-4">
                <button
                  onClick={() => {
                    setShowFeedback(false);
                    setFeedback({ customerName: "", contact: "", comment: "" });
                  }}
                  className="flex-1 px-6 py-4 bg-gray-200 text-gray-800 rounded-lg font-semibold text-lg hover:bg-gray-300 transition"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSubmitFeedback}
                  disabled={submitting}
                  className="flex-1 px-6 py-4 bg-blue-600 text-white rounded-lg font-semibold text-lg hover:bg-blue-700 transition disabled:opacity-50"
                >
                  {submitting ? "Submitting..." : "Submit"}
                </button>
              </div>
            </div>
          </div>
        )}
        {queuedRatings.length > 0 && (
          <div className="mt-8 text-center text-sm text-gray-600">
            {queuedRatings.length} rating(s) queued for submission
          </div>
        )}
      </div>
    </div>
  );
}
