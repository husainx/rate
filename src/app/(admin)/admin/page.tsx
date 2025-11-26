// Optimize for Vercel serverless
export const runtime = "nodejs";
export const maxDuration = 10;

// This page should never be reached as middleware handles the redirect
// But we keep it as a fallback in case middleware doesn't catch it
export default function AdminPage() {
  return null;
}
