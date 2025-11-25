"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";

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
    <div className="min-h-screen flex flex-col items-center justify-center p-8 bg-background relative">
      <Button
        onClick={handleExitKiosk}
        variant="outline"
        size="sm"
        className="absolute top-4 right-4 z-10"
        aria-label="Exit kiosk mode"
      >
        <LogOut className="h-4 w-4 mr-2" />
        Exit
      </Button>
      <div className="max-w-4xl w-full">
        {!showFeedback ? (
          <div className="text-center space-y-8">
            <div className="space-y-4">
              <h1 className="text-5xl font-bold text-foreground">
                How was your experience?
              </h1>
              <p className="text-2xl text-muted-foreground">
                Please rate your visit
              </p>
            </div>
            <div className="grid grid-cols-5 gap-4 md:gap-6">
              {[1, 2, 3, 4, 5].map((num) => (
                <Button
                  key={num}
                  onClick={() => handleScoreClick(num)}
                  disabled={submitting}
                  variant="outline"
                  className="aspect-square bg-card hover:bg-accent transition-all transform hover:scale-105 active:scale-95 flex flex-col items-center justify-center text-6xl font-bold min-h-[180px] md:min-h-[200px] border-2 hover:border-primary focus:ring-4 focus:ring-ring"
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
                  <span className="text-3xl md:text-4xl mt-2">{num}</span>
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <Card className="max-w-2xl mx-auto shadow-lg">
            <CardHeader>
              <CardTitle className="text-3xl text-center">
                Tell us more
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="customerName" className="text-base">
                    Name (optional)
                  </Label>
                  <Input
                    id="customerName"
                    type="text"
                    value={feedback.customerName}
                    onChange={(e) =>
                      setFeedback({ ...feedback, customerName: e.target.value })
                    }
                    placeholder="Your name"
                    className="text-lg"
                    maxLength={120}
                    disabled={submitting}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="contact" className="text-base">
                    Contact (optional)
                  </Label>
                  <Input
                    id="contact"
                    type="text"
                    value={feedback.contact}
                    onChange={(e) =>
                      setFeedback({ ...feedback, contact: e.target.value })
                    }
                    placeholder="Email or phone number"
                    className="text-lg"
                    maxLength={160}
                    disabled={submitting}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="comment" className="text-base">
                    Comments (optional)
                  </Label>
                  <Textarea
                    id="comment"
                    value={feedback.comment}
                    onChange={(e) =>
                      setFeedback({ ...feedback, comment: e.target.value })
                    }
                    placeholder="Share your feedback..."
                    rows={4}
                    className="text-base resize-none"
                    maxLength={1000}
                    disabled={submitting}
                  />
                  <p className="text-xs text-muted-foreground text-right">
                    {feedback.comment.length}/1000
                  </p>
                </div>
                <div className="flex gap-4 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowFeedback(false);
                      setFeedback({
                        customerName: "",
                        contact: "",
                        comment: "",
                      });
                    }}
                    disabled={submitting}
                    className="flex-1"
                    size="lg"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleSubmitFeedback}
                    disabled={submitting}
                    className="flex-1"
                    size="lg"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      "Submit"
                    )}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
        {queuedRatings.length > 0 && (
          <div className="mt-8 text-center">
            <Badge variant="secondary" className="text-sm">
              {queuedRatings.length} rating
              {queuedRatings.length !== 1 ? "s" : ""} queued for submission
            </Badge>
          </div>
        )}
      </div>
    </div>
  );
}
