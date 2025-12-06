import 'package:flutter/services.dart';

class LauncherService {
  static const MethodChannel _channel = MethodChannel(
    'com.example.rate_app/launcher',
  );

  /// Check if this app is set as the default launcher/home app
  static Future<bool> isDefaultLauncher() async {
    try {
      final result = await _channel.invokeMethod<bool>('isDefaultLauncher');
      return result ?? false;
    } catch (e) {
      // If method not available or error, assume false
      return false;
    }
  }

  /// Open the launcher selection settings
  static Future<void> openLauncherSettings() async {
    try {
      await _channel.invokeMethod('openLauncherSettings');
    } catch (e) {
      // Handle error silently
    }
  }

  /// Start screen pinning (Lock Task mode)
  static Future<void> startLockTask() async {
    try {
      await _channel.invokeMethod('startLockTask');
    } catch (e) {
      // Handle error silently
    }
  }

  /// Stop screen pinning
  static Future<void> stopLockTask() async {
    try {
      await _channel.invokeMethod('stopLockTask');
    } catch (e) {
      // Handle error silently
    }
  }

  /// Stop screen pinning directly without PIN verification (for safe entry PIN)
  static Future<void> stopLockTaskDirectly() async {
    try {
      await _channel.invokeMethod('stopLockTaskDirectly');
    } catch (e) {
      // Handle error silently
    }
  }

  /// Clear the default launcher setting for this app
  static Future<void> clearDefaultLauncher() async {
    try {
      await _channel.invokeMethod('clearDefaultLauncher');
    } catch (e) {
      // Handle error silently
    }
  }

  /// Provide vendorId to native side so PIN verification can be enforced on unpin attempts
  static Future<void> setVendorId(int vendorId) async {
    try {
      await _channel.invokeMethod('setVendorId', {'vendorId': vendorId});
    } catch (e) {
      // Handle error silently
    }
  }

  /// Check if the app is currently in lock task (kiosk) mode
  static Future<bool> isInLockTaskMode() async {
    try {
      final result = await _channel.invokeMethod<bool>('isInLockTaskMode');
      return result ?? false;
    } catch (_) {
      return false;
    }
  }

  /// Get provisioning data from deep link (if app was opened via provisioning QR)
  static Future<Map<String, String>?> getProvisioningData() async {
    try {
      final result = await _channel.invokeMethod<Map<dynamic, dynamic>>(
        'getProvisioningData',
      );
      if (result == null) return null;
      // Convert dynamic map to String map
      return result.map(
        (key, value) => MapEntry(key.toString(), value.toString()),
      );
    } catch (e) {
      // Handle error silently
      return null;
    }
  }

  /// Check if the app is running as Device Owner
  static Future<bool> isDeviceOwner() async {
    try {
      final result = await _channel.invokeMethod<bool>('isDeviceOwner');
      return result ?? false;
    } catch (e) {
      // If method not available or error, assume false
      return false;
    }
  }

  /// Check if the app is running as Device Admin
  static Future<bool> isDeviceAdmin() async {
    try {
      final result = await _channel.invokeMethod<bool>('isDeviceAdmin');
      return result ?? false;
    } catch (e) {
      // If method not available or error, assume false
      return false;
    }
  }

  /// Check if the app is in Device Owner or Device Admin mode
  /// In these modes, the app doesn't need to be set as default launcher
  static Future<bool> isDeviceOwnerOrAdmin() async {
    try {
      final isOwner = await isDeviceOwner();
      if (isOwner) return true;
      final isAdmin = await isDeviceAdmin();
      return isAdmin;
    } catch (e) {
      return false;
    }
  }
}
