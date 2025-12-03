class RatingAnswer {
  final dynamic questionId; // Can be int or String
  final String answerValue;
  final dynamic answerData;

  RatingAnswer({
    required this.questionId,
    required this.answerValue,
    this.answerData,
  });

  Map<String, dynamic> toJson() {
    return {
      'questionId': questionId,
      'answerValue': answerValue,
      'answerData': answerData,
    };
  }
}
