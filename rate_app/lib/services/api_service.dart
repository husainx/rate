import 'dart:convert';
import 'dart:developer' as developer;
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
    defaultValue: 'http://192.168.100.190:3000',
  );

  static void _logError(
    String method,
    String url,
    dynamic error, {
    int? statusCode,
    String? responseBody,
  }) {
    final timestamp = DateTime.now().toIso8601String();
    developer.log(
      'API ERROR [$method] $url\n'
      'Status: ${statusCode ?? 'N/A'}\n'
      'Error: $error\n'
      'Response: ${responseBody ?? 'N/A'}\n'
      'Time: $timestamp',
      name: 'ApiService',
      error: error,
      level: 1000, // Severe level
    );
  }

  static void _logRequest(
    String method,
    String url, {
    Map<String, dynamic>? body,
  }) {
    developer.log(
      'API REQUEST [$method] $url\n'
      'Body: ${body != null ? jsonEncode(body) : 'N/A'}',
      name: 'ApiService',
      level: 700, // Info level
    );
  }

  static void _logResponse(
    String method,
    String url,
    int statusCode, {
    String? body,
  }) {
    developer.log(
      'API RESPONSE [$method] $url\n'
      'Status: $statusCode\n'
      'Body: ${body ?? 'N/A'}',
      name: 'ApiService',
      level: 700, // Info level
    );
  }

  // Pair device with pairing token and PIN
  static Future<Map<String, dynamic>> pairDevice({
    required String pairingToken,
    required String pairingPin,
  }) async {
    final url = '$baseUrl/api/devices/pair';
    final body = {'pairingToken': pairingToken, 'pairingPin': pairingPin};

    try {
      _logRequest('POST', url, body: body);
      final response = await http.post(
        Uri.parse(url),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      );

      _logResponse('POST', url, response.statusCode, body: response.body);

      if (response.statusCode == 200) {
        return jsonDecode(response.body);
      } else {
        try {
          final error = jsonDecode(response.body);
          final errorMessage = error['error'] ?? 'Pairing failed';
          _logError(
            'POST',
            url,
            errorMessage,
            statusCode: response.statusCode,
            responseBody: response.body,
          );
          throw Exception(errorMessage);
        } catch (e) {
          if (e is Exception) rethrow;
          _logError(
            'POST',
            url,
            'Failed to parse error response',
            statusCode: response.statusCode,
            responseBody: response.body,
          );
          throw Exception('Pairing failed: ${response.statusCode}');
        }
      }
    } catch (e) {
      if (e is Exception) {
        _logError('POST', url, e.toString());
        rethrow;
      }
      _logError('POST', url, 'Network error: ${e.toString()}');
      throw Exception('Network error: ${e.toString()}');
    }
  }

  // Refresh device token using refresh token (or bootstrap for legacy devices)
  static Future<Map<String, dynamic>> refreshDeviceToken({
    required String deviceToken,
    String? refreshToken,
  }) async {
    final url = '$baseUrl/api/devices/refresh-token';
    final body = {
      'deviceToken': deviceToken,
      if (refreshToken != null) 'refreshToken': refreshToken,
    };

    try {
      _logRequest('POST', url, body: body);
      final response = await http.post(
        Uri.parse(url),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      );

      _logResponse('POST', url, response.statusCode, body: response.body);

      if (response.statusCode == 200) {
        return jsonDecode(response.body);
      } else if (response.statusCode == 401) {
        _logError(
          'POST',
          url,
          'UNAUTHORIZED',
          statusCode: 401,
          responseBody: response.body,
        );
        throw Exception('UNAUTHORIZED');
      } else {
        try {
          final error = jsonDecode(response.body);
          final errorMessage = error['error'] ?? 'Failed to refresh token';
          _logError(
            'POST',
            url,
            errorMessage,
            statusCode: response.statusCode,
            responseBody: response.body,
          );
          throw Exception(errorMessage);
        } catch (e) {
          if (e is Exception) rethrow;
          _logError(
            'POST',
            url,
            'Failed to parse error response',
            statusCode: response.statusCode,
            responseBody: response.body,
          );
          throw Exception('Failed to refresh token: ${response.statusCode}');
        }
      }
    } catch (e) {
      if (e is Exception) {
        _logError('POST', url, e.toString());
        rethrow;
      }
      _logError('POST', url, 'Network error: ${e.toString()}');
      throw Exception('Network error: ${e.toString()}');
    }
  }

  // Get device profile
  static Future<DeviceProfile> getDeviceProfile(String deviceToken) async {
    final url = '$baseUrl/api/devices/profile?deviceToken=$deviceToken';

    try {
      _logRequest('GET', url);
      final response = await http.get(Uri.parse(url));

      _logResponse('GET', url, response.statusCode, body: response.body);

      if (response.statusCode == 200) {
        try {
          return DeviceProfile.fromJson(jsonDecode(response.body));
        } catch (e) {
          _logError(
            'GET',
            url,
            'Failed to parse device profile: ${e.toString()}',
            statusCode: 200,
            responseBody: response.body,
          );
          throw Exception('Failed to parse device profile: ${e.toString()}');
        }
      } else if (response.statusCode == 401) {
        _logError(
          'GET',
          url,
          'UNAUTHORIZED',
          statusCode: 401,
          responseBody: response.body,
        );
        throw Exception('UNAUTHORIZED');
      } else {
        _logError(
          'GET',
          url,
          'Failed to load device profile',
          statusCode: response.statusCode,
          responseBody: response.body,
        );
        throw Exception('Failed to load device profile');
      }
    } catch (e) {
      if (e is Exception) {
        _logError('GET', url, e.toString());
        rethrow;
      }
      _logError('GET', url, 'Network error: ${e.toString()}');
      throw Exception('Network error: ${e.toString()}');
    }
  }

  // Get rating questions for device profile
  static Future<List<RatingQuestion>> getRatingQuestions(
    int deviceProfileId,
  ) async {
    final url =
        '$baseUrl/api/rating-questions?deviceProfileId=$deviceProfileId';

    try {
      _logRequest('GET', url);
      final response = await http.get(Uri.parse(url));

      _logResponse('GET', url, response.statusCode, body: response.body);

      if (response.statusCode == 200) {
        try {
          final List<dynamic> data = jsonDecode(response.body);
          return data.map((json) => RatingQuestion.fromJson(json)).toList();
        } catch (e) {
          _logError(
            'GET',
            url,
            'Failed to parse questions: ${e.toString()}',
            statusCode: 200,
            responseBody: response.body,
          );
          throw Exception('Failed to parse questions: ${e.toString()}');
        }
      } else if (response.statusCode == 401) {
        _logError(
          'GET',
          url,
          'UNAUTHORIZED',
          statusCode: 401,
          responseBody: response.body,
        );
        throw Exception('UNAUTHORIZED');
      } else {
        _logError(
          'GET',
          url,
          'Failed to load questions',
          statusCode: response.statusCode,
          responseBody: response.body,
        );
        throw Exception('Failed to load questions');
      }
    } catch (e) {
      if (e is Exception) {
        _logError('GET', url, e.toString());
        rethrow;
      }
      _logError('GET', url, 'Network error: ${e.toString()}');
      throw Exception('Network error: ${e.toString()}');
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
    DateTime? submittedAt,
  }) async {
    final url = '$baseUrl/api/ratings';
    final body = {
      'deviceToken': deviceToken,
      if (score != null) 'score': score,
      'answers': answers.map((a) => a.toJson()).toList(),
      if (customerName != null && customerName.isNotEmpty)
        'customerName': customerName,
      if (contact != null && contact.isNotEmpty) 'contact': contact,
      if (comment != null && comment.isNotEmpty) 'comment': comment,
      if (submittedAt != null) 'submittedAt': submittedAt.toIso8601String(),
    };

    try {
      _logRequest('POST', url, body: body);
      final response = await http.post(
        Uri.parse(url),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      );

      _logResponse('POST', url, response.statusCode, body: response.body);

      if (response.statusCode != 200) {
        if (response.statusCode == 401) {
          _logError(
            'POST',
            url,
            'UNAUTHORIZED',
            statusCode: 401,
            responseBody: response.body,
          );
          throw Exception('UNAUTHORIZED');
        }
        _logError(
          'POST',
          url,
          'Failed to submit rating',
          statusCode: response.statusCode,
          responseBody: response.body,
        );
        throw Exception('Failed to submit rating');
      }
    } catch (e) {
      if (e is Exception) {
        _logError('POST', url, e.toString());
        rethrow;
      }
      _logError('POST', url, 'Network error: ${e.toString()}');
      throw Exception('Network error: ${e.toString()}');
    }
  }

  // Send heartbeat
  static Future<bool> sendHeartbeat(String deviceToken) async {
    final url = '$baseUrl/api/devices/heartbeat';
    final body = {'deviceToken': deviceToken};

    try {
      _logRequest('POST', url, body: body);
      final response = await http.post(
        Uri.parse(url),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      );

      _logResponse('POST', url, response.statusCode, body: response.body);

      if (response.statusCode == 401) {
        _logError(
          'POST',
          url,
          'UNAUTHORIZED - Token invalid',
          statusCode: 401,
          responseBody: response.body,
        );
        return false; // Token invalid
      }
      if (response.statusCode != 200) {
        _logError(
          'POST',
          url,
          'Heartbeat failed',
          statusCode: response.statusCode,
          responseBody: response.body,
        );
      }
      return response.statusCode == 200;
    } catch (e) {
      _logError('POST', url, 'Network error: ${e.toString()}');
      rethrow;
    }
  }

  // Check for ping request
  static Future<bool> checkPing(String deviceToken) async {
    final url = '$baseUrl/api/devices/ping?deviceToken=$deviceToken';

    try {
      _logRequest('GET', url);
      final response = await http.get(Uri.parse(url));

      _logResponse('GET', url, response.statusCode, body: response.body);

      if (response.statusCode == 401) {
        _logError(
          'GET',
          url,
          'UNAUTHORIZED',
          statusCode: 401,
          responseBody: response.body,
        );
        throw Exception('UNAUTHORIZED');
      }

      if (response.statusCode == 200) {
        try {
          final data = jsonDecode(response.body);
          return data['pinged'] == true;
        } catch (e) {
          _logError(
            'GET',
            url,
            'Failed to parse ping response: ${e.toString()}',
            statusCode: 200,
            responseBody: response.body,
          );
          return false;
        }
      }
      _logError(
        'GET',
        url,
        'Unexpected status code',
        statusCode: response.statusCode,
        responseBody: response.body,
      );
      return false;
    } catch (e) {
      if (e is Exception && e.toString().contains('UNAUTHORIZED')) {
        rethrow;
      }
      _logError('GET', url, 'Network error: ${e.toString()}');
      rethrow;
    }
  }

  // Check for exit request
  static Future<bool> checkExit(String deviceToken) async {
    final url = '$baseUrl/api/devices/exit-check?deviceToken=$deviceToken';

    try {
      _logRequest('GET', url);
      final response = await http.get(Uri.parse(url));

      _logResponse('GET', url, response.statusCode, body: response.body);

      if (response.statusCode == 401) {
        _logError(
          'GET',
          url,
          'UNAUTHORIZED - Token invalid, should exit',
          statusCode: 401,
          responseBody: response.body,
        );
        return true; // Token invalid, should exit
      }

      if (response.statusCode == 200) {
        try {
          final data = jsonDecode(response.body);
          return data['shouldExit'] == true;
        } catch (e) {
          _logError(
            'GET',
            url,
            'Failed to parse exit check response: ${e.toString()}',
            statusCode: 200,
            responseBody: response.body,
          );
          return false;
        }
      }
      _logError(
        'GET',
        url,
        'Unexpected status code',
        statusCode: response.statusCode,
        responseBody: response.body,
      );
      return false;
    } catch (e) {
      _logError('GET', url, 'Network error: ${e.toString()}');
      rethrow;
    }
  }

  // Verify PIN to exit
  static Future<bool> verifyPin({
    required int vendorId,
    required String pin,
  }) async {
    final url = '$baseUrl/api/vendors/verify-pin';
    final body = {'vendorId': vendorId, 'pin': pin};

    try {
      _logRequest('POST', url, body: body);
      final response = await http.post(
        Uri.parse(url),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      );

      _logResponse('POST', url, response.statusCode, body: response.body);

      if (response.statusCode == 200) {
        try {
          final data = jsonDecode(response.body);
          return data['valid'] == true;
        } catch (e) {
          _logError(
            'POST',
            url,
            'Failed to parse PIN verification response: ${e.toString()}',
            statusCode: 200,
            responseBody: response.body,
          );
          throw Exception('Failed to parse PIN verification response');
        }
      } else if (response.statusCode == 404) {
        _logError(
          'POST',
          url,
          'Vendor not found',
          statusCode: 404,
          responseBody: response.body,
        );
        throw Exception('Vendor not found');
      } else {
        try {
          final errorData = jsonDecode(response.body);
          final errorMessage = errorData['error'] ?? 'Failed to verify PIN';
          _logError(
            'POST',
            url,
            errorMessage,
            statusCode: response.statusCode,
            responseBody: response.body,
          );
          throw Exception(errorMessage);
        } catch (e) {
          if (e is Exception) rethrow;
          _logError(
            'POST',
            url,
            'Failed to parse error response',
            statusCode: response.statusCode,
            responseBody: response.body,
          );
          throw Exception('Failed to verify PIN: ${response.statusCode}');
        }
      }
    } catch (e) {
      if (e is Exception) {
        _logError('POST', url, e.toString());
        rethrow;
      }
      _logError('POST', url, 'Network error: ${e.toString()}');
      throw Exception('Network error: ${e.toString()}');
    }
  }
}
