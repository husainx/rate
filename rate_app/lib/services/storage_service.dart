import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';

class StorageService {
  static const String _deviceTokenKey = 'deviceToken';
  static const String _deviceRefreshTokenKey = 'deviceRefreshToken';
  static const String _deviceTokenExpiresAtKey = 'deviceTokenExpiresAt';
  static const String _deviceRefreshExpiresAtKey = 'deviceRefreshExpiresAt';
  static const String _queuedRatingsKey = 'queuedRatings';
  static const String _deviceQuestionsKey = 'deviceQuestions';

  // Device Token
  static Future<String?> getDeviceToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_deviceTokenKey);
  }

  static Future<void> setDeviceToken(String token) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_deviceTokenKey, token);
  }

  static Future<Map<String, dynamic>?> getDeviceAuth() async {
    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString(_deviceTokenKey);
    if (token == null) return null;

    DateTime? parseDate(String? value) {
      if (value == null) return null;
      try {
        return DateTime.parse(value);
      } catch (_) {
        return null;
      }
    }

    return {
      'deviceToken': token,
      'refreshToken': prefs.getString(_deviceRefreshTokenKey),
      'tokenExpiresAt': parseDate(prefs.getString(_deviceTokenExpiresAtKey)),
      'refreshTokenExpiresAt': parseDate(
        prefs.getString(_deviceRefreshExpiresAtKey),
      ),
    };
  }

  static Future<void> setDeviceAuth({
    required String deviceToken,
    String? refreshToken,
    DateTime? tokenExpiresAt,
    DateTime? refreshTokenExpiresAt,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_deviceTokenKey, deviceToken);
    if (refreshToken != null) {
      await prefs.setString(_deviceRefreshTokenKey, refreshToken);
    }
    if (tokenExpiresAt != null) {
      await prefs.setString(
        _deviceTokenExpiresAtKey,
        tokenExpiresAt.toIso8601String(),
      );
    }
    if (refreshTokenExpiresAt != null) {
      await prefs.setString(
        _deviceRefreshExpiresAtKey,
        refreshTokenExpiresAt.toIso8601String(),
      );
    }
  }

  static Future<void> clearDeviceToken() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_deviceTokenKey);
    await prefs.remove(_deviceRefreshTokenKey);
    await prefs.remove(_deviceTokenExpiresAtKey);
    await prefs.remove(_deviceRefreshExpiresAtKey);
    await prefs.remove(_deviceQuestionsKey);
  }

  // Device Questions
  static Future<void> setDeviceQuestions(List<dynamic> questions) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_deviceQuestionsKey, jsonEncode(questions));
  }

  static Future<List<dynamic>?> getDeviceQuestions() async {
    final prefs = await SharedPreferences.getInstance();
    final questionsJson = prefs.getString(_deviceQuestionsKey);
    if (questionsJson != null) {
      try {
        return jsonDecode(questionsJson) as List<dynamic>;
      } catch (e) {
        return null;
      }
    }
    return null;
  }

  // Queued Ratings
  static Future<List<Map<String, dynamic>>> getQueuedRatings() async {
    final prefs = await SharedPreferences.getInstance();
    final json = prefs.getString(_queuedRatingsKey);
    if (json == null) return [];
    try {
      final List<dynamic> data = jsonDecode(json);
      return data.cast<Map<String, dynamic>>();
    } catch (e) {
      return [];
    }
  }

  static Future<void> saveQueuedRatings(
    List<Map<String, dynamic>> ratings,
  ) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_queuedRatingsKey, jsonEncode(ratings));
  }

  static Future<void> clearQueuedRatings() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_queuedRatingsKey);
  }

  static Future<void> addQueuedRating(Map<String, dynamic> rating) async {
    final ratings = await getQueuedRatings();
    ratings.add(rating);
    await saveQueuedRatings(ratings);
  }

  static Future<void> removeQueuedRating(String ratingId) async {
    final ratings = await getQueuedRatings();
    ratings.removeWhere((r) => r['id'] == ratingId);
    await saveQueuedRatings(ratings);
  }

  // Haptic Feedback Setting
  static const String _hapticFeedbackKey = 'hapticFeedback';

  static Future<bool> getHapticFeedbackEnabled() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_hapticFeedbackKey) ?? true; // Default to enabled
  }

  static Future<void> setHapticFeedbackEnabled(bool enabled) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_hapticFeedbackKey, enabled);
  }

  // Emoji Pack URLs - Store to track when settings change
  static const String _emojiPackUrlsKey = 'emojiPackUrls';

  /// Store emoji pack URLs as JSON for comparison
  static Future<void> setEmojiPackUrls(Map<int, String?> emojiUrls) async {
    final prefs = await SharedPreferences.getInstance();
    // Convert Map<int, String?> to Map<String, String?> for JSON encoding
    final jsonMap = emojiUrls.map((key, value) => MapEntry(key.toString(), value));
    await prefs.setString(_emojiPackUrlsKey, jsonEncode(jsonMap));
  }

  /// Get stored emoji pack URLs
  static Future<Map<int, String?>?> getEmojiPackUrls() async {
    final prefs = await SharedPreferences.getInstance();
    final json = prefs.getString(_emojiPackUrlsKey);
    if (json == null) return null;
    try {
      final Map<String, dynamic> data = jsonDecode(json);
      // Convert Map<String, String?> back to Map<int, String?>
      return data.map((key, value) => MapEntry(int.parse(key), value as String?));
    } catch (e) {
      return null;
    }
  }

  /// Clear stored emoji pack URLs
  static Future<void> clearEmojiPackUrls() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_emojiPackUrlsKey);
  }
}
