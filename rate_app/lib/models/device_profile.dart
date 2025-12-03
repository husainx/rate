class EmojiItem {
  final String fileUrl;
  final String fileType; // "lottie" | "png"

  EmojiItem({
    required this.fileUrl,
    required this.fileType,
  });

  factory EmojiItem.fromJson(Map<String, dynamic> json) {
    return EmojiItem(
      fileUrl: json['fileUrl'],
      fileType: json['fileType'],
    );
  }
}

class DeviceProfile {
  final String? vendorLogoUrl;
  final Map<int, EmojiItem?>? emojiPack;
  final int? vendorId;
  final int? deviceProfileId;
  final List<dynamic>? questions; // List of RatingQuestion JSON

  DeviceProfile({
    this.vendorLogoUrl,
    this.emojiPack,
    this.vendorId,
    this.deviceProfileId,
    this.questions,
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

    return DeviceProfile(
      vendorLogoUrl: json['vendorLogoUrl'],
      emojiPack: emojiPack,
      vendorId: json['vendorId'],
      deviceProfileId: json['deviceProfileId'],
      questions: json['questions'],
    );
  }
}
