package com.example.rate_app

import android.app.admin.DevicePolicyManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

class BootCompletedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return

        val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
        val isOwner = dpm?.isDeviceOwnerApp(context.packageName) == true

        val launchIntent =
            context.packageManager.getLaunchIntentForPackage(context.packageName)
                ?.apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                }

        if (launchIntent != null) {
            try {
                context.startActivity(launchIntent)
                Log.d("BootCompletedReceiver", "App launched after boot (owner=$isOwner)")
            } catch (e: Exception) {
                Log.e("BootCompletedReceiver", "Failed to start app after boot: ${e.message}")
            }
        } else {
            Log.w("BootCompletedReceiver", "Launch intent not found for package ${context.packageName}")
        }
    }
}
