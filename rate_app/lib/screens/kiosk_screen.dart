import 'dart:async';
import 'dart:io';
import 'dart:developer' as developer;
import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart';
import 'package:flutter/services.dart';
import 'package:lottie/lottie.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_cache_manager/flutter_cache_manager.dart';
import 'package:connectivity_plus/connectivity_plus.dart';
import '../models/rating_question.dart';
import '../models/rating_answer.dart';
import '../models/device_profile.dart';
import '../services/api_service.dart';
import '../services/storage_service.dart';
import '../services/theme_service.dart';
import '../services/launcher_service.dart';
import 'setup_screen.dart';

// Hardcoded safe entry PIN for emergency exit/entry
const String SAFE_ENTRY_PIN = '123456';

class KioskScreen extends StatefulWidget {
  final ThemeService? themeService;

  const KioskScreen({super.key, this.themeService});

  @override
  State<KioskScreen> createState() => _KioskScreenState();
}

class _KioskScreenState extends State<KioskScreen> {
  String? _deviceToken;
  String? _refreshToken;
  DateTime? _tokenExpiresAt;
  DateTime? _refreshTokenExpiresAt;
  DeviceProfile? _deviceProfile;
  List<RatingQuestion> _questions = [];
  int _currentQuestionIndex = 0;
  Map<String, String> _answers = {};
  int? _score;
  int? _clickedRating;
  bool _showThankYou = false;
  bool _showFeedback = false;
  bool _ratingSubmitted = false;
  bool _submitting = false;
  bool _submittingQueued = false;
  List<Map<String, dynamic>> _queuedRatings = [];
  int? _vendorId;
  bool _showPinDialog = false;
  String _pinInput = '';
  String? _pinError;
  bool _verifyingPin = false;
  bool _isInitializing = true;

  // Safe entry PIN detection
  int _logoClickCount = 0;
  DateTime? _lastLogoClickTime;
  Timer? _logoClickTimer;
  bool _showSafeEntryDialog = false;
  String _safeEntryPinInput = '';
  String? _safeEntryPinError;
  bool _showKioskModeDialog = false;
  bool _hapticFeedbackEnabled = true;
  bool _refreshingToken = false;

  Timer? _heartbeatTimer;
  Timer? _pingTimer;
  Timer? _exitCheckTimer;
  Timer? _autoSubmitTimer;
  Timer? _formInactivityTimer;
  Timer? _countdownTimer;
  Timer? _countdownDelayTimer;
  Timer? _queuedRatingsRetryTimer;
  int? _countdownSeconds;
  StreamSubscription<ConnectivityResult>? _connectivitySubscription;

