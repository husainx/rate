"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Html5Qrcode } from "html5-qrcode";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { AlertCircle, QrCode, Loader2, ArrowLeft } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const STORAGE_KEY = "deviceToken";

export default function SetupPage() {
  const router = useRouter();
  const [step, setStep] = useState<"scan" | "pin">("scan");
  const [pairingToken, setPairingToken] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [showNoCameraDialog, setShowNoCameraDialog] = useState(false);
  const qrCodeRef = useRef<Html5Qrcode | null>(null);
  const scannerContainerRef = useRef<HTMLDivElement>(null);
  const scannerStartedRef = useRef<boolean>(false);

  useEffect(() => {
    // Reset scanner started flag when camera is closed
    if (!showCamera) {
      scannerStartedRef.current = false;
    }

    if (showCamera && scannerContainerRef.current && !qrCodeRef.current) {
      const qrCode = new Html5Qrcode(scannerContainerRef.current.id);
      qrCodeRef.current = qrCode;
      scannerStartedRef.current = false; // Reset before attempting to start

      // Helper function to check if error is a NotFoundError
      const isNotFoundError = (err: unknown): boolean => {
        let errorName = "";
        let errorMessage = "";

        if (err instanceof Error) {
          errorName = err.name || "";
          errorMessage = err.message || "";
        } else if (typeof err === "string") {
          errorMessage = err;
        } else if (err && typeof err === "object") {
          errorName = (err as any).name || "";
          errorMessage = (err as any).message || String(err);
        } else {
          errorMessage = String(err);
        }

        const fullErrorText = `${errorName} ${errorMessage}`.toLowerCase();
        return (
          errorName === "NotFoundError" ||
          fullErrorText.includes("notfounderror") ||
          fullErrorText.includes("device not found") ||
          fullErrorText.includes("requested device not found") ||
          fullErrorText.includes("no camera") ||
          fullErrorText.includes("no devices found")
        );
      };

      // Function to try starting the scanner with a specific camera config
      const tryStartScanner = async (
        cameraConfig: string | { facingMode: string }
      ) => {
        try {
          // On mobile, use a smaller qrbox and adjust settings
          const isMobile =
            /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
              navigator.userAgent
            );

          const config = isMobile
            ? {
                fps: 10,
                qrbox: { width: 200, height: 200 },
                aspectRatio: 1.0,
                disableFlip: false,
              }
            : {
                fps: 10,
                qrbox: { width: 250, height: 250 },
              };

          await qrCode.start(
            cameraConfig,
            config,
            (decodedText: string) => {
              try {
                const parsed = JSON.parse(decodedText);
                if (parsed.token) {
                  setPairingToken(parsed.token);
                  setStep("pin");
                  setShowCamera(false);
                } else {
                  setError("Invalid QR code format");
                }
              } catch (e) {
                setError("Failed to parse QR code");
              }
            },
            (_errorMessage: string) => {
              // Ignore scanning errors, they're frequent during scanning
            }
          );
          // Mark scanner as successfully started
          scannerStartedRef.current = true;
          console.log(
            "[Scanner] Successfully started with config:",
            cameraConfig
          );
        } catch (err: unknown) {
          console.error("[Scanner] Failed to start:", err);
          throw err;
        }
      };

      // Check if we're on HTTPS or localhost (required for camera access)
      const isSecureContext = window.isSecureContext;
      const isLocalhost =
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1" ||
        window.location.hostname === "[::1]";

      if (!isSecureContext && !isLocalhost) {
        setError(
          "Camera access requires HTTPS. Please access this page via HTTPS or use manual pairing."
        );
        setShowCamera(false);
        return;
      }

      // Check if MediaDevices API is available
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setShowCamera(false);
        setShowNoCameraDialog(true);
        return;
      }

      // Detect if we're on a mobile device
      const isMobileDevice =
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
          navigator.userAgent
        );

      // On mobile devices, enumeration often fails even when cameras are available
      // So we skip enumeration and go straight to facingMode
      if (isMobileDevice) {
        // Try environment (back camera) first, then user (front camera) if that fails
        tryStartScanner({ facingMode: "environment" })
          .catch((err: unknown) => {
            // Always try user camera as fallback on mobile, regardless of error type
            return tryStartScanner({ facingMode: "user" });
          })
          .catch((err: unknown) => {
            // Both cameras failed - handle error
            handleCameraError(err);
          });
      } else {
        // Desktop: Try to enumerate cameras first, then fallback to facingMode
        Html5Qrcode.getCameras()
          .then((devices) => {
            if (devices && devices.length > 0) {
              // Try to find back camera first
              const backCamera = devices.find(
                (device) =>
                  device.label.toLowerCase().includes("back") ||
                  device.label.toLowerCase().includes("rear") ||
                  device.label.toLowerCase().includes("environment")
              );

              if (backCamera) {
                // Use specific device ID
                return tryStartScanner(backCamera.id);
              } else {
                // Try first available camera
                return tryStartScanner(devices[0].id);
              }
            } else {
              // No cameras enumerated, try facingMode
              return tryStartScanner({ facingMode: "environment" });
            }
          })
          .catch((enumErr: unknown) => {
            // If enumeration fails, try facingMode directly
            // But if it's a NotFoundError, don't try more cameras
            if (isNotFoundError(enumErr)) {
              throw enumErr;
            }
            return tryStartScanner({ facingMode: "environment" });
          })
          .catch((err: unknown) => {
            // If environment camera fails, only try user camera if it's NOT a NotFoundError
            // NotFoundError means no camera exists, so trying another won't help
            if (isNotFoundError(err)) {
              // No camera found, don't try user camera
              throw err;
            }
            // Only log non-NotFoundError errors for debugging
            console.error(
              "Error with environment camera, trying user camera:",
              err
            );
            return tryStartScanner({ facingMode: "user" });
          })
          .catch((err: unknown) => {
            // Final error handling
            handleCameraError(err);
          });
      }

      // Helper function to handle camera errors
      const handleCameraError = (err: unknown) => {
        // Extract error information from various possible formats
        let errorName = "";
        let errorMessage = "";

        if (err instanceof Error) {
          errorName = err.name || "";
          errorMessage = err.message || "";
        } else if (typeof err === "string") {
          errorMessage = err;
        } else if (err && typeof err === "object") {
          errorName = (err as any).name || "";
          errorMessage = (err as any).message || String(err);
        } else {
          errorMessage = String(err);
        }

        // Check error name and message for different error types
        // The html5-qrcode library may format errors as "Error getting userMedia, error = NotFoundError: ..."
        const fullErrorText = `${errorName} ${errorMessage}`.toLowerCase();

        if (
          errorName === "NotFoundError" ||
          fullErrorText.includes("notfounderror") ||
          fullErrorText.includes("device not found") ||
          fullErrorText.includes("requested device not found") ||
          fullErrorText.includes("no camera") ||
          fullErrorText.includes("no devices found")
        ) {
          // Suppress our own console errors for NotFoundError - we show a dialog instead
          // Note: html5-qrcode library may still log errors internally, but we handle them gracefully
          setShowNoCameraDialog(true);
        } else {
          // Only log unexpected errors (not NotFoundError)
          console.error("QR Scanner error:", err);

          if (
            errorName === "NotAllowedError" ||
            fullErrorText.includes("notallowederror") ||
            fullErrorText.includes("permission denied") ||
            fullErrorText.includes("permission")
          ) {
            setError(
              "Camera permission denied. Please allow camera access and try again, or enter pairing code manually."
            );
          } else if (
            errorName === "NotReadableError" ||
            fullErrorText.includes("notreadableerror") ||
            fullErrorText.includes("already in use") ||
            fullErrorText.includes("could not start video source")
          ) {
            setError(
              "Camera is already in use by another application. Please close other apps and try again, or enter pairing code manually."
            );
          } else {
            setError(
              "Camera access failed. Please enter pairing code manually."
            );
          }
          setShowCamera(false);
        }
      };
    }

    return () => {
      if (qrCodeRef.current && scannerStartedRef.current) {
        qrCodeRef.current
          .stop()
          .then(() => {
            qrCodeRef.current?.clear();
            qrCodeRef.current = null;
            scannerStartedRef.current = false;
          })
          .catch((err: unknown) => {
            // Suppress error if scanner wasn't running (expected when camera fails)
            const errorMessage =
              err instanceof Error ? err.message : String(err);
            if (
              !errorMessage.includes("not running") &&
              !errorMessage.includes("not paused")
            ) {
              console.error("Error stopping QR scanner:", err);
            }
            qrCodeRef.current = null;
            scannerStartedRef.current = false;
          });
      } else if (qrCodeRef.current) {
        // Scanner was created but never started, just clear it
        qrCodeRef.current.clear();
        qrCodeRef.current = null;
        scannerStartedRef.current = false;
      }
    };
  }, [showCamera]);

  const handlePinSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!pairingToken || pin.length !== 6) {
      setError("Please scan QR code and enter 6-digit PIN");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const response = await fetch("/api/devices/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pairingToken,
          pairingPin: pin,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Pairing failed");
      }

      const data = await response.json();
      localStorage.setItem(STORAGE_KEY, data.deviceToken);
      router.push("/kiosk");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Pairing failed. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 md:p-8">
      <div className="w-full max-w-md">
        <Card className="shadow-lg">
          <CardHeader className="space-y-1 text-center">
            <CardTitle className="text-3xl font-bold">Device Setup</CardTitle>
            <CardDescription>
              Pair your device with the admin system
            </CardDescription>
          </CardHeader>
          <CardContent>
            {step === "scan" && (
              <div className="space-y-6">
                <p className="text-center text-muted-foreground">
                  Scan the QR code provided by your administrator
                </p>
                {error && (
                  <div className="flex items-center gap-2 p-3 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-md">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
                {!showCamera ? (
                  <Button
                    onClick={async () => {
                      setError("");

                      // Check if we're on HTTPS or localhost (required for camera access)
                      const isSecureContext = window.isSecureContext;
                      const isLocalhost =
                        window.location.hostname === "localhost" ||
                        window.location.hostname === "127.0.0.1" ||
                        window.location.hostname === "[::1]";

                      if (!isSecureContext && !isLocalhost) {
                        setError(
                          "Camera access requires HTTPS. Please access this page via HTTPS or use manual pairing below."
                        );
                        return;
                      }

                      // On mobile, request camera permission first (must be in direct response to user click)
                      const isMobileDevice =
                        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
                          navigator.userAgent
                        );

                      if (
                        isMobileDevice &&
                        navigator.mediaDevices &&
                        navigator.mediaDevices.getUserMedia
                      ) {
                        try {
                          // Request permission first - this will show the permission prompt
                          const stream =
                            await navigator.mediaDevices.getUserMedia({
                              video: { facingMode: "environment" },
                            });
                          // Stop the stream immediately - we just needed permission
                          stream.getTracks().forEach((track) => track.stop());
                        } catch (err) {
                          // Permission denied or other error - still try to open camera
                          // The scanner will handle the error properly
                          console.log("Permission request result:", err);
                        }
                      }

                      setShowCamera(true);
                    }}
                    className="w-full"
                    size="lg"
                  >
                    <QrCode className="mr-2 h-5 w-5" />
                    Open Camera Scanner
                  </Button>
                ) : (
                  <div className="space-y-4">
                    <div
                      id="qr-reader"
                      ref={scannerContainerRef}
                      className="relative aspect-square bg-black rounded-lg overflow-hidden border-2 border-border"
                    />
                    <Button
                      onClick={() => {
                        setShowCamera(false);
                        setError("");
                      }}
                      variant="outline"
                      className="w-full"
                    >
                      Cancel Scanning
                    </Button>
                  </div>
                )}
                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-card px-2 text-muted-foreground">
                      Or enter manually
                    </span>
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="pairingToken">Pairing Token</Label>
                    <Input
                      id="pairingToken"
                      type="text"
                      placeholder="Enter pairing token (UUID)"
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        setPairingToken(e.target.value)
                      }
                      value={pairingToken || ""}
                    />
                  </div>
                  {pairingToken && (
                    <Button
                      onClick={() => setStep("pin")}
                      className="w-full"
                      size="lg"
                    >
                      Continue to PIN Entry
                    </Button>
                  )}
                </div>
              </div>
            )}

            {step === "pin" && (
              <form onSubmit={handlePinSubmit} className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="pin" className="text-base">
                    Enter 6-digit PIN
                  </Label>
                  <Input
                    id="pin"
                    type="text"
                    value={pin}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                      const value = e.target.value
                        .replace(/\D/g, "")
                        .slice(0, 6);
                      setPin(value);
                    }}
                    placeholder="000000"
                    className="text-2xl text-center font-mono tracking-widest"
                    maxLength={6}
                    autoFocus
                    disabled={submitting}
                  />
                </div>
                {error && (
                  <div className="flex items-center gap-2 p-3 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-md">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
                <div className="flex gap-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setStep("scan");
                      setPin("");
                      setPairingToken(null);
                      setError("");
                    }}
                    disabled={submitting}
                    className="flex-1"
                    size="lg"
                  >
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back
                  </Button>
                  <Button
                    type="submit"
                    disabled={pin.length !== 6 || submitting}
                    className="flex-1"
                    size="lg"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Pairing...
                      </>
                    ) : (
                      "Pair Device"
                    )}
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
      <Dialog open={showNoCameraDialog} onOpenChange={setShowNoCameraDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-destructive" />
              No Camera Found
            </DialogTitle>
            <DialogDescription>
              No camera was detected on your device. You can still pair your
              device by entering the pairing token and PIN manually.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              onClick={() => {
                setShowNoCameraDialog(false);
                setShowCamera(false);
              }}
            >
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
