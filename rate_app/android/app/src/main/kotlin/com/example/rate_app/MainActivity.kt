package com.example.rate_app

import android.app.role.RoleManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.Manifest
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.MotionEvent
import android.graphics.PixelFormat
import android.graphics.Canvas
import android.util.Log
import android.annotation.SuppressLint
import java.lang.reflect.Method
import android.widget.FrameLayout
import android.widget.EditText
import android.widget.Toast
import android.app.AlertDialog
import android.os.Handler
import android.os.Looper
import android.os.HandlerThread
import java.net.HttpURLConnection
import java.net.URL
import java.io.OutputStreamWriter
import java.io.BufferedReader
import java.io.InputStreamReader
import org.json.JSONObject
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private val CHANNEL = "com.example.rate_app/launcher"
    private var overlayView: View? = null
    private var bottomOverlayView: View? = null
    private var systemOverlayView: ViewGroup? = null
    private var bottomSystemOverlayView: ViewGroup? = null
    private val handler = Handler(Looper.getMainLooper())
    private var hideBarsRunnable: Runnable? = null
    private var vendorId: Int? = null
    private var lockTaskMonitorRunnable: Runnable? = null
    private var pinDialogShowing: Boolean = false
    private var closeSystemDialogsRunnable: Runnable? = null
    private var windowInsetsListener: View.OnApplyWindowInsetsListener? = null

    companion object {
        // Static to survive activity recreation
        var isUnpinning = false
        var wasInLockTaskMode = false
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Check if we need to re-enter lock task (from DeviceAdminReceiver)
        if (intent.getBooleanExtra("reenter_lock_task", false)) {
            handler.postDelayed({
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    try {
                        forceStartLockTask("reenter_from_receiver")
                        wasInLockTaskMode = true
                        Log.d("MainActivity", "Lock task re-entered from onCreate")
                    } catch (e: Exception) {
                        Log.e("MainActivity", "Failed to re-enter lock task in onCreate: ${e.message}")
                    }
                }
            }, 200)
        }
        // If we were asked to handle an unpin attempt, show PIN gate immediately
        if (intent.getBooleanExtra("show_unpin_pin_dialog", false)) {
            handler.post { handleUnpinAttempt("receiver_unpin_request") }
        }

        // Handle deep link intent if app was opened via deep link
        handleDeepLink(intent)

        // Set window flags first
        window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        // Call the combined function
        setKioskMode()

        // Try to disable status bar expansion via StatusBarManager (requires system permissions)
        disableStatusBarExpansion()

        // Add status bar blocker (Keep this for extra security)
        addStatusBarBlocker()

        // Prevent status bar expansion using WindowManager overlay (most effective)
        // Add a small delay to ensure window is fully initialized
        window.decorView.post {
            preventStatusBarExpansion()
            preventNavigationBarExpansion()
        }

        // Add bottom navigation bar blocker
        addNavigationBarBlocker()

        // Set up touch interception at decor view level
        setupTouchInterception()

        // Start aggressive monitoring
        startAggressiveMonitoring()

        // Check device owner status and verify setup
        handler.postDelayed({
            // First verify the setup
            val verification = verifyDeviceAdminSetup()
            Log.d("MainActivity", "Device Admin Setup Verification:")
            Log.d("MainActivity", "  - Receiver exists: ${verification["receiverExists"]}")
            Log.d("MainActivity", "  - XML resource exists: ${verification["xmlResourceExists"]}")
            Log.d("MainActivity", "  - App installed: ${verification["appInstalled"]}")
            Log.d("MainActivity", "  - Component: ${verification["receiverComponent"]}")

            if (verification["ready"] == false) {
                Log.e("MainActivity", "⚠ Device Admin setup incomplete!")
                Log.e("MainActivity", verification["troubleshooting"] as String)
            }

            val isOwner = isDeviceOwner()
            val isProfile = isProfileOwner()
            val isAdmin = isDeviceAdmin()
            val canSet = canSetDeviceOwner()

            Log.d("MainActivity", "Device Owner: $isOwner, Profile Owner: $isProfile, Device Admin: $isAdmin")

            if (isOwner) {
                Log.d("MainActivity", "✓ App is set as Device Owner - full kiosk features available")
            } else if (isProfile) {
                Log.w("MainActivity", "⚠ App is set as Profile Owner (limited features)")
                Log.w("MainActivity", "For full kiosk mode, upgrade to Device Owner:")
                Log.w("MainActivity", "adb shell dpm set-device-owner com.example.rate_app/.DeviceAdminReceiver")
            } else {
                Log.w("MainActivity", "✗ App is NOT set as Device/Profile Owner")
                if (canSet) {
                    Log.w("MainActivity", "Device owner can be set. IMPORTANT: App must be installed and launched first!")
                    Log.w("MainActivity", "1. Device Owner: adb shell dpm set-device-owner com.example.rate_app/.DeviceAdminReceiver")
                    Log.w("MainActivity", "2. Profile Owner: adb shell dpm set-profile-owner com.example.rate_app/.DeviceAdminReceiver")
                } else {
                    Log.w("MainActivity", "Device owner cannot be set (device already has owner or accounts)")
                    Log.w("MainActivity", "Try Profile Owner: adb shell dpm set-profile-owner com.example.rate_app/.DeviceAdminReceiver")
                }
            }
        }, 1000)

        // Try to automatically enable Lock Task Mode (most reliable for kiosk)
        // This requires the app to be set as device owner or have special permissions
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                // Try to start lock task mode automatically
                // Note: This may fail if app doesn't have required permissions
                handler.postDelayed({
                    val isOwner = isDeviceOwner()
                    try {
                        if (isOwner) {
                            // As device owner, we can use setLockTaskPackages for persistent lock task
                            configureLockTaskForOwner()

                            // Start monitoring for unpinning
                            startLockTaskMonitoring()
                        }

                        forceStartLockTask("onCreate_auto")
                        Log.d("MainActivity", "Lock Task Mode requested (Device Owner: $isOwner)")
                    } catch (e: Exception) {
                        wasInLockTaskMode = false
                        Log.w("MainActivity", "Could not start Lock Task Mode automatically: ${e.message}")
                        if (!isOwner) {
                            Log.w("MainActivity", "Lock Task Mode works better with device owner privileges")
                            Log.w("MainActivity", "Set as device owner: adb shell dpm set-device-owner com.example.rate_app/.DeviceAdminReceiver")
                        }
                        Log.w("MainActivity", "Please call startLockTask() from Flutter when ready")
                    }
                }, 500) // Small delay to ensure activity is fully initialized
            }
        } catch (e: Exception) {
            Log.w("MainActivity", "Error attempting to start Lock Task Mode: ${e.message}")
        }
    }

    private fun setKioskMode() {
        val decorView = window.decorView

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            // MODERN APPROACH (API 30+)
            val controller = window.insetsController ?: return

            // Hide the system bars (Status Bar and Navigation Bar)
            controller.hide(android.view.WindowInsets.Type.systemBars())

            // Crucial: Set behavior to only show bars transiently (they disappear immediately)
            controller.systemBarsBehavior =
                android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE

        } else {
            // LEGACY APPROACH (API 19 - 29)
            @Suppress("DEPRECATION")
            decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION // Hide the nav bar
                or View.SYSTEM_UI_FLAG_FULLSCREEN      // Hide the status bar
                or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY // CRUCIAL: Makes bars hide immediately after appearing
            )
        }
    }

    // Disable status bar expansion using StatusBarManager (requires system-level permissions)
    // This works for system apps or device owner apps
    @SuppressLint("WrongConstant", "PrivateApi")
    private fun disableStatusBarExpansion() {
        try {
            val statusBarService = getSystemService("statusbar")
            val statusBarManager = Class.forName("android.app.StatusBarManager")
            val disableMethod: Method

            // Use the correct method name based on API level
            disableMethod = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                // Android 6.0+ uses disable2 method
                statusBarManager.getMethod("disable2", Int::class.java)
            } else {
                // Older versions use disable method
                statusBarManager.getMethod("disable", Int::class.java)
            }

            // The flag to disable expansion
            // These are internal Android constants (not in public API)
            // STATUS_BAR_DISABLE_EXPAND = 0x00010000
            // STATUS_BAR_DISABLE_NOTIFICATION_ICONS = 0x00020000
            // STATUS_BAR_DISABLE_NOTIFICATION_ALERTS = 0x00040000
            val flags = 0x00010000 or  // DISABLE_EXPAND
                       0x00020000 or  // DISABLE_NOTIFICATION_ICONS
                       0x00040000     // DISABLE_NOTIFICATION_ALERTS

            disableMethod.isAccessible = true
            disableMethod.invoke(statusBarService, flags)

            Log.d("MainActivity", "Status bar expansion disabled via StatusBarManager")
        } catch (e: SecurityException) {
            Log.w("MainActivity", "STATUS_BAR permission not granted (requires system app or device owner): ${e.message}")
        } catch (e: NoSuchMethodException) {
            Log.w("MainActivity", "StatusBarManager method not found: ${e.message}")
        } catch (e: Exception) {
            Log.w("MainActivity", "Failed to disable status bar expansion: ${e.message}")
            e.printStackTrace()
        }
    }

    // Source - https://stackoverflow.com/a
    // Posted by David Roman
    // Retrieved 2025-12-03, License - CC BY-SA 3.0
    // NOTE: This overlay approach may not work on all devices/Android versions
    // For true kiosk mode, Lock Task Mode is the most reliable solution
    private fun preventStatusBarExpansion() {
        try {
            val manager = applicationContext.getSystemService(Context.WINDOW_SERVICE) as WindowManager
            val localLayoutParams = WindowManager.LayoutParams().apply {
                // Try TYPE_SYSTEM_ERROR first (works better on some devices)
                // Falls back to TYPE_APPLICATION_OVERLAY on Android 8.0+
                type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    // TYPE_APPLICATION_OVERLAY requires SYSTEM_ALERT_WINDOW permission
                    // Try TYPE_SYSTEM_ERROR if available (requires special permissions)
                    try {
                        @Suppress("DEPRECATION")
                        WindowManager.LayoutParams.TYPE_SYSTEM_ERROR
                    } catch (e: Exception) {
                        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                    }
                } else {
                    @Suppress("DEPRECATION")
                    WindowManager.LayoutParams.TYPE_SYSTEM_ERROR
                }
                gravity = Gravity.TOP or Gravity.START
                x = 0
                y = 0
                flags = (WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                    or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                    or WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
                    or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH)
                // FLAG_NOT_FOCUSABLE prevents stealing focus but view can still receive touches
                width = WindowManager.LayoutParams.MATCH_PARENT

                // Get status bar height
                val resId = resources.getIdentifier("status_bar_height", "dimen", "android")
                val statusBarHeight = if (resId > 0) {
                    resources.getDimensionPixelSize(resId)
                } else {
                    // Fallback to 60dp if status bar height not found
                    (60 * resources.displayMetrics.density).toInt()
                }

                // Make it just slightly taller than status bar for visibility
                height = (statusBarHeight * 1.2).toInt().coerceAtLeast((40 * resources.displayMetrics.density).toInt())

                // Use TRANSPARENT format for invisible overlay
                format = PixelFormat.TRANSPARENT
            }

            val customView = StatusBarBlockerViewGroup(this)
            systemOverlayView = customView

            // Add touch listener to ensure we catch all touches
            customView.setOnTouchListener { view, event ->
                Log.v("StatusBarBlocker", "Touch listener - x=${event.x}, y=${event.y}, action=${event.action}")
                // Immediately hide bars if they appear
                if (view.context is MainActivity) {
                    (view.context as MainActivity).setKioskMode()
                }
                true // Consume all touches
            }

            manager.addView(customView, localLayoutParams)
            Log.d("MainActivity", "Status bar blocker overlay added - width: ${localLayoutParams.width}, height: ${localLayoutParams.height}, type: ${localLayoutParams.type}, x: ${localLayoutParams.x}, y: ${localLayoutParams.y}")

            // Verify it was added
            customView.post {
                Log.d("MainActivity", "Overlay view after post - visibility: ${customView.visibility}, alpha: ${customView.alpha}, width: ${customView.width}, height: ${customView.height}, parent: ${customView.parent}")
                if (customView.parent == null) {
                    Log.e("MainActivity", "Overlay was not added to WindowManager!")
                }
            }
        } catch (e: Exception) {
            Log.e("MainActivity", "Failed to add status bar blocker overlay", e)
            e.printStackTrace()
            // Fallback to regular overlay if WindowManager overlay fails
        }
    }

    private fun addStatusBarBlocker() {
        if (overlayView != null) {
            overlayView?.bringToFront()
            return
        }

        val decorView = window.decorView as ViewGroup

        // Define a height in DP - make it smaller for visibility
        val barrierDp = 40

        // Convert DP to Pixels based on screen density
        val barrierPx = (barrierDp * resources.displayMetrics.density).toInt()

        // Create a transparent view that consumes touches
        overlayView = View(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                barrierPx // Use the calculated, scaled height
            ).apply {
                gravity = Gravity.TOP
            }
            // Make it transparent
            setBackgroundColor(Color.TRANSPARENT)
            isClickable = true
            isFocusable = true

            // Consume all touch events - prevent status bar from being dragged
            setOnTouchListener { _, event ->
                // Intercept all touch events in the status bar area
                when (event.action) {
                    MotionEvent.ACTION_DOWN,
                    MotionEvent.ACTION_MOVE,
                    MotionEvent.ACTION_UP -> {
                        // Immediately hide bars if they appear
                        setKioskMode()
                        true // Consume the event
                    }
                    else -> true
                }
            }
        }

        decorView.addView(overlayView)
        overlayView?.bringToFront()
    }

    private fun addNavigationBarBlocker() {
        if (bottomOverlayView != null) {
            bottomOverlayView?.bringToFront()
            return
        }

        val decorView = window.decorView as ViewGroup

        // Define a height in DP - make it smaller for visibility
        val barrierDp = 40

        // Convert DP to Pixels based on screen density
        val barrierPx = (barrierDp * resources.displayMetrics.density).toInt()

        // Create a transparent view that consumes touches
        bottomOverlayView = View(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                barrierPx // Use the calculated, scaled height
            ).apply {
                gravity = Gravity.BOTTOM
            }
            // Make it transparent
            setBackgroundColor(Color.TRANSPARENT)
            isClickable = true
            isFocusable = true

            // Consume all touch events - prevent navigation bar from being dragged
            setOnTouchListener { _, event ->
                // Intercept all touch events in the navigation bar area
                when (event.action) {
                    MotionEvent.ACTION_DOWN,
                    MotionEvent.ACTION_MOVE,
                    MotionEvent.ACTION_UP -> {
                        // Immediately hide bars if they appear
                        setKioskMode()
                        true // Consume the event
                    }
                    else -> true
                }
            }
        }

        decorView.addView(bottomOverlayView)
        bottomOverlayView?.bringToFront()
    }

    private fun preventNavigationBarExpansion() {
        try {
            val manager = applicationContext.getSystemService(Context.WINDOW_SERVICE) as WindowManager
            val localLayoutParams = WindowManager.LayoutParams().apply {
                type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    try {
                        @Suppress("DEPRECATION")
                        WindowManager.LayoutParams.TYPE_SYSTEM_ERROR
                    } catch (e: Exception) {
                        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                    }
                } else {
                    @Suppress("DEPRECATION")
                    WindowManager.LayoutParams.TYPE_SYSTEM_ERROR
                }
                gravity = Gravity.BOTTOM or Gravity.START
                x = 0
                y = 0
                flags = (WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                    or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                    or WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
                    or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH)
                width = WindowManager.LayoutParams.MATCH_PARENT

                // Get navigation bar height
                val resId = resources.getIdentifier("navigation_bar_height", "dimen", "android")
                val navBarHeight = if (resId > 0) {
                    resources.getDimensionPixelSize(resId)
                } else {
                    (60 * resources.displayMetrics.density).toInt()
                }

                // Make it slightly taller than navigation bar
                height = (navBarHeight * 1.2).toInt().coerceAtLeast((40 * resources.displayMetrics.density).toInt())

                format = PixelFormat.TRANSPARENT
            }

            val customView = StatusBarBlockerViewGroup(this)
            bottomSystemOverlayView = customView

            customView.setOnTouchListener { view, event ->
                Log.v("NavBarBlocker", "Touch listener - x=${event.x}, y=${event.y}, action=${event.action}")
                if (view.context is MainActivity) {
                    (view.context as MainActivity).setKioskMode()
                }
                true
            }

            manager.addView(customView, localLayoutParams)
            Log.d("MainActivity", "Navigation bar blocker overlay added")
        } catch (e: Exception) {
            Log.e("MainActivity", "Failed to add navigation bar blocker overlay", e)
        }
    }

    private fun setupTouchInterception() {
        val decorView = window.decorView as ViewGroup

        // Override touch event handling at the decor view level
        decorView.setOnHierarchyChangeListener(object : ViewGroup.OnHierarchyChangeListener {
            override fun onChildViewAdded(parent: View?, child: View?) {
                // Ensure overlay is always on top when views are added
                overlayView?.bringToFront()
            }

            override fun onChildViewRemoved(parent: View?, child: View?) {
                // Re-ensure overlay is on top
                overlayView?.bringToFront()
            }
        })

        // Intercept touch events at decor view level for top and bottom areas
        decorView.setOnTouchListener { view, event ->
            val screenHeight = resources.displayMetrics.heightPixels
            val barrierDp = 120
            val barrierPx = (barrierDp * resources.displayMetrics.density).toInt()

            if (event.y < barrierPx) {
                // Touch is in status bar area - consume it and hide bars
                setKioskMode()
                true // Consume the event
            } else if (event.y > screenHeight - barrierPx) {
                // Touch is in navigation bar area - consume it and hide bars
                setKioskMode()
                true // Consume the event
            } else {
                false // Let other touches pass through
            }
        }
    }

    private fun startAggressiveMonitoring() {
        // Stop any existing monitoring
        hideBarsRunnable?.let { handler.removeCallbacks(it) }

        // Create aggressive monitoring runnable
        hideBarsRunnable = object : Runnable {
            override fun run() {
                // Continuously hide system bars
                setKioskMode()

                // Ensure overlays are on top
                overlayView?.bringToFront()
                bottomOverlayView?.bringToFront()

                // Check every 50ms for maximum responsiveness
                handler.postDelayed(this, 50)
            }
        }

        // Start monitoring immediately
        hideBarsRunnable?.let { handler.post(it) }

        // Set up window insets listener for immediate response
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            windowInsetsListener = View.OnApplyWindowInsetsListener { view, insets ->
                // If system bars become visible, hide them immediately
                if (insets.isVisible(WindowInsets.Type.systemBars())) {
                    setKioskMode()
                    // Also try to close system dialogs
                    try {
                        val closeIntent = Intent(Intent.ACTION_CLOSE_SYSTEM_DIALOGS)
                        sendBroadcast(closeIntent)
                    } catch (e: Exception) {
                        // Ignore
                    }
                }
                view.onApplyWindowInsets(insets)
            }
            window.decorView.setOnApplyWindowInsetsListener(windowInsetsListener)
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            // Re-apply immersive mode immediately
            setKioskMode()

            // Ensure blockers are on top
            overlayView?.bringToFront()
            bottomOverlayView?.bringToFront()

            // Restart aggressive monitoring
            startAggressiveMonitoring()
        } else {
            // If focus is lost (e.g. status bar pulled down), try to close it immediately
            try {
                val closeIntent = Intent(Intent.ACTION_CLOSE_SYSTEM_DIALOGS)
                sendBroadcast(closeIntent)
            } catch (e: SecurityException) {
                // Expected on Android 12+
            } catch (e: Exception) {
                // Handle other exceptions
            }
            // Immediately re-apply kiosk mode
            handler.postDelayed({ setKioskMode() }, 10)
        }
    }

    override fun onResume() {
        super.onResume()

        // Check if we were in lock task mode and now we're not (unpinning detected)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            val isInLockTaskMode = isInLockTaskMode()

            if (wasInLockTaskMode && !isInLockTaskMode && !isUnpinning) {
                // Lock task mode was lost - force PIN gate before exit
                handleUnpinAttempt("resume_detect")
            } else if (isInLockTaskMode) {
                wasInLockTaskMode = true
            }
        }

        // Aggressively re-apply kiosk mode when resuming
        setKioskMode()
        // Try to disable status bar expansion via StatusBarManager
        disableStatusBarExpansion()
        overlayView?.bringToFront()
        bottomOverlayView?.bringToFront()
        startAggressiveMonitoring()

        // Ensure lock task is active if device owner
        if (isDeviceOwner() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            handler.postDelayed({
                if (!isInLockTaskMode() && !isUnpinning) {
                    try {
                        forceStartLockTask("resume_ensure")
                        Log.d("MainActivity", "Lock task mode re-activated on resume")
                    } catch (e: Exception) {
                        Log.w("MainActivity", "Could not re-activate lock task: ${e.message}")
                    }
                }
            }, 100)
        }
    }

    private fun isInLockTaskMode(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                // Use ActivityManager to check if we're in lock task mode
                val activityManager = getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager
                activityManager.isInLockTaskMode
            } catch (e: Exception) {
                false
            }
        } else {
            // For older versions, assume we're in it if wasInLockTaskMode is true
            wasInLockTaskMode
        }
    }

    private fun configureLockTaskForOwner(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP || !isDeviceOwner()) {
            return false
        }

        return try {
            val devicePolicyManager = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
            val adminComponent = ComponentName(this, DeviceAdminReceiver::class.java)

            // Whitelist this app so lock task starts without the "No thanks" prompt
            try {
                devicePolicyManager.setLockTaskPackages(adminComponent, arrayOf(packageName))
                Log.d("MainActivity", "Lock task packages set for $packageName")
            } catch (e: Exception) {
                Log.w("MainActivity", "Could not set lock task packages: ${e.message}")
            }

            // Harden lock task so the system UI cannot offer an exit path
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    devicePolicyManager.setLockTaskFeatures(
                        adminComponent,
                        DevicePolicyManager.LOCK_TASK_FEATURE_NONE
                    )
                    Log.d("MainActivity", "Lock task features configured (NONE)")
                } catch (e: Exception) {
                    Log.w("MainActivity", "Could not set lock task features: ${e.message}")
                }
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                try {
                    devicePolicyManager.setStatusBarDisabled(adminComponent, true)
                    Log.d("MainActivity", "Status bar disabled via DevicePolicyManager")
                } catch (e: Exception) {
                    Log.w("MainActivity", "Could not disable status bar: ${e.message}")
                }
            }

            devicePolicyManager.isLockTaskPermitted(packageName)
        } catch (e: Exception) {
            Log.e("MainActivity", "Failed to configure lock task packages", e)
            false
        }
    }

    /**
     * Starts lock task mode and re-attempts if the initial request fell back to regular pinning
     * (e.g., when the system shows the "No thanks" dialog). This ensures we always end up in
     * the device-owner locked task state.
     */
    private fun forceStartLockTask(reason: String = "unknown") {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) return

        val permitted = configureLockTaskForOwner()
        closeSystemDialogs("forceStart_before_$reason")

        try {
            startLockTask()
            wasInLockTaskMode = true
            Log.d("MainActivity", "Lock task requested ($reason)")
        } catch (e: Exception) {
            wasInLockTaskMode = false
            Log.e("MainActivity", "Failed to start lock task ($reason): ${e.message}")
        }

        // If we're device owner and permitted, ensure we really entered lock task (skip system prompt path)
        if (isDeviceOwner() && permitted) {
            handler.postDelayed({
                closeSystemDialogs("forceStart_retry_$reason")
                if (!isInLockTaskMode() && !isUnpinning) {
                    try {
                        startLockTask()
                        wasInLockTaskMode = true
                        Log.d("MainActivity", "Lock task re-requested after fallback ($reason)")
                    } catch (e: Exception) {
                        Log.e("MainActivity", "Second attempt to start lock task failed ($reason): ${e.message}")
                    }
                }
            }, 200)
        }

        // Extra suppression of system pin dialog shortly after request
        scheduleCloseSystemDialogs()
    }

    private fun handleUnpinAttempt(reason: String) {
        if (isUnpinning) {
            Log.d("MainActivity", "Unpin attempt ignored because unpinning is allowed ($reason)")
            return
        }
        Log.w("MainActivity", "Unpin attempt detected ($reason)")
        // Re-lock immediately to keep the user in kiosk while we ask for the PIN
        forceStartLockTask("relock_$reason")
        // Avoid stacking multiple dialogs
        if (!pinDialogShowing) {
            handler.post { showPinDialogForUnpin() }
        }
    }

    private fun scheduleCloseSystemDialogs() {
        closeSystemDialogsRunnable?.let { handler.removeCallbacks(it) }
        closeSystemDialogsRunnable = object : Runnable {
            var runs = 0
            override fun run() {
                closeSystemDialogs("scheduled_close")
                runs++
                if (runs < 5) {
                    handler.postDelayed(this, 150)
                }
            }
        }
        handler.post(closeSystemDialogsRunnable!!)
    }

    private fun closeSystemDialogs(reason: String) {
        // This broadcast requires a system-level permission. Skip if we don't have it to avoid
        // noisy Permission Denial logs on user builds. Device-owner/system installs may still allow it.
        val closeDialogsPermission = "android.permission.BROADCAST_CLOSE_SYSTEM_DIALOGS"
        val canBroadcast = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            checkSelfPermission(closeDialogsPermission) == PackageManager.PERMISSION_GRANTED
        } else {
            false
        }
        if (!canBroadcast) {
            return
        }

        try {
            val closeIntent = Intent(Intent.ACTION_CLOSE_SYSTEM_DIALOGS)
            sendBroadcast(closeIntent)
            Log.d("MainActivity", "Sent ACTION_CLOSE_SYSTEM_DIALOGS ($reason)")
        } catch (e: Exception) {
            Log.w("MainActivity", "Failed to close system dialogs ($reason): ${e.message}")
        }
    }

    private fun startLockTaskMonitoring() {
        // Stop any existing monitoring
        lockTaskMonitorRunnable?.let { handler.removeCallbacks(it) }

        // Only monitor if device owner
        if (!isDeviceOwner()) {
            return
        }

        // Create monitoring runnable
        lockTaskMonitorRunnable = object : Runnable {
            override fun run() {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && !isUnpinning) {
                    val isInLockTask = isInLockTaskMode()

                    if (!isInLockTask && wasInLockTaskMode) {
                        // Unpinning detected - lock and ask for PIN
                        handleUnpinAttempt("monitor_detect")
                    } else if (isInLockTask) {
                        wasInLockTaskMode = true
                    }
                }

                // Check every 500ms for rapid detection
                handler.postDelayed(this, 500)
            }
        }

        // Start monitoring
        handler.post(lockTaskMonitorRunnable!!)
        Log.d("MainActivity", "Lock task monitoring started")
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        // User is leaving the app - check if lock task mode was lost
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && wasInLockTaskMode && !isUnpinning) {
            // Delay check to see if we're still in lock task mode
            handler.postDelayed({
                // If we're not unpinning and user left, show PIN dialog
                if (!isUnpinning && wasInLockTaskMode) {
                    Log.d("MainActivity", "User left app - checking lock task mode")
                    showPinDialogForUnpin()
                }
            }, 100)
        }
    }

    override fun onPause() {
        super.onPause()
        // Still try to hide bars even when paused
        setKioskMode()
        // Remove callbacks to prevent leaks during configuration changes
        hideBarsRunnable?.let { handler.removeCallbacks(it) }
        lockTaskMonitorRunnable?.let { handler.removeCallbacks(it) }
        closeSystemDialogsRunnable?.let { handler.removeCallbacks(it) }
    }

    override fun onDestroy() {
        // Clean up monitoring
        hideBarsRunnable?.let { handler.removeCallbacks(it) }
        lockTaskMonitorRunnable?.let { handler.removeCallbacks(it) }
        closeSystemDialogsRunnable?.let { handler.removeCallbacks(it) }

        // Remove window insets listener to prevent memory leak
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            windowInsetsListener?.let {
                window.decorView.setOnApplyWindowInsetsListener(null)
            }
            windowInsetsListener = null
        }

        // Remove WindowManager overlays
        systemOverlayView?.let { view ->
            try {
                val manager = applicationContext.getSystemService(Context.WINDOW_SERVICE) as WindowManager
                manager.removeView(view)
                Log.d("MainActivity", "Status bar blocker overlay removed")
            } catch (e: Exception) {
                Log.e("MainActivity", "Failed to remove status bar blocker overlay", e)
            }
        }
        systemOverlayView = null

        bottomSystemOverlayView?.let { view ->
            try {
                val manager = applicationContext.getSystemService(Context.WINDOW_SERVICE) as WindowManager
                manager.removeView(view)
                Log.d("MainActivity", "Navigation bar blocker overlay removed")
            } catch (e: Exception) {
                Log.e("MainActivity", "Failed to remove navigation bar blocker overlay", e)
            }
        }
        bottomSystemOverlayView = null

        super.onDestroy()
    }

    // Disable back button to prevent minimizing/closing the app in kiosk mode
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // Do nothing - prevent back button from closing/minimizing the app
        // The app can only be exited through the PIN dialog or setup button
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLink(intent)
        if (intent.getBooleanExtra("show_unpin_pin_dialog", false)) {
            handler.post { handleUnpinAttempt("receiver_unpin_request_new_intent") }
        }
    }

    private fun handleDeepLink(intent: Intent?) {
        if (intent == null) return

        val data = intent.data
        if (data != null && data.scheme == "rateapp" && data.host == "provision") {
            // Extract parameters from deep link
            val token = data.getQueryParameter("token")
            val pin = data.getQueryParameter("pin")
            val deviceId = data.getQueryParameter("deviceId")
            val locationId = data.getQueryParameter("locationId")

            Log.d("MainActivity", "Deep link received - token: $token, pin: $pin, deviceId: $deviceId")

            // Store provisioning data to be picked up by Flutter
            val prefs = getSharedPreferences("provisioning", Context.MODE_PRIVATE)
            prefs.edit().apply {
                if (token != null) putString("provisioning_token", token)
                if (pin != null) putString("provisioning_pin", pin)
                if (deviceId != null) putString("provisioning_deviceId", deviceId)
                if (locationId != null) putString("provisioning_locationId", locationId)
                putBoolean("provisioning_pending", true)
                apply()
            }

            // Try to set device owner if not already set
            if (!isDeviceOwner() && !isProfileOwner()) {
                Log.d("MainActivity", "Attempting to set device owner via ADB command")
                // Note: Device owner can only be set via ADB or during setup wizard
                // This is just for logging - actual setup must be done via ADB
            }
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL).setMethodCallHandler { call, result ->
            when (call.method) {
                "getProvisioningData" -> {
                    val prefs = getSharedPreferences("provisioning", Context.MODE_PRIVATE)
                    val hasPending = prefs.getBoolean("provisioning_pending", false)
                    if (hasPending) {
                        val data = mapOf(
                            "token" to (prefs.getString("provisioning_token", null) ?: ""),
                            "pin" to (prefs.getString("provisioning_pin", null) ?: ""),
                            "deviceId" to (prefs.getString("provisioning_deviceId", null) ?: ""),
                            "locationId" to (prefs.getString("provisioning_locationId", null) ?: ""),
                        )
                        // Clear the pending flag
                        prefs.edit().putBoolean("provisioning_pending", false).apply()
                        result.success(data)
                    } else {
                        result.success(null)
                    }
                }
                "isDefaultLauncher" -> {
                    val isDefault = isDefaultLauncher()
                    result.success(isDefault)
                }
                "openLauncherSettings" -> {
                    openLauncherSettings()
                    result.success(null)
                }
                "startLockTask" -> {
                    isUnpinning = false // Reset unpinning flag
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        forceStartLockTask("flutter_channel")
                        // Start monitoring if device owner
                        if (isDeviceOwner()) {
                            startLockTaskMonitoring()
                        }
                    }
                    result.success(null)
                }
                "stopLockTask" -> {
                    // Require PIN to stop lock task
                    showPinDialogForUnpin()
                    result.success(null)
                }
                "stopLockTaskDirectly" -> {
                    // Stop lock task without PIN verification (for safe entry PIN)
                    isUnpinning = true

                    // Stop monitoring to prevent re-entering lock task
                    lockTaskMonitorRunnable?.let { handler.removeCallbacks(it) }
                    lockTaskMonitorRunnable = null

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        try {
                            stopLockTask()
                            wasInLockTaskMode = false
                            Log.d("MainActivity", "Lock task stopped directly (safe entry PIN)")
                        } catch (e: Exception) {
                            Log.e("MainActivity", "Failed to stop lock task directly: ${e.message}")
                        }
                    }
                    result.success(null)
                }
                "clearDefaultLauncher" -> {
                    clearDefaultLauncher()
                    result.success(null)
                }
                "setVendorId" -> {
                    vendorId = call.argument<Int>("vendorId")
                    result.success(null)
                }
                "getVendorId" -> {
                    result.success(vendorId)
                }
                "isDeviceOwner" -> {
                    val isOwner = isDeviceOwner()
                    result.success(isOwner)
                }
                "isDeviceAdmin" -> {
                    val isAdmin = isDeviceAdmin()
                    result.success(isAdmin)
                }
                "isProfileOwner" -> {
                    val isProfile = isProfileOwner()
                    result.success(isProfile)
                }
                "canSetDeviceOwner" -> {
                    val canSet = canSetDeviceOwner()
                    result.success(canSet)
                }
                "getDeviceOwnerSetupInstructions" -> {
                    val instructions = getDeviceOwnerSetupInstructions()
                    result.success(instructions)
                }
                "verifyDeviceAdminSetup" -> {
                    val verification = verifyDeviceAdminSetup()
                    result.success(verification)
                }
                "getDeviceOwnerCommand" -> {
                    val command = getDeviceOwnerCommand()
                    result.success(command)
                }
                "getProfileOwnerCommand" -> {
                    val command = getProfileOwnerCommand()
                    result.success(command)
                }
                "isInLockTaskMode" -> {
                    result.success(isInLockTaskMode())
                }
                else -> {
                    result.notImplemented()
                }
            }
        }
    }

    private fun showPinDialogForUnpin() {
        if (pinDialogShowing) {
            return
        }
        if (vendorId == null) {
            // Try to get vendorId from Flutter
            handler.post {
                Toast.makeText(this, "Vendor ID not set. Cannot verify PIN.", Toast.LENGTH_SHORT).show()
                // Re-enter lock task mode if we're in it
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    try {
                        forceStartLockTask("pin_dialog_vendor_missing")
                    } catch (e: Exception) {
                        Log.e("MainActivity", "Failed to re-enter lock task", e)
                    }
                }
            }
            return
        }

        pinDialogShowing = true
        val pinInput = EditText(this).apply {
            hint = "Enter PIN"
            inputType = android.text.InputType.TYPE_CLASS_NUMBER or android.text.InputType.TYPE_NUMBER_VARIATION_PASSWORD
        }

        AlertDialog.Builder(this)
            .setTitle("Enter PIN to Exit Kiosk Mode")
            .setMessage("Please enter the PIN to unpin from kiosk mode")
            .setView(pinInput)
            .setPositiveButton("Verify") { _, _ ->
                val pin = pinInput.text.toString()
                if (pin.isNotEmpty()) {
                    verifyPinAndUnpin(pin)
                } else {
                    Toast.makeText(this, "PIN cannot be empty", Toast.LENGTH_SHORT).show()
                    // Re-enter lock task mode
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        try {
                            forceStartLockTask("pin_dialog_empty")
                        } catch (e: Exception) {
                            Log.e("MainActivity", "Failed to re-enter lock task", e)
                        }
                    }
                }
            }
            .setNegativeButton("Cancel") { _, _ ->
                // Re-enter lock task mode
                isUnpinning = false
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    try {
                        forceStartLockTask("pin_dialog_cancel")
                    } catch (e: Exception) {
                        Log.e("MainActivity", "Failed to re-enter lock task", e)
                    }
                }
            }
            .setCancelable(false)
            .setOnDismissListener { pinDialogShowing = false }
            .show()
    }

    private fun verifyPinAndUnpin(pin: String) {
        // Show loading
        val loadingDialog = AlertDialog.Builder(this)
            .setTitle("Verifying PIN...")
            .setMessage("Please wait")
            .setCancelable(false)
            .create()
        loadingDialog.show()

        // Verify PIN on background thread
        Thread {
            try {
                val isValid = verifyPinApi(vendorId!!, pin)
                handler.post {
                    loadingDialog.dismiss()
                    if (isValid) {
                        // PIN is valid - allow unpinning
                        isUnpinning = true
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                            try {
                                stopLockTask()
                                Toast.makeText(this, "Kiosk mode disabled", Toast.LENGTH_SHORT).show()
                            } catch (e: Exception) {
                                Log.e("MainActivity", "Failed to stop lock task", e)
                                Toast.makeText(this, "Failed to exit kiosk mode", Toast.LENGTH_SHORT).show()
                            }
                        }
                    } else {
                        // PIN is invalid - re-enter lock task mode
                        Toast.makeText(this, "Invalid PIN", Toast.LENGTH_SHORT).show()
                        isUnpinning = false
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                            try {
                                forceStartLockTask("pin_dialog_invalid")
                            } catch (e: Exception) {
                                Log.e("MainActivity", "Failed to re-enter lock task", e)
                            }
                        }
                    }
                }
            } catch (e: Exception) {
                handler.post {
                    loadingDialog.dismiss()
                    Log.e("MainActivity", "Error verifying PIN", e)
                    Toast.makeText(this, "Error verifying PIN: ${e.message}", Toast.LENGTH_SHORT).show()
                    // Re-enter lock task mode on error
                    isUnpinning = false
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        try {
                            forceStartLockTask("pin_dialog_error")
                        } catch (ex: Exception) {
                            Log.e("MainActivity", "Failed to re-enter lock task", ex)
                        }
                    }
                }
            }
        }.start()
    }

    private fun verifyPinApi(vendorId: Int, pin: String): Boolean {
        try {
            // Get API base URL from Flutter or use default
            val apiBaseUrl = "http://192.168.100.190:3000" // TODO: Get from Flutter config
            val url = URL("$apiBaseUrl/api/vendors/verify-pin")
            val connection = url.openConnection() as HttpURLConnection
            connection.requestMethod = "POST"
            connection.setRequestProperty("Content-Type", "application/json")
            connection.doOutput = true

            val jsonBody = JSONObject().apply {
                put("vendorId", vendorId)
                put("pin", pin)
            }

            OutputStreamWriter(connection.outputStream).use { writer ->
                writer.write(jsonBody.toString())
                writer.flush()
            }

            val responseCode = connection.responseCode
            if (responseCode == 200) {
                BufferedReader(InputStreamReader(connection.inputStream)).use { reader ->
                    val response = reader.readText()
                    val jsonResponse = JSONObject(response)
                    return jsonResponse.optBoolean("valid", false)
                }
            } else {
                Log.e("MainActivity", "PIN verification failed with code: $responseCode")
                return false
            }
        } catch (e: Exception) {
            Log.e("MainActivity", "Error calling PIN verification API", e)
            throw e
        }
    }

    private fun isDeviceOwner(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            try {
                val devicePolicyManager = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
                val adminComponent = ComponentName(this, DeviceAdminReceiver::class.java)
                devicePolicyManager.isDeviceOwnerApp(packageName)
            } catch (e: Exception) {
                Log.e("MainActivity", "Error checking device owner status", e)
                false
            }
        } else {
            false
        }
    }

    private fun isDeviceAdmin(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            try {
                val devicePolicyManager = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
                val adminComponent = ComponentName(this, DeviceAdminReceiver::class.java)
                devicePolicyManager.isAdminActive(adminComponent)
            } catch (e: Exception) {
                Log.e("MainActivity", "Error checking device admin status", e)
                false
            }
        } else {
            false
        }
    }

    private fun isProfileOwner(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            try {
                val devicePolicyManager = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
                val adminComponent = ComponentName(this, DeviceAdminReceiver::class.java)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    devicePolicyManager.isProfileOwnerApp(packageName)
                } else {
                    // For older versions, check if admin is active and not device owner
                    devicePolicyManager.isAdminActive(adminComponent) && !isDeviceOwner()
                }
            } catch (e: Exception) {
                Log.e("MainActivity", "Error checking profile owner status", e)
                false
            }
        } else {
            false
        }
    }

    private fun canSetDeviceOwner(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            try {
                // A device can only have one device owner, and it can only be set on a fresh device
                // If we're already device owner or profile owner, we can't set it again
                // If we're not, we might be able to set it (though it could still fail if another app is owner)
                val devicePolicyManager = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager

                // Check if we're already device owner
                val isAlreadyDeviceOwner = devicePolicyManager.isDeviceOwnerApp(packageName)

                // Check if we're already profile owner
                val isAlreadyProfileOwner = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    devicePolicyManager.isProfileOwnerApp(packageName)
                } else {
                    false
                }

                // We can set device owner if we're not already device owner or profile owner
                // Note: This doesn't guarantee it will work - the device must be fresh (no other owner, no user accounts)
                !isAlreadyDeviceOwner && !isAlreadyProfileOwner
            } catch (e: Exception) {
                Log.e("MainActivity", "Error checking if device owner can be set", e)
                false
            }
        } else {
            false
        }
    }

    private fun verifyDeviceAdminSetup(): Map<String, Any> {
        val adminComponent = ComponentName(this, DeviceAdminReceiver::class.java)
        val receiverExists = try {
            packageManager.getReceiverInfo(adminComponent, PackageManager.GET_META_DATA) != null
        } catch (e: Exception) {
            false
        }

        val xmlExists = try {
            val resId = resources.getIdentifier("device_admin", "xml", packageName)
            resId > 0
        } catch (e: Exception) {
            false
        }

        val isInstalled = try {
            packageManager.getPackageInfo(packageName, 0) != null
        } catch (e: Exception) {
            false
        }

        return mapOf(
            "receiverExists" to receiverExists,
            "xmlResourceExists" to xmlExists,
            "appInstalled" to isInstalled,
            "receiverComponent" to adminComponent.flattenToString(),
            "packageName" to packageName,
            "ready" to (receiverExists && xmlExists && isInstalled),
            "troubleshooting" to if (!receiverExists || !xmlExists || !isInstalled) {
                """
                Troubleshooting steps:
                1. Ensure app is installed: adb install -r <apk-path>
                2. Launch the app at least once to register the receiver
                3. Verify receiver exists: adb shell dumpsys package $packageName | grep DeviceAdminReceiver
                4. Then try: adb shell dpm set-device-owner $packageName/.DeviceAdminReceiver
                """.trimIndent()
            } else {
                "Setup looks correct. Try setting device owner now."
            }
        )
    }

    private fun getDeviceOwnerCommand(): String {
        val adminComponent = ComponentName(this, DeviceAdminReceiver::class.java)
        return "adb shell dpm set-device-owner ${adminComponent.flattenToString()}"
    }

    private fun getProfileOwnerCommand(): String {
        val adminComponent = ComponentName(this, DeviceAdminReceiver::class.java)
        return "adb shell dpm set-profile-owner ${adminComponent.flattenToString()}"
    }

    private fun getDeviceOwnerSetupInstructions(): Map<String, Any> {
        val adminComponent = ComponentName(this, DeviceAdminReceiver::class.java)
        val fullComponentName = adminComponent.flattenToString()

        val methods = mapOf(
            "method1_adb" to mapOf(
                "name" to "ADB Command (Standard Method)",
                "command" to getDeviceOwnerCommand(),
                "commandShort" to "adb shell dpm set-device-owner com.example.rate_app/.DeviceAdminReceiver",
                "requirements" to "Device must be factory reset OR have no user accounts. App must be installed first.",
                "steps" to listOf(
                    "CRITICAL: Install and launch the app at least once (so system knows about DeviceAdminReceiver)",
                    "Factory reset the device (or ensure no user accounts exist)",
                    "Install the app: adb install -r <path-to-apk>",
                    "Launch the app once to register the receiver (open the app)",
                    "Wait a few seconds for receiver to be registered",
                    "Enable USB debugging",
                    "Connect device to computer via USB",
                    "Run: ${getDeviceOwnerCommand()}",
                    "Or use short form: adb shell dpm set-device-owner com.example.rate_app/.DeviceAdminReceiver",
                    "Verify with: adb shell dpm list-owners"
                ),
                "pros" to listOf("Simple", "Works on any device", "No additional setup"),
                "cons" to listOf("Requires factory reset", "Needs USB debugging", "Manual process"),
                "troubleshooting" to """
                    If you get 'Unknown admin' error:
                    1. Ensure app is installed: adb shell pm list packages | grep rate_app
                    2. Launch the app manually (open it on device)
                    3. Wait 5-10 seconds for receiver registration
                    4. Verify receiver: adb shell dumpsys package $packageName | grep -A 5 DeviceAdminReceiver
                    5. Try the command again

                    Alternative: Use full component name format:
                    adb shell dpm set-device-owner $fullComponentName
                """.trimIndent()
            ),
            "method2_profile_owner" to mapOf(
                "name" to "Profile Owner (Alternative - Easier Setup)",
                "command" to "adb shell dpm set-profile-owner com.example.rate_app/.DeviceAdminReceiver",
                "requirements" to "Can be set on existing device with user account (less powerful than device owner). App must be installed first.",
                "steps" to listOf(
                    "IMPORTANT: Install and launch the app at least once (so system knows about DeviceAdminReceiver)",
                    "Install the app: adb install -r <path-to-apk>",
                    "Launch the app once to register the receiver",
                    "Enable USB debugging",
                    "Connect device to computer via USB",
                    "Run: adb shell dpm set-profile-owner com.example.rate_app/.DeviceAdminReceiver",
                    "Verify with: adb shell dpm list-owners"
                ),
                "pros" to listOf("No factory reset needed", "Works on existing devices", "Easier setup"),
                "cons" to listOf("Less powerful than device owner", "Some features may not work", "User can remove profile"),
                "note" to "If you get 'Unknown admin' error, ensure app is installed and launched at least once"
            ),
            "method3_nfc" to mapOf(
                "name" to "NFC Provisioning (Enterprise)",
                "description" to "Use NFC to provision device during setup wizard",
                "requirements" to "Device in setup wizard, NFC-enabled provisioning device",
                "steps" to listOf(
                    "Create NFC provisioning payload with your app as device owner",
                    "Use NFC-enabled device to send payload during setup",
                    "Device will be automatically configured"
                ),
                "pros" to listOf("No ADB needed", "Scalable for multiple devices", "Enterprise-friendly"),
                "cons" to listOf("Requires NFC hardware", "Complex setup", "Needs provisioning device")
            ),
            "method4_qr_code" to mapOf(
                "name" to "QR Code Provisioning (Android Enterprise)",
                "description" to "Use QR code during device setup",
                "requirements" to "Device in setup wizard, QR code with provisioning data",
                "steps" to listOf(
                    "Generate QR code with device owner provisioning data",
                    "Scan QR code during device setup wizard",
                    "Device will be automatically configured"
                ),
                "pros" to listOf("No ADB needed", "Scalable", "Easy to deploy"),
                "cons" to listOf("Requires setup wizard", "Complex QR generation", "Enterprise setup needed")
            ),
            "method5_emm" to mapOf(
                "name" to "Enterprise Mobility Management (EMM/MDM)",
                "description" to "Use enterprise MDM solution like Google Workspace, Microsoft Intune, etc.",
                "requirements" to "EMM/MDM account, device enrollment",
                "steps" to listOf(
                    "Set up EMM/MDM solution (Google Workspace, Intune, etc.)",
                    "Enroll device in EMM",
                    "Configure your app as device owner via EMM policy",
                    "Push configuration to device"
                ),
                "pros" to listOf("Centralized management", "Remote configuration", "Enterprise-grade"),
                "cons" to listOf("Requires EMM subscription", "Complex setup", "May have costs")
            ),
            "method6_testdpc" to mapOf(
                "name" to "TestDPC Method (Temporary Testing)",
                "description" to "Use Google's TestDPC app to set device owner, then transfer",
                "requirements" to "TestDPC app, factory reset device",
                "steps" to listOf(
                    "Install TestDPC from Play Store",
                    "Set TestDPC as device owner via ADB",
                    "Use TestDPC to set your app as device owner",
                    "Remove TestDPC"
                ),
                "pros" to listOf("Good for testing", "Visual interface"),
                "cons" to listOf("Complex process", "Not for production", "May not work on all devices")
            )
        )

        return mapOf(
            "packageName" to packageName,
            "receiverClass" to "com.example.rate_app.DeviceAdminReceiver",
            "fullComponentName" to fullComponentName,
            "shortComponentName" to "$packageName/.DeviceAdminReceiver",
            "methods" to methods,
            "recommended" to "method1_adb",
            "note" to "Device Owner requires factory reset. Profile Owner is easier but less powerful. IMPORTANT: App must be installed and launched before setting as owner.",
            "quickStart" to """
                Quick Start (if getting 'Unknown admin' error):
                1. Install app: adb install -r <apk-path>
                2. Launch app on device (open it)
                3. Wait 5 seconds
                4. Run: adb shell dpm set-device-owner $fullComponentName
            """.trimIndent()
        )
    }

    private fun isDefaultLauncher(): Boolean {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val resolveInfo = packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
        val currentPackage = packageName
        val defaultPackage = resolveInfo?.activityInfo?.packageName
        return currentPackage == defaultPackage
    }

    private fun clearDefaultLauncher() {
        // Clear the default launcher preference to force chooser dialog
        try {
            packageManager.clearPackagePreferredActivities(packageName)
        } catch (e: Exception) {
            // May not have permission, continue anyway
        }
    }

    private fun openLauncherSettings() {
        // Method 0: RoleManager for Android 10+ (Q) - The modern standard way
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                val roleManager = getSystemService(Context.ROLE_SERVICE) as RoleManager
                if (roleManager.isRoleAvailable(RoleManager.ROLE_HOME) && !roleManager.isRoleHeld(RoleManager.ROLE_HOME)) {
                    val intent = roleManager.createRequestRoleIntent(RoleManager.ROLE_HOME)
                    startActivityForResult(intent, 1) // Request code doesn't strictly matter here as we don't handle result yet
                    return
                }
            } catch (e: Exception) {
                // Fallback to older methods if RoleManager fails
            }
        }

        // Clear any existing default to help show chooser later (for older Androids)
        clearDefaultLauncher()

        // Method 1: Open home settings directly (Android 5.0+)
        try {
            val intent = Intent(android.provider.Settings.ACTION_HOME_SETTINGS).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            startActivity(intent)
            return
        } catch (e: Exception) {
            // Continue to next method
        }

        // Method 2: Open default apps settings (Android 7.0+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                val intent = Intent(android.provider.Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                startActivity(intent)
                return
            } catch (e: Exception) {
                // Continue to next method
            }
        }

        // Method 3: Open app details settings (Usually has a 'Home app' or 'Browser app' section)
        try {
            val intent = Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = android.net.Uri.parse("package:$packageName")
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            startActivity(intent)
            return
        } catch (e: Exception) {
            // Continue to next method
        }

        // Method 4: Fallback - Open general settings
        try {
            val intent = Intent(android.provider.Settings.ACTION_SETTINGS).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            startActivity(intent)
        } catch (e: Exception) {
            // If all methods fail, do nothing
        }
    }
}