  void _startCountdownTimer() {
    _countdownTimer?.cancel();
    _countdownDelayTimer?.cancel();

    if (_countdownSeconds != null) {
      setState(() {
        _countdownSeconds = null; // Hide counter during 2 second delay
      });
    }

    // Step 1: Wait 2 seconds with no touch/input
    // After 2 seconds, start the 15-second countdown
    _countdownDelayTimer = Timer(const Duration(seconds: 2), () {
      if (!mounted || _submitting) return;

      // Step 2: Start 15-second countdown after 2 seconds of no input
      setState(() {
        _countdownSeconds = 15;
      });

      // Step 3: Count down from 15 to 0, then submit
      _countdownTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
        if (!mounted || _submitting) {
          timer.cancel();
          return;
        }

        setState(() {
          if (_countdownSeconds != null && _countdownSeconds! > 0) {
            _countdownSeconds = _countdownSeconds! - 1;
          } else {
            // Step 4: After 15 seconds, submit the form
            _countdownSeconds = null;
            timer.cancel();
            if (_score != null) {
              _submitRating(_score!);
            }
          }
        });
      });
    });
  }

  void _resetCountdownTimer() {
    // Reset both timers when user provides input
    // This will restart the 2-second delay, then 15-second countdown
    _startCountdownTimer(); // Restart: wait 2 seconds, then 15-second countdown
  }

  DateTime? _parseDate(dynamic value) {
    if (value is DateTime) return value;
    if (value is String) {
      return DateTime.tryParse(value);
    }
    return null;
  }

  Future<void> _persistDeviceAuth({
    required String deviceToken,
    String? refreshToken,
    DateTime? tokenExpiresAt,
    DateTime? refreshTokenExpiresAt,
  }) async {
    if (!mounted) return;
    setState(() {
      _deviceToken = deviceToken;
      _refreshToken = refreshToken ?? _refreshToken;
      _tokenExpiresAt = tokenExpiresAt ?? _tokenExpiresAt;
      _refreshTokenExpiresAt = refreshTokenExpiresAt ?? _refreshTokenExpiresAt;
    });

    await StorageService.setDeviceAuth(
      deviceToken: deviceToken,
      refreshToken: _refreshToken,
      tokenExpiresAt: _tokenExpiresAt,
      refreshTokenExpiresAt: _refreshTokenExpiresAt,
    );
  }

  Future<void> _applyAuthFromResponse(Map<String, dynamic> data) async {
    final deviceToken = data['deviceToken'] as String?;
    if (deviceToken == null) return;

    await _persistDeviceAuth(
      deviceToken: deviceToken,
      refreshToken: data['refreshToken'] as String? ?? _refreshToken,
      tokenExpiresAt: _parseDate(data['tokenExpiresAt']),
      refreshTokenExpiresAt: _parseDate(data['refreshTokenExpiresAt']),
    );
  }

  bool _isTokenExpired() {
    return _tokenExpiresAt != null && DateTime.now().isAfter(_tokenExpiresAt!);
  }

  bool _isRefreshExpired() {
    return _refreshTokenExpiresAt != null &&
        DateTime.now().isAfter(_refreshTokenExpiresAt!);
  }

  Future<bool> _refreshDeviceTokenIfNeeded({bool force = false}) async {
    if (_refreshingToken) {
      return _deviceToken != null;
    }

    if (_deviceToken == null) return false;
    final shouldRefresh = force || _isTokenExpired();
    if (!shouldRefresh) return true;

    if (_isRefreshExpired()) {
      return false;
    }

    _refreshingToken = true;
    try {
      final response = await ApiService.refreshDeviceToken(
        deviceToken: _deviceToken!,
        refreshToken: _refreshToken,
      );
      await _applyAuthFromResponse(response);
      return true;
    } catch (e) {
      // Only return false (trigger reset) if we get UNAUTHORIZED
      // For network errors/timeouts, return true to keep existing token
      final errorStr = e.toString();
      if (errorStr.contains('UNAUTHORIZED') || errorStr.contains('401')) {
        developer.log(
          'Token refresh failed with UNAUTHORIZED - device needs re-provisioning',
          name: 'KioskScreen',
          error: e,
          level: 1000,
        );
        return false;
      }
      // For network errors, timeouts, or other errors, keep the existing token
      // The token might still be valid, we just couldn't refresh it right now
      developer.log(
        'Token refresh failed (network/timeout) - keeping existing token',
        name: 'KioskScreen',
        error: e,
        level: 900,
      );
      return true;
    } finally {
      _refreshingToken = false;
    }
  }

  Future<bool> _ensureValidDeviceToken() async {
    if (_deviceToken == null) return false;

    // If refresh token is expired, we can't refresh - device needs to be re-provisioned
    if (_isRefreshExpired()) {
      return false;
    }

    // If access token is expired, try to refresh it
    if (_isTokenExpired()) {
      final refreshed = await _refreshDeviceTokenIfNeeded(force: true);
      // Only return false if refresh explicitly failed (UNAUTHORIZED)
      // Network errors will return true to keep existing token
      if (!refreshed) {
        return false;
      }
    }
    return true;
  }

  Future<T?> _withAuthRetry<T>(
    Future<T> Function(String deviceToken) action,
  ) async {
    if (!await _ensureValidDeviceToken()) {
      return null;
    }

    try {
      return await action(_deviceToken!);
    } catch (e) {
      if (e.toString().contains('UNAUTHORIZED')) {
        final refreshed = await _refreshDeviceTokenIfNeeded(force: true);
        if (refreshed) {
          try {
            return await action(_deviceToken!);
          } catch (_) {
            return null;
          }
        }
        return null;
      }
      rethrow;
    }
  }

  // Stop the countdown on any touch and restart the idle delay window
  void _handleUserInteraction() {
    if (_submitting) return;
    _resetCountdownTimer();
  }

  // Get primary color from device profile or fallback to theme primary
  Color _getPrimaryColor() {
    if (_deviceProfile?.primaryColor != null &&
        _deviceProfile!.primaryColor!.isNotEmpty) {
      try {
        // Parse hex color (e.g., #FF5733)
        final hexColor = _deviceProfile!.primaryColor!.replaceAll('#', '');
        if (hexColor.length == 6) {
          return Color(int.parse('FF$hexColor', radix: 16));
        }
      } catch (e) {
        // If parsing fails, fall back to theme color
      }
    }
    return Theme.of(context).primaryColor;
  }

  // Custom decoder for .lottie files (DotLottie format)
  Future<LottieComposition?> _lottieDecoder(List<int> bytes) async {
    try {
      return await LottieComposition.decodeZip(
        bytes,
        filePicker: (files) {
          // Find the first JSON file in the animations folder
          try {
            return files.firstWhere(
              (f) =>
                  f.name.startsWith('animations/') && f.name.endsWith('.json'),
            );
          } catch (e) {
            // If not found in animations folder, try any JSON file
            try {
              return files.firstWhere((f) => f.name.endsWith('.json'));
            } catch (e2) {
              throw Exception('No JSON file found in .lottie archive');
            }
          }
        },
      );
    } catch (e) {
      // If decoding fails, return null to trigger errorBuilder
      return null;
    }
  }

  /// Build a Lottie widget that loads from cache for offline support
  Widget _buildCachedLottie({
    required String url,
    required double width,
    required double height,
    bool repeat = false,
  }) {
    final cacheManager = DefaultCacheManager();

    // Build full URL if needed (relative paths)
    final fullUrl = url.startsWith('http') ? url : '${ApiService.baseUrl}$url';

    return FutureBuilder<File>(
      future: cacheManager.getSingleFile(fullUrl),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(
            child: SizedBox(
              width: 60,
              height: 60,
              child: CircularProgressIndicator(strokeWidth: 2),
            ),
          );
        }

        if (snapshot.hasError || !snapshot.hasData) {
          // Fallback to network if cache fails
          return Lottie.network(
            fullUrl,
            decoder: url.endsWith('.lottie') ? _lottieDecoder : null,
            repeat: repeat,
            fit: BoxFit.contain,
            width: width,
            height: height,
            errorBuilder: (context, error, stackTrace) {
              return const Center(child: Icon(Icons.error_outline, size: 32));
            },
          );
        }

        // Load from cached file
        return Lottie.file(
          snapshot.data!,
          decoder: url.endsWith('.lottie') ? _lottieDecoder : null,
          repeat: repeat,
          fit: BoxFit.contain,
          width: width,
          height: height,
          errorBuilder: (context, error, stackTrace) {
            return const Center(child: Icon(Icons.error_outline, size: 32));
          },
        );
      },
    );
  }

  @override
  void initState() {
    super.initState();
    _initialize();
  }

  Future<void> _initialize() async {
    final auth = await StorageService.getDeviceAuth();
    final token = auth?['deviceToken'] as String?;

    if (token == null) {
      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(
            builder: (_) => SetupScreen(
              themeService: widget.themeService ?? ThemeService(),
            ),
          ),
        );
      }
      return;
    }

    setState(() {
      _deviceToken = token;
      _refreshToken = auth?['refreshToken'] as String?;
      _tokenExpiresAt = auth?['tokenExpiresAt'] as DateTime?;
      _refreshTokenExpiresAt = auth?['refreshTokenExpiresAt'] as DateTime?;
    });

    // Ensure token is still valid; attempt refresh if expired
    // Only reset if refresh token is expired (can't recover)
    if (_isRefreshExpired()) {
      await _resetApp();
      return;
    }

    // Try to refresh if access token is expired, but don't reset on network errors
    if (_isTokenExpired()) {
      final refreshed = await _refreshDeviceTokenIfNeeded(force: true);
      // Only reset if refresh explicitly failed (UNAUTHORIZED)
      if (!refreshed) {
        await _resetApp();
        return;
      }
    }

    // Load haptic feedback setting
    final hapticEnabled = await StorageService.getHapticFeedbackEnabled();
    setState(() {
      _hapticFeedbackEnabled = hapticEnabled;
    });

    await _loadDeviceProfile();
    await _loadQueuedRatings();
    _startPolling();
    _monitorConnectivity();
    // Start retry timer if there are queued items (handled in _loadQueuedRatings)

    // Start screen pinning/lock task mode
    await LauncherService.startLockTask();
  }

  Future<void> _loadDeviceProfile() async {
    if (_deviceToken == null) return;

    try {
      // First, try to load questions from storage (from pairing)
      List<RatingQuestion> questions = [];
      final storedQuestions = await StorageService.getDeviceQuestions();
      if (storedQuestions != null && storedQuestions.isNotEmpty) {
        questions = storedQuestions
            .map((q) => RatingQuestion.fromJson(q))
            .toList();
      }

      DeviceProfile? profile;
      try {
        profile = await _withAuthRetry(
          (token) => ApiService.getDeviceProfile(token).timeout(
            const Duration(seconds: 10),
            onTimeout: () {
              throw Exception('Request timeout - please check your connection');
            },
          ),
        );
      } catch (e) {
        // If we get an exception, check if it's UNAUTHORIZED
        if (e.toString().contains('UNAUTHORIZED') ||
            e.toString().contains('401')) {
          await _resetApp();
          return;
        }
        // For network errors, profile will be null, but we'll use fallback
        profile = null;
      }

      // Only reset if profile is null AND refresh token is expired
      // If profile is null due to network error but refresh token is still valid,
      // use fallback questions and continue
      if (profile == null) {
        if (_isRefreshExpired()) {
          await _resetApp();
          return;
        }
        // Network error but token still valid - use fallback questions
        if (mounted) {
          setState(() {
            _deviceProfile = DeviceProfile(
              vendorId: null,
              deviceProfileId: null,
            );
            _questions = storedQuestions != null && storedQuestions.isNotEmpty
                ? storedQuestions
                      .map((q) => RatingQuestion.fromJson(q))
                      .toList()
                : [
                    RatingQuestion(
                      id: 'overall-experience',
                      questionText: 'How was your experience today?',
                      prompt: 'How was your experience today?',
                      questionType: 'rating',
                      order: 0,
                      required: true,
                    ),
                  ];
            _currentQuestionIndex = 0;
            _answers = {};
            _score = null;
            _isInitializing = false;
          });
        }
        return;
      }

      // At this point, profile is guaranteed to be non-null
      final nonNullProfile = profile;

      await _applyAuthFromResponse({
        'deviceToken': nonNullProfile.deviceToken ?? _deviceToken,
        'refreshToken': nonNullProfile.refreshToken,
        'tokenExpiresAt': nonNullProfile.tokenExpiresAt,
        'refreshTokenExpiresAt': nonNullProfile.refreshTokenExpiresAt,
      });

      // If no stored questions, try to fetch from API
      if (questions.isEmpty) {
        if (nonNullProfile.deviceProfileId != null) {
          try {
            questions =
                await ApiService.getRatingQuestions(
                  nonNullProfile.deviceProfileId!,
                ).timeout(
                  const Duration(seconds: 10),
                  onTimeout: () {
                    throw Exception('Request timeout');
                  },
                );
            // Store fetched questions for future use
            if (questions.isNotEmpty) {
              await StorageService.setDeviceQuestions(
                questions.map((q) => q.toJson()).toList(),
              );
            }
          } catch (e) {
            // If unauthorized, exit kiosk mode
            if (e.toString().contains('UNAUTHORIZED') ||
                e.toString().contains('401')) {
              await _resetApp();
              return;
            }
            // If timeout or other error, use fallback questions
            // Fallback to questions from profile
            if (nonNullProfile.questions != null) {
              questions = (nonNullProfile.questions as List)
                  .map((q) => RatingQuestion.fromJson(q))
                  .toList();
            }
          }
        } else if (nonNullProfile.questions != null) {
          questions = (nonNullProfile.questions as List)
              .map((q) => RatingQuestion.fromJson(q))
              .toList();
        }
      }

      // Normalize and sort questions
      if (questions.isEmpty) {
        questions = [
          RatingQuestion(
            id: 'overall-experience',
            questionText: 'How was your experience today?',
            prompt: 'How was your experience today?',
            questionType: 'rating',
            order: 0,
            required: true,
          ),
        ];
      }

      questions.sort((a, b) => (a.order ?? 0).compareTo(b.order ?? 0));
      questions = questions.asMap().entries.map((entry) {
        final q = entry.value;
        return RatingQuestion(
          id: q.id ?? entry.key,
          questionText:
              q.questionText ?? q.prompt ?? 'How was your experience?',
          prompt: q.prompt ?? q.questionText ?? 'How was your experience?',
          questionType: q.questionType ?? 'rating',
          order: entry.key,
          required: q.required ?? true,
          options: q.options,
        );
      }).toList();

      print('DEBUG: Device Profile Fetched: ${nonNullProfile.toJson()}');
      if (nonNullProfile.emojiPack != null) {
        print('DEBUG: Emoji Pack Size: ${nonNullProfile.emojiPack!.length}');
        nonNullProfile.emojiPack!.forEach((key, value) {
          print('DEBUG: Emoji $key: ${value} (Type: ${value})');
        });
      } else {
        print('DEBUG: No Emoji Pack found in profile');
      }

      // Check if emoji pack URLs have changed and clear cache if needed
      await _handleEmojiCaching(nonNullProfile);

      // Pre-cache all emoji files for offline use
      await _preCacheEmojis(nonNullProfile);

      setState(() {
        _deviceProfile = nonNullProfile;
        _questions = questions;
        _vendorId = nonNullProfile.vendorId;
        _currentQuestionIndex = 0;
        _answers = {};
        _score = null;
        _isInitializing = false;
      });

      if (nonNullProfile.vendorId != null) {
        await LauncherService.setVendorId(nonNullProfile.vendorId!);
      }
    } catch (e) {
      developer.log(
        'Error loading device profile',
        name: 'KioskScreen',
        error: e,
        level: 1000,
      );
      // Handle error - maybe token is invalid or network issue
      if (e.toString().contains('UNAUTHORIZED') ||
          e.toString().contains('401')) {
        developer.log(
          'UNAUTHORIZED while loading device profile - resetting app',
          name: 'KioskScreen',
          level: 1000,
        );
        await _resetApp();
        return;
      }

      // If network error or timeout, show UI with default questions
      // This prevents the app from being stuck
      if (mounted) {
        setState(() {
          _deviceProfile = DeviceProfile(vendorId: null, deviceProfileId: null);
          _questions = [
            RatingQuestion(
              id: 'overall-experience',
              questionText: 'How was your experience today?',
              prompt: 'How was your experience today?',
              questionType: 'rating',
              order: 0,
              required: true,
            ),
          ];
          _currentQuestionIndex = 0;
          _answers = {};
          _score = null;
          _isInitializing = false;
        });
      }
    }
  }

  /// Handles emoji caching - clears cache only when emoji URLs have changed
  Future<void> _handleEmojiCaching(DeviceProfile profile) async {
    // Extract current emoji URLs from the new profile
    final Map<int, String?> newEmojiUrls = {};
    if (profile.emojiPack != null) {
      profile.emojiPack!.forEach((key, value) {
        newEmojiUrls[key] = value?.fileUrl;
      });
    }

    // Get previously stored emoji URLs
    final storedEmojiUrls = await StorageService.getEmojiPackUrls();

    // Check if emoji URLs have changed
    bool hasChanged = false;
    final List<String> urlsToEvict = [];

    if (storedEmojiUrls == null) {
      // No stored URLs - first time or cleared, no need to evict
      hasChanged = true;
      print('DEBUG: First time loading emoji pack, caching new URLs');
    } else {
      // Compare stored vs new URLs
      final allKeys = <int>{...storedEmojiUrls.keys, ...newEmojiUrls.keys};
      for (final key in allKeys) {
        final oldUrl = storedEmojiUrls[key];
        final newUrl = newEmojiUrls[key];
        if (oldUrl != newUrl) {
          hasChanged = true;
          // If old URL exists and has changed, add to eviction list
          if (oldUrl != null && oldUrl.isNotEmpty) {
            urlsToEvict.add(oldUrl);
            print('DEBUG: Emoji $key URL changed: $oldUrl -> $newUrl');
          }
        }
      }
    }

    if (hasChanged) {
      // Evict old cached images that have changed
      if (urlsToEvict.isNotEmpty) {
        print('DEBUG: Clearing ${urlsToEvict.length} cached emoji images');
        final cacheManager = DefaultCacheManager();
        for (final url in urlsToEvict) {
          try {
            // Build full URL if needed (relative paths)
            final fullUrl = url.startsWith('http')
                ? url
                : '${ApiService.baseUrl}$url';
            await cacheManager.removeFile(fullUrl);
            print('DEBUG: Evicted cached emoji: $fullUrl');
          } catch (e) {
            print('DEBUG: Failed to evict cache for $url: $e');
          }
        }
      }

      // Store the new emoji URLs for future comparison
      await StorageService.setEmojiPackUrls(newEmojiUrls);
      print('DEBUG: Stored new emoji pack URLs');
    } else {
      print('DEBUG: Emoji pack unchanged, using cached images');
    }
  }

  /// Pre-caches all emoji files for offline use
  /// This ensures emojis are available even when the device is offline
  Future<void> _preCacheEmojis(DeviceProfile profile) async {
    if (profile.emojiPack == null || profile.emojiPack!.isEmpty) {
      return;
    }

    final cacheManager = DefaultCacheManager();
    int cachedCount = 0;
    int failedCount = 0;

    print('DEBUG: Starting emoji pre-caching for offline use...');

    // Pre-cache all emoji files
    for (final entry in profile.emojiPack!.entries) {
      final emoji = entry.value;
      if (emoji?.fileUrl == null || emoji!.fileUrl.isEmpty) {
        continue;
      }

      // Build full URL if needed (relative paths)
      final fullUrl = emoji.fileUrl.startsWith('http')
          ? emoji.fileUrl
          : '${ApiService.baseUrl}${emoji.fileUrl}';

      try {
        // Pre-fetch and cache the file
        // This will download and store the file in cache for offline use
        await cacheManager.getSingleFile(fullUrl);
        cachedCount++;
        print('DEBUG: Pre-cached emoji ${entry.key}: $fullUrl');
      } catch (e) {
        failedCount++;
        print('DEBUG: Failed to pre-cache emoji ${entry.key} ($fullUrl): $e');
        // Continue caching other emojis even if one fails
      }
    }

    print(
      'DEBUG: Emoji pre-caching complete: $cachedCount cached, $failedCount failed',
    );
  }

  Future<void> _loadQueuedRatings() async {
    final queued = await StorageService.getQueuedRatings();
    setState(() {
      _queuedRatings = queued;
    });
    if (queued.isNotEmpty) {
      // Start retry timer if there are queued items
      _startQueuedRatingsRetry();
      // Try to submit queued ratings immediately
      _submitQueuedRatings();
    }
  }

  void _startPolling() {
    // Heartbeat every 10 minutes
    _heartbeatTimer = Timer.periodic(const Duration(minutes: 10), (_) async {
      if (!mounted) return; // Prevent memory leak if widget is disposed

      // Only reset if refresh token is expired (can't recover)
      if (_isRefreshExpired()) {
        if (mounted) await _resetApp();
        return;
      }

      // Try to ensure token is valid, but don't reset on network errors
      await _refreshDeviceTokenIfNeeded();

      if (!mounted) return; // Check again after async operation

      if (_deviceToken == null) {
        if (mounted) await _resetApp();
        return;
      }

      try {
        final isValid = await ApiService.sendHeartbeat(_deviceToken!);
        if (!mounted) return; // Check after async operation

        if (!isValid) {
          // Heartbeat returned false (401) - try refresh
          final refreshed = await _refreshDeviceTokenIfNeeded(force: true);
          if (!mounted) return; // Check after async operation

          if (refreshed && _deviceToken != null) {
            final retry = await ApiService.sendHeartbeat(_deviceToken!);
            if (!mounted) return; // Check after async operation

            if (!retry) {
              // Still invalid after refresh - reset
              if (mounted) await _resetApp();
            }
          } else if (!refreshed) {
            // Refresh failed with UNAUTHORIZED - reset
            if (mounted) await _resetApp();
          }
          // If refreshed returned true but we still have network issues, keep token
        }
      } catch (e) {
        if (!mounted) return; // Check after exception

        // Network error - don't reset, just log and continue
        developer.log(
          'Heartbeat network error - continuing with existing token',
          name: 'KioskScreen',
          error: e,
          level: 900,
        );
      }
    });

    // Ping check every 10 seconds
    _pingTimer = Timer.periodic(const Duration(seconds: 10), (_) async {
      if (!mounted) return; // Prevent memory leak if widget is disposed

      // Only reset if refresh token is expired (can't recover)
      if (_isRefreshExpired()) {
        if (mounted) await _resetApp();
        return;
      }

      if (!mounted) return; // Check again after async operation

      if (_deviceToken == null) {
        if (mounted) await _resetApp();
        return;
      }

      try {
        final pinged = await ApiService.checkPing(_deviceToken!);
        if (!mounted) return; // Check after async operation

        if (pinged) {
          await ApiService.sendHeartbeat(_deviceToken!);
          if (!mounted) return; // Check after async operation
        }
      } catch (e) {
        if (!mounted) return; // Check after exception

        final errorStr = e.toString();
        if (errorStr.contains('UNAUTHORIZED') || errorStr.contains('401')) {
          // Actual auth failure - try refresh
          developer.log(
            'Ping check returned UNAUTHORIZED - attempting token refresh',
            name: 'KioskScreen',
            error: e,
            level: 1000,
          );
          final refreshed = await _refreshDeviceTokenIfNeeded(force: true);
          if (!mounted) return; // Check after async operation

          if (!refreshed && _deviceToken != null) {
            // Refresh failed with UNAUTHORIZED - reset
            developer.log(
              'Token refresh failed after UNAUTHORIZED ping - resetting app',
              name: 'KioskScreen',
              level: 1000,
            );
            if (mounted) await _resetApp();
          }
          // If refreshed returned true, keep token even if network issues persist
        } else {
          // For other errors (network, timeout), just continue - don't reset
          developer.log(
            'Ping check network error - continuing',
            name: 'KioskScreen',
            error: e,
            level: 800,
          );
        }
      }
    });

    // Exit check every 30 minutes
    _exitCheckTimer = Timer.periodic(const Duration(minutes: 30), (_) async {
      if (!mounted) return; // Prevent memory leak if widget is disposed

      // Only reset if refresh token is expired (can't recover)
      if (_isRefreshExpired()) {
        if (mounted) await _resetApp();
        return;
      }

      if (!mounted) return; // Check again after async operation

      if (_deviceToken == null) {
        if (mounted) await _resetApp();
        return;
      }

      final shouldExit = await _withAuthRetry(
        (token) => ApiService.checkExit(token),
      );

      if (!mounted) return; // Check after async operation

      // Only reset if we got null AND refresh token is expired
      // If null due to network error, we'll retry next time
      if (shouldExit == null && _isRefreshExpired()) {
        // Token issue and can't refresh - reset without clearing launcher
        if (mounted) await _resetApp();
      } else if (shouldExit == true) {
        // Admin requested exit - clear launcher settings
        if (mounted) await _resetApp(clearLauncher: true);
      }
    });
  }

  void _monitorConnectivity() {
    // Cancel existing subscription to prevent duplicates
    _connectivitySubscription?.cancel();

    _connectivitySubscription = Connectivity().onConnectivityChanged.listen((
      result,
    ) {
      if (!mounted) return; // Prevent memory leak if widget is disposed

      if (result != ConnectivityResult.none && _queuedRatings.isNotEmpty) {
        _submitQueuedRatings();
      }
    });
  }

  void _startQueuedRatingsRetry() {
    // Only start timer if there are queued items
    if (_queuedRatings.isEmpty) return;

    // Cancel existing timer to prevent duplicates
    _queuedRatingsRetryTimer?.cancel();

    // Retry queued ratings every 30 seconds
    _queuedRatingsRetryTimer = Timer.periodic(const Duration(seconds: 30), (
      _,
    ) async {
      if (!mounted) return; // Prevent memory leak if widget is disposed

      // Stop timer if queue is empty
      if (_queuedRatings.isEmpty) {
        _queuedRatingsRetryTimer?.cancel();
        return;
      }

      developer.log(
        'Retrying queued ratings (${_queuedRatings.length} queued)',
        name: 'KioskScreen',
        level: 700,
      );
      await _submitQueuedRatings();
    });
  }

  void _stopQueuedRatingsRetry() {
    _queuedRatingsRetryTimer?.cancel();
    _queuedRatingsRetryTimer = null;
  }

  /// Reset the app and navigate to setup screen.
  ///
  /// [useDirectStop] - If true, bypasses PIN dialog (for safe entry PIN exit)
  /// [clearLauncher] - If true, clears default launcher and opens settings.
  ///                   Should only be true for explicit user/admin exit requests,
  ///                   NOT for token expiry or unauthorized errors.
  Future<void> _resetApp({
    bool useDirectStop = false,
    bool clearLauncher = false,
  }) async {
    // Early return if widget is already disposed - prevents memory leak navigation
    if (!mounted) {
      developer.log(
        '_resetApp called but widget is disposed - preventing navigation',
        name: 'KioskScreen',
        level: 900,
      );
      return;
    }

    developer.log(
      'Resetting app - clearing device token and navigating to setup screen\n'
      'useDirectStop: $useDirectStop, clearLauncher: $clearLauncher',
      name: 'KioskScreen',
      level: 1000,
    );

    // Cancel all timers
    _heartbeatTimer?.cancel();
    _pingTimer?.cancel();
    _exitCheckTimer?.cancel();
    _autoSubmitTimer?.cancel();
    _formInactivityTimer?.cancel();
    _countdownTimer?.cancel();
    _countdownDelayTimer?.cancel();

    // Stop screen pinning/lock task mode FIRST (before navigation)
    if (useDirectStop) {
      // Use direct stop (bypasses PIN dialog) for safe entry PIN
      await LauncherService.stopLockTaskDirectly();
      // Small delay to ensure lock task is fully stopped
      await Future.delayed(const Duration(milliseconds: 300));
    } else {
      // Use regular stop (shows PIN dialog) for vendor PIN exit
      await LauncherService.stopLockTask();
    }

    // Check mounted after async operations to prevent navigation if disposed
    if (!mounted) {
      developer.log(
        'Widget disposed during _resetApp - preventing navigation',
        name: 'KioskScreen',
        level: 900,
      );
      return;
    }

    // Only clear launcher settings for explicit exit requests (admin/user initiated)
    // NOT for token expiry or unauthorized errors
    if (clearLauncher) {
      await LauncherService.clearDefaultLauncher();
      await LauncherService.openLauncherSettings();

      // Check again after async operations
      if (!mounted) {
        developer.log(
          'Widget disposed during launcher operations - preventing navigation',
          name: 'KioskScreen',
          level: 900,
        );
        return;
      }
    }

    await StorageService.clearDeviceToken();
    await StorageService.clearQueuedRatings();

    // Final check before navigation - critical to prevent memory leak navigation
    if (mounted) {
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(
          builder: (_) =>
              SetupScreen(themeService: widget.themeService ?? ThemeService()),
        ),
      );
    } else {
      developer.log(
        'Widget disposed before navigation - preventing navigation to setup screen',
        name: 'KioskScreen',
        level: 900,
      );
    }
  }

  Future<void> _stopKioskMode() async {
    // Just stop the lock task, allowing access to OS
    // Do NOT clear token or navigate away
    await LauncherService.stopLockTask();
  }

  Future<void> _showSetupDialog() async {
    await showDialog(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Device Setup'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ListTile(
                leading: const Icon(Icons.refresh),
                title: const Text('Refresh Data'),
                subtitle: const Text('Reload questions & settings'),
                onTap: () {
                  Navigator.pop(context);
                  _loadDeviceProfile();
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Refreshing data...')),
                  );
                },
              ),
              const Divider(),
              ListTile(
                leading: const Icon(Icons.screen_lock_rotation),
                title: FutureBuilder<bool>(
                  future: LauncherService.isInLockTaskMode(),
                  builder: (context, snapshot) {
                    final locked = snapshot.data ?? false;
                    return Text(
                      locked ? 'Exit Kiosk Mode' : 'Enable Kiosk Mode',
                    );
                  },
                ),
                subtitle: FutureBuilder<bool>(
                  future: LauncherService.isInLockTaskMode(),
                  builder: (context, snapshot) {
                    final locked = snapshot.data ?? false;
                    return Text(
                      locked
                          ? 'Unlock to system (requires PIN)'
                          : 'Lock app to screen',
                    );
                  },
                ),
                onTap: () async {
                  final locked = await LauncherService.isInLockTaskMode();
                  Navigator.pop(context);
                  if (locked) {
                    _stopKioskMode();
                  } else {
                    LauncherService.startLockTask();
                  }
                },
              ),
              const Divider(),
              SwitchListTile(
                secondary: const Icon(Icons.vibration),
                title: const Text('Haptic Feedback'),
                subtitle: const Text('Vibrate on interactions'),
                value: _hapticFeedbackEnabled,
                onChanged: (bool value) async {
                  setDialogState(() {
                    _hapticFeedbackEnabled = value;
                  });
                  setState(() {
                    _hapticFeedbackEnabled = value;
                  });
                  await StorageService.setHapticFeedbackEnabled(value);
                  if (value) {
                    print('DEBUG: Testing haptic feedback from settings');
                    try {
                      HapticFeedback.heavyImpact();
                      HapticFeedback.vibrate();
                    } catch (e) {
                      print('DEBUG: Haptic error in settings: $e');
                    }
                  }
                },
              ),
              const Divider(),
              ListTile(
                leading: const Icon(Icons.palette),
                title: const Text('Theme'),
                subtitle: Text(
                  widget.themeService?.themeMode == ThemeMode.light
                      ? 'Light'
                      : widget.themeService?.themeMode == ThemeMode.dark
                      ? 'Dark'
                      : 'System',
                ),
                trailing: DropdownButton<ThemeMode>(
                  value: widget.themeService?.themeMode ?? ThemeMode.system,
                  underline: const SizedBox(),
                  items: const [
                    DropdownMenuItem(
                      value: ThemeMode.light,
                      child: Text('Light'),
                    ),
                    DropdownMenuItem(
                      value: ThemeMode.dark,
                      child: Text('Dark'),
                    ),
                    DropdownMenuItem(
                      value: ThemeMode.system,
                      child: Text('System'),
                    ),
                  ],
                  onChanged: (ThemeMode? mode) {
                    if (mode != null && widget.themeService != null) {
                      widget.themeService!.setThemeMode(mode);
                      setDialogState(() {});
                    }
                  },
                ),
              ),
              const Divider(),
              ListTile(
                leading: const Icon(Icons.logout, color: Colors.red),
                title: const Text(
                  'Reset App',
                  style: TextStyle(color: Colors.red),
                ),
                subtitle: const Text('Clear token & re-provision'),
                onTap: () {
                  Navigator.pop(context);
                  // Confirm reset
                  showDialog(
                    context: context,
                    builder: (context) => AlertDialog(
                      title: const Text('Confirm Reset'),
                      content: const Text(
                        'Are you sure? This will unpair the device.',
                      ),
                      actions: [
                        TextButton(
                          onPressed: () => Navigator.pop(context),
                          child: const Text('Cancel'),
                        ),
                        ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: Colors.red,
                          ),
                          onPressed: () {
                            Navigator.pop(context);
                            // User explicitly wants to reset - clear launcher settings
                            _resetApp(clearLauncher: true);
                          },
                          child: const Text(
                            'Reset',
                            style: TextStyle(color: Colors.white),
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Close'),
            ),
          ],
        ),
      ),
    );
  }

  void _handleAnswer(String questionId, String answerValue) {
    setState(() {
      _answers[questionId] = answerValue;
    });

    final question = _questions.firstWhere(
      (q) => q.id.toString() == questionId,
    );
    if (question.questionType == 'rating') {
      final scoreValue = int.tryParse(answerValue);
      if (scoreValue != null && scoreValue >= 1 && scoreValue <= 5) {
        if (_currentQuestionIndex == 0 || _score == null) {
          setState(() {
            _score = scoreValue;
          });
        }
      }
    }
  }

  void _handleNext({String? providedAnswer}) {
    final currentQuestion = _questions[_currentQuestionIndex];

    if (currentQuestion.required == true) {
      final answer = providedAnswer ?? _answers[currentQuestion.id.toString()];
      if (answer == null || answer.isEmpty) {
        return;
      }
    }

    final isLastQuestion = _currentQuestionIndex >= _questions.length - 1;
    if (isLastQuestion) {
      final ratingQuestion = _questions.firstWhere(
        (q) => q.questionType == 'rating',
        orElse: () => _questions.first,
      );
      final ratingAnswer =
          providedAnswer != null &&
              currentQuestion.id.toString() == ratingQuestion.id.toString()
          ? providedAnswer
          : _answers[ratingQuestion.id.toString()];
      final primaryScore =
          _score ??
          (ratingAnswer != null ? int.tryParse(ratingAnswer) : null) ??
          3;

      setState(() {
        _clickedRating = primaryScore;
        _showThankYou = true;
        _currentQuestionIndex = 0;
      });

      // Auto-submit after 5 seconds if user doesn't click "Tell us more"
      _autoSubmitTimer?.cancel();
      _autoSubmitTimer = Timer(const Duration(seconds: 5), () {
        if (mounted && _showThankYou && !_showFeedback) {
          _submitRating(primaryScore);
        }
      });
    } else {
      setState(() {
        _currentQuestionIndex++;
      });
    }
  }

  void _handlePrevious() {
    if (_currentQuestionIndex > 0) {
      setState(() {
        _currentQuestionIndex--;
      });
    }
  }

  void _handleScoreClick(int selectedScore) {
    if (_submitting || _showThankYou) return;

    // Trigger haptic feedback
    if (_hapticFeedbackEnabled) {
      print('DEBUG: Triggering haptic feedback');
      try {
        HapticFeedback.heavyImpact();
        // Also try vibrate as fallback
        HapticFeedback.vibrate();
      } catch (e) {
        print('DEBUG: Haptic feedback error: $e');
      }
    }

    final currentQuestion = _questions[_currentQuestionIndex];
    _handleAnswer(currentQuestion.id.toString(), selectedScore.toString());
    setState(() {
      _clickedRating = selectedScore;
    });
    _handleNext(providedAnswer: selectedScore.toString());
  }

  Future<void> _submitRating(int ratingScore) async {
    _countdownTimer?.cancel();
    _countdownDelayTimer?.cancel();
    setState(() {
      _countdownSeconds = null;
    });
    if (_deviceToken == null) return;

    setState(() {
      _submitting = true;
    });

    // Capture the exact time when user submits the rating
    final submittedAt = DateTime.now();

    final answerPayload = _buildAnswerPayload();
    final primaryScore = _getPrimaryScore(ratingScore, answerPayload);

    final payload = {
      'deviceToken': _deviceToken,
      'score': primaryScore,
      'answers': answerPayload.map((a) => a.toJson()).toList(),
      if (_feedbackData['customerName']?.isNotEmpty == true)
        'customerName': _feedbackData['customerName'],
      if (_feedbackData['contact']?.isNotEmpty == true)
        'contact': _feedbackData['contact'],
      if (_feedbackData['comment']?.isNotEmpty == true)
        'comment': _feedbackData['comment'],
      'submittedAt': submittedAt.toIso8601String(),
    };

    try {
      final submitted = await _withAuthRetry<bool>((token) async {
        await ApiService.submitRating(
          deviceToken: token,
          score: primaryScore,
          answers: answerPayload,
          customerName: _feedbackData['customerName'],
          contact: _feedbackData['contact'],
          comment: _feedbackData['comment'],
          submittedAt: submittedAt,
        ).timeout(
          const Duration(seconds: 10),
          onTimeout: () {
            throw Exception('Request timeout - please check your connection');
          },
        );
        return true;
      });

      if (submitted != true) {
        throw Exception('UNAUTHORIZED');
      }

      setState(() {
        _showFeedback = false;
        _showThankYou = true;
        _clickedRating = _score ?? ratingScore;
        _ratingSubmitted = true;
      });

      // After successful submission, loop back to first question after 2 seconds
      Timer(const Duration(seconds: 2), () {
        if (mounted) {
          setState(() {
            _ratingSubmitted = false;
            _score = null;
            _answers = {};
            _currentQuestionIndex = 0;
            _showThankYou = false;
            _clickedRating = null;
            _feedbackData = {'customerName': '', 'contact': '', 'comment': ''};
            _countdownTimer?.cancel();
            _countdownSeconds = null;
          });
        }
      });
    } catch (e) {
      if (e.toString().contains('UNAUTHORIZED')) {
        developer.log(
          'UNAUTHORIZED while submitting rating - resetting app',
          name: 'KioskScreen',
          error: e,
          level: 1000,
        );
        await _resetApp();
      } else {
        developer.log(
          'Error submitting rating - queuing for retry',
          name: 'KioskScreen',
          error: e,
          level: 900,
        );
        // Queue for retry
        await _queueRating(payload);
        // Reset UI state back to question page on error/offline
        if (mounted) {
          setState(() {
            _showFeedback = false;
            _showThankYou = false;
            _ratingSubmitted = false;
            _score = null;
            _answers = {};
            _currentQuestionIndex = 0;
            _clickedRating = null;
            _feedbackData = {'customerName': '', 'contact': '', 'comment': ''};
            _countdownTimer?.cancel();
            _countdownSeconds = null;
          });
        }
      }
    } finally {
      if (mounted) {
        setState(() {
          _submitting = false;
        });
      }
    }
  }

  List<RatingAnswer> _buildAnswerPayload() {
    final payload = <RatingAnswer>[];
    for (final question in _questions) {
      final answer = _answers[question.id.toString()];
      if (answer != null && answer.isNotEmpty) {
        payload.add(RatingAnswer(questionId: question.id, answerValue: answer));
      }
    }
    return payload;
  }

  int _getPrimaryScore(int fallbackScore, List<RatingAnswer> answers) {
    final ratingAnswer = answers.firstWhere((a) {
      final q = _questions.firstWhere(
        (q) => q.id.toString() == a.questionId.toString(),
      );
      return q.questionType == 'rating';
    }, orElse: () => RatingAnswer(questionId: 0, answerValue: ''));

    if (ratingAnswer.answerValue.isNotEmpty) {
      final scoreValue = int.tryParse(ratingAnswer.answerValue);
      if (scoreValue != null && scoreValue >= 1 && scoreValue <= 5) {
        return scoreValue;
      }
    }
    return fallbackScore;
  }

  /// Calculate average score from all rating-type questions
  /// Returns the average rounded to nearest integer (1-5)
  int? _calculateAverageRatingScore() {
    final ratingScores = <int>[];

    for (final question in _questions) {
      if (question.questionType == 'rating') {
        final answer = _answers[question.id.toString()];
        if (answer != null && answer.isNotEmpty) {
          final scoreValue = int.tryParse(answer);
          if (scoreValue != null && scoreValue >= 1 && scoreValue <= 5) {
            ratingScores.add(scoreValue);
          }
        }
      }
    }

    if (ratingScores.isEmpty) return null;

    final average = ratingScores.reduce((a, b) => a + b) / ratingScores.length;
    // Round to nearest integer and clamp between 1 and 5
    return (average.round()).clamp(1, 5);
  }

  Map<String, String> _feedbackData = {
    'customerName': '',
    'contact': '',
    'comment': '',
  };

  Future<void> _queueRating(Map<String, dynamic> rating) async {
    final queuedRating = {
      ...rating,
      'id': '${DateTime.now().millisecondsSinceEpoch}-${_queuedRatings.length}',
    };
    await StorageService.addQueuedRating(queuedRating);
    setState(() {
      _queuedRatings = [..._queuedRatings, queuedRating];
    });
    // Start retry timer when items are queued
    _startQueuedRatingsRetry();
  }

  Future<void> _submitQueuedRatings() async {
    if (!mounted) return; // Prevent memory leak if widget is disposed
    if (_deviceToken == null || _queuedRatings.isEmpty) return;

    // Prevent concurrent submission attempts
    if (_submittingQueued) return;

    _submittingQueued = true;

    try {
      // Only reset if refresh token is expired (can't recover)
      if (_isRefreshExpired()) {
        if (mounted) await _resetApp();
        return;
      }

      if (!mounted) return; // Check after async operation

      if (_deviceToken == null) {
        if (mounted) await _resetApp();
        return;
      }

      final successfulIds = <String>[];
      for (final rating in _queuedRatings) {
        if (!mounted) break; // Stop if widget is disposed

        try {
          // Parse the stored submittedAt timestamp if available
          DateTime? submittedAt;
          if (rating['submittedAt'] != null) {
            try {
              submittedAt = DateTime.parse(rating['submittedAt']);
            } catch (e) {
              // If parsing fails, use current time as fallback
              developer.log(
                'Failed to parse submittedAt timestamp, using current time',
                name: 'KioskScreen',
                error: e,
                level: 800,
              );
            }
          }

          final submitted = await _withAuthRetry<bool>((token) async {
            await ApiService.submitRating(
              deviceToken: token,
              score: rating['score'],
              answers:
                  (rating['answers'] as List?)
                      ?.map(
                        (a) => RatingAnswer(
                          questionId: a['questionId'],
                          answerValue: a['answerValue'],
                        ),
                      )
                      .toList() ??
                  [],
              customerName: rating['customerName'],
              contact: rating['contact'],
              comment: rating['comment'],
              submittedAt: submittedAt,
            ).timeout(
              const Duration(seconds: 10),
              onTimeout: () {
                throw Exception(
                  'Request timeout - please check your connection',
                );
              },
            );
            return true;
          });

          if (!mounted) break; // Check after async operation

          // Only reset if we got null AND refresh token is expired
          // If null due to network error, keep in queue for retry
          if (submitted != true) {
            if (_isRefreshExpired()) {
              if (mounted) await _resetApp();
              return;
            }
            // Network error - keep in queue for retry
            continue;
          }

          successfulIds.add(rating['id']);
          await StorageService.removeQueuedRating(rating['id']);
          if (!mounted) break; // Check after async operation
        } catch (e) {
          if (!mounted) break; // Stop if widget is disposed

          final errorStr = e.toString();
          if (errorStr.contains('UNAUTHORIZED') || errorStr.contains('401')) {
            developer.log(
              'UNAUTHORIZED while submitting queued rating',
              name: 'KioskScreen',
              error: e,
              level: 1000,
            );
            // Only reset if refresh token is expired
            if (_isRefreshExpired()) {
              if (mounted) await _resetApp();
              return;
            }
            // Try to refresh token and keep in queue
            await _refreshDeviceTokenIfNeeded(force: true);
            if (!mounted) break; // Check after async operation
          } else {
            developer.log(
              'Error submitting queued rating - keeping in queue for retry',
              name: 'KioskScreen',
              error: e,
              level: 900,
            );
          }
          // Keep in queue for retry (network errors, etc.)
        }
      }

      // Reload queued ratings from storage to ensure UI state matches storage
      // This handles cases where ratings were successfully removed from storage
      final remainingQueued = await StorageService.getQueuedRatings();
      if (mounted) {
        setState(() {
          _queuedRatings = remainingQueued;
        });
        // Stop timer if queue is empty, start it if there are items
        if (_queuedRatings.isEmpty) {
          _stopQueuedRatingsRetry();
        } else {
          _startQueuedRatingsRetry();
        }
      }
    } finally {
      _submittingQueued = false;
    }
  }

  void _handleExitButtonClick() {
    setState(() {
      _showPinDialog = true;
    });
  }

  Future<void> _handlePinSubmit() async {
    if (_pinInput.trim().isEmpty) {
      setState(() {
        _pinError = 'PIN is required';
      });
      return;
    }

    if (_vendorId == null) {
      setState(() {
        _pinError = 'Vendor information not available';
      });
      return;
    }

    setState(() {
      _verifyingPin = true;
      _pinError = null;
    });

    try {
      // Call API to verify PIN
      final isValid = await ApiService.verifyPin(
        vendorId: _vendorId!,
        pin: _pinInput.trim(),
      );

      if (isValid) {
        // PIN verified successfully - close dialog and exit kiosk mode
        if (mounted) {
          Navigator.of(context).pop();
          setState(() {
            _showPinDialog = false;
            _pinInput = '';
            _pinError = null;
          });
        }
        // Exit kiosk mode after dialog closes - user explicitly wants to exit
        await _resetApp(clearLauncher: true);
      } else {
        // PIN verification failed
        if (mounted) {
          setState(() {
            _pinError = 'Invalid PIN';
            _verifyingPin = false;
          });
        }
      }
    } catch (e) {
      // Handle API errors
      if (mounted) {
        setState(() {
          _pinError =
              'Failed to verify PIN: ${e.toString().replaceAll('Exception: ', '')}';
          _verifyingPin = false;
        });
      }
    }
  }

  @override
  void dispose() {
    _heartbeatTimer?.cancel();
    _pingTimer?.cancel();
    _exitCheckTimer?.cancel();
    _autoSubmitTimer?.cancel();
    _formInactivityTimer?.cancel();
    _countdownTimer?.cancel();
    _countdownDelayTimer?.cancel();
    _queuedRatingsRetryTimer?.cancel();
    _connectivitySubscription?.cancel();
    _logoClickTimer?.cancel();
    // Ensure lock task is stopped if screen is disposed
    LauncherService.stopLockTask();
    super.dispose();
  }

  void _handleLogoClick() {
    final now = DateTime.now();

    // Reset counter if more than 2 seconds passed since last click
    if (_lastLogoClickTime != null &&
        now.difference(_lastLogoClickTime!).inSeconds > 2) {
      _logoClickCount = 0;
    }

    _logoClickCount++;
    _lastLogoClickTime = now;

    // Cancel existing timer
    _logoClickTimer?.cancel();

    // If 10 clicks reached, show PIN dialog
    if (_logoClickCount >= 10) {
      _logoClickCount = 0;
      _openSafeEntryDialog();
      return;
    }

    // Reset counter after 2 seconds of no clicks
    _logoClickTimer = Timer(const Duration(seconds: 2), () {
      if (mounted) {
        setState(() {
          _logoClickCount = 0;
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
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Entering kiosk mode...'),
          duration: Duration(seconds: 2),
          backgroundColor: Colors.green,
        ),
      );
    }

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

    // Show confirmation message
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Exiting kiosk mode...'),
          duration: Duration(seconds: 2),
          backgroundColor: Colors.orange,
        ),
      );
    }

    // Exit kiosk mode using direct stop (bypasses PIN dialog)
    await _resetApp(useDirectStop: true);
  }

  @override
  Widget build(BuildContext context) {
    if (_deviceToken == null) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    // Show loading only during initialization
    if (_isInitializing && _questions.isEmpty) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    // Show PIN dialog if needed
    if (_showPinDialog) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _showPinDialog) {
          showDialog(
            context: context,
            barrierDismissible: false,
            builder: (_) => _buildPinDialog(),
          ).then((_) {
            // Reset dialog state when dialog is closed
            if (mounted) {
              setState(() {
                _showPinDialog = false;
                _pinInput = '';
                _pinError = null;
              });
            }
          });
        }
      });
    }

    // Show Safe Entry PIN dialog if needed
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

    return PopScope(
      canPop: false, // Prevent back button from closing/minimizing the app
      child: Scaffold(
        body: Stack(
          children: [
            if (_showThankYou && _clickedRating != null)
              _buildThankYouScreen()
            else if (_showFeedback)
              _buildFeedbackScreen()
            else
              _buildQuestionScreen(),
            // Exit buttons (temporary boxes)
            Positioned(
              top: 16,
              right: 16,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  // Force exit to setup button
                  Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    decoration: BoxDecoration(
                      color: Colors.red.shade700.withOpacity(0.8),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Material(
                      color: Colors.transparent,
                      child: InkWell(
                        onTap: () async {
                          await _showSetupDialog();
                        },
                        borderRadius: BorderRadius.circular(8),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: const [
                              Icon(
                                Icons.settings,
                                color: Colors.white,
                                size: 20,
                              ),
                              SizedBox(width: 8),
                              Text(
                                'Setup',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 14,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                  // Exit with PIN button
                  Container(
                    decoration: BoxDecoration(
                      color: Colors.grey.shade800.withOpacity(0.7),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Material(
                      color: Colors.transparent,
                      child: InkWell(
                        onTap: _handleExitButtonClick,
                        borderRadius: BorderRadius.circular(8),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: const [
                              Icon(
                                Icons.exit_to_app,
                                color: Colors.white,
                                size: 20,
                              ),
                              SizedBox(width: 8),
                              Text(
                                'Exit',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 14,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            if (_queuedRatings.isNotEmpty)
              Positioned(
                bottom: 16,
                left: 0,
                right: 0,
                child: Center(
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.orange,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Text(
                      '${_queuedRatings.length} rating${_queuedRatings.length != 1 ? 's' : ''} queued',
                      style: const TextStyle(color: Colors.white),
                    ),
                  ),
                ),
              ),
          ],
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
                'Enter PIN to exit kiosk mode',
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
              child: Text(locked ? 'Exit' : 'Enable'),
            ),
          ],
        );
      },
    );
  }

  Widget _buildPinDialog() {
    return AlertDialog(
      title: const Text('Enter PIN'),
      content: StatefulBuilder(
        builder: (context, setDialogState) {
          return Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('Please enter the vendor PIN to exit kiosk mode.'),
              const SizedBox(height: 16),
              TextField(
                decoration: const InputDecoration(
                  labelText: 'PIN',
                  border: OutlineInputBorder(),
                ),
                obscureText: true,
                maxLength: 6,
                keyboardType: TextInputType.number,
                onChanged: (value) {
                  setDialogState(() {
                    _pinInput = value;
                    _pinError = null;
                  });
                },
                onSubmitted: (_) => _handlePinSubmit(),
              ),
              if (_pinError != null) ...[
                const SizedBox(height: 8),
                Text(
                  _pinError!,
                  style: const TextStyle(color: Colors.red, fontSize: 12),
                ),
              ],
            ],
          );
        },
      ),
      actions: [
        TextButton(
          onPressed: _verifyingPin
              ? null
              : () {
                  Navigator.of(context).pop();
                  setState(() {
                    _showPinDialog = false;
                    _pinInput = '';
                    _pinError = null;
                  });
                },
          child: const Text('Cancel'),
        ),
        ElevatedButton(
          onPressed: _verifyingPin
              ? null
              : () async {
                  await _handlePinSubmit();
                },
          child: _verifyingPin
              ? const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Text('Submit'),
        ),
      ],
    );
  }

  /// Build emoji widget based on average score from all rating questions
  Widget? _buildEmojiFromAverageScore() {
    // Calculate average score from all rating questions
    final averageScore = _calculateAverageRatingScore();
    final displayScore = averageScore ?? _clickedRating;

    if (displayScore != null &&
        _deviceProfile?.emojiPack?[displayScore] != null) {
      final emoji = _deviceProfile!.emojiPack![displayScore]!;
      if (emoji.fileType == 'lottie') {
        return _buildCachedLottie(
          url: emoji.fileUrl,
          width: 288,
          height: 288,
          repeat: true,
        );
      } else if (emoji.fileType == 'gif') {
        return CachedNetworkImage(
          imageUrl: emoji.fileUrl.startsWith('http')
              ? emoji.fileUrl
              : '${ApiService.baseUrl}${emoji.fileUrl}',
          fit: BoxFit.contain,
          placeholder: (context, url) =>
              const Center(child: CircularProgressIndicator()),
          errorWidget: (context, url, error) =>
              const Icon(Icons.favorite, size: 200, color: Colors.red),
          memCacheWidth: 288,
          memCacheHeight: 288,
        );
      } else {
        return CachedNetworkImage(
          imageUrl: emoji.fileUrl.startsWith('http')
              ? emoji.fileUrl
              : '${ApiService.baseUrl}${emoji.fileUrl}',
          fit: BoxFit.contain,
          placeholder: (context, url) =>
              const Center(child: CircularProgressIndicator()),
          errorWidget: (context, url, error) =>
              const Icon(Icons.favorite, size: 200, color: Colors.red),
          memCacheWidth: 288,
          memCacheHeight: 288,
        );
      }
    }
    return null;
  }

  Widget _buildThankYouScreen() {
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (_deviceProfile?.vendorLogoUrl != null) ...[
              GestureDetector(
                onTap: _handleLogoClick,
                child: SizedBox(
                  width: 180,
                  height: 180,
                  child: ColorFiltered(
                    colorFilter: Theme.of(context).brightness == Brightness.dark
                        ? const ColorFilter.mode(Colors.white, BlendMode.srcIn)
                        : const ColorFilter.mode(
                            Colors.transparent,
                            BlendMode.dst,
                          ),
                    child: CachedNetworkImage(
                      imageUrl: _deviceProfile!.vendorLogoUrl!,
                      fit: BoxFit.contain,
                      placeholder: (context, url) => const Center(
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                      errorWidget: (context, url, error) =>
                          const Icon(Icons.image),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 24),
            ],
            RepaintBoundary(
              child: TweenAnimationBuilder<double>(
                tween: Tween<double>(
                  begin: _ratingSubmitted
                      ? 0.3
                      : (_clickedRating != null ? 0.3 : 1.0),
                  end: 1.0,
                ),
                duration: const Duration(milliseconds: 800),
                curve: Curves.elasticOut,
                builder: (context, scale, child) {
                  return Transform.scale(
                    scale: scale,
                    child: SizedBox(
                      width: 288,
                      height: 288,
                      child: _ratingSubmitted
                          ? Lottie.asset(
                              'public/lottie/success.lottie',
                              decoder: _lottieDecoder,
                              repeat: false,
                              fit: BoxFit.contain,
                              frameBuilder: (context, child, frame) {
                                // Always show child once animation is loaded (frame is not null)
                                // frame can be 0 or any number, but null means not loaded yet
                                return frame != null
                                    ? child
                                    : const Center(
                                        child: CircularProgressIndicator(),
                                      );
                              },
                              errorBuilder: (context, error, stackTrace) {
                                return Center(
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      const Icon(Icons.error_outline, size: 48),
                                      const SizedBox(height: 8),
                                      Text(
                                        'Error loading animation',
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: Theme.of(
                                            context,
                                          ).colorScheme.error,
                                        ),
                                      ),
                                    ],
                                  ),
                                );
                              },
                            )
                          : (_buildEmojiFromAverageScore() ??
                                const Icon(
                                  Icons.favorite,
                                  size: 200,
                                  color: Colors.red,
                                )),
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 32),
            const Text(
              'Thank you for rating!',
              style: TextStyle(fontSize: 36, fontWeight: FontWeight.bold),
              textAlign: TextAlign.center,
            ),
            if (!_ratingSubmitted && _showThankYou) ...[
              const SizedBox(height: 32),
              Builder(
                builder: (context) {
                  final isIOS =
                      Theme.of(context).platform == TargetPlatform.iOS;

                  if (isIOS) {
                    return CupertinoButton.filled(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 32,
                        vertical: 14,
                      ),
                      borderRadius: BorderRadius.circular(12),
                      color: _getPrimaryColor(),
                      onPressed: () {
                        setState(() {
                          _showThankYou = false;
                          _clickedRating = null;
                          _showFeedback = true;
                        });
                      },
                      child: const Text(
                        'Tell us more',
                        style: TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    );
                  } else {
                    return ElevatedButton(
                      onPressed: () {
                        setState(() {
                          _showThankYou = false;
                          _clickedRating = null;
                          _showFeedback = true;
                        });
                      },
                      style: ElevatedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 32,
                          vertical: 16,
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      child: const Text('Tell us more'),
                    );
                  }
                },
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildFeedbackScreen() {
    // Auto-submit flow:
    // 1. When form loads → wait 2 seconds (counter hidden)
    // 2. After 2 seconds with no touch → start 15-second countdown (counter shown)
    // 3. After 15 seconds → submit form
    // 4. On any input → reset, wait 2 seconds again, then start 15-second countdown

    // Check if neither timer is active
    final hasActiveTimer =
        _countdownTimer != null || _countdownDelayTimer != null;
    if (!hasActiveTimer && !_submitting) {
      // Start countdown immediately on form load
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && !_submitting) {
          _startCountdownTimer();
        }
      });
    }

    return Listener(
      behavior: HitTestBehavior.translucent,
      onPointerDown: (_) => _handleUserInteraction(),
      onPointerMove: (_) => _handleUserInteraction(),
      onPointerUp: (_) => _handleUserInteraction(),
      child: Stack(
        children: [
          // Countdown timer display in top left corner - iOS style circular progress
          if (_countdownSeconds != null && !_submitting)
            Positioned(
              top: 16,
              left: 16,
              child: Builder(
                builder: (context) {
                  final isDark =
                      Theme.of(context).brightness == Brightness.dark;
                  final progress = 1.0 - (_countdownSeconds! / 15.0);

                  return Container(
                    width: 56,
                    height: 56,
                    decoration: BoxDecoration(
                      color: isDark
                          ? CupertinoColors.secondarySystemBackground
                          : CupertinoColors.systemBackground,
                      shape: BoxShape.circle,
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withOpacity(0.1),
                          blurRadius: 8,
                          offset: const Offset(0, 2),
                        ),
                      ],
                    ),
                    child: Stack(
                      alignment: Alignment.center,
                      children: [
                        SizedBox(
                          width: 56,
                          height: 56,
                          child: CircularProgressIndicator(
                            value: progress,
                            strokeWidth: 3,
                            backgroundColor: isDark
                                ? CupertinoColors.tertiarySystemFill
                                : CupertinoColors.quaternarySystemFill,
                            valueColor: AlwaysStoppedAnimation<Color>(
                              CupertinoColors.systemBlue,
                            ),
                          ),
                        ),
                        Text(
                          '$_countdownSeconds',
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w600,
                            color: isDark
                                ? CupertinoColors.label
                                : CupertinoColors.label,
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
          Builder(
            builder: (context) {
              final isIOS = Theme.of(context).platform == TargetPlatform.iOS;
              final isDark = Theme.of(context).brightness == Brightness.dark;
              final colorScheme = Theme.of(context).colorScheme;

              if (isIOS) {
                return Center(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 32,
                      vertical: 24,
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const SizedBox(height: 40),
                        const Text(
                          'Tell us more',
                          style: TextStyle(
                            fontSize: 34,
                            fontWeight: FontWeight.w600,
                            letterSpacing: -0.5,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Share your feedback with us',
                          style: TextStyle(
                            fontSize: 17,
                            color: isDark
                                ? CupertinoColors.secondaryLabel
                                : CupertinoColors.secondaryLabel,
                          ),
                        ),
                        const SizedBox(height: 32),
                        Container(
                          decoration: BoxDecoration(
                            color: isDark
                                ? CupertinoColors.secondarySystemBackground
                                : CupertinoColors
                                      .secondarySystemGroupedBackground,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                              color: CupertinoColors.separator,
                            ),
                          ),
                          child: Column(
                            children: [
                              CupertinoTextField(
                                placeholder: 'Name (optional)',
                                placeholderStyle: TextStyle(
                                  color: isDark
                                      ? CupertinoColors.placeholderText
                                      : CupertinoColors.placeholderText,
                                ),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 16,
                                  vertical: 14,
                                ),
                                decoration: const BoxDecoration(),
                                style: TextStyle(
                                  fontSize: 17,
                                  color: CupertinoColors.label,
                                ),
                                onChanged: (value) {
                                  _feedbackData['customerName'] = value;
                                  _resetCountdownTimer();
                                },
                                maxLength: 120,
                              ),
                              Container(
                                height: 0.5,
                                color: CupertinoColors.separator,
                              ),
                              CupertinoTextField(
                                placeholder: 'Contact (optional)',
                                placeholderStyle: TextStyle(
                                  color: isDark
                                      ? CupertinoColors.placeholderText
                                      : CupertinoColors.placeholderText,
                                ),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 16,
                                  vertical: 14,
                                ),
                                decoration: const BoxDecoration(),
                                style: TextStyle(
                                  fontSize: 17,
                                  color: CupertinoColors.label,
                                ),
                                onChanged: (value) {
                                  _feedbackData['contact'] = value;
                                  _resetCountdownTimer();
                                },
                                maxLength: 160,
                              ),
                              Container(
                                height: 0.5,
                                color: CupertinoColors.separator,
                              ),
                              CupertinoTextField(
                                placeholder: 'Comments (optional)',
                                placeholderStyle: TextStyle(
                                  color: isDark
                                      ? CupertinoColors.placeholderText
                                      : CupertinoColors.placeholderText,
                                ),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 16,
                                  vertical: 14,
                                ),
                                decoration: const BoxDecoration(),
                                style: TextStyle(
                                  fontSize: 17,
                                  color: CupertinoColors.label,
                                ),
                                maxLines: 4,
                                onChanged: (value) {
                                  _feedbackData['comment'] = value;
                                  _resetCountdownTimer();
                                },
                                maxLength: 1000,
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 32),
                        Row(
                          children: [
                            Expanded(
                              child: CupertinoButton(
                                padding: const EdgeInsets.symmetric(
                                  vertical: 14,
                                ),
                                borderRadius: BorderRadius.circular(12),
                                color: isDark
                                    ? CupertinoColors.secondarySystemBackground
                                    : CupertinoColors
                                          .secondarySystemGroupedBackground,
                                onPressed: _submitting
                                    ? null
                                    : () {
                                        _countdownTimer?.cancel();
                                        _countdownDelayTimer?.cancel();
                                        // Submit rating without form data when canceled
                                        if (_score != null) {
                                          _feedbackData = {
                                            'customerName': '',
                                            'contact': '',
                                            'comment': '',
                                          };
                                          _submitRating(_score!);
                                        } else {
                                          setState(() {
                                            _showFeedback = false;
                                            _feedbackData = {
                                              'customerName': '',
                                              'contact': '',
                                              'comment': '',
                                            };
                                            _countdownSeconds = null;
                                          });
                                        }
                                      },
                                child: Text(
                                  'Cancel',
                                  style: TextStyle(
                                    fontSize: 17,
                                    fontWeight: FontWeight.w600,
                                    color: CupertinoColors.label,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              flex: 2,
                              child: CupertinoButton.filled(
                                padding: const EdgeInsets.symmetric(
                                  vertical: 14,
                                ),
                                borderRadius: BorderRadius.circular(12),
                                color: _getPrimaryColor(),
                                disabledColor:
                                    CupertinoColors.quaternarySystemFill,
                                onPressed: _submitting
                                    ? null
                                    : () {
                                        _submitRating(_score ?? 3);
                                      },
                                child: _submitting
                                    ? const SizedBox(
                                        width: 20,
                                        height: 20,
                                        child: CupertinoActivityIndicator(
                                          radius: 10,
                                          color: CupertinoColors.white,
                                        ),
                                      )
                                    : const Text(
                                        'Submit',
                                        style: TextStyle(
                                          fontSize: 17,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              } else {
                // Android/Material style - iOS-like appearance
                return Center(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 32,
                      vertical: 24,
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const SizedBox(height: 40),
                        const Text(
                          'Tell us more',
                          style: TextStyle(
                            fontSize: 34,
                            fontWeight: FontWeight.w600,
                            letterSpacing: -0.5,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Share your feedback with us',
                          style: TextStyle(
                            fontSize: 17,
                            color: isDark
                                ? colorScheme.onSurface.withOpacity(0.7)
                                : Colors.grey.shade600,
                          ),
                        ),
                        const SizedBox(height: 32),
                        Container(
                          decoration: BoxDecoration(
                            color: isDark
                                ? colorScheme.surfaceContainerHighest
                                : Colors.grey.shade50,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                              color: isDark
                                  ? colorScheme.outline.withOpacity(0.3)
                                  : Colors.grey.shade300,
                            ),
                          ),
                          child: Column(
                            children: [
                              TextField(
                                decoration: InputDecoration(
                                  hintText: 'Name (optional)',
                                  hintStyle: TextStyle(
                                    color: isDark
                                        ? colorScheme.onSurface.withOpacity(0.5)
                                        : Colors.grey.shade500,
                                  ),
                                  border: InputBorder.none,
                                  contentPadding: const EdgeInsets.symmetric(
                                    horizontal: 16,
                                    vertical: 14,
                                  ),
                                ),
                                style: TextStyle(
                                  fontSize: 17,
                                  color: isDark
                                      ? colorScheme.onSurface
                                      : Colors.black87,
                                ),
                                onChanged: (value) {
                                  _feedbackData['customerName'] = value;
                                  _resetCountdownTimer();
                                },
                                maxLength: 120,
                              ),
                              Container(
                                height: 0.5,
                                color: isDark
                                    ? colorScheme.outline.withOpacity(0.3)
                                    : Colors.grey.shade300,
                              ),
                              TextField(
                                decoration: InputDecoration(
                                  hintText: 'Contact (optional)',
                                  hintStyle: TextStyle(
                                    color: isDark
                                        ? colorScheme.onSurface.withOpacity(0.5)
                                        : Colors.grey.shade500,
                                  ),
                                  border: InputBorder.none,
                                  contentPadding: const EdgeInsets.symmetric(
                                    horizontal: 16,
                                    vertical: 14,
                                  ),
                                ),
                                style: TextStyle(
                                  fontSize: 17,
                                  color: isDark
                                      ? colorScheme.onSurface
                                      : Colors.black87,
                                ),
                                onChanged: (value) {
                                  _feedbackData['contact'] = value;
                                  _resetCountdownTimer();
                                },
                                maxLength: 160,
                              ),
                              Container(
                                height: 0.5,
                                color: isDark
                                    ? colorScheme.outline.withOpacity(0.3)
                                    : Colors.grey.shade300,
                              ),
                              TextField(
                                decoration: InputDecoration(
                                  hintText: 'Comments (optional)',
                                  hintStyle: TextStyle(
                                    color: isDark
                                        ? colorScheme.onSurface.withOpacity(0.5)
                                        : Colors.grey.shade500,
                                  ),
                                  border: InputBorder.none,
                                  contentPadding: const EdgeInsets.symmetric(
                                    horizontal: 16,
                                    vertical: 14,
                                  ),
                                ),
                                style: TextStyle(
                                  fontSize: 17,
                                  color: isDark
                                      ? colorScheme.onSurface
                                      : Colors.black87,
                                ),
                                maxLines: 4,
                                onChanged: (value) {
                                  _feedbackData['comment'] = value;
                                  _resetCountdownTimer();
                                },
                                maxLength: 1000,
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 32),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton(
                                onPressed: _submitting
                                    ? null
                                    : () {
                                        _countdownTimer?.cancel();
                                        _countdownDelayTimer?.cancel();
                                        // Submit rating without form data when canceled
                                        if (_score != null) {
                                          _feedbackData = {
                                            'customerName': '',
                                            'contact': '',
                                            'comment': '',
                                          };
                                          _submitRating(_score!);
                                        } else {
                                          setState(() {
                                            _showFeedback = false;
                                            _feedbackData = {
                                              'customerName': '',
                                              'contact': '',
                                              'comment': '',
                                            };
                                            _countdownSeconds = null;
                                          });
                                        }
                                      },
                                style: OutlinedButton.styleFrom(
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 14,
                                  ),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                ),
                                child: Text(
                                  'Cancel',
                                  style: TextStyle(
                                    fontSize: 17,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              flex: 2,
                              child: ElevatedButton(
                                onPressed: _submitting
                                    ? null
                                    : () {
                                        _submitRating(_score ?? 3);
                                      },
                                style: ElevatedButton.styleFrom(
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 14,
                                  ),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  elevation: 0,
                                ),
                                child: _submitting
                                    ? const SizedBox(
                                        width: 20,
                                        height: 20,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2,
                                        ),
                                      )
                                    : const Text(
                                        'Submit',
                                        style: TextStyle(
                                          fontSize: 17,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }
            },
          ),
        ],
      ),
    );
  }

  Widget _buildQuestionScreen() {
    if (_questions.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }

    final currentQuestion = _questions[_currentQuestionIndex];
    final progress = (_currentQuestionIndex / _questions.length) * 100;

    return Stack(
      children: [
        Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 24, 24, 120),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (_deviceProfile?.vendorLogoUrl != null) ...[
                  SizedBox(
                    width: 150,
                    height: 150,
                    child: ColorFiltered(
                      colorFilter:
                          Theme.of(context).brightness == Brightness.dark
                          ? const ColorFilter.mode(
                              Colors.white,
                              BlendMode.srcIn,
                            )
                          : const ColorFilter.mode(
                              Colors.transparent,
                              BlendMode.dst,
                            ),
                      child: CachedNetworkImage(
                        imageUrl: _deviceProfile!.vendorLogoUrl!,
                        fit: BoxFit.contain,
                        placeholder: (context, url) => const Center(
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                        errorWidget: (context, url, error) =>
                            const Icon(Icons.image),
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                ],
                // Step indicator dots
                RepaintBoundary(
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: _questions.asMap().entries.map((entry) {
                      final index = entry.key;
                      final isCompleted = index < _currentQuestionIndex;
                      final isCurrent = index == _currentQuestionIndex;
                      final hasAnswer =
                          _answers[entry.value.id.toString()] != null &&
                          _answers[entry.value.id.toString()]!.isNotEmpty;

                      return AnimatedContainer(
                        duration: const Duration(milliseconds: 300),
                        width: isCurrent ? 32 : 12,
                        height: 12,
                        margin: const EdgeInsets.symmetric(horizontal: 4),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(6),
                          color: isCurrent
                              ? _getPrimaryColor()
                              : (isCompleted || hasAnswer)
                              ? _getPrimaryColor().withOpacity(0.5)
                              : Colors.grey.shade300,
                          boxShadow: isCurrent
                              ? [
                                  BoxShadow(
                                    color: _getPrimaryColor().withOpacity(0.4),
                                    blurRadius: 8,
                                    offset: const Offset(0, 2),
                                  ),
                                ]
                              : null,
                        ),
                      );
                    }).toList(),
                  ),
                ),
                const SizedBox(height: 32),
                const SizedBox(height: 32),
                const SizedBox(height: 32),
                // Question Content
                Column(
                  key: ValueKey<int>(_currentQuestionIndex),
                  children: [
                    // Question text with animation
                    AnimatedSwitcher(
                      duration: const Duration(milliseconds: 400),
                      transitionBuilder:
                          (Widget child, Animation<double> animation) {
                            return FadeTransition(
                              opacity: animation,
                              child: SlideTransition(
                                position:
                                    Tween<Offset>(
                                      begin: const Offset(0, 0.3),
                                      end: Offset.zero,
                                    ).animate(
                                      CurvedAnimation(
                                        parent: animation,
                                        curve: Curves.easeOutCubic,
                                      ),
                                    ),
                                child: child,
                              ),
                            );
                          },
                      child: Column(
                        key: ValueKey<String>(
                          '${currentQuestion.id}_${_currentQuestionIndex}',
                        ),
                        children: [
                          Text(
                            currentQuestion.questionText ??
                                currentQuestion.prompt ??
                                'How was your experience?',
                            style: const TextStyle(
                              fontSize: 32,
                              fontWeight: FontWeight.bold,
                            ),
                            textAlign: TextAlign.center,
                          ),
                          if (currentQuestion.required == true) ...[
                            const SizedBox(height: 8),
                            const Text(
                              '* Required',
                              style: TextStyle(
                                color: Colors.grey,
                                fontSize: 14,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 48),
                    // Question input based on type (no animation for emojis)
                    _buildQuestionInput(currentQuestion),
                  ],
                ),
                const SizedBox(height: 32),
                // Navigation buttons
                if (currentQuestion.questionType != 'rating')
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      if (_currentQuestionIndex > 0)
                        OutlinedButton(
                          onPressed: _handlePrevious,
                          style: OutlinedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 32,
                              vertical: 16,
                            ),
                          ),
                          child: const Text('Previous'),
                        ),
                      if (_currentQuestionIndex > 0) const SizedBox(width: 16),
                      if (currentQuestion.required != true)
                        OutlinedButton(
                          onPressed: _handleNext,
                          style: OutlinedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 32,
                              vertical: 16,
                            ),
                          ),
                          child: const Text('Skip'),
                        ),
                      if (currentQuestion.required != true)
                        const SizedBox(width: 16),
                      ElevatedButton(
                        onPressed:
                            (currentQuestion.required == true &&
                                (_answers[currentQuestion.id.toString()] ==
                                        null ||
                                    _answers[currentQuestion.id.toString()]!
                                        .isEmpty))
                            ? null
                            : () => _handleNext(),
                        style: ElevatedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 32,
                            vertical: 16,
                          ),
                        ),
                        child: Text(
                          _currentQuestionIndex >= _questions.length - 1
                              ? 'Finish'
                              : 'Next',
                        ),
                      ),
                    ],
                  ),
              ],
            ),
          ),
        ),
        // Progress bar at bottom
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
            // decoration: BoxDecoration(
            //   color: Colors.white,
            //   boxShadow: [
            //     BoxShadow(
            //       color: Colors.black.withOpacity(0.05),
            //       blurRadius: 10,
            //       offset: const Offset(0, -2),
            //     ),
            //   ],
            // ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    AnimatedSwitcher(
                      duration: const Duration(milliseconds: 300),
                      transitionBuilder:
                          (Widget child, Animation<double> animation) {
                            return FadeTransition(
                              opacity: animation,
                              child: SlideTransition(
                                position: Tween<Offset>(
                                  begin: const Offset(0, 0.5),
                                  end: Offset.zero,
                                ).animate(animation),
                                child: child,
                              ),
                            );
                          },
                      child: Text(
                        'Question ${_currentQuestionIndex + 1} of ${_questions.length}',
                        key: ValueKey<int>(_currentQuestionIndex),
                        style: TextStyle(
                          color: Colors.grey.shade700,
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                    AnimatedSwitcher(
                      duration: const Duration(milliseconds: 300),
                      transitionBuilder:
                          (Widget child, Animation<double> animation) {
                            return ScaleTransition(
                              scale: animation,
                              child: child,
                            );
                          },
                      child: Container(
                        key: ValueKey<int>(progress.round()),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: _getPrimaryColor().withOpacity(0.1),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          '${progress.round()}%',
                          style: TextStyle(
                            color: _getPrimaryColor(),
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: SizedBox(
                    height: 8,
                    child: TweenAnimationBuilder<double>(
                      duration: const Duration(milliseconds: 500),
                      curve: Curves.easeInOut,
                      tween: Tween<double>(begin: 0, end: progress / 100),
                      builder: (context, value, _) => LinearProgressIndicator(
                        value: value,
                        backgroundColor: Colors.grey.shade300,
                        valueColor: AlwaysStoppedAnimation<Color>(
                          _getPrimaryColor(),
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildQuestionInput(RatingQuestion question) {
    switch (question.questionType) {
      case 'rating':
        return _buildRatingInput(question);
      case 'multiple_choice':
        return _buildMultipleChoiceInput(question);
      case 'text':
        return _buildTextInput(question);
      case 'yes_no':
        return _buildYesNoInput(question);
      default:
        return _buildRatingInput(question);
    }
  }

  Widget _buildRatingInput(RatingQuestion question) {
    return RepaintBoundary(
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [5, 4, 3, 2, 1].map((num) {
          final emoji = _deviceProfile?.emojiPack?[num];
          final isSelected = _answers[question.id.toString()] == num.toString();

          return RepaintBoundary(
            child: Container(
              width: 160,
              height: 160,
              margin: const EdgeInsets.symmetric(horizontal: 8),
              decoration: isSelected
                  ? BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(color: _getPrimaryColor(), width: 4),
                    )
                  : null,
              child: Stack(
                children: [
                  // The Emoji/Image Content
                  Center(
                    child: Padding(
                      padding: const EdgeInsets.all(8.0),
                      child: emoji != null
                          ? emoji.fileType == 'lottie'
                                ? _buildCachedLottie(
                                    url: emoji.fileUrl,
                                    width: 144,
                                    height: 144,
                                    repeat: false,
                                  )
                                : emoji.fileType == 'gif'
                                ? SizedBox(
                                    width: 144,
                                    height: 144,
                                    child: CachedNetworkImage(
                                      imageUrl: emoji.fileUrl.startsWith('http')
                                          ? emoji.fileUrl
                                          : '${ApiService.baseUrl}${emoji.fileUrl}',
                                      fit: BoxFit.contain,
                                      placeholder: (context, url) =>
                                          const Center(
                                            child: SizedBox(
                                              width: 60,
                                              height: 60,
                                              child: CircularProgressIndicator(
                                                strokeWidth: 2,
                                              ),
                                            ),
                                          ),
                                      errorWidget: (context, url, error) =>
                                          const Icon(
                                            Icons.favorite,
                                            size: 140,
                                            color: Colors.red,
                                          ),
                                      memCacheWidth: 160,
                                      memCacheHeight: 160,
                                    ),
                                  )
                                : SizedBox(
                                    width: 144,
                                    height: 144,
                                    child: CachedNetworkImage(
                                      imageUrl: emoji.fileUrl.startsWith('http')
                                          ? emoji.fileUrl
                                          : '${ApiService.baseUrl}${emoji.fileUrl}',
                                      fit: BoxFit.contain,
                                      placeholder: (context, url) =>
                                          const Center(
                                            child: SizedBox(
                                              width: 60,
                                              height: 60,
                                              child: CircularProgressIndicator(
                                                strokeWidth: 2,
                                              ),
                                            ),
                                          ),
                                      errorWidget: (context, url, error) =>
                                          const Icon(
                                            Icons.favorite,
                                            size: 140,
                                            color: Colors.red,
                                          ),
                                      memCacheWidth: 160,
                                      memCacheHeight: 160,
                                    ),
                                  )
                          : const Icon(
                              Icons.favorite,
                              size: 140,
                              color: Colors.red,
                            ),
                    ),
                  ),
                  // The InkWell Overlay for Ripple
                  Positioned.fill(
                    child: Material(
                      color: Colors.transparent,
                      shape: const CircleBorder(),
                      clipBehavior: Clip.hardEdge,
                      child: InkWell(
                        onTap: () => _handleScoreClick(num),
                        customBorder: const CircleBorder(),
                        splashColor: _getPrimaryColor().withOpacity(0.3),
                        highlightColor: _getPrimaryColor().withOpacity(0.1),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _buildMultipleChoiceInput(RatingQuestion question) {
    List<String> options = [];
    bool shouldRandomize = false;

    if (question.options != null) {
      if (question.options is List) {
        options = List<String>.from(question.options as List);
      } else if (question.options is Map) {
        final opts = question.options as Map<String, dynamic>;
        options = List<String>.from(opts['options'] ?? []);
        shouldRandomize = opts['randomize'] == true;
      }
    }

    if (shouldRandomize) {
      options = List.from(options)..shuffle();
    }

    return Column(
      children: options.map((option) {
        final isSelected = _answers[question.id.toString()] == option;
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: () {
                _handleAnswer(question.id.toString(), option);
                Future.delayed(const Duration(milliseconds: 300), () {
                  _handleNext(providedAnswer: option);
                });
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: isSelected ? _getPrimaryColor() : null,
                padding: const EdgeInsets.symmetric(vertical: 20),
              ),
              child: Text(option, style: const TextStyle(fontSize: 18)),
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _buildTextInput(RatingQuestion question) {
    return TextField(
      decoration: const InputDecoration(
        hintText: 'Type your answer...',
        border: OutlineInputBorder(),
      ),
      maxLines: 4,
      maxLength: 1000,
      onChanged: (value) {
        _handleAnswer(question.id.toString(), value);
      },
      controller: TextEditingController(
        text: _answers[question.id.toString()] ?? '',
      ),
    );
  }

  Widget _buildYesNoInput(RatingQuestion question) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        ElevatedButton(
          onPressed: () {
            _handleAnswer(question.id.toString(), 'yes');
            Future.delayed(const Duration(milliseconds: 300), () {
              _handleNext(providedAnswer: 'yes');
            });
          },
          style: ElevatedButton.styleFrom(
            backgroundColor: _answers[question.id.toString()] == 'yes'
                ? _getPrimaryColor()
                : null,
            padding: const EdgeInsets.symmetric(horizontal: 48, vertical: 20),
          ),
          child: const Text('Yes', style: TextStyle(fontSize: 20)),
        ),
        const SizedBox(width: 24),
        ElevatedButton(
          onPressed: () {
            _handleAnswer(question.id.toString(), 'no');
            Future.delayed(const Duration(milliseconds: 300), () {
              _handleNext(providedAnswer: 'no');
            });
          },
          style: ElevatedButton.styleFrom(
            backgroundColor: _answers[question.id.toString()] == 'no'
                ? _getPrimaryColor()
                : null,
            padding: const EdgeInsets.symmetric(horizontal: 48, vertical: 20),
          ),
          child: const Text('No', style: TextStyle(fontSize: 20)),
        ),
      ],
    );
  }
}
