class RatingQuestion {
  final dynamic id; // Can be int or String
  final int? deviceProfileId;
  final String? questionText;
  final String? prompt;
  final String? questionType; // "rating" | "multiple_choice" | "text" | "yes_no"
  final int? order;
  final bool? required;
  final dynamic options; // Can be List<String> or Map with options and randomize
  final String? description;

  RatingQuestion({
    this.id,
    this.deviceProfileId,
    this.questionText,
    this.prompt,
    this.questionType,
    this.order,
    this.required,
    this.options,
    this.description,
  });

  factory RatingQuestion.fromJson(Map<String, dynamic> json) {
    return RatingQuestion(
      id: json['id'],
      deviceProfileId: json['deviceProfileId'],
      questionText: json['questionText'] ?? json['prompt'],
      prompt: json['prompt'] ?? json['questionText'],
      questionType: json['questionType'] ?? 'rating',
      order: json['order'],
      required: json['required'] ?? true,
      options: json['options'],
      description: json['description'],
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'deviceProfileId': deviceProfileId,
      'questionText': questionText ?? prompt,
      'prompt': prompt ?? questionText,
      'questionType': questionType ?? 'rating',
      'order': order,
      'required': required ?? true,
      'options': options,
      'description': description,
    };
  }
}
