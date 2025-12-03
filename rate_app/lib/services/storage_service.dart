import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';

class StorageService {
  static const String _deviceTokenKey = 'deviceToken';
  static const String _queuedRatingsKey = 'queuedRatings';

  // Device Token
  static Future<String?> getDeviceToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_deviceTokenKey);
  }

  static Future<void> setDeviceToken(String token) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_deviceTokenKey, token);
  }

  static Future<void> clearDeviceToken() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_deviceTokenKey);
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

  static Future<void> saveQueuedRatings(List<Map<String, dynamic>> ratings) async {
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
}
