import { NextResponse } from "next/server";
import { readdir, stat } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";

/**
 * GET - List all emoji files from public/uploads/emoji folder (recursively)
 * Returns files from all subfolders
 */
export async function GET() {
  try {
    const emojiDir = join(process.cwd(), "public", "uploads", "emoji");

    if (!existsSync(emojiDir)) {
      return NextResponse.json([]);
    }

    const emojiFiles: Array<{
      path: string;
      url: string;
      name: string;
      type: "lottie" | "png";
      size?: number;
      modified?: Date;
    }> = [];

    // Recursively scan directory
    async function scanDirectory(dir: string, relativePath: string = "") {
      try {
        const entries = await readdir(dir, { withFileTypes: true });

        for (const entry of entries) {
          const fullPath = join(dir, entry.name);
          const relativeFilePath = relativePath ? `${relativePath}/${entry.name}` : entry.name;

          if (entry.isDirectory()) {
            // Recursively scan subdirectories
            await scanDirectory(fullPath, relativeFilePath);
          } else if (entry.isFile()) {
            // Check if it's an emoji file
            const ext = entry.name.split(".").pop()?.toLowerCase();
            if (ext === "lottie" || ext === "png") {
              const stats = await stat(fullPath);
              const url = `/uploads/emoji/${relativeFilePath}`;

              emojiFiles.push({
                path: relativeFilePath,
                url,
                name: entry.name,
                type: ext === "lottie" ? "lottie" : "png",
                size: stats.size,
                modified: stats.mtime,
              });
            }
          }
        }
      } catch (error) {
        console.error(`Error scanning directory ${dir}:`, error);
      }
    }

    await scanDirectory(emojiDir);

    // Sort by path for consistent ordering
    emojiFiles.sort((a, b) => a.path.localeCompare(b.path));

    return NextResponse.json(emojiFiles);
  } catch (error) {
    console.error("Error listing emoji files:", error);
    return NextResponse.json(
      { error: "Failed to list emoji files" },
      { status: 500 }
    );
  }
}
