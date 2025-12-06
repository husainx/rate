import 'dart:async';
import 'dart:io';

class AdbService {
  static String? _customAdbPath;
  static String? _cachedAdbPath;
  static String? _lastResolvedAdbPath;

  static const String packageName = 'com.example.rate_app';
  static const String deviceOwnerComponent =
      '$packageName/.DeviceAdminReceiver';
  static const String mainActivity = '$packageName/.MainActivity';

  /// Run an adb command and return the raw process result.
  static Future<ProcessResult> runRaw(
    List<String> args, {
    Duration? timeout,
  }) async {
    final adbPath = await _resolveAdbPath();
    if (adbPath == null) {
      return ProcessResult(0, 127, '', 'adb not found in PATH or SDK');
    }
    _lastResolvedAdbPath = adbPath;

    try {
      return await _runWithTimeout(adbPath, args, timeout);
    } catch (e) {
      // Some macOS setups may raise "Operation not permitted" when executing directly.
      // Also catches other exceptions like ArgumentError.
      try {
        return await _runWithTimeout(adbPath, args, timeout, runInShell: true);
      } catch (nestedError) {
        return ProcessResult(
          0,
          126,
          '',
          'Failed to execute adb at "$adbPath": $e\nFallback error: $nestedError',
        );
      }
    }
  }

  /// Check if ADB is available in PATH.
  static Future<bool> isAdbAvailable() async {
    try {
      final result = await runRaw([
        'version',
      ], timeout: const Duration(seconds: 5));
      return result.exitCode == 0;
    } catch (e) {
      return false;
    }
  }

  /// Wait for device to be connected.
  static Future<bool> waitForDevice({
    Duration timeout = const Duration(seconds: 30),
  }) async {
    try {
      final result = await runRaw(['wait-for-device'], timeout: timeout);
      return result.exitCode == 0;
    } catch (e) {
      return false;
    }
  }

  /// Check if device is connected.
  static Future<bool> isDeviceConnected() async {
    try {
      final result = await runRaw([
        'get-state',
      ], timeout: const Duration(seconds: 3));
      return result.exitCode == 0 &&
          result.stdout.toString().trim() == 'device';
    } catch (e) {
      return false;
    }
  }

  /// Get current device owner raw output (stdout + stderr).
  static Future<String?> getDeviceOwnerRaw() async {
    try {
      final result = await runRaw(['shell', 'dpm', 'get-device-owner']);
      final output = (result.stdout.toString() + result.stderr.toString())
          .trim();
      if (output.isEmpty) {
        return null;
      }
      return output;
    } catch (e) {
      return null;
    }
  }

  /// Install APK file.
  static Future<int> installApk(String apkPath) async {
    try {
      final result = await runRaw(['install', '-r', apkPath]);
      return result.exitCode;
    } catch (e) {
      return -1;
    }
  }

  /// Launch the app.
  static Future<int> launchApp() async {
    try {
      if (mainActivity.isNotEmpty) {
        final result = await runRaw([
          'shell',
          'am',
          'start',
          '-n',
          mainActivity,
        ]);

        if (result.exitCode == 0) {
          return result.exitCode;
        }
      }

      // Fallback to monkey launcher.
      final monkeyResult = await runRaw([
        'shell',
        'monkey',
        '-p',
        packageName,
        '-c',
        'android.intent.category.LAUNCHER',
        '1',
      ]);

      return monkeyResult.exitCode;
    } catch (e) {
      return -1;
    }
  }

  /// Check if app is running.
  static Future<bool> isAppRunning() async {
    try {
      // Try pidof first.
      final pidofResult = await runRaw(['shell', 'pidof', packageName]);

      if (pidofResult.exitCode == 0 &&
          pidofResult.stdout.toString().trim().isNotEmpty) {
        return true;
      }

      // Fallback to ps.
      final psResult = await runRaw([
        'shell',
        'ps | grep -w $packageName | grep -v grep',
      ]);

      return psResult.exitCode == 0 &&
          psResult.stdout.toString().trim().isNotEmpty;
    } catch (e) {
      return false;
    }
  }

  /// Wait for app to start running.
  static Future<bool> waitForApp({
    Duration timeout = const Duration(seconds: 60),
  }) async {
    final startTime = DateTime.now();

    while (DateTime.now().difference(startTime) < timeout) {
      if (await isAppRunning()) {
        return true;
      }

      // Check if device is still connected.
      if (!await isDeviceConnected()) {
        return false;
      }

      await Future.delayed(const Duration(seconds: 2));
    }

    return false;
  }

  /// Set device owner.
  static Future<int> setDeviceOwner() async {
    try {
      final result = await runRaw([
        'shell',
        'dpm',
        'set-device-owner',
        deviceOwnerComponent,
      ]);
      return result.exitCode;
    } catch (e) {
      return -1;
    }
  }

  /// Factory reset (dangerous - requires confirmation).
  static Future<int> factoryReset() async {
    try {
      final result = await runRaw([
        'shell',
        'am',
        'broadcast',
        '-a',
        'android.intent.action.MASTER_CLEAR',
      ]);
      return result.exitCode;
    } catch (e) {
      return -1;
    }
  }

