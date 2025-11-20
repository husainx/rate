"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Html5Qrcode } from "html5-qrcode";

const STORAGE_KEY = "deviceToken";

export default function SetupPage() {
  const router = useRouter();
  const [step, setStep] = useState<"scan" | "pin">("scan");
  const [pairingToken, setPairingToken] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const qrCodeRef = useRef<Html5Qrcode | null>(null);
  const scannerContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (showCamera && scannerContainerRef.current && !qrCodeRef.current) {
      const qrCode = new Html5Qrcode(scannerContainerRef.current.id);
      qrCodeRef.current = qrCode;

      qrCode
        .start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: { width: 250, height: 250 },
          },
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
        )
        .catch((err: unknown) => {
          console.error("QR Scanner error:", err);
          setError("Camera access failed. Please enter pairing code manually.");
          setShowCamera(false);
        });
    }

    return () => {
      if (qrCodeRef.current) {
        qrCodeRef.current
          .stop()
          .then(() => {
            qrCodeRef.current?.clear();
            qrCodeRef.current = null;
          })
          .catch((err: unknown) => {
            console.error("Error stopping QR scanner:", err);
            qrCodeRef.current = null;
          });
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
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-8">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8">
        <h1 className="text-3xl font-bold text-center mb-8 text-gray-800">
          Device Setup
        </h1>

        {step === "scan" && (
          <div className="space-y-6">
            <p className="text-center text-gray-600">
              Scan the QR code provided by your administrator
            </p>
            {!showCamera ? (
              <button
                onClick={() => setShowCamera(true)}
                className="w-full px-6 py-4 bg-blue-600 text-white rounded-lg font-semibold text-lg hover:bg-blue-700 transition"
              >
                Open Camera Scanner
              </button>
            ) : (
              <div className="space-y-4">
                <div
                  id="qr-reader"
                  ref={scannerContainerRef}
                  className="relative aspect-square bg-black rounded-lg overflow-hidden"
                />
                <button
                  onClick={() => setShowCamera(false)}
                  className="w-full px-6 py-2 bg-gray-200 text-gray-800 rounded-lg font-semibold hover:bg-gray-300 transition"
                >
                  Cancel Scanning
                </button>
              </div>
            )}
            <div className="text-center text-sm text-gray-500">
              <p>Or enter pairing code manually:</p>
              <input
                type="text"
                placeholder="Pairing token (UUID)"
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setPairingToken(e.target.value)
                }
                className="mt-2 w-full px-4 py-2 border border-gray-300 rounded-lg"
              />
              {pairingToken && (
                <button
                  onClick={() => setStep("pin")}
                  className="mt-2 w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                >
                  Continue to PIN Entry
                </button>
              )}
            </div>
          </div>
        )}

        {step === "pin" && (
          <form onSubmit={handlePinSubmit} className="space-y-6">
            <div>
              <label className="block text-lg font-medium mb-2 text-gray-700">
                Enter 6-digit PIN
              </label>
              <input
                type="text"
                value={pin}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                  const value = e.target.value.replace(/\D/g, "").slice(0, 6);
                  setPin(value);
                }}
                placeholder="000000"
                className="w-full px-4 py-4 border border-gray-300 rounded-lg text-2xl text-center font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                maxLength={6}
                autoFocus
              />
            </div>
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
                {error}
              </div>
            )}
            <div className="flex gap-4">
              <button
                type="button"
                onClick={() => {
                  setStep("scan");
                  setPin("");
                  setPairingToken(null);
                }}
                className="flex-1 px-6 py-3 bg-gray-200 text-gray-800 rounded-lg font-semibold hover:bg-gray-300 transition"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={pin.length !== 6 || submitting}
                className="flex-1 px-6 py-3 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 transition disabled:opacity-50"
              >
                {submitting ? "Pairing..." : "Pair Device"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
