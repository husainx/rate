package com.example.rate_app

import android.app.admin.DeviceAdminReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

class DeviceAdminReceiver : DeviceAdminReceiver() {

    override fun onEnabled(context: Context, intent: Intent) {
        super.onEnabled(context, intent)
        Log.d("DeviceAdminReceiver", "Device admin enabled")
    }

    override fun onDisabled(context: Context, intent: Intent) {
        super.onDisabled(context, intent)
        Log.d("DeviceAdminReceiver", "Device admin disabled")
    }

    override fun onLockTaskModeEntering(context: Context, intent: Intent, pkg: String) {
        super.onLockTaskModeEntering(context, intent, pkg)
        Log.d("DeviceAdminReceiver", "Lock task mode entering: $pkg")
    }

    override fun onLockTaskModeExiting(context: Context, intent: Intent) {
        super.onLockTaskModeExiting(context, intent)
        Log.w("DeviceAdminReceiver", "⚠️ Lock task mode exiting - attempting to prevent...")

        // If app explicitly allowed unpinning (safe exit), don't intercept
        if (MainActivity.isUnpinning) {
            Log.d("DeviceAdminReceiver", "Unpin allowed by app state, skipping interception")
            return
        }

        // Route unpin attempts through the app so it can require a PIN before allowing exit
        try {
            val packageManager = context.packageManager
            val launchIntent = packageManager.getLaunchIntentForPackage(context.packageName)
            launchIntent?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            launchIntent?.putExtra("reenter_lock_task", true)
            launchIntent?.putExtra("show_unpin_pin_dialog", true)
            context.startActivity(launchIntent)
            Log.d("DeviceAdminReceiver", "MainActivity restarted to enforce PIN on unpin")
        } catch (e: Exception) {
            Log.e("DeviceAdminReceiver", "Failed to route unpin attempt: ${e.message}")
        }
    }
}
