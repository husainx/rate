"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { LottieAnimation } from "@/components/ui/lottie-animation";
import { motion, AnimatePresence } from "framer-motion";
import { useTheme } from "@/components/providers/theme-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DEFAULT_RATING_QUESTIONS } from "@/lib/constants/rating-questions";
import { RatingAnswer, RatingQuestion } from "@/types/ratings";

const STORAGE_KEY = "deviceToken";
type QueuedRating = {
  id?: string; // Unique ID for tracking
  score: number;
  comment?: string;
  customerName?: string;
  contact?: string;
  answers?: RatingAnswer[];
};

export default function KioskPage() {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const [deviceToken, setDeviceToken] = useState<string | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [questions, setQuestions] = useState<RatingQuestion[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [deviceProfileId, setDeviceProfileId] = useState<number | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showPostRating, setShowPostRating] = useState(false);
  const [ratingSubmitted, setRatingSubmitted] = useState(false);
  const [deviceProfile, setDeviceProfile] = useState<{
    vendorLogoUrl: string | null;
    emojiPack: Record<
      number,
      { fileUrl: string; fileType: "lottie" | "png" | "gif" } | null
    > | null;
    vendorId?: number;
    deviceProfileId?: number | null;
    questions?: RatingQuestion[] | null;
  } | null>(null);
  const [feedback, setFeedback] = useState({
    customerName: "",
    contact: "",
    comment: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [queuedRatings, setQueuedRatings] = useState<QueuedRating[]>([]);
  const [clickedRating, setClickedRating] = useState<number | null>(null);
  const [showThankYou, setShowThankYou] = useState(false);
  const [logoClickTimes, setLogoClickTimes] = useState<number[]>([]);
  const [showPinDialog, setShowPinDialog] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [vendorId, setVendorId] = useState<number | null>(null);
  const [showTellUsMoreOption, setShowTellUsMoreOption] = useState(false);
  const [lastFormInteraction, setLastFormInteraction] = useState<number | null>(
    null
  );
  const normalizeQuestions = (
    incoming?: RatingQuestion[] | null
  ): RatingQuestion[] => {
    const trimmed =
      incoming
        ?.map((question, index) => ({
          ...question,
          questionText:
            question.questionText ||
            question.prompt ||
            "How was your experience today?",
          questionType: question.questionType || "rating",
          required: question.required ?? true,
          options: question.options ?? null,
          order: question.order ?? index,
        }))
        .filter(
          (question) =>
            !!question.questionText && question.questionText.trim().length > 0
        ) || [];

    const base = trimmed.length > 0 ? trimmed : DEFAULT_RATING_QUESTIONS;

    return base
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((question, index) => ({
        id:
          question.id ||
          (typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `question-${index}`),
        questionText:
          question.questionText ||
          question.prompt ||
          "How was your experience today?",
        prompt:
          question.prompt ||
          question.questionText ||
          "How was your experience today?",
        questionType: question.questionType || "rating",
        required: question.required ?? true,
        options: question.options ?? null,
        description:
          question.description === undefined ? null : question.description,
        order: index,
      }));
  };

  const buildAnswerPayload = (): RatingAnswer[] => {
    const payload: RatingAnswer[] = [];

    questions.forEach((question) => {
      const answer = answers[String(question.id)];
      if (
        answer !== undefined &&
        answer !== null &&
        answer !== "" &&
        typeof question.id === "number"
      ) {
        payload.push({
          questionId: question.id,
          answerValue: String(answer),
        });
      }
    });

    return payload;
  };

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
      .then(async (data) => {
        if (data) {
          setDeviceProfile(data);
          setDeviceProfileId(data.deviceProfileId || null);

          // Fetch questions from new API if device profile ID exists
          if (data.deviceProfileId) {
            try {
              const questionsRes = await fetch(`/api/rating-questions?deviceProfileId=${data.deviceProfileId}`);
              if (questionsRes.ok) {
                const questionsData = await questionsRes.json();
                if (questionsData && questionsData.length > 0) {
                  setQuestions(normalizeQuestions(questionsData));
                } else {
                  // Fallback to old questions or default
                  const normalizedQuestions = normalizeQuestions(
                    data.questions as RatingQuestion[] | null
                  );
                  setQuestions(normalizedQuestions);
                }
              } else {
                // Fallback to old questions
                const normalizedQuestions = normalizeQuestions(
                  data.questions as RatingQuestion[] | null
                );
                setQuestions(normalizedQuestions);
              }
            } catch (err) {
              console.error("[Kiosk] Failed to fetch questions:", err);
              // Fallback to old questions
              const normalizedQuestions = normalizeQuestions(
                data.questions as RatingQuestion[] | null
              );
              setQuestions(normalizedQuestions);
            }
          } else {
            // No device profile ID, use old questions
            const normalizedQuestions = normalizeQuestions(
              data.questions as RatingQuestion[] | null
            );
            setQuestions(normalizedQuestions);
          }

          setCurrentQuestionIndex(0);
          setAnswers({});
          setScore(null);
          if (data.vendorId) {
            console.log("[Kiosk] Vendor ID from profile:", data.vendorId);
            setVendorId(data.vendorId);
          } else {
            console.warn("[Kiosk] No vendorId in device profile response");
          }
        }
      })
      .catch(console.error);

    // Load queued ratings from localStorage
    const queued = localStorage.getItem("queuedRatings");
    if (queued) {
      try {
        const parsed = JSON.parse(queued) as QueuedRating[];
        // Ensure all queued ratings have IDs for tracking
        const withIds = parsed.map((r) => ({
          ...r,
          id: r.id || `${Date.now()}-${Math.random()}`,
        }));
        setQueuedRatings(withIds);
        // Update localStorage with IDs if they were missing
        if (parsed.some((r) => !r.id)) {
          localStorage.setItem("queuedRatings", JSON.stringify(withIds));
        }
      } catch (error) {
        console.error("[Kiosk] Failed to parse queued ratings:", error);
        setQueuedRatings([]);
        localStorage.removeItem("queuedRatings");
      }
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
            setAnswers({});
            setCurrentQuestionIndex(0);
            setQuestions(DEFAULT_RATING_QUESTIONS);
            setShowFeedback(false);
            setShowPostRating(false);
            setShowThankYou(false);
            setShowTellUsMoreOption(false);
            setClickedRating(null);
            setRatingSubmitted(false);
            setDeviceProfile(null);
            setFeedback({ customerName: "", contact: "", comment: "" });
            setQueuedRatings([]);
            setLastFormInteraction(null);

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
                  setAnswers({});
                  setCurrentQuestionIndex(0);
                  setQuestions(DEFAULT_RATING_QUESTIONS);
                  setShowFeedback(false);
                  setShowPostRating(false);
                  setShowThankYou(false);
                  setShowTellUsMoreOption(false);
                  setClickedRating(null);
                  setRatingSubmitted(false);
                  setDeviceProfile(null);
                  setFeedback({ customerName: "", contact: "", comment: "" });
                  setQueuedRatings([]);
                  setLastFormInteraction(null);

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
            setAnswers({});
            setCurrentQuestionIndex(0);
            setQuestions(DEFAULT_RATING_QUESTIONS);
            setShowFeedback(false);
            setShowPostRating(false);
            setShowThankYou(false);
            setShowTellUsMoreOption(false);
            setClickedRating(null);
            setRatingSubmitted(false);
            setDeviceProfile(null);
            setFeedback({ customerName: "", contact: "", comment: "" });
            setQueuedRatings([]);
            setLastFormInteraction(null);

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
            setAnswers({});
            setCurrentQuestionIndex(0);
            setQuestions(DEFAULT_RATING_QUESTIONS);
            setShowFeedback(false);
            setShowPostRating(false);
            setShowThankYou(false);
            setShowTellUsMoreOption(false);
            setClickedRating(null);
            setRatingSubmitted(false);
            setDeviceProfile(null);
            setFeedback({ customerName: "", contact: "", comment: "" });
            setQueuedRatings([]);
            setLastFormInteraction(null);

            // Force full page reload to ensure clean state
            window.location.href = "/kiosk/setup";
          } else {
            console.log("[Kiosk] No exit request");
          }
        })
        .catch((error) => {
          console.error("[Kiosk] Exit check error:", error);
        });
    }, 30 * 60 * 1000); // Check every 30 minutes for exit requests

    return () => {
      clearInterval(heartbeatInterval);
      clearInterval(pingInterval);
      clearInterval(exitCheckInterval);
    };
  }, [router]);

  useEffect(() => {
    // Try to submit queued ratings when online
    if (queuedRatings.length > 0 && deviceToken && navigator.onLine) {
      const submitQueuedRatings = async () => {
        // First, ensure all ratings have IDs
        const ratingsWithIds = queuedRatings.map((r, index) => ({
          ...r,
          id: r.id || `queued-${Date.now()}-${index}-${Math.random().toString(36).substring(2, 9)}`,
        }));

        // Update state with IDs if any were missing
        if (ratingsWithIds.some((r, i) => !queuedRatings[i]?.id)) {
          setQueuedRatings(ratingsWithIds);
          localStorage.setItem("queuedRatings", JSON.stringify(ratingsWithIds));
        }

        const successfulIds: string[] = [];

        // Process ratings sequentially to avoid overwhelming the server
        for (const rating of ratingsWithIds) {
          try {
            const response = await fetch("/api/ratings", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...rating, deviceToken }),
            });

            if (response.ok) {
              successfulIds.push(rating.id!);
              console.log("[Kiosk] Successfully submitted queued rating:", rating.id);
            } else if (response.status === 401) {
              // Token is invalid, exit kiosk mode
              console.error("[Kiosk] Token invalid while submitting queued rating");
              localStorage.removeItem(STORAGE_KEY);
              localStorage.removeItem("queuedRatings");
              router.push("/kiosk/setup");
              return; // Exit early
            } else {
              // Server error, keep in queue for retry
              console.warn("[Kiosk] Failed to submit queued rating, will retry:", response.status, rating.id);
            }
          } catch (error) {
            // Network error, keep in queue for retry
            console.error("[Kiosk] Error submitting queued rating, will retry:", error, rating.id);
          }
        }

        // Update state: remove successful submissions
        if (successfulIds.length > 0) {
          const updatedQueued = ratingsWithIds.filter((r) => !successfulIds.includes(r.id!));

          setQueuedRatings(updatedQueued);
          localStorage.setItem("queuedRatings", JSON.stringify(updatedQueued));
          console.log(`[Kiosk] Removed ${successfulIds.length} successfully submitted ratings from queue. ${updatedQueued.length} remaining.`);
        }
      };

      submitQueuedRatings();
    }
  }, [queuedRatings, deviceToken, router]);

  const handleAnswer = (questionId: number | string, answerValue: string) => {
    const answerKey = String(questionId);
    setAnswers((prev) => ({
      ...prev,
      [answerKey]: answerValue,
    }));

    // If it's a rating question, also update the primary score
    const question = questions.find(
      (q) => String(q.id) === String(questionId)
    );
    if (question && question.questionType === "rating") {
      const scoreValue = parseInt(answerValue);
      if (!isNaN(scoreValue) && scoreValue >= 1 && scoreValue <= 5) {
        if (currentQuestionIndex === 0 || score === null) {
          setScore(scoreValue);
        }
      }
    }
  };

  const handleNext = (providedAnswer?: string) => {
    const currentQuestion = questions[currentQuestionIndex];
    if (!currentQuestion) return;

    // Validate required questions - use provided answer if available, otherwise check state
    if (currentQuestion.required) {
      const answer = providedAnswer !== undefined ? providedAnswer : answers[String(currentQuestion.id)];
      if (answer === undefined || answer === null || answer === "") {
        return; // Don't proceed if required question is not answered
      }
    }

    const isLastQuestion = currentQuestionIndex >= questions.length - 1;
    if (isLastQuestion) {
      // All questions answered, show thank you
      const ratingQuestion = questions.find(
        (q) => q.questionType === "rating"
      );
      const ratingAnswerValue = ratingQuestion
        ? (providedAnswer && String(ratingQuestion.id) === String(currentQuestion.id)
            ? providedAnswer
            : answers[String(ratingQuestion.id)])
        : undefined;
      const primaryScore =
        score ??
        (ratingAnswerValue ? parseInt(ratingAnswerValue) : null) ??
        3;
      setClickedRating(primaryScore);
      setShowThankYou(true);
      setShowTellUsMoreOption(true);
      // Reset question index immediately when showing thank you screen
      // This ensures progress resets when coming back to questions
      setCurrentQuestionIndex(0);
    } else {
      setCurrentQuestionIndex((prev) => prev + 1);
    }
  };

  const handlePrevious = () => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex((prev) => prev - 1);
    }
  };

  const handleScoreClick = (selectedScore: number) => {
    if (submitting || showThankYou) return; // Prevent multiple clicks

    const currentQuestion = questions[currentQuestionIndex];
    if (!currentQuestion) return;

    const answerValue = String(selectedScore);
    handleAnswer(currentQuestion.id, answerValue);
    setClickedRating(selectedScore);

    // Auto-advance immediately to next question with the answer
    handleNext(answerValue);
  };

  const submitRating = async (ratingScore: number) => {
    if (!deviceToken) return;

    setSubmitting(true);
    const answerPayload = buildAnswerPayload();

    // Calculate primary score from rating question answers or use provided score
    let primaryScore = ratingScore;
    if (answerPayload.length > 0) {
      const ratingAnswer = answerPayload.find(a => {
        const q = questions.find(q => String(q.id) === String(a.questionId));
        return q && q.questionType === 'rating';
      });
      if (ratingAnswer) {
        const scoreValue = parseInt(ratingAnswer.answerValue);
        if (!isNaN(scoreValue) && scoreValue >= 1 && scoreValue <= 5) {
          primaryScore = scoreValue;
        }
      }
    }

    const payload = {
      deviceToken,
      score: primaryScore, // For backward compatibility
      comment: feedback.comment || undefined,
      customerName: feedback.customerName || undefined,
      contact: feedback.contact || undefined,
      answers: answerPayload.length > 0 ? answerPayload : undefined,
    };

    try {
      const response = await fetch("/api/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        // Success - show thank you screen with success animation
        setShowFeedback(false); // Hide form if it was showing
        setShowThankYou(true); // Show thank you screen
        setClickedRating(score ?? ratingScore); // Keep the rating visible
        setRatingSubmitted(true); // Replace emoji with success animation
        setShowTellUsMoreOption(false);

        // Show post-rating message if available, otherwise just show success animation
        if (deviceProfile?.postRatingMessage) {
          setShowPostRating(true);
        }

        setTimeout(() => {
          setShowPostRating(false);
          setRatingSubmitted(false);
          setScore(null);
          setAnswers({});
          // Reset question index first
          setCurrentQuestionIndex(0);
          // Reload questions if device profile ID exists
          if (deviceProfileId) {
            fetch(`/api/rating-questions?deviceProfileId=${deviceProfileId}`)
              .then((res) => res.json())
              .then((data) => {
                if (data && data.length > 0) {
                  setQuestions(normalizeQuestions(data));
                } else {
                  const normalizedQuestions = normalizeQuestions(
                    deviceProfile?.questions as RatingQuestion[] | null
                  );
                  setQuestions(normalizedQuestions);
                }
                // Ensure question index is reset after questions are loaded
                setCurrentQuestionIndex(0);
              })
              .catch(() => {
                const normalizedQuestions = normalizeQuestions(
                  deviceProfile?.questions as RatingQuestion[] | null
                );
                setQuestions(normalizedQuestions);
                // Ensure question index is reset after questions are loaded
                setCurrentQuestionIndex(0);
              });
          } else {
            setQuestions(
              normalizeQuestions(
                deviceProfile?.questions as RatingQuestion[] | null
              )
            );
            // Ensure question index is reset after questions are set
            setCurrentQuestionIndex(0);
          }
          setShowFeedback(false);
          setShowTellUsMoreOption(false);
          setShowThankYou(false);
          setClickedRating(null);
          setFeedback({ customerName: "", contact: "", comment: "" });
          setLastFormInteraction(null);
        }, 3000); // Show for 3 seconds
      } else if (response.status === 401) {
        // Token is invalid, exit kiosk mode
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem("queuedRatings");
        router.push("/kiosk/setup");
      } else {
        // Queue for retry if offline or error
        if (!navigator.onLine || !response.ok) {
          const queuedRating: QueuedRating = {
            ...payload,
            id: `${Date.now()}-${Math.random()}`,
          } as QueuedRating;
          const queued = [...queuedRatings, queuedRating];
          setQueuedRatings(queued);
          localStorage.setItem("queuedRatings", JSON.stringify(queued));
          console.log("[Kiosk] Rating queued for retry:", queuedRating.id);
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
        const queuedRating: QueuedRating = {
          ...payload,
          id: `${Date.now()}-${Math.random()}`,
        } as QueuedRating;
        const queued = [...queuedRatings, queuedRating];
        setQueuedRatings(queued);
        localStorage.setItem("queuedRatings", JSON.stringify(queued));
        console.log("[Kiosk] Rating queued for retry due to error:", queuedRating.id, error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitFeedback = () => {
    const hasAnswers = Object.keys(answers).length > 0;
    const primaryScore = score ?? 3; // Default to 3 if no score
    if (hasAnswers || primaryScore !== null) {
      submitRating(primaryScore);
    }
  };

  const handleTellUsMoreClick = () => {
    setShowTellUsMoreOption(false);
    setShowThankYou(false);
    setClickedRating(null);
    setShowFeedback(true);
    setLastFormInteraction(Date.now());
  };

  // Auto-submit after 5 seconds if user doesn't click "Tell us more"
  useEffect(() => {
    const requiredQuestions = questions.filter(q => q.required);
    const answeredRequired = requiredQuestions.every(
      (q) =>
        answers[String(q.id)] !== undefined &&
        answers[String(q.id)] !== null &&
        answers[String(q.id)] !== ""
    );

    if (
      !showTellUsMoreOption ||
      score === null ||
      showFeedback ||
      !answeredRequired
    )
      return;

    const timer = setTimeout(() => {
      if (showTellUsMoreOption && !showFeedback) {
        // User didn't click "Tell us more" within 5 seconds, submit rating
        submitRating(score);
        setShowTellUsMoreOption(false);
        setShowThankYou(false);
        setClickedRating(null);
      }
    }, 5000);

    return () => clearTimeout(timer);
  }, [showTellUsMoreOption, score, showFeedback, answers, questions]);

  // Auto-submit form after 30 seconds of inactivity
  useEffect(() => {
    if (!showFeedback || score === null || submitting) return;

    // Set initial interaction time when form opens
    if (lastFormInteraction === null) {
      setLastFormInteraction(Date.now());
      return;
    }

    const checkInactivity = () => {
      if (lastFormInteraction === null) return;

      const timeSinceLastInteraction = Date.now() - lastFormInteraction;
      if (timeSinceLastInteraction >= 30000) {
        // 30 seconds of inactivity, submit the form
        submitRating(score);
      }
    };

    const interval = setInterval(checkInactivity, 1000); // Check every second

    return () => clearInterval(interval);
  }, [showFeedback, score, lastFormInteraction, submitting]);

  // Track form interactions
  const handleFormInteraction = () => {
    setLastFormInteraction(Date.now());
  };

  const handleLogoClick = () => {
    const now = Date.now();
    const recentClicks = logoClickTimes.filter((time) => now - time < 2000); // Within last 2 seconds
    const newClicks = [...recentClicks, now];

    if (newClicks.length >= 10) {
      setShowPinDialog(true);
      setLogoClickTimes([]);
    } else {
      setLogoClickTimes(newClicks);
    }
  };

  const handlePinSubmit = async () => {
    if (!pinInput.trim()) {
      setPinError("PIN is required");
      return;
    }

    if (!vendorId) {
      setPinError("Vendor information not available. Please refresh the page.");
      return;
    }

    setVerifyingPin(true);
    setPinError("");

    try {
      const requestBody = {
        vendorId: Number(vendorId),
        pin: pinInput.trim(),
      };

      console.log("[Kiosk] Verifying PIN:", {
        vendorId: requestBody.vendorId,
        pinLength: requestBody.pin.length,
      });

      const response = await fetch("/api/vendors/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });

      const data = await response.json();

      console.log("[Kiosk] PIN verification response:", {
        ok: response.ok,
        status: response.status,
        data,
      });

      if (response.ok) {
        if (data.valid) {
          // PIN is correct, exit kiosk mode
          console.log("[Kiosk] PIN verified successfully, exiting kiosk mode");
          localStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem("queuedRatings");
          router.push("/kiosk/setup");
        } else {
          console.log("[Kiosk] PIN verification failed:", data.error);
          setPinError(data.error || "Invalid PIN");
        }
      } else {
        console.error("[Kiosk] PIN verification error:", data);
        setPinError(data.error || "Failed to verify PIN");
      }
    } catch (error) {
      console.error("Error verifying PIN:", error);
      setPinError("Failed to verify PIN. Please try again.");
    } finally {
      setVerifyingPin(false);
    }
  };

  const currentQuestion = questions.length > 0 && currentQuestionIndex < questions.length
    ? questions[currentQuestionIndex]
    : null;
  const answeredCount = Object.values(answers).filter(
    (value) => value !== undefined && value !== null && value !== ""
  ).length;
  const progress =
    questions.length > 0
      ? Math.min((answeredCount / questions.length) * 100, 100)
      : 0;

  // Fallback: if no questions from new API, use old single rating screen
  // Check if questions are from new API (have questionType) or old format (have prompt)
  const hasNewFormatQuestions = questions.length > 0 && questions.some(q => q.questionType);
  const useOldRatingScreen = !hasNewFormatQuestions;

  if (!deviceToken) {
    return null;
  }

  return (
    <div className="fixed inset-0 overflow-hidden bg-background">
      <Dialog open={showPinDialog} onOpenChange={setShowPinDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enter PIN</DialogTitle>
            <DialogDescription>
              Please enter the vendor PIN to exit kiosk mode.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="pin">PIN</Label>
              <Input
                id="pin"
                type="password"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError("");
                }}
                placeholder="Enter PIN"
                disabled={verifyingPin}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handlePinSubmit();
                  }
                }}
              />
              {pinError && (
                <p className="text-sm text-destructive">{pinError}</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowPinDialog(false);
                setPinInput("");
                setPinError("");
              }}
              disabled={verifyingPin}
            >
              Cancel
            </Button>
            <Button onClick={handlePinSubmit} disabled={verifyingPin}>
              {verifyingPin ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                "Submit"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <div className="w-full h-full flex flex-col items-center justify-center p-4 md:p-6 overflow-hidden box-border relative">
        <AnimatePresence mode="wait">
          {showThankYou && clickedRating !== null ? (
            <motion.div
              key="thank-you"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ duration: 0.5, ease: "easeInOut" }}
              className="text-center space-y-4 sm:space-y-6 md:space-y-8 flex flex-col items-center justify-center w-full max-w-full h-full max-h-full overflow-y-auto px-2 py-4"
            >
              {/* Vendor Logo */}
              {deviceProfile?.vendorLogoUrl && (
                <motion.div
                  initial={{ opacity: 0, y: -20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2, duration: 0.5 }}
                  className="flex justify-center"
                >
                  <div
                    onClick={handleLogoClick}
                    className="relative w-20 h-20 md:w-24 md:h-24 rounded-lg overflow-hidden flex items-center justify-center cursor-pointer"
                  >
                    <Image
                      src={deviceProfile.vendorLogoUrl}
                      alt="Vendor logo"
                      fill
                      className="object-contain p-2"
                      style={{
                        filter:
                          resolvedTheme === "dark"
                            ? "brightness(0) invert(1)"
                            : "none",
                      }}
                      priority
                    />
                  </div>
                </motion.div>
              )}

              {/* Selected Emoji Animation or Success Animation */}
              <motion.div
                key={ratingSubmitted ? "success" : `emoji-${clickedRating}`}
                initial={{ opacity: 0, scale: 0.3 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{
                  delay: ratingSubmitted ? 0 : 0.2,
                  duration: 0.8,
                  ease: [0.34, 1.56, 0.64, 1], // Custom easing for bounce effect
                }}
                className="w-48 h-48 sm:w-64 sm:h-64 md:w-72 md:h-72 flex items-center justify-center relative flex-shrink-0"
              >
                {ratingSubmitted ? (
                  // Show success animation after submission
                  <LottieAnimation
                    src="/lottie/success.lottie"
                    className="w-full h-full"
                    loop={false}
                    autoplay={true}
                  />
                ) : clickedRating !== null &&
                  deviceProfile?.emojiPack?.[clickedRating] ? (
                  // Show selected emoji before submission with scale-in animation
                  <motion.div
                    initial={{ opacity: 0, scale: 0.3 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{
                      delay: 0.3,
                      duration: 0.8,
                      ease: [0.34, 1.56, 0.64, 1],
                    }}
                    className="w-full h-full"
                  >
                    {deviceProfile.emojiPack[clickedRating].fileType ===
                    "lottie" ? (
                      <LottieAnimation
                        src={deviceProfile.emojiPack[clickedRating].fileUrl}
                        className="w-full h-full"
                        loop={true}
                        autoplay={true}
                      />
                    ) : deviceProfile.emojiPack[clickedRating].fileType === "gif" ? (
                      <img
                        src={deviceProfile.emojiPack[clickedRating].fileUrl}
                        alt={`Rating ${clickedRating}`}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Image
                        src={deviceProfile.emojiPack[clickedRating].fileUrl}
                        alt={`Rating ${clickedRating}`}
                        fill
                        className="object-contain"
                      />
                    )}
                  </motion.div>
                ) : (
                  // Default emoji
                  <LottieAnimation
                    src="/lottie/love.lottie"
                    className="w-full h-full"
                    loop={true}
                    autoplay={true}
                  />
                )}
              </motion.div>

              {/* Thank You Message */}
              <motion.h2
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5, duration: 0.5 }}
                className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold text-foreground px-2"
              >
                Thank you for rating!
              </motion.h2>

              {/* Tell us more button - appears immediately, hidden after submission */}
              {showTellUsMoreOption && !ratingSubmitted && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1, duration: 0.5 }}
                  className="mt-6 sm:mt-8"
                >
                  <Button
                    onClick={handleTellUsMoreClick}
                    disabled={submitting}
                    size="lg"
                    className="text-lg px-8 py-6"
                  >
                    Tell us more
                  </Button>
                </motion.div>
              )}

            </motion.div>
          ) : !showFeedback ? (
            <motion.div
              key="rating-screen"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="text-center space-y-2 sm:space-y-4 md:space-y-6 lg:space-y-8 w-full max-w-full h-full max-h-full overflow-y-auto px-2 py-4 flex flex-col items-center justify-center"
            >
              {/* Vendor Logo */}
              {deviceProfile?.vendorLogoUrl && (
                <div className="flex justify-center mb-4 md:mb-6">
                  <div
                    onClick={handleLogoClick}
                    className="relative w-16 h-16 md:w-20 md:h-20 lg:w-24 lg:h-24 rounded-lg overflow-hidden flex items-center justify-center cursor-pointer"
                  >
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
              {/* Progress Bar and Step Indicator */}
              {questions.length > 0 && (
                <div className="w-full max-w-3xl space-y-4 mb-4">
                  <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>
                      Question {currentQuestionIndex + 1} of {questions.length}
                    </span>
                    <span>{Math.round(Math.min((currentQuestionIndex / questions.length) * 100, 100))}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-300"
                      style={{ width: `${Math.min((currentQuestionIndex / questions.length) * 100, 100)}%` }}
                    />
                  </div>
                  {/* Step Indicator Dots */}
                  <div className="flex justify-center gap-2">
                    {questions.map((_, index) => {
                      const isCompleted = index < currentQuestionIndex;
                      const isCurrent = index === currentQuestionIndex;
                       const hasAnswer =
                         answers[String(questions[index].id)] !== undefined &&
                         answers[String(questions[index].id)] !== null &&
                         answers[String(questions[index].id)] !== "";

                      return (
                        <div
                          key={index}
                          className={`h-3 w-3 rounded-full transition-all ${
                            isCurrent
                              ? "bg-primary scale-125"
                              : isCompleted || hasAnswer
                              ? "bg-primary/60"
                              : "bg-muted"
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Question Content */}
              {currentQuestion && !useOldRatingScreen && (
                <div className="w-full max-w-3xl space-y-6">
                  <div className="space-y-2 md:space-y-4">
                    <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-foreground">
                      {currentQuestion.questionText || currentQuestion.prompt || "How was your experience?"}
                    </h1>
                    {currentQuestion.required && (
                      <p className="text-sm text-muted-foreground">* Required</p>
                    )}
                  </div>

                  {/* Question Type: Rating */}
                  {currentQuestion.questionType === "rating" && (
                    <div className="space-y-6">
                      <div className="flex justify-center w-full px-2 md:px-4 max-w-full overflow-x-auto">
                        <div className="flex items-center justify-center gap-1 sm:gap-2 md:gap-4 lg:gap-6 flex-nowrap">
                          {[1, 2, 3, 4, 5].map((num) => {
                            const emoji = deviceProfile?.emojiPack?.[num];
                            const hasEmojiPack = deviceProfile?.emojiPack && emoji;
                            const isSelected =
                              answers[String(currentQuestion.id)] ===
                              String(num);

                            return (
                              <motion.div
                                key={num}
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: num * 0.1, duration: 0.3 }}
                                onClick={() => handleScoreClick(num)}
                                className={`aspect-square flex items-center justify-center transition-all transform hover:scale-105 active:scale-95 cursor-pointer flex-shrink-0 ${
                                  isSelected ? "ring-4 ring-primary ring-offset-2 rounded-full" : ""
                                }`}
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
                                <div className="w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 lg:w-28 lg:h-28 flex items-center justify-center relative flex-shrink-0">
                                  {hasEmojiPack && emoji.fileType === "lottie" ? (
                                    <LottieAnimation
                                      src={emoji.fileUrl}
                                      className="w-full h-full"
                                      loop={false}
                                      autoplay={true}
                                    />
                                  ) : hasEmojiPack && emoji.fileType === "gif" ? (
                                    <img
                                      src={emoji.fileUrl}
                                      alt={`Rating ${num}`}
                                      className="w-full h-full object-contain"
                                    />
                                  ) : hasEmojiPack && emoji.fileType === "png" ? (
                                    <Image
                                      src={emoji.fileUrl}
                                      alt={`Rating ${num}`}
                                      fill
                                      className="object-contain"
                                    />
                                  ) : (
                                    <LottieAnimation
                                      src="/lottie/love.lottie"
                                      className="w-full h-full"
                                      loop={false}
                                      autoplay={true}
                                    />
                                  )}
                                </div>
                              </motion.div>
                            );
                          })}
                        </div>
                      </div>
                      {/* Skip button for non-required rating questions */}
                      {!currentQuestion.required && (
                        <div className="flex justify-center">
                          <Button
                            variant="outline"
                            size="lg"
                            onClick={handleNext}
                            className="px-8"
                          >
                            Skip
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Question Type: Multiple Choice */}
                  {currentQuestion.questionType === "multiple_choice" && (() => {
                    // Handle both string[] and { options: string[], randomize?: boolean } structures
                    let optionsArray: string[] = [];
                    let shouldRandomize = false;

                    if (currentQuestion.options) {
                      if (Array.isArray(currentQuestion.options)) {
                        optionsArray = currentQuestion.options;
                      } else if (typeof currentQuestion.options === "object" && currentQuestion.options.options) {
                        optionsArray = currentQuestion.options.options;
                        shouldRandomize = currentQuestion.options.randomize || false;
                      }
                    }

                    // Randomize options if needed
                    if (shouldRandomize) {
                      optionsArray = [...optionsArray].sort(() => Math.random() - 0.5);
                    }

                    return (
                      <div className="space-y-3">
                        {optionsArray.map((option: string, idx: number) => {
                          // Store the option text instead of index for better display in admin
                          const isSelected =
                            answers[String(currentQuestion.id)] === option;
                          return (
                            <Button
                              key={idx}
                              variant={isSelected ? "default" : "outline"}
                              size="lg"
                              className="w-full text-left justify-start h-auto py-4 px-6 text-lg"
                                onClick={() => {
                                  handleAnswer(currentQuestion.id, option);
                                  handleNext(option);
                                }}
                            >
                              {option}
                            </Button>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {/* Question Type: Text */}
                  {currentQuestion.questionType === "text" && (
                    <div className="space-y-4">
                      <Textarea
                        value={answers[String(currentQuestion.id)] || ""}
                        onChange={(e) => handleAnswer(currentQuestion.id, e.target.value)}
                        placeholder="Type your answer..."
                        rows={4}
                        className="text-lg resize-none"
                        maxLength={1000}
                      />
                    </div>
                  )}

                  {/* Question Type: Yes/No */}
                  {currentQuestion.questionType === "yes_no" && (
                    <div className="flex gap-4 justify-center">
                      <Button
                        variant={
                          answers[String(currentQuestion.id)] === "yes"
                            ? "default"
                            : "outline"
                        }
                        size="lg"
                        className="text-xl px-8 py-6"
                        onClick={() => {
                          handleAnswer(currentQuestion.id, "yes");
                          handleNext("yes");
                        }}
                      >
                        Yes
                      </Button>
                      <Button
                        variant={
                          answers[String(currentQuestion.id)] === "no"
                            ? "default"
                            : "outline"
                        }
                        size="lg"
                        className="text-xl px-8 py-6"
                        onClick={() => {
                          handleAnswer(currentQuestion.id, "no");
                          handleNext("no");
                        }}
                      >
                        No
                      </Button>
                    </div>
                  )}

                  {/* Navigation Buttons */}
                  {currentQuestion.questionType !== "rating" && (
                    <div className="flex gap-4 justify-center pt-4">
                      {currentQuestionIndex > 0 && (
                        <Button
                          variant="outline"
                          size="lg"
                          onClick={handlePrevious}
                          className="px-8"
                        >
                          Previous
                        </Button>
                      )}
                      {!currentQuestion.required && (
                        <Button
                          variant="outline"
                          size="lg"
                          onClick={handleNext}
                          className="px-8"
                        >
                          Skip
                        </Button>
                      )}
                      <Button
                        size="lg"
                        onClick={handleNext}
                        disabled={
                          currentQuestion.required &&
                          (answers[String(currentQuestion.id)] === undefined ||
                            answers[String(currentQuestion.id)] === null ||
                            answers[String(currentQuestion.id)] === "")
                        }
                        className="px-8"
                      >
                        {currentQuestionIndex >= questions.length - 1 ? "Finish" : "Next"}
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* Fallback: Old single rating screen if no questions */}
              {!currentQuestion && useOldRatingScreen && (
                <>
                  <div className="space-y-2 md:space-y-4">
                    <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-foreground">
                      How was your experience?
                    </h1>
                    <p className="text-lg md:text-xl lg:text-2xl text-muted-foreground">
                      Please rate your visit
                    </p>
                  </div>
                  <div className="flex justify-center w-full px-2 md:px-4 max-w-full overflow-x-auto">
                    <div className="flex items-center justify-center gap-1 sm:gap-2 md:gap-4 lg:gap-6 flex-nowrap">
                      {[1, 2, 3, 4, 5].map((num) => {
                        const emoji = deviceProfile?.emojiPack?.[num];
                        const hasEmojiPack = deviceProfile?.emojiPack && emoji;

                        return (
                          <motion.div
                            key={num}
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: num * 0.1, duration: 0.3 }}
                            onClick={() => handleScoreClick(num)}
                            className="aspect-square flex items-center justify-center transition-all transform hover:scale-105 active:scale-95 cursor-pointer flex-shrink-0"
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
                            <div className="w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 lg:w-28 lg:h-28 flex items-center justify-center relative flex-shrink-0">
                              {hasEmojiPack && emoji.fileType === "lottie" ? (
                                <LottieAnimation
                                  src={emoji.fileUrl}
                                  className="w-full h-full"
                                  loop={false}
                                  autoplay={true}
                                />
                              ) : hasEmojiPack && emoji.fileType === "png" ? (
                                <Image
                                  src={emoji.fileUrl}
                                  alt={`Rating ${num}`}
                                  fill
                                  className="object-contain"
                                />
                              ) : (
                                <LottieAnimation
                                  src="/lottie/love.lottie"
                                  className="w-full h-full"
                                  loop={false}
                                  autoplay={true}
                                />
                              )}
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          ) : (
            <div className="w-full max-w-full h-full max-h-full overflow-y-auto px-2 py-4 flex flex-col items-center justify-center">
              <Card className="max-w-2xl w-full mx-auto shadow-lg">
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
                        onChange={(e) => {
                          handleFormInteraction();
                          setFeedback({
                            ...feedback,
                            customerName: e.target.value,
                          });
                        }}
                        onFocus={handleFormInteraction}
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
                        onChange={(e) => {
                          handleFormInteraction();
                          setFeedback({ ...feedback, contact: e.target.value });
                        }}
                        onFocus={handleFormInteraction}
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
                        onChange={(e) => {
                          handleFormInteraction();
                          setFeedback({ ...feedback, comment: e.target.value });
                        }}
                        onFocus={handleFormInteraction}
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
                          handleFormInteraction();
                          setShowFeedback(false);
                          setFeedback({
                            customerName: "",
                            contact: "",
                            comment: "",
                          });
                          setLastFormInteraction(null);
                        }}
                        disabled={submitting}
                        className="flex-1"
                        size="lg"
                      >
                        Cancel
                      </Button>
                      <Button
                        onClick={() => {
                          handleFormInteraction();
                          handleSubmitFeedback();
                        }}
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
            </div>
          )}
        </AnimatePresence>
        {queuedRatings.length > 0 && (
          <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 text-center">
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
