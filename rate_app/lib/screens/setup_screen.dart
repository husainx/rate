import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart';
import 'package:flutter/services.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'dart:async';
import 'dart:developer' as developer;
import '../services/api_service.dart';
import '../services/storage_service.dart';
import '../services/theme_service.dart';
import '../services/launcher_service.dart';
import 'kiosk_screen.dart';

// Hardcoded safe entry PIN for emergency exit/entry
const String SAFE_ENTRY_PIN = '123456';

class SetupScreen extends StatefulWidget {
  final ThemeService themeService;

  const SetupScreen({super.key, required this.themeService});

  @override
  State<SetupScreen> createState() => _SetupScreenState();
}

class _SetupScreenState extends State<SetupScreen> {
  String? _pairingToken;
  String _pin = '';
  String? _error;
  bool _isSubmitting = false;
  bool _showCamera = false;
  MobileScannerController? _scannerController;

  // Safe entry PIN detection
  int _titleClickCount = 0;
  DateTime? _lastTitleClickTime;
  Timer? _titleClickTimer;
  bool _showSafeEntryDialog = false;
  String _safeEntryPinInput = '';
  String? _safeEntryPinError;
  bool _showKioskModeDialog = false;

  @override
  void initState() {
    super.initState();
    // Lock entire setup screen to landscape
    SystemChrome.setPreferredOrientations([
      DeviceOrientation.landscapeLeft,
      DeviceOrientation.landscapeRight,
    ]);
    _checkExistingToken();
    _checkProvisioningData();
  }

  @override
  void dispose() {
    // Restore orientation when leaving
    SystemChrome.setPreferredOrientations([
      DeviceOrientation.portraitUp,
      DeviceOrientation.portraitDown,
      DeviceOrientation.landscapeLeft,
      DeviceOrientation.landscapeRight,
    ]);
    _scannerController?.dispose();
    _titleClickTimer?.cancel();
    super.dispose();
  }

  void _handleTitleClick() {
    final now = DateTime.now();

    // Reset counter if more than 2 seconds passed since last click
    if (_lastTitleClickTime != null &&
        now.difference(_lastTitleClickTime!).inSeconds > 2) {
      _titleClickCount = 0;
    }

    _titleClickCount++;
    _lastTitleClickTime = now;

    // Cancel existing timer
    _titleClickTimer?.cancel();

    // If 10 clicks reached, show PIN dialog
    if (_titleClickCount >= 10) {
      _titleClickCount = 0;
      _openSafeEntryDialog();
      return;
    }

    // Reset counter after 2 seconds of no clicks
    _titleClickTimer = Timer(const Duration(seconds: 2), () {
      if (mounted) {
        setState(() {
          _titleClickCount = 0;
        });
      }
    });
  }

  void _openSafeEntryDialog() {
    setState(() {
      _showSafeEntryDialog = true;
      _safeEntryPinInput = '';
      _safeEntryPinError = null;
    });
  }

  void _handleSafeEntryPinSubmit() {
    if (_safeEntryPinInput.trim() == SAFE_ENTRY_PIN) {
      // PIN is correct - close PIN dialog and show action dialog
      setState(() {
        _showSafeEntryDialog = false;
        _safeEntryPinInput = '';
        _safeEntryPinError = null;
        _showKioskModeDialog = true;
      });
    } else {
      setState(() {
        _safeEntryPinError = 'Invalid PIN';
        _safeEntryPinInput = '';
      });
    }
  }

