"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { LogOut, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { LottieAnimation } from "@/components/ui/lottie-animation";
import { motion, AnimatePresence } from "framer-motion";

const STORAGE_KEY = "deviceToken";

export default function KioskPage() {
  const router = useRouter();
  const [deviceToken, setDeviceToken] = useState<string | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showPostRating, setShowPostRating] = useState(false);
  const [deviceProfile, setDeviceProfile] = useState<{
    preRatingMessage: string | null;
    postRatingMessage: string | null;
    vendorLogoUrl: string | null;
  } | null>(null);
  const [feedback, setFeedback] = useState({
    customerName: "",
    contact: "",
    comment: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [queuedRatings, setQueuedRatings] = useState<any[]>([]);
  const [clickedRating, setClickedRating] = useState<number | null>(null);
  const [showThankYou, setShowThankYou] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem(STORAGE_KEY);
    if (!token) {
      router.push("/kiosk/setup");
      return;
    }
    setDeviceToken(token);

    // Fetch device profile
    fetch(`/api/devices/profile?deviceToken=${token}`)
      .then((res) => {
        if (res.ok) {
          return res.json();
        }
        return null;
      })
      .then((data) => {
        if (data) {
          setDeviceProfile(data);
        }
      })
      .catch(console.error);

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
            console.log(
              "[Kiosk] Token invalid (401) in heartbeat, exiting kiosk mode..."
            );
            localStorage.removeItem(STORAGE_KEY);
            localStorage.removeItem("queuedRatings");

            // Reset all state
            setDeviceToken(null);
            setScore(null);
            setShowFeedback(false);
            setShowPostRating(false);
            setDeviceProfile(null);
            setFeedback({ customerName: "", contact: "", comment: "" });
            setQueuedRatings([]);

            // Force full page reload to ensure clean state
            window.location.href = "/kiosk/setup";
          }
        })
        .catch(console.error);
    }, 600000); // Every 600 seconds (10 minutes)

    // Start ping polling - check if admin is pinging this device
    const pingInterval = setInterval(() => {
      console.log("[Kiosk] Checking for ping requests...");
      fetch(`/api/devices/ping?deviceToken=${token}`)
        .then((res) => {
          if (!res.ok) {
            console.error("[Kiosk] Ping check failed:", res.status);
            return null;
          }
          return res.json();
        })
        .then((data) => {
          if (data && data.pinged) {
            console.log(
              "[Kiosk] PINGED! Responding immediately with heartbeat..."
            );
            // Admin is pinging, respond immediately with heartbeat
            fetch("/api/devices/heartbeat", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ deviceToken: token }),
            })
              .then((res) => {
                if (res.ok) {
                  console.log(
                    "[Kiosk] Heartbeat sent successfully in response to ping"
                  );
                } else if (res.status === 401) {
                  console.error("[Kiosk] Token invalid, exiting kiosk mode");
                  // Token is invalid, exit kiosk mode
                  localStorage.removeItem(STORAGE_KEY);
                  localStorage.removeItem("queuedRatings");

                  // Reset all state
                  setDeviceToken(null);
                  setScore(null);
                  setShowFeedback(false);
                  setShowPostRating(false);
                  setDeviceProfile(null);
                  setFeedback({ customerName: "", contact: "", comment: "" });
                  setQueuedRatings([]);

                  // Force full page reload to ensure clean state
                  window.location.href = "/kiosk/setup";
                } else {
                  console.error("[Kiosk] Heartbeat failed:", res.status);
                }
              })
              .catch((error) => {
                console.error("[Kiosk] Heartbeat error:", error);
              });
          } else {
            console.log("[Kiosk] No ping request");
          }
        })
        .catch((error) => {
          console.error("[Kiosk] Ping check error:", error);
        });
    }, 10000); // Check every 10 seconds for ping requests

    // Start exit check polling - check if admin requested device to exit
    const exitCheckInterval = setInterval(() => {
      console.log("[Kiosk] Checking for exit requests...");
      fetch(`/api/devices/exit-check?deviceToken=${token}`)
        .then((res) => {
          if (res.status === 401) {
            // Token is invalid, exit kiosk mode
            console.error(
              "[Kiosk] Token invalid (401) in exit check, exiting kiosk mode"
            );
            localStorage.removeItem(STORAGE_KEY);
            localStorage.removeItem("queuedRatings");

            // Reset all state
            setDeviceToken(null);
            setScore(null);
            setShowFeedback(false);
            setShowPostRating(false);
            setDeviceProfile(null);
            setFeedback({ customerName: "", contact: "", comment: "" });
            setQueuedRatings([]);

            // Force full page reload to ensure clean state
            window.location.href = "/kiosk/setup";
            return null;
          }
          if (!res.ok) {
            console.error("[Kiosk] Exit check failed:", res.status);
            return null;
          }
          return res.json();
        })
        .then((data) => {
          if (data && data.shouldExit) {
            console.log(
              "[Kiosk] EXIT REQUESTED! Clearing token and exiting kiosk mode..."
            );
            // Admin requested exit, clear token and exit immediately
            localStorage.removeItem(STORAGE_KEY);
            localStorage.removeItem("queuedRatings");

            // Reset all state
            setDeviceToken(null);
            setScore(null);
            setShowFeedback(false);
            setShowPostRating(false);
            setDeviceProfile(null);
            setFeedback({ customerName: "", contact: "", comment: "" });
            setQueuedRatings([]);

            // Force full page reload to ensure clean state
            window.location.href = "/kiosk/setup";
          } else {
            console.log("[Kiosk] No exit request");
          }
        })
        .catch((error) => {
          console.error("[Kiosk] Exit check error:", error);
        });
    }, 5000); // Check every 5 seconds for exit requests (more frequent for immediate response)

    return () => {
      clearInterval(heartbeatInterval);
      clearInterval(pingInterval);
      clearInterval(exitCheckInterval);
    };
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
    if (submitting || clickedRating !== null) return; // Prevent multiple clicks

    setClickedRating(selectedScore);
    setShowThankYou(true);
    setScore(selectedScore);

    // After 4 seconds, reset and proceed with normal flow
    setTimeout(() => {
      setShowThankYou(false);
      setClickedRating(null);

      if (selectedScore < 5) {
        setShowFeedback(true);
      } else {
        submitRating(selectedScore);
      }
    }, 4000);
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
        // Success - show post-rating message if available, then reset
        if (deviceProfile?.postRatingMessage) {
          setShowPostRating(true);
          setTimeout(() => {
            setShowPostRating(false);
            setScore(null);
            setShowFeedback(false);
            setFeedback({ customerName: "", contact: "", comment: "" });
          }, 3000); // Show for 3 seconds
        } else {
          setScore(null);
          setShowFeedback(false);
          setFeedback({ customerName: "", contact: "", comment: "" });
        }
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
        <AnimatePresence mode="wait">
          {showThankYou && clickedRating !== null ? (
            <motion.div
              key="thank-you"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ duration: 0.5, ease: "easeInOut" }}
              className="text-center space-y-8 flex flex-col items-center justify-center min-h-[60vh]"
            >
              {/* Vendor Logo */}
              {deviceProfile?.vendorLogoUrl && (
                <motion.div
                  initial={{ opacity: 0, y: -20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2, duration: 0.5 }}
                  className="flex justify-center"
                >
                  <div className="relative w-20 h-20 md:w-24 md:h-24 rounded-lg overflow-hidden bg-muted border-2 border-border flex items-center justify-center">
                    <Image
                      src={deviceProfile.vendorLogoUrl}
                      alt="Vendor logo"
                      fill
                      className="object-contain p-2"
                      priority
                    />
                  </div>
                </motion.div>
              )}

              {/* Selected Lottie Animation */}
              <motion.div
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.3, duration: 0.6, ease: "easeOut" }}
                className="w-64 h-64 md:w-80 md:h-80 flex items-center justify-center"
              >
                <LottieAnimation
                  src="/lottie/love.lottie"
                  className="w-full h-full"
                  loop={true}
                  autoplay={true}
                />
              </motion.div>

              {/* Thank You Message */}
              <motion.h2
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5, duration: 0.5 }}
                className="text-4xl md:text-5xl font-bold text-foreground"
              >
                Thank you for rating!
              </motion.h2>
            </motion.div>
          ) : showPostRating ? (
            <motion.div
              key="post-rating"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="text-center space-y-8"
            >
              <Card className="max-w-2xl mx-auto shadow-lg">
                <CardContent className="pt-6">
                  <p className="text-3xl text-foreground">
                    {deviceProfile?.postRatingMessage ||
                      "Thank you for your feedback!"}
                  </p>
                </CardContent>
              </Card>
            </motion.div>
          ) : !showFeedback ? (
            <motion.div
              key="rating-screen"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="text-center space-y-8"
            >
              {/* Vendor Logo */}
              {deviceProfile?.vendorLogoUrl && (
                <div className="flex justify-center mb-8">
                  <div className="relative w-20 h-20 md:w-24 md:h-24 rounded-lg overflow-hidden bg-muted border-2 border-border flex items-center justify-center">
                    <Image
                      src={deviceProfile.vendorLogoUrl}
                      alt="Vendor logo"
                      fill
                      className="object-contain p-2"
                      priority
                    />
                  </div>
                </div>
              )}
              {deviceProfile?.preRatingMessage && (
                <Card className="max-w-2xl mx-auto mb-8">
                  <CardContent className="pt-6">
                    <p className="text-xl text-foreground">
                      {deviceProfile.preRatingMessage}
                    </p>
                  </CardContent>
                </Card>
              )}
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
                  <motion.div
                    key={num}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: num * 0.1, duration: 0.3 }}
                    onClick={() => handleScoreClick(num)}
                    className="aspect-square flex items-center justify-center transition-all transform hover:scale-105 active:scale-95 cursor-pointer min-h-[180px] md:min-h-[200px]"
                    aria-label={`Rate ${num} out of 5`}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleScoreClick(num);
                      }
                    }}
                  >
                    <div className="w-48 h-48 md:w-56 md:h-56 flex items-center justify-center">
                      <LottieAnimation
                        src="/lottie/love.lottie"
                        className="w-full h-full"
                        loop={true}
                        autoplay={true}
                      />
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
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
                        setFeedback({
                          ...feedback,
                          customerName: e.target.value,
                        })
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
        </AnimatePresence>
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
