class EmojiItem {
  final String fileUrl;
  final String fileType; // "lottie" | "png" | "gif"

  EmojiItem({required this.fileUrl, required this.fileType});

  factory EmojiItem.fromJson(Map<String, dynamic> json) {
    return EmojiItem(fileUrl: json['fileUrl'], fileType: json['fileType']);
  }

  Map<String, dynamic> toJson() {
    return {'fileUrl': fileUrl, 'fileType': fileType};
  }
}

class DeviceProfile {
  final String? vendorLogoUrl;
  final Map<int, EmojiItem?>? emojiPack;
  final int? vendorId;
  final int? deviceProfileId;
  final String? primaryColor; // Hex color code (e.g., #FF5733)
  final List<dynamic>? questions; // List of RatingQuestion JSON
  final String? deviceToken;
  final String? refreshToken;
  final DateTime? tokenExpiresAt;
  final DateTime? refreshTokenExpiresAt;

  DeviceProfile({
    this.vendorLogoUrl,
    this.emojiPack,
    this.vendorId,
    this.deviceProfileId,
    this.primaryColor,
    this.questions,
    this.deviceToken,
    this.refreshToken,
    this.tokenExpiresAt,
    this.refreshTokenExpiresAt,
  });

  factory DeviceProfile.fromJson(Map<String, dynamic> json) {
    Map<int, EmojiItem?>? emojiPack;
    if (json['emojiPack'] != null) {
      emojiPack = {};
      (json['emojiPack'] as Map<String, dynamic>).forEach((key, value) {
        if (value != null) {
          emojiPack![int.parse(key)] = EmojiItem.fromJson(value);
        } else {
          emojiPack![int.parse(key)] = null;
        }
      });
    }

    DateTime? parseDate(dynamic value) {
      if (value is String) {
        return DateTime.tryParse(value);
      }
      return null;
    }

    return DeviceProfile(
      vendorLogoUrl: json['vendorLogoUrl'],
      emojiPack: emojiPack,
      vendorId: json['vendorId'],
      deviceProfileId: json['deviceProfileId'],
      primaryColor: json['primaryColor'],
      questions: json['questions'],
      deviceToken: json['deviceToken'],
      refreshToken: json['refreshToken'],
      tokenExpiresAt: parseDate(json['tokenExpiresAt']),
      refreshTokenExpiresAt: parseDate(json['refreshTokenExpiresAt']),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'vendorLogoUrl': vendorLogoUrl,
      'emojiPack': emojiPack?.map(
        (k, v) => MapEntry(k.toString(), v?.toJson()),
      ),
      'vendorId': vendorId,
      'deviceProfileId': deviceProfileId,
      'primaryColor': primaryColor,
      'questions': questions,
      'deviceToken': deviceToken,
      'refreshToken': refreshToken,
      'tokenExpiresAt': tokenExpiresAt?.toIso8601String(),
      'refreshTokenExpiresAt': refreshTokenExpiresAt?.toIso8601String(),
    };
  }
}