// Custom ViewGroup to intercept touch events in status bar area
// Source - https://stackoverflow.com/a
// Posted by David Roman
// Retrieved 2025-12-03, License - CC BY-SA 3.0
class StatusBarBlockerViewGroup(context: Context) : ViewGroup(context) {

    init {
        // Make it transparent
        setBackgroundColor(Color.TRANSPARENT)
        setWillNotDraw(false) // Allow drawing
        isClickable = true
        isFocusable = true
        isFocusableInTouchMode = true
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        // No layout needed for this overlay
    }

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        Log.v("StatusBarBlocker", "**********Dispatch touch event at x=${ev.x}, y=${ev.y}, action=${ev.action}")
        // Intercept all touch events at the dispatch level
        return true // Consume all events
    }

    override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
        Log.v("StatusBarBlocker", "**********Intercepted touch event at x=${ev.x}, y=${ev.y}, action=${ev.action}")
        // Intercept all touch events to prevent status bar expansion
        return true
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        Log.v("StatusBarBlocker", "**********Touch event consumed at x=${event.x}, y=${event.y}, action=${event.action}")
        // Consume all touch events
        return true
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        // Transparent overlay - no drawing needed
        Log.d("StatusBarBlocker", "Overlay drawn - width: $width, height: $height, background: ${background}")
    }
}