  /// Return a list of connected device IDs with brief descriptors.
  static Future<AdbDevicesResult> listDevices() async {
    try {
      final result = await runRaw(['devices', '-l']);
      final lines = result.stdout.toString().split('\n');
      final devices = <String>[];

      for (final rawLine in lines) {
        final line = rawLine.trim();
        if (line.isEmpty || line.startsWith('List of devices')) {
          continue;
        }
        // Skip offline or unauthorized entries but include the status for visibility.
        devices.add(line);
      }

      final errorText = result.exitCode != 0
          ? (result.stderr.toString().trim().isNotEmpty
                ? result.stderr.toString().trim()
                : 'adb devices returned exit code ${result.exitCode}')
          : null;

      return AdbDevicesResult(devices: devices, error: errorText);
    } catch (e) {
      return AdbDevicesResult(devices: const [], error: e.toString());
    }
  }

  /// Manually override the adb path (leave null/empty to auto-detect).
  static void setCustomAdbPath(String? path) {
    _customAdbPath = _normalizeAdbPath(path);
    _cachedAdbPath = null;
  }

  /// Returns the currently resolved adb path, or null if none was found.
  static Future<String?> currentAdbPath() => _resolveAdbPath();

  /// Last adb path we tried to use (resolved).
  static String? get lastResolvedAdbPath => _lastResolvedAdbPath;

  static Future<String?> _resolveAdbPath() async {
    try {
      if (_customAdbPath != null) {
        if (_isExecutable(_customAdbPath!)) {
          return _customAdbPath;
        }
        // Fall through to auto-detection if custom is invalid.
      }

      if (_cachedAdbPath != null) {
        return _cachedAdbPath;
      }

      final candidates = <String>[];

      String? envPath(String key) {
        final raw = Platform.environment[key];
        if (raw == null || raw.isEmpty) return null;
        return _expandTilde(raw);
      }

      final home = envPath('HOME');
      final androidHome =
          envPath('ANDROID_HOME') ??
          envPath('ANDROID_SDK_ROOT') ??
          (home != null ? '$home/Library/Android/sdk' : null);
      if (androidHome != null) {
        candidates.add('$androidHome/platform-tools/adb');
        candidates.add('$androidHome/platform-tools/adb.exe');
      }

      // Try PATH resolution.
      final whichCmd = Platform.isWindows ? 'where' : 'which';
      try {
        final whichResult = await Process.run(whichCmd, [
          'adb',
        ]).timeout(const Duration(seconds: 2));
        final whichOut =
            (whichResult.stdout.toString() + whichResult.stderr.toString())
                .trim();
        if (whichResult.exitCode == 0 && whichOut.isNotEmpty) {
          candidates.add(whichOut.split('\n').first.trim());
        }
      } catch (_) {
        // Ignore PATH resolution errors.
      }

      // Last resort: just "adb" (may resolve if OS PATH works).
      candidates.add('adb');
      candidates.add('adb.exe');

      for (final candidate in candidates) {
        final normalized = _normalizeAdbPath(candidate);
        if (normalized != null && _isExecutable(normalized)) {
          _cachedAdbPath = normalized;
          return normalized;
        }
      }
    } catch (_) {
      // Fall through to null if anything unexpected happens.
    }

    return null;
  }

  static String _expandTilde(String path) {
    if (path.startsWith('~')) {
      final home = Platform.environment['HOME'] ?? '';
      if (home.isNotEmpty) {
        return path.replaceFirst('~', home);
      }
    }
    return path;
  }

  static bool _isExecutable(String path) {
    try {
      final type = FileSystemEntity.typeSync(path, followLinks: true);
      if (type != FileSystemEntityType.file) {
        return false;
      }
      return File(path).existsSync();
    } catch (_) {
      return false;
    }
  }

  static String? _normalizeAdbPath(String? path) {
    if (path == null) return null;
    var expanded = _expandTilde(path.trim());
    if (expanded.isEmpty) return null;

    try {
      final type = FileSystemEntity.typeSync(expanded, followLinks: true);
      if (type == FileSystemEntityType.directory) {
        final suffix = Platform.isWindows ? 'adb.exe' : 'adb';
        final sep = expanded.endsWith(Platform.pathSeparator)
            ? ''
            : Platform.pathSeparator;
        final inner = '$expanded${sep}$suffix';
        if (File(inner).existsSync()) {
          expanded = inner;
        }
      }
    } catch (_) {
      return null;
    }

    return expanded;
  }

  static Future<ProcessResult> _runWithTimeout(
    String executable,
    List<String> args,
    Duration? timeout, {
    bool runInShell = false,
  }) {
    final future = Process.run(executable, args, runInShell: runInShell);
    if (timeout != null) {
      return future.timeout(
        timeout,
        onTimeout: () => ProcessResult(0, 124, '', 'Command timed out'),
      );
    }
    return future;
  }
}

class AdbDevicesResult {
  const AdbDevicesResult({required this.devices, this.error});

  final List<String> devices;
  final String? error;
}
