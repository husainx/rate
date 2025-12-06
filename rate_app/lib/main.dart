import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart';
import 'package:flutter/services.dart';
import 'screens/setup_screen.dart';
import 'screens/kiosk_screen.dart';
import 'services/storage_service.dart';
import 'services/theme_service.dart';
import 'services/launcher_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Set preferred orientations for tablet kiosk mode
  await SystemChrome.setPreferredOrientations([
    DeviceOrientation.landscapeLeft,
    DeviceOrientation.landscapeRight,
    DeviceOrientation.portraitUp,
  ]);

  // Enable fullscreen mode (kiosk mode)
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);

  runApp(const RateApp());
}

class RateApp extends StatefulWidget {
  const RateApp({super.key});

  @override
  State<RateApp> createState() => _RateAppState();
}

class _RateAppState extends State<RateApp> {
  final ThemeService _themeService = ThemeService();

  @override
  void dispose() {
    _themeService.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _themeService,
      builder: (context, _) {
        return MaterialApp(
          title: 'Customer Rating Kiosk',
          debugShowCheckedModeBanner: false,
          theme: ThemeData(
            colorScheme: ColorScheme.fromSeed(
              seedColor: const Color(
                0xFF6D31F7,
              ), // Same as Next.js app primary color
              brightness: Brightness.light,
            ),
            useMaterial3: true,
          ),
          darkTheme: ThemeData(
            colorScheme: ColorScheme.dark(
              primary: const Color(0xFF8B5CF6), // Lighter purple for dark mode
              onPrimary: Colors.white,
              secondary: const Color(0xFFA78BFA),
              onSecondary: Colors.white,
              surface: const Color(0xFF1E1E1E), // Dark surface
              onSurface: Colors.white,
              background: const Color(0xFF121212), // Dark background
              onBackground: Colors.white,
              error: const Color(0xFFCF6679),
              onError: Colors.white,
              surfaceVariant: const Color(0xFF2C2C2C),
              onSurfaceVariant: Colors.grey.shade300,
              outline: Colors.grey.shade700,
            ),
            useMaterial3: true,
            scaffoldBackgroundColor: const Color(0xFF121212),
          ),
          themeMode: _themeService.themeMode,
          home: AppInitializer(themeService: _themeService),
        );
      },
    );
  }
}

class AppInitializer extends StatefulWidget {
  final ThemeService themeService;

  const AppInitializer({super.key, required this.themeService});

  @override
  State<AppInitializer> createState() => _AppInitializerState();
}

class _AppInitializerState extends State<AppInitializer> {
  bool _isLoading = true;
  bool _hasToken = false;
  bool _hasCheckedLauncher = false;

  @override
  void initState() {
    super.initState();
    _initialize();
  }

  Future<void> _initialize() async {
    await _checkDeviceToken();
    if (mounted) {
      await _checkLauncherStatus();
    }
  }

  Future<void> _checkDeviceToken() async {
    final token = await StorageService.getDeviceToken();
    setState(() {
      _hasToken = token != null;
      _isLoading = false;
    });
  }

  Future<void> _checkLauncherStatus() async {
    if (_hasCheckedLauncher || !mounted) return;

    _hasCheckedLauncher = true;

    // Check if device is in Device Owner or Device Admin mode
    // In these modes, the app doesn't need to be set as default launcher
    final isOwnerOrAdmin = await LauncherService.isDeviceOwnerOrAdmin();
    if (isOwnerOrAdmin) {
      // Skip launcher check in Device Owner/Admin mode
      return;
    }

    final isDefault = await LauncherService.isDefaultLauncher();

    // If not default launcher, show dialog
    if (!isDefault && mounted) {
      // Show dialog after a short delay to ensure UI is ready
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          _showLauncherDialog();
        }
      });
    }
  }

  Future<void> _showLauncherDialog() async {
    final isIOS = Theme.of(context).platform == TargetPlatform.iOS;

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (BuildContext context) {
        if (isIOS) {
          return CupertinoAlertDialog(
            title: const Text('Set as Default Launcher'),
            content: const Text(
              'For full kiosk mode, please set this app as your default launcher. '
              'This will prevent users from accessing other apps.\n\n'
              'You will be taken to the settings page. Look for "Home app" or "Default apps" and select this app.',
            ),
            actions: [
              CupertinoDialogAction(
                isDefaultAction: true,
                onPressed: () async {
                  Navigator.of(context).pop();
                  await LauncherService.openLauncherSettings();
                },
                child: const Text('Open Settings'),
              ),
              CupertinoDialogAction(
                isDestructiveAction: true,
                onPressed: () {
                  Navigator.of(context).pop();
                },
                child: const Text('Later'),
              ),
            ],
          );
        } else {
          return AlertDialog(
            title: const Text('Set as Default Launcher'),
            content: const Text(
              'For full kiosk mode, please set this app as your default launcher. '
              'This will prevent users from accessing other apps.\n\n'
              'You will be taken to the settings page. Look for "Home app" or "Default apps" → "Home app" and select this app, then choose "Always".',
            ),
            actions: [
              TextButton(
                onPressed: () {
                  Navigator.of(context).pop();
                },
                child: const Text('Later'),
              ),
              ElevatedButton(
                onPressed: () async {
                  Navigator.of(context).pop();
                  await LauncherService.openLauncherSettings();
                  // Mark that we've shown the prompt
                  final prefs = await SharedPreferences.getInstance();
                  await prefs.setBool('has_shown_launcher_prompt', true);
                },
                child: const Text('Open Settings'),
              ),
            ],
          );
        }
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    return _hasToken
        ? KioskScreen(themeService: widget.themeService)
        : SetupScreen(themeService: widget.themeService);
  }
}
