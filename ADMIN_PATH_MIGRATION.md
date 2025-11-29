# Admin Path Security Migration

## Overview

The admin interface path has been changed from `/admin` to `/cp` (control panel) for improved security. This makes it harder for attackers to discover the admin interface.

## What Changed

### Default Path
- **Old**: `/admin/*`
- **New**: `/cp/*` (configurable via `ADMIN_BASE_PATH` environment variable)

### Configuration

The admin path is now configurable via the `ADMIN_BASE_PATH` environment variable:

```env
# Default is /cp if not set
ADMIN_BASE_PATH=/cp

# Or use a custom path
ADMIN_BASE_PATH=/dashboard-xyz123
```

### Folder Structure

The folder structure has been renamed to match the new path:
- **Old**: `src/app/(admin)/admin/`
- **New**: `src/app/(admin)/cp/`

**Important**: If you change `ADMIN_BASE_PATH` to a different value, you must rename the folder `src/app/(admin)/cp/` to match your new path (e.g., `src/app/(admin)/dashboard-xyz123/`).

## Updated Files

### Core Configuration
- `src/lib/config/admin-path.ts` - New configuration file with helper functions
- `src/middleware.ts` - Updated to use configurable admin path
- `src/lib/auth.ts` - Updated to use configurable admin path

### Components
- `src/components/layout/admin-layout.tsx` - Navigation uses `adminPath()` helper

### Pages
All admin pages now use the `adminPath()` helper function:
- `src/app/(admin)/cp/login/page.tsx`
- `src/app/(admin)/cp/users/page.tsx`
- `src/app/(admin)/cp/super-admin/*` pages
- All other admin pages

### Home Page
- `src/app/page.tsx` - Updated admin dashboard link

## Helper Functions

Use these helper functions from `@/lib/config/admin-path`:

```typescript
import { adminPath, adminLoginPath, adminRootPath } from "@/lib/config/admin-path";

// Build any admin path
const usersPath = adminPath("/users"); // Returns "/cp/users"

// Get login path
const loginPath = adminLoginPath(); // Returns "/cp/login"

// Get root admin path
const rootPath = adminRootPath(); // Returns "/cp"
```

## Migration Notes

1. **Backward Compatibility**: The middleware still checks for both `/admin` and the new path during transition, but the folder structure has been moved.

2. **API Routes**: API routes remain at `/api/admin/*` - these are not user-facing and don't need to change.

3. **Environment Variables**: Add `ADMIN_BASE_PATH` to your `.env.local` if you want a custom path.

4. **Bookmarks**: Users will need to update their bookmarks from `/admin/*` to `/cp/*`.

## Security Benefits

- **Security through Obscurity**: Non-obvious path makes it harder for attackers to find the admin interface
- **Configurable**: Can be changed per environment without code changes
- **Centralized**: All path references use a single source of truth

## Testing

After deployment:
1. Verify `/cp/login` works
2. Verify `/cp/analytics` works (for vendor admins)
3. Verify `/cp/super-admin/dashboard` works (for super admins)
4. Verify old `/admin/*` paths redirect appropriately
5. Test all navigation links in the admin layout
