# Admin Routes Documentation

## Overview
All admin routes are protected by authentication middleware. Unauthenticated users are automatically redirected to `/admin/login`.

## Redirect Behavior

### When visiting `/admin`:
- **Not logged in** → Redirects to `/admin/login`
- **Logged in as super_admin** → Redirects to `/admin/super-admin/dashboard`
- **Logged in as regular admin** → Redirects to `/admin/dashboard`

### When visiting `/admin/login`:
- **Already logged in** → Redirects to `/admin/dashboard`

## Admin Routes

### Public Routes
- `/admin/login` - Login page (redirects to dashboard if already logged in)

### Vendor Admin Routes
These routes are accessible to regular admins (users with a vendorId):

1. **Dashboard**
   - `/admin/dashboard` - Main dashboard with stats and charts

2. **Devices**
   - `/admin/devices` - List all devices for the vendor
   - `/admin/devices/new` - Create a new device
   - `/admin/devices/edit/[id]` - Edit a device

3. **Locations**
   - `/admin/locations` - List all locations for the vendor
   - `/admin/locations/new` - Create a new location
   - `/admin/locations/edit/[id]` - Edit a location

4. **Location Types**
   - `/admin/location-types` - Manage location types

5. **Ratings**
   - `/admin/ratings` - View all ratings for the vendor

6. **Reports**
   - `/admin/reports` - Generate and export reports

7. **Vendors**
   - `/admin/vendors` - View vendor information (own vendor only)

### Super Admin Routes
These routes are only accessible to users with `role === "super_admin"`:

1. **Super Admin Dashboard**
   - `/admin/super-admin/dashboard` - Super admin dashboard with system-wide stats

2. **Vendors Management**
   - `/admin/super-admin/vendors` - Manage all vendors

3. **Users Management**
   - `/admin/super-admin/users` - Manage all users

4. **Locations Management**
   - `/admin/super-admin/locations` - View all locations across all vendors

5. **Devices Management**
   - `/admin/super-admin/devices` - View all devices across all vendors

## API Routes

All admin API routes require authentication. Public API routes (device endpoints, rating submissions) use device tokens instead of user authentication.

### Protected Admin API Routes
- `/api/devices/*` (except `/api/devices/heartbeat` and `/api/devices/pair`)
- `/api/locations/*`
- `/api/location-types/*`
- `/api/ratings` (GET only, POST is public)
- `/api/vendors/*`
- `/api/super-admin/*`

### Public API Routes (use device tokens)
- `/api/auth/*` - NextAuth authentication endpoints
- `/api/devices/heartbeat` - Device heartbeat (uses device token)
- `/api/devices/pair` - Device pairing (uses pairing token)
- `/api/ratings` (POST only) - Rating submission (uses device token)

## Middleware Protection

The middleware (`src/middleware.ts`) protects:
- All routes starting with `/admin/*` (except `/admin/login` for unauthenticated users)
- All API routes starting with `/api/*` (except public routes listed above)

## Navigation

The admin layout automatically shows different navigation menus based on user role:

### Super Admin Navigation
- Super Admin Dashboard
- Vendors
- Users
- Locations
- Devices

### Vendor Admin Navigation
- Dashboard
- Devices
- Locations
- Location Types
- Ratings
- Reports
