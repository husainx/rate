import { NextResponse } from "next/server";
import { readdir, stat } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";

/**
 * GET - List all vendor logo files from public/uploads/vendors folder
 * Returns all image files in the vendors directory
 */
export async function GET() {
  try {
    const vendorsDir = join(process.cwd(), "public", "uploads", "vendors");

    if (!existsSync(vendorsDir)) {
      return NextResponse.json([]);
    }

    const logoFiles: Array<{
      path: string;
      url: string;
      name: string;
      size?: number;
      modified?: Date;
    }> = [];

    try {
      const entries = await readdir(vendorsDir, { withFileTypes: true });

      for (const entry of entries) {
        if (entry.isFile()) {
          const ext = entry.name.split(".").pop()?.toLowerCase();
          // Check if it's an image file
          if (ext && ["jpg", "jpeg", "png", "gif", "webp"].includes(ext)) {
            const fullPath = join(vendorsDir, entry.name);
            const stats = await stat(fullPath);
            const url = `/uploads/vendors/${entry.name}`;

            logoFiles.push({
              path: entry.name,
              url,
              name: entry.name,
              size: stats.size,
              modified: stats.mtime,
            });
          }
        }
      }
    } catch (error) {
      console.error(`Error scanning directory ${vendorsDir}:`, error);
    }

    // Sort by name for consistent ordering
    logoFiles.sort((a, b) => a.name.localeCompare(b.name));

    return NextResponse.json(logoFiles);
  } catch (error) {
    console.error("Error listing vendor logos:", error);
    return NextResponse.json(
      { error: "Failed to list vendor logos" },
      { status: 500 }
    );
  }
}
