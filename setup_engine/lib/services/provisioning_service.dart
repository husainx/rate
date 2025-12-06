import 'dart:async';
import 'package:setup_engine/services/adb_service.dart';

enum ProvisioningStep {
  checkingAdb,
  waitingForDevice,
  checkingDeviceOwner,
  installingApk,
  launchingApp,
  waitingForApp,
  settingDeviceOwner,
  complete,
  error,
}

class ProvisioningService {
  final _stepController = StreamController<ProvisioningStep>.broadcast();
  final _messageController = StreamController<String>.broadcast();
  final _progressController = StreamController<double>.broadcast();
  final _logController = StreamController<String>.broadcast();

  Stream<ProvisioningStep> get stepStream => _stepController.stream;
  Stream<String> get messageStream => _messageController.stream;
  Stream<double> get progressStream => _progressController.stream;
  Stream<String> get logStream => _logController.stream;

  String? _errorMessage;
  String? get errorMessage => _errorMessage;

  void _log(String message) {
    _logController.add(message);
  }

  Future<int> _runAdb(List<String> args) async {
    _log('Running: adb ${args.join(' ')}');
    try {
      final result = await AdbService.runRaw(args);
      final stdoutText = result.stdout.toString().trim();
      final stderrText = result.stderr.toString().trim();

      if (stdoutText.isNotEmpty) {
        _log('OUT: $stdoutText');
      }
      if (stderrText.isNotEmpty) {
        _log('ERR: $stderrText');
      }

      return result.exitCode;
    } catch (e) {
      _log('ERROR running adb: $e');
      return -1;
    }
  }

