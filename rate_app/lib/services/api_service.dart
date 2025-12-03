import 'dart:convert';
import 'package:http/http.dart' as http;
import '../models/device_profile.dart';
import '../models/rating_question.dart';
import '../models/rating_answer.dart';

class ApiService {
  // TODO: Update this with your actual API base URL
  // For development, use: http://localhost:3000
  // For production, use your deployed URL
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://localhost:3000',
  );

  // Pair device with pairing token and PIN
  static Future<Map<String, dynamic>> pairDevice({
    required String pairingToken,
    required String pairingPin,
  }) async {
    final response = await http.post(
      Uri.parse('$baseUrl/api/devices/pair'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'pairingToken': pairingToken,
        'pairingPin': pairingPin,
      }),
    );

    if (response.statusCode == 200) {
      return jsonDecode(response.body);
    } else {
      final error = jsonDecode(response.body);
      throw Exception(error['error'] ?? 'Pairing failed');
    }
  }

  // Get device profile
  static Future<DeviceProfile> getDeviceProfile(String deviceToken) async {
    final response = await http.get(
      Uri.parse('$baseUrl/api/devices/profile?deviceToken=$deviceToken'),
    );

    if (response.statusCode == 200) {
      return DeviceProfile.fromJson(jsonDecode(response.body));
    } else {
      throw Exception('Failed to load device profile');
    }
  }

  // Get rating questions for device profile
  static Future<List<RatingQuestion>> getRatingQuestions(
    int deviceProfileId,
  ) async {
    final response = await http.get(
      Uri.parse(
        '$baseUrl/api/rating-questions?deviceProfileId=$deviceProfileId',
      ),
    );

    if (response.statusCode == 200) {
      final List<dynamic> data = jsonDecode(response.body);
      return data.map((json) => RatingQuestion.fromJson(json)).toList();
    } else {
      throw Exception('Failed to load questions');
    }
  }

  // Submit rating
  static Future<void> submitRating({
    required String deviceToken,
    required int? score,
    required List<RatingAnswer> answers,
    String? customerName,
    String? contact,
    String? comment,
  }) async {
    final response = await http.post(
      Uri.parse('$baseUrl/api/ratings'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'deviceToken': deviceToken,
        if (score != null) 'score': score,
        'answers': answers.map((a) => a.toJson()).toList(),
        if (customerName != null && customerName.isNotEmpty)
          'customerName': customerName,
        if (contact != null && contact.isNotEmpty) 'contact': contact,
        if (comment != null && comment.isNotEmpty) 'comment': comment,
      }),
    );

    if (response.statusCode != 200) {
      if (response.statusCode == 401) {
        throw Exception('UNAUTHORIZED');
      }
      throw Exception('Failed to submit rating');
    }
  }

  // Send heartbeat
  static Future<bool> sendHeartbeat(String deviceToken) async {
    final response = await http.post(
      Uri.parse('$baseUrl/api/devices/heartbeat'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'deviceToken': deviceToken}),
    );

    if (response.statusCode == 401) {
      return false; // Token invalid
    }
    return response.statusCode == 200;
  }

  // Check for ping request
  static Future<bool> checkPing(String deviceToken) async {
    final response = await http.get(
      Uri.parse('$baseUrl/api/devices/ping?deviceToken=$deviceToken'),
    );

    if (response.statusCode == 200) {
      final data = jsonDecode(response.body);
      return data['pinged'] == true;
    }
    return false;
  }

  // Check for exit request
  static Future<bool> checkExit(String deviceToken) async {
    final response = await http.get(
      Uri.parse('$baseUrl/api/devices/exit-check?deviceToken=$deviceToken'),
    );

    if (response.statusCode == 401) {
      return true; // Token invalid, should exit
    }

    if (response.statusCode == 200) {
      final data = jsonDecode(response.body);
      return data['shouldExit'] == true;
    }
    return false;
  }

  // Verify PIN to exit
  static Future<bool> verifyPin({
    required int vendorId,
    required String pin,
  }) async {
    final response = await http.post(
      Uri.parse('$baseUrl/api/vendors/verify-pin'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'vendorId': vendorId, 'pin': pin}),
    );

    if (response.statusCode == 200) {
      final data = jsonDecode(response.body);
      return data['valid'] == true;
    }
    return false;
  }
}
