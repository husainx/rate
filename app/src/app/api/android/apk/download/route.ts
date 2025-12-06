import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";

/**
 * API endpoint to serve Android APK file for Enterprise QR code provisioning
 *
 * The device will download the APK from this URL during setup wizard.
 *
 * Environment variables:
 * - ANDROID_APK_PATH: Path to the APK file (e.g., /path/to/app-release.apk)
 *
 * Usage:
 * 1. Build APK: cd rate_app && flutter build apk --release
 * 2. Set ANDROID_APK_PATH=/absolute/path/to/build/app/outputs/flutter-apk/app-release.apk
 * 3. Or host APK on S3/CDN and set ANDROID_APK_DOWNLOAD_URL to that URL
 */
export async function GET() {
  const apkPath = process.env.ANDROID_APK_PATH;

  if (!apkPath) {
    return NextResponse.json(
      {
        error: "APK path not configured",
        message: "Set ANDROID_APK_PATH environment variable to the path of your APK file",
        instructions: [
          "1. Build your APK: cd rate_app && flutter build apk --release",
          "2. Set ANDROID_APK_PATH=/absolute/path/to/app-release.apk",
          "3. Or host APK on S3/CDN and set ANDROID_APK_DOWNLOAD_URL to that URL instead"
        ]
      },
      { status: 500 }
    );
  }

  // Check if APK file exists
  if (!existsSync(apkPath)) {
    return NextResponse.json(
      {
        error: "APK file not found",
        path: apkPath,
        message: "The APK file does not exist at the specified path"
      },
      { status: 404 }
    );
  }

  try {
    // Read APK file
    const apkBuffer = await readFile(apkPath);

    // Return APK with proper headers
    return new NextResponse(apkBuffer, {
      headers: {
        "Content-Type": "application/vnd.android.package-archive",
        "Content-Disposition": `attachment; filename="rate_app.apk"`,
        "Content-Length": apkBuffer.length.toString(),
        // Cache for 1 hour (adjust as needed)
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (error) {
    console.error("Error serving APK:", error);
    return NextResponse.json(
      { error: "Failed to serve APK file" },
      { status: 500 }
    );
  }
}

export const runtime = "nodejs";
export const maxDuration = 30; // APK download may take time