  Future<bool> provisionDevice(
    String apkPath, {
    bool factoryReset = false,
  }) async {
    try {
      _errorMessage = null;

      // Step 1: Check ADB availability
      _updateStep(
        ProvisioningStep.checkingAdb,
        'Checking ADB availability...',
        0.05,
      );
      if (!await AdbService.isAdbAvailable()) {
        _errorMessage =
            'ADB not found in PATH. Please install Android platform-tools.';
        _updateStep(ProvisioningStep.error, _errorMessage!, 0.0);
        return false;
      }
      _log('✔ ADB available.');

      // Step 2: Wait for device
      _updateStep(
        ProvisioningStep.waitingForDevice,
        'Waiting for device...',
        0.15,
      );
      final waitResult = await _runAdb(['wait-for-device']);
      if (waitResult != 0) {
        _errorMessage =
            'Device not found. Please connect device with USB debugging enabled.';
        _updateStep(ProvisioningStep.error, _errorMessage!, 0.0);
        return false;
      }

      if (factoryReset) {
        _updateStep(
          ProvisioningStep.checkingDeviceOwner,
          'Attempting factory reset (MASTER_CLEAR)...',
          0.3,
        );
        await _runAdb([
          'shell',
          'am',
          'broadcast',
          '-a',
          'android.intent.action.MASTER_CLEAR',
        ]);
        _log(
          'If the ROM accepts it, the device will reboot. After boot completes, run provisioning again.',
        );
        _updateStep(
          ProvisioningStep.complete,
          'Factory reset command sent. Reconnect after reboot and run provisioning again.',
          1.0,
        );
        return true;
      }

      // Step 3: Check existing device owner
      _updateStep(
        ProvisioningStep.checkingDeviceOwner,
        'Checking existing Device Owner...',
        0.25,
      );

      final ownerOutput = await AdbService.getDeviceOwnerRaw();
      final normalizedOwner = (ownerOutput ?? '').toLowerCase();
      _log('get-device-owner raw output: "${ownerOutput ?? ''}"');

      if (normalizedOwner.contains('device owner:')) {
        _errorMessage =
            'Device owner already set. Factory reset required to change Device Owner.';
        _updateStep(ProvisioningStep.error, _errorMessage!, 0.0);
        return false;
      } else if (ownerOutput != null &&
          ownerOutput.isNotEmpty &&
          !normalizedOwner.contains('not enabled') &&
          !normalizedOwner.contains('null')) {
        _errorMessage =
            'Unexpected dpm output; assuming Device Owner may already be set.\n$ownerOutput';
        _updateStep(ProvisioningStep.error, _errorMessage!, 0.0);
        return false;
      } else {
        _log('✔ No existing Device Owner detected (or policy not enabled).');
      }

      // Step 4: Install APK
      _updateStep(ProvisioningStep.installingApk, 'Installing APK...', 0.4);
      final installCode = await _runAdb(['install', '-r', apkPath]);
      if (installCode != 0) {
        _errorMessage = 'Failed to install APK (exit code $installCode).';
        _updateStep(ProvisioningStep.error, _errorMessage!, 0.0);
        return false;
      }
      _log('✔ APK installed successfully.');

      // Step 5: Launch app
      _updateStep(ProvisioningStep.launchingApp, 'Launching app...', 0.6);
      if (AdbService.mainActivity.isNotEmpty) {
        await _runAdb(['shell', 'am', 'start', '-n', AdbService.mainActivity]);
      } else {
        await _runAdb([
          'shell',
          'monkey',
          '-p',
          AdbService.packageName,
          '-c',
          'android.intent.category.LAUNCHER',
          '1',
        ]);
      }
      _log(
        'If the app did not open automatically, please launch it manually on the device.',
      );

      // Step 6: Wait for app to start
      _updateStep(
        ProvisioningStep.waitingForApp,
        'Waiting for app to start...',
        0.7,
      );
      bool appRunning = false;

      for (int i = 0; i < 60; i++) {
        final pidofResult = await AdbService.runRaw([
          'shell',
          'pidof',
          AdbService.packageName,
        ]);
        if (pidofResult.exitCode == 0 &&
            pidofResult.stdout.toString().trim().isNotEmpty) {
          _log(
            '✔ App detected running (pidof: ${pidofResult.stdout.toString().trim()}).',
          );
          appRunning = true;
          break;
        }

        final psResult = await AdbService.runRaw([
          'shell',
          'ps | grep -w ${AdbService.packageName} | grep -v grep',
        ]);
        if (psResult.exitCode == 0 &&
            psResult.stdout.toString().trim().isNotEmpty) {
          _log('✔ App detected running (ps).');
          appRunning = true;
          break;
        }

        final stateResult = await AdbService.runRaw([
          'get-state',
        ], timeout: const Duration(seconds: 3));
        if (stateResult.exitCode != 0) {
          _log('❌ Device disconnected while waiting for app.');
          break;
        }

        await Future.delayed(const Duration(seconds: 2));
      }

      if (!appRunning) {
        _errorMessage =
            'App did not start. Please launch the app manually on the device.';
        _updateStep(ProvisioningStep.error, _errorMessage!, 0.0);
        return false;
      }

      // Step 7: Set device owner
      _updateStep(
        ProvisioningStep.settingDeviceOwner,
        'Setting Device Owner...',
        0.9,
      );
      final dpmCode = await _runAdb([
        'shell',
        'dpm',
        'set-device-owner',
        AdbService.deviceOwnerComponent,
      ]);
      if (dpmCode != 0) {
        _errorMessage =
            'Failed to set Device Owner (exit code $dpmCode).\n'
            'Common reasons:\n'
            '- Device is already provisioned (user setup completed)\n'
            '- Another Device Owner is already set\n'
            '- Component mismatch';
        _updateStep(ProvisioningStep.error, _errorMessage!, 0.0);
        return false;
      }

      // Success!
      _log('🎯 Device Owner set successfully!');
      _updateStep(ProvisioningStep.complete, 'Provisioning complete!', 1.0);
      return true;
    } catch (e) {
      _errorMessage = 'Unexpected error: $e';
      _updateStep(ProvisioningStep.error, _errorMessage!, 0.0);
      return false;
    }
  }

  void _updateStep(ProvisioningStep step, String message, double progress) {
    _stepController.add(step);
    _messageController.add(message);
    _progressController.add(progress);
  }

  void dispose() {
    _stepController.close();
    _messageController.close();
    _progressController.close();
    _logController.close();
  }
}