  void _handleEnterKioskMode() async {
    setState(() {
      _showKioskModeDialog = false;
    });

    // Show confirmation message
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Entering kiosk mode...'),
        duration: Duration(seconds: 2),
        backgroundColor: Colors.green,
      ),
    );

    // Start lock task mode
    await LauncherService.startLockTask();

    // Show success message
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Kiosk mode enabled'),
          duration: Duration(seconds: 2),
          backgroundColor: Colors.green,
        ),
      );
    }
  }

  void _handleExitKioskMode() async {
    setState(() {
      _showKioskModeDialog = false;
    });

    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Exiting kiosk mode...'),
        duration: Duration(seconds: 2),
        backgroundColor: Colors.orange,
      ),
    );

    final token = await StorageService.getDeviceToken();

    // If device is not yet provisioned (no token), use safe direct stop.
    if (token == null) {
      // Stop lock task directly (bypasses PIN dialog which requires vendorId)
      await LauncherService.stopLockTaskDirectly();
      // Also clear default launcher and open settings to fully exit kiosk mode
      await LauncherService.clearDefaultLauncher();
      await LauncherService.openLauncherSettings();
    } else {
      // Stop lock task with vendor PIN verification (native flow)
      await LauncherService.stopLockTask();
      // Also clear default launcher and open settings to fully exit kiosk mode
      // Note: These run immediately, potentially while PIN dialog is showing
      await LauncherService.clearDefaultLauncher();
      await LauncherService.openLauncherSettings();
    }
  }

  Future<void> _checkExistingToken() async {
    final token = await StorageService.getDeviceToken();
    if (token != null && mounted) {
      Navigator.of(
        context,
      ).pushReplacement(MaterialPageRoute(builder: (_) => const KioskScreen()));
    }
  }

  Future<void> _checkProvisioningData() async {
    // Check if app was opened via provisioning deep link
    final provisioningData = await LauncherService.getProvisioningData();
    if (provisioningData != null &&
        provisioningData['token'] != null &&
        mounted) {
      setState(() {
        _pairingToken = provisioningData['token'];
        _pin = provisioningData['pin'] ?? '';
      });
      // Auto-pair if PIN is provided
      if (_pin.length == 6) {
        _handlePairing();
      }
    }
  }

  void _handleQRCode(String code) {
    try {
      // Check if it's a deep link (rateapp://provision?...)
      if (code.startsWith('rateapp://provision')) {
        final uri = Uri.parse(code);
        final token = uri.queryParameters['token'];
        final pin = uri.queryParameters['pin'];

        if (token != null) {
          setState(() {
            _pairingToken = token;
            _pin = pin ?? '';
            _showCamera = false;
          });
          _scannerController?.stop();

          // Auto-pair if PIN is provided
          if (_pin.length == 6) {
            _handlePairing();
          }
          return;
        }
      }

      final json = code;
      // Try to parse as JSON
      final data = json.contains('{')
          ? Map<String, dynamic>.from(
              Uri.splitQueryString(
                json.replaceAll('{', '').replaceAll('}', ''),
              ),
            )
          : {'token': json};

      if (data.containsKey('token') || json.contains('token')) {
        // Extract token from JSON string or direct value
        String token;
        if (json.contains('"token"')) {
          // JSON format: {"token":"..."}
          final match = RegExp(r'"token"\s*:\s*"([^"]+)"').firstMatch(json);
          token = match?.group(1) ?? json;
        } else {
          token = data['token'] ?? json;
        }

        setState(() {
          _pairingToken = token;
          _showCamera = false;
        });
        _scannerController?.stop();
      } else {
        setState(() {
          _error = 'Invalid QR code format';
        });
      }
    } catch (e) {
      setState(() {
        _error = 'Failed to parse QR code';
      });
    }
  }

  Future<void> _handlePairing() async {
    if (_pairingToken == null || _pin.length != 6) {
      setState(() {
        _error = 'Please scan QR code and enter 6-digit PIN';
      });
      return;
    }

    setState(() {
      _isSubmitting = true;
      _error = null;
    });

    try {
      final response = await ApiService.pairDevice(
        pairingToken: _pairingToken!,
        pairingPin: _pin,
      );

      DateTime? parseDate(dynamic value) {
        if (value is String) {
          return DateTime.tryParse(value);
        }
        return null;
      }

      await StorageService.setDeviceAuth(
        deviceToken: response['deviceToken'],
        refreshToken: response['refreshToken'],
        tokenExpiresAt: parseDate(response['tokenExpiresAt']),
        refreshTokenExpiresAt: parseDate(response['refreshTokenExpiresAt']),
      );

      // Store questions if provided in pairing response
      if (response['questions'] != null) {
        await StorageService.setDeviceQuestions(response['questions']);
      }

      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => const KioskScreen()),
        );
      }
    } catch (e) {
      developer.log(
        'Device pairing failed',
        name: 'SetupScreen',
        error: e,
        level: 1000,
      );
      setState(() {
        _error = e.toString().replaceAll('Exception: ', '');
      });
    } finally {
      if (mounted) {
        setState(() {
          _isSubmitting = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final isIOS = Theme.of(context).platform == TargetPlatform.iOS;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final colorScheme = Theme.of(context).colorScheme;

    // Show Safe Entry PIN Dialog if needed
    if (_showSafeEntryDialog) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _showSafeEntryDialog) {
          showDialog(
            context: context,
            barrierDismissible: false,
            builder: (_) => _buildSafeEntryDialog(),
          ).then((_) {
            // Reset dialog state when dialog is closed
            if (mounted) {
              setState(() {
                _showSafeEntryDialog = false;
                _safeEntryPinInput = '';
                _safeEntryPinError = null;
              });
            }
          });
        }
      });
    }

    // Show Kiosk Mode Action Dialog if needed
    if (_showKioskModeDialog) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _showKioskModeDialog) {
          showDialog(
            context: context,
            barrierDismissible: false,
            builder: (_) => _buildKioskModeDialog(),
          ).then((_) {
            // Reset dialog state when dialog is closed
            if (mounted) {
              setState(() {
                _showKioskModeDialog = false;
              });
            }
          });
        }
      });
    }

    return Scaffold(
      backgroundColor: isIOS
          ? (isDark
                ? CupertinoColors.systemBackground
                : CupertinoColors.systemGroupedBackground)
          : (isDark ? colorScheme.surface : null),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const SizedBox(height: 40),
                GestureDetector(
                  onTap: _handleTitleClick,
                  child: const Text(
                    'Device Setup',
                    style: TextStyle(
                      fontSize: 34,
                      fontWeight: FontWeight.w600,
                      letterSpacing: -0.5,
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'Pair your device with the admin system',
                  style: TextStyle(
                    fontSize: 17,
                    color: isIOS
                        ? (isDark
                              ? CupertinoColors.secondaryLabel
                              : CupertinoColors.secondaryLabel)
                        : (isDark
                              ? colorScheme.onSurface.withOpacity(0.7)
                              : Colors.grey),
                  ),
                ),
                const SizedBox(height: 48),
                // Theme mode selector
                ListenableBuilder(
                  listenable: widget.themeService,
                  builder: (context, _) {
                    final currentThemeMode = widget.themeService.themeMode;
                    final isDarkMode =
                        Theme.of(context).brightness == Brightness.dark;
                    final colorScheme = Theme.of(context).colorScheme;

                    return Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 12,
                      ),
                      decoration: BoxDecoration(
                        color: isIOS
                            ? (isDarkMode
                                  ? CupertinoColors.secondarySystemBackground
                                  : CupertinoColors
                                        .secondarySystemGroupedBackground)
                            : (isDarkMode
                                  ? colorScheme.surfaceContainerHighest
                                  : Colors.grey.shade100),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: isIOS
                              ? CupertinoColors.separator
                              : (isDarkMode
                                    ? colorScheme.outline.withOpacity(0.3)
                                    : Colors.grey.shade300),
                        ),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            children: [
                              Icon(
                                isIOS
                                    ? CupertinoIcons.sun_max
                                    : Icons.brightness_6,
                                color: isIOS
                                    ? CupertinoColors.label
                                    : (isDarkMode
                                          ? colorScheme.onSurface
                                          : Colors.grey.shade700),
                                size: 20,
                              ),
                              const SizedBox(width: 12),
                              Text(
                                'Theme',
                                style: TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w500,
                                  color: isIOS
                                      ? CupertinoColors.label
                                      : (isDarkMode
                                            ? colorScheme.onSurface
                                            : Colors.black87),
                                ),
                              ),
                            ],
                          ),
                          Row(
                            children: [
                              // Light mode button
                              GestureDetector(
                                onTap: () {
                                  widget.themeService.setThemeMode(
                                    ThemeMode.light,
                                  );
                                },
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 16,
                                    vertical: 8,
                                  ),
                                  decoration: BoxDecoration(
                                    color: currentThemeMode == ThemeMode.light
                                        ? const Color(0xFF6D31F7)
                                        : Colors.transparent,
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: Icon(
                                    isIOS
                                        ? CupertinoIcons.sun_max_fill
                                        : Icons.light_mode,
                                    color: currentThemeMode == ThemeMode.light
                                        ? Colors.white
                                        : (isIOS
                                              ? CupertinoColors.secondaryLabel
                                              : Colors.grey.shade600),
                                    size: 20,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              // Dark mode button
                              GestureDetector(
                                onTap: () {
                                  widget.themeService.setThemeMode(
                                    ThemeMode.dark,
                                  );
                                },
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 16,
                                    vertical: 8,
                                  ),
                                  decoration: BoxDecoration(
                                    color: currentThemeMode == ThemeMode.dark
                                        ? const Color(0xFF6D31F7)
                                        : Colors.transparent,
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: Icon(
                                    isIOS
                                        ? CupertinoIcons.moon_fill
                                        : Icons.dark_mode,
                                    color: currentThemeMode == ThemeMode.dark
                                        ? Colors.white
                                        : (isIOS
                                              ? CupertinoColors.secondaryLabel
                                              : Colors.grey.shade600),
                                    size: 20,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    );
                  },
                ),
                const SizedBox(height: 24),
                if (_error != null)
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 12,
                    ),
                    margin: const EdgeInsets.only(bottom: 24),
                    decoration: BoxDecoration(
                      color: isIOS
                          ? CupertinoColors.systemRed.withOpacity(0.1)
                          : Colors.red.shade50,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          CupertinoIcons.exclamationmark_circle_fill,
                          color: isIOS
                              ? CupertinoColors.systemRed
                              : Colors.red.shade700,
                          size: 20,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Text(
                            _error!,
                            style: TextStyle(
                              color: isIOS
                                  ? CupertinoColors.systemRed
                                  : Colors.red.shade700,
                              fontSize: 15,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                if (!_showCamera && _pairingToken == null) ...[
                  SizedBox(
                    width: double.infinity,
                    child: CupertinoButton.filled(
                      padding: const EdgeInsets.symmetric(vertical: 16),
                      borderRadius: BorderRadius.circular(12),
                      color: colorScheme.primary,
                      onPressed: () {
                        setState(() {
                          _showCamera = true;
                          _scannerController = MobileScannerController();
                        });
                      },
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(
                            CupertinoIcons.qrcode_viewfinder,
                            size: 22,
                            color: colorScheme.onPrimary,
                          ),
                          const SizedBox(width: 8),
                          Text(
                            'Open Camera Scanner',
                            style: TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w600,
                              color: colorScheme.onPrimary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 32),
                  Row(
                    children: [
                      Expanded(
                        child: Divider(
                          color: isIOS
                              ? CupertinoColors.separator
                              : (isDark
                                    ? colorScheme.outline.withOpacity(0.3)
                                    : Colors.grey.shade300),
                          height: 1,
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        child: Text(
                          'OR',
                          style: TextStyle(
                            fontSize: 15,
                            color: isIOS
                                ? CupertinoColors.secondaryLabel
                                : (isDark
                                      ? colorScheme.onSurface.withOpacity(0.7)
                                      : Colors.grey),
                          ),
                        ),
                      ),
                      Expanded(
                        child: Divider(
                          color: isIOS
                              ? CupertinoColors.separator
                              : (isDark
                                    ? colorScheme.outline.withOpacity(0.3)
                                    : Colors.grey.shade300),
                          height: 1,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 32),
                  Container(
                    decoration: BoxDecoration(
                      color: isIOS
                          ? (isDark
                                ? CupertinoColors.secondarySystemBackground
                                : CupertinoColors
                                      .secondarySystemGroupedBackground)
                          : (isDark
                                ? colorScheme.surfaceContainerHighest
                                : Colors.white),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: CupertinoTextField(
                      placeholder: 'Enter pairing token (UUID)',
                      placeholderStyle: TextStyle(
                        color: isDark
                            ? colorScheme.onSurface.withOpacity(0.5)
                            : Colors.grey.shade500,
                      ),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 14,
                      ),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: isIOS
                              ? CupertinoColors.separator
                              : (isDark
                                    ? colorScheme.outline.withOpacity(0.3)
                                    : Colors.grey.shade300),
                        ),
                      ),
                      style: TextStyle(
                        fontSize: 17,
                        color: isDark ? colorScheme.onSurface : Colors.black87,
                      ),
                      onChanged: (value) {
                        setState(() {
                          _pairingToken = value.isEmpty ? null : value;
                        });
                      },
                    ),
                  ),
                ],
                if (_showCamera) ...[
                  Center(
                    child: Container(
                      width: 400,
                      height: 400,
                      decoration: BoxDecoration(
                        color: Colors.black,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(
                          color: isIOS
                              ? CupertinoColors.separator
                              : Colors.grey.shade300,
                          width: 1,
                        ),
                        boxShadow: isIOS
                            ? [
                                BoxShadow(
                                  color: CupertinoColors.black.withOpacity(0.1),
                                  blurRadius: 20,
                                  offset: const Offset(0, 4),
                                ),
                              ]
                            : null,
                      ),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(16),
                        child: Stack(
                          children: [
                            // Camera preview - rotated -90 degrees for landscape
                            Transform.rotate(
                              angle:
                                  -1.5708, // -90 degrees in radians (270 degrees)
                              child: SizedBox(
                                width: 400,
                                height: 400,
                                child: MobileScanner(
                                  controller: _scannerController,
                                  onDetect: (capture) {
                                    final code =
                                        capture.barcodes.first.rawValue;
                                    if (code != null) {
                                      _handleQRCode(code);
                                    }
                                  },
                                ),
                              ),
                            ),
                            // Overlay with instructions
                            Positioned(
                              bottom: 16,
                              left: 0,
                              right: 0,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 16,
                                  vertical: 12,
                                ),
                                decoration: BoxDecoration(
                                  color: CupertinoColors.black.withOpacity(0.7),
                                  borderRadius: const BorderRadius.only(
                                    bottomLeft: Radius.circular(16),
                                    bottomRight: Radius.circular(16),
                                  ),
                                ),
                                child: const Text(
                                  'Position QR code within the frame',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontSize: 15,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                  SizedBox(
                    width: double.infinity,
                    child: CupertinoButton(
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      borderRadius: BorderRadius.circular(12),
                      color: isIOS
                          ? (isDark
                                ? CupertinoColors.secondarySystemBackground
                                : CupertinoColors
                                      .secondarySystemGroupedBackground)
                          : (isDark
                                ? colorScheme.surfaceContainerHighest
                                : Colors.grey.shade200),
                      onPressed: () {
                        setState(() {
                          _showCamera = false;
                        });
                        _scannerController?.stop();
                      },
                      child: Text(
                        'Cancel Scanning',
                        style: TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w600,
                          color: isIOS
                              ? CupertinoColors.label
                              : (isDark
                                    ? colorScheme.onSurface
                                    : Colors.black87),
                        ),
                      ),
                    ),
                  ),
                ],
                if (_pairingToken != null && !_showCamera) ...[
                  Container(
                    decoration: BoxDecoration(
                      color: isIOS
                          ? (isDark
                                ? CupertinoColors.secondarySystemBackground
                                : CupertinoColors
                                      .secondarySystemGroupedBackground)
                          : (isDark
                                ? colorScheme.surfaceContainerHighest
                                : Colors.white),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: CupertinoTextField(
                      placeholder: '000000',
                      placeholderStyle: TextStyle(
                        color: isDark
                            ? colorScheme.onSurface.withOpacity(0.5)
                            : Colors.grey.shade500,
                      ),
                      keyboardType: TextInputType.number,
                      maxLength: 6,
                      textAlign: TextAlign.center,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 18,
                      ),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: isIOS
                              ? CupertinoColors.separator
                              : (isDark
                                    ? colorScheme.outline.withOpacity(0.3)
                                    : Colors.grey.shade300),
                        ),
                      ),
                      style: TextStyle(
                        fontSize: 28,
                        letterSpacing: 12,
                        fontFamily: 'monospace',
                        fontWeight: FontWeight.w500,
                        color: isDark ? colorScheme.onSurface : Colors.black87,
                      ),
                      onChanged: (value) {
                        setState(() {
                          _pin = value.replaceAll(RegExp(r'\D'), '');
                        });
                      },
                      autofocus: true,
                    ),
                  ),
                  const SizedBox(height: 32),
                  Row(
                    children: [
                      Expanded(
                        child: CupertinoButton(
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          borderRadius: BorderRadius.circular(12),
                          color: isIOS
                              ? (isDark
                                    ? CupertinoColors.secondarySystemBackground
                                    : CupertinoColors
                                          .secondarySystemGroupedBackground)
                              : (isDark
                                    ? colorScheme.surfaceContainerHighest
                                    : Colors.grey.shade200),
                          onPressed: _isSubmitting
                              ? null
                              : () {
                                  setState(() {
                                    _pairingToken = null;
                                    _pin = '';
                                    _error = null;
                                  });
                                },
                          child: Text(
                            'Back',
                            style: TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w600,
                              color: isIOS
                                  ? CupertinoColors.label
                                  : (isDark
                                        ? colorScheme.onSurface
                                        : Colors.black87),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        flex: 2,
                        child: CupertinoButton.filled(
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          borderRadius: BorderRadius.circular(12),
                          color: colorScheme.primary,
                          disabledColor: isIOS
                              ? CupertinoColors.quaternarySystemFill
                              : (isDark
                                    ? colorScheme.surfaceContainerHighest
                                    : Colors.grey.shade300),
                          onPressed: (_pin.length == 6 && !_isSubmitting)
                              ? _handlePairing
                              : null,
                          child: _isSubmitting
                              ? SizedBox(
                                  height: 20,
                                  width: 20,
                                  child: CupertinoActivityIndicator(
                                    radius: 10,
                                    color: colorScheme.onPrimary,
                                  ),
                                )
                              : Text(
                                  'Pair Device',
                                  style: TextStyle(
                                    fontSize: 17,
                                    fontWeight: FontWeight.w600,
                                    color: colorScheme.onPrimary,
                                  ),
                                ),
                        ),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSafeEntryDialog() {
    String localPinInput = _safeEntryPinInput;
    String? localPinError = _safeEntryPinError;

    return StatefulBuilder(
      builder: (context, setDialogState) {
        return AlertDialog(
          title: const Text('Enter Safe Entry PIN'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'Enter PIN to enter kiosk mode',
                style: TextStyle(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 16),
              TextField(
                autofocus: true,
                obscureText: true,
                keyboardType: TextInputType.number,
                maxLength: 6,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 24,
                  letterSpacing: 8,
                  fontFamily: 'monospace',
                ),
                decoration: InputDecoration(
                  errorText: localPinError,
                  border: const OutlineInputBorder(),
                ),
                onChanged: (value) {
                  setDialogState(() {
                    localPinInput = value.replaceAll(RegExp(r'\D'), '');
                    localPinError = null;
                    _safeEntryPinInput = localPinInput;
                    _safeEntryPinError = null;
                  });
                },
                onSubmitted: (_) {
                  if (localPinInput.length == 6) {
                    Navigator.of(context).pop();
                    _handleSafeEntryPinSubmit();
                  }
                },
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () {
                setState(() {
                  _showSafeEntryDialog = false;
                  _safeEntryPinInput = '';
                  _safeEntryPinError = null;
                });
                Navigator.of(context).pop();
              },
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: localPinInput.length == 6
                  ? () {
                      Navigator.of(context).pop();
                      _handleSafeEntryPinSubmit();
                    }
                  : null,
              child: const Text('Submit'),
            ),
          ],
        );
      },
    );
  }

  Widget _buildKioskModeDialog() {
    return FutureBuilder<bool>(
      future: LauncherService.isInLockTaskMode(),
      builder: (context, snapshot) {
        final locked = snapshot.data ?? false;
        return AlertDialog(
          title: Text(locked ? 'Exit Kiosk Mode' : 'Enable Kiosk Mode'),
          content: Text(
            locked
                ? 'Unlock the device (PIN required).'
                : 'Lock the app to the screen.',
          ),
          actions: [
            ElevatedButton(
              onPressed: () {
                Navigator.of(context).pop();
                if (locked) {
                  _handleExitKioskMode();
                } else {
                  _handleEnterKioskMode();
                }
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: locked ? Colors.orange : Colors.green,
              ),
              child: Text(locked ? 'Exit Kiosk Mode' : 'Enter Kiosk Mode'),
            ),
          ],
        );
      },
    );
  }
}
