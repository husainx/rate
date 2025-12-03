import NextAuth from "next-auth";
import type { NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";

import { ADMIN_BASE_PATH, adminLoginPath } from "@/lib/config/admin-path";

export const authConfig = {
  pages: {
    signIn: adminLoginPath(),
  },
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      // Check if user exists and is valid (has required properties)
      const user = auth?.user;
      const isLoggedIn = !!(user && user.id && user.email);
      const isOnAdmin = nextUrl.pathname.startsWith("/admin") ||
                        nextUrl.pathname.startsWith(ADMIN_BASE_PATH);
      if (isOnAdmin) {
        if (isLoggedIn) return true;
        return false; // Redirect unauthenticated users to login page
      }
      return true;
    },
    async jwt({ token, user, trigger }) {
      // NOTE: This callback only handles USER authentication tokens (NextAuth JWT sessions).
      // Device tokens (used by kiosk devices) are completely separate and validated in API routes.
      // Device tokens have infinite lifetime and are not affected by these validation checks.

      // Initial sign in - store user data in token
      if (user) {
        token.id = (user as any).id;
        token.email = (user as any).email;
        token.name = (user as any).name;
        token.vendorId = (user as any).vendorId;
        token.role = (user as any).role;
        token.lastVerified = Date.now();
        // Store user creation timestamp to detect database resets
        // This ensures tokens are invalidated if user is recreated after DB deletion
        token.userCreatedAt = (user as any).createdAt;

        // Read selected vendor from cookie on initial sign in
        try {
          const cookieStore = await cookies();
          const selectedVendorId = cookieStore.get("selectedVendorId")?.value;
          if (selectedVendorId) {
            token.selectedVendorId = selectedVendorId;
          } else {
            // Fallback to primary vendorId
            token.selectedVendorId = token.vendorId;
          }
        } catch (error) {
          // Cookie might not be available in all contexts, fall back to vendorId
          token.selectedVendorId = token.vendorId;
        }

        return token;
      }

      // On subsequent requests, verify user still exists in database
      // But only verify periodically (every 5 minutes) to avoid excessive database queries
      if (token.id) {
        const now = Date.now();
        const lastVerified = (token.lastVerified as number) || 0;
        const fiveMinutes = 5 * 60 * 1000; // 5 minutes in milliseconds

        // Always read selected vendor from cookie on every request
        // This ensures it's up-to-date, especially when trigger is "update"
        try {
          const cookieStore = await cookies();
          const selectedVendorId = cookieStore.get("selectedVendorId")?.value;
          if (selectedVendorId) {
            token.selectedVendorId = selectedVendorId;
          } else {
            // If no cookie, fall back to user's primary vendorId
            token.selectedVendorId = token.vendorId;
          }
        } catch (error) {
          // Cookie might not be available in all contexts, fall back to vendorId
          token.selectedVendorId = token.vendorId;
        }

        // When session is explicitly updated (trigger === "update"), ensure we use the latest cookie value
        if (trigger === "update") {
          // The cookie should already be read above, but we ensure it's set
          try {
            const cookieStore = await cookies();
            const selectedVendorId = cookieStore.get("selectedVendorId")?.value;
            if (selectedVendorId) {
              token.selectedVendorId = selectedVendorId;
            }
          } catch (error) {
            // Ignore errors, keep existing value
          }
        }

        // Only verify if it's been more than 5 minutes since last verification
        if (now - lastVerified > fiveMinutes) {
          try {
            const userId = parseInt(token.id as string);
            const tokenEmail = token.email as string;
            const tokenCreatedAt = token.userCreatedAt as number | undefined;

            const dbUser = await db.query.users.findFirst({
              where: eq(users.id, userId),
            });

            // If user doesn't exist, clear token data to invalidate session
            if (!dbUser) {
              token.id = undefined;
              token.email = undefined;
              token.name = undefined;
              token.vendorId = undefined;
              token.role = undefined;
              token.selectedVendorId = undefined;
              token.lastVerified = undefined;
              token.userCreatedAt = undefined;
              return token;
            }

            // CRITICAL: Verify email matches to prevent token reuse after DB reset
            // If email doesn't match, this is a different user with the same ID
            // (e.g., after database deletion and reseeding)
            if (dbUser.email !== tokenEmail) {
              // Email mismatch - user was recreated, invalidate token
              token.id = undefined;
              token.email = undefined;
              token.name = undefined;
              token.vendorId = undefined;
              token.role = undefined;
              token.selectedVendorId = undefined;
              token.lastVerified = undefined;
              token.userCreatedAt = undefined;
              return token;
            }

            // CRITICAL: Verify user creation timestamp matches to detect DB resets
            // If createdAt changed, the user was recreated (database was reset)
            if (tokenCreatedAt && dbUser.createdAt) {
              const dbCreatedAt = dbUser.createdAt instanceof Date
                ? dbUser.createdAt.getTime()
                : new Date(dbUser.createdAt).getTime();

              if (dbCreatedAt !== tokenCreatedAt) {
                // User was recreated - invalidate token
                token.id = undefined;
                token.email = undefined;
                token.name = undefined;
                token.vendorId = undefined;
                token.role = undefined;
                token.selectedVendorId = undefined;
                token.lastVerified = undefined;
                token.userCreatedAt = undefined;
                return token;
              }
            } else if (dbUser.createdAt) {
              // Store createdAt if not already stored (for existing tokens)
              token.userCreatedAt = dbUser.createdAt instanceof Date
                ? dbUser.createdAt.getTime()
                : new Date(dbUser.createdAt).getTime();
            }

            // Update token with current user data (in case role or vendorId changed)
            // This ensures token data stays in sync with database
            token.email = dbUser.email;
            token.name = dbUser.name || undefined;
            token.vendorId = dbUser.vendorId?.toString();
            token.role = dbUser.role;
            token.lastVerified = now;

            // If selectedVendorId is not set, use primary vendorId
            if (!token.selectedVendorId) {
              token.selectedVendorId = token.vendorId;
            }
          } catch (error: any) {
            // On database error, keep existing token data to avoid blocking valid sessions
            // Only clear token if we're certain the user doesn't exist
            // This handles transient database errors gracefully
            // Only log error in development to avoid spam
            if (process.env.NODE_ENV === "development") {
              console.error("Error verifying user in JWT callback:", error);
              console.error("Error details:", {
                message: error?.message,
                code: error?.code,
                severity: error?.severity,
                detail: error?.detail,
                hint: error?.hint,
                userId: token.id,
                stack: error?.stack,
                // Check for connection-related errors
                isConnectionError:
                  error?.message?.includes("connection") ||
                  error?.message?.includes("timeout") ||
                  error?.message?.includes("ECONNREFUSED") ||
                  error?.code === "ECONNREFUSED" ||
                  error?.code === "ETIMEDOUT",
              });

              // Provide helpful diagnostic information
              if (
                error?.message?.includes("connection") ||
                error?.message?.includes("timeout") ||
                error?.code === "ECONNREFUSED" ||
                error?.code === "ETIMEDOUT"
              ) {
                console.error("\n⚠️  Database connection error detected!");
                console.error("   This usually means:");
                console.error("   1. The database server is not running");
                console.error("   2. DATABASE_URL is incorrect");
                console.error("   3. The database is not accessible from this network");
                console.error("   4. Connection pool is exhausted (check max connections)");
                console.error("\n   To fix:");
                console.error("   - Verify DATABASE_URL is set correctly");
                console.error("   - Check if PostgreSQL is running: brew services list (macOS)");
                console.error("   - Test connection: psql $DATABASE_URL");
              }
            }
            // Don't clear token on error - keep existing data
            // Update lastVerified to prevent immediate retry
            token.lastVerified = now;
          }
        }
      }

      return token;
    },
    async session({ session, token }) {
      // If token is invalid or user doesn't exist, return session with invalid user
      if (!token || !token.id || !token.email) {
        // Return session with user object but no id/email so middleware will reject it
        return {
          ...session,
          user: {
            id: undefined as any,
            email: undefined as any,
            name: undefined,
            role: undefined as any,
            vendorId: undefined,
            selectedVendorId: undefined,
          },
        };
      }

      // Use token data directly (already verified in JWT callback)
      // This avoids double database queries and timing issues
      session.user.id = token.id as string;
      session.user.email = token.email as string;
      session.user.name = token.name as string | undefined;
      session.user.role = token.role as string;
      session.user.vendorId = token.vendorId as string | undefined;
      session.user.selectedVendorId = token.selectedVendorId as string | undefined;
      return session;
    },
  },
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const user = await db.query.users.findFirst({
          where: eq(users.email, credentials.email as string),
        });

        if (!user) {
          return null;
        }

        const isValid = await bcrypt.compare(
          credentials.password as string,
          user.password
        );

        if (!isValid) {
          return null;
        }

        return {
          id: user.id.toString(),
          email: user.email,
          name: user.name || undefined,
          role: user.role,
          vendorId: user.vendorId?.toString(),
          createdAt: user.createdAt instanceof Date
            ? user.createdAt.getTime()
            : user.createdAt
            ? new Date(user.createdAt).getTime()
            : undefined,
        };
      },
    }),
  ],
} satisfies NextAuthConfig;

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);
