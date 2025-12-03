import 'dart:async';
import 'package:flutter/material.dart';
import 'package:lottie/lottie.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:connectivity_plus/connectivity_plus.dart';
import '../models/rating_question.dart';
import '../models/rating_answer.dart';
import '../models/device_profile.dart';
import '../services/api_service.dart';
import '../services/storage_service.dart';
import 'setup_screen.dart';

class KioskScreen extends StatefulWidget {
  const KioskScreen({super.key});

  @override
  State<KioskScreen> createState() => _KioskScreenState();
}

class _KioskScreenState extends State<KioskScreen> {
  String? _deviceToken;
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
  List<Map<String, dynamic>> _queuedRatings = [];
  int? _vendorId;
  DateTime? _lastFormInteraction;
  List<DateTime> _logoClickTimes = [];
  bool _showPinDialog = false;
  String _pinInput = '';
  String? _pinError;
  bool _verifyingPin = false;

  Timer? _heartbeatTimer;
  Timer? _pingTimer;
  Timer? _exitCheckTimer;
  Timer? _autoSubmitTimer;
  Timer? _formInactivityTimer;
  StreamSubscription<ConnectivityResult>? _connectivitySubscription;

  @override
  void initState() {
    super.initState();
    _initialize();
  }

  Future<void> _initialize() async {
    final token = await StorageService.getDeviceToken();
    if (token == null) {
      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => const SetupScreen()),
        );
      }
      return;
    }

    setState(() {
      _deviceToken = token;
    });

    await _loadDeviceProfile();
    await _loadQueuedRatings();
    _startPolling();
    _monitorConnectivity();
  }

  Future<void> _loadDeviceProfile() async {
    if (_deviceToken == null) return;

    try {
      final profile = await ApiService.getDeviceProfile(_deviceToken!);

      List<RatingQuestion> questions = [];
      if (profile.deviceProfileId != null) {
        try {
          questions = await ApiService.getRatingQuestions(profile.deviceProfileId!);
        } catch (e) {
          // Fallback to questions from profile
          if (profile.questions != null) {
            questions = (profile.questions as List)
                .map((q) => RatingQuestion.fromJson(q))
                .toList();
          }
        }
      } else if (profile.questions != null) {
        questions = (profile.questions as List)
            .map((q) => RatingQuestion.fromJson(q))
            .toList();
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
          questionText: q.questionText ?? q.prompt ?? 'How was your experience?',
          prompt: q.prompt ?? q.questionText ?? 'How was your experience?',
          questionType: q.questionType ?? 'rating',
          order: entry.key,
          required: q.required ?? true,
          options: q.options,
        );
      }).toList();

      setState(() {
        _deviceProfile = profile;
        _questions = questions;
        _vendorId = profile.vendorId;
        _currentQuestionIndex = 0;
        _answers = {};
        _score = null;
      });
    } catch (e) {
      // Handle error - maybe token is invalid
      if (e.toString().contains('UNAUTHORIZED') || e.toString().contains('401')) {
        await _exitKioskMode();
      }
    }
  }

  Future<void> _loadQueuedRatings() async {
    final queued = await StorageService.getQueuedRatings();
    setState(() {
      _queuedRatings = queued;
    });
    if (queued.isNotEmpty) {
      _submitQueuedRatings();
    }
  }

  void _startPolling() {
    // Heartbeat every 10 minutes
    _heartbeatTimer = Timer.periodic(const Duration(minutes: 10), (_) async {
      if (_deviceToken != null) {
        final isValid = await ApiService.sendHeartbeat(_deviceToken!);
        if (!isValid) {
          await _exitKioskMode();
        }
      }
    });

    // Ping check every 10 seconds
    _pingTimer = Timer.periodic(const Duration(seconds: 10), (_) async {
      if (_deviceToken != null) {
        final pinged = await ApiService.checkPing(_deviceToken!);
        if (pinged) {
          await ApiService.sendHeartbeat(_deviceToken!);
        }
      }
    });

    // Exit check every 30 minutes
    _exitCheckTimer = Timer.periodic(const Duration(minutes: 30), (_) async {
      if (_deviceToken != null) {
        final shouldExit = await ApiService.checkExit(_deviceToken!);
        if (shouldExit) {
          await _exitKioskMode();
        }
      }
    });
  }

  void _monitorConnectivity() {
    _connectivitySubscription = Connectivity().onConnectivityChanged.listen((result) {
      if (result != ConnectivityResult.none && _queuedRatings.isNotEmpty) {
        _submitQueuedRatings();
      }
    });
  }

  Future<void> _exitKioskMode() async {
    await StorageService.clearDeviceToken();
    await StorageService.clearQueuedRatings();
    if (mounted) {
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const SetupScreen()),
      );
    }
  }

  void _handleAnswer(String questionId, String answerValue) {
    setState(() {
      _answers[questionId] = answerValue;
    });

    final question = _questions.firstWhere((q) => q.id.toString() == questionId);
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
      final ratingAnswer = providedAnswer != null &&
              currentQuestion.id.toString() == ratingQuestion.id.toString()
          ? providedAnswer
          : _answers[ratingQuestion.id.toString()];
      final primaryScore = _score ??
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

    final currentQuestion = _questions[_currentQuestionIndex];
    _handleAnswer(currentQuestion.id.toString(), selectedScore.toString());
    setState(() {
      _clickedRating = selectedScore;
    });
    _handleNext(providedAnswer: selectedScore.toString());
  }

  Future<void> _submitRating(int ratingScore) async {
    if (_deviceToken == null) return;

    setState(() {
      _submitting = true;
    });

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
    };

    try {
      await ApiService.submitRating(
        deviceToken: _deviceToken!,
        score: primaryScore,
        answers: answerPayload,
        customerName: _feedbackData['customerName'],
        contact: _feedbackData['contact'],
        comment: _feedbackData['comment'],
      );

      setState(() {
        _showFeedback = false;
        _showThankYou = true;
        _clickedRating = _score ?? ratingScore;
        _ratingSubmitted = true;
      });

      Timer(const Duration(seconds: 3), () {
        if (mounted) {
          setState(() {
            _ratingSubmitted = false;
            _score = null;
            _answers = {};
            _currentQuestionIndex = 0;
            _showThankYou = false;
            _clickedRating = null;
            _feedbackData = {
              'customerName': '',
              'contact': '',
              'comment': '',
            };
            _lastFormInteraction = null;
          });
          _loadDeviceProfile();
        }
      });
    } catch (e) {
      if (e.toString().contains('UNAUTHORIZED')) {
        await _exitKioskMode();
      } else {
        // Queue for retry
        await _queueRating(payload);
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
        payload.add(RatingAnswer(
          questionId: question.id,
          answerValue: answer,
        ));
      }
    }
    return payload;
  }

  int _getPrimaryScore(int fallbackScore, List<RatingAnswer> answers) {
    final ratingAnswer = answers.firstWhere(
      (a) {
        final q = _questions.firstWhere(
          (q) => q.id.toString() == a.questionId.toString(),
        );
        return q.questionType == 'rating';
      },
      orElse: () => RatingAnswer(questionId: 0, answerValue: ''),
    );

    if (ratingAnswer.answerValue.isNotEmpty) {
      final scoreValue = int.tryParse(ratingAnswer.answerValue);
      if (scoreValue != null && scoreValue >= 1 && scoreValue <= 5) {
        return scoreValue;
      }
    }
    return fallbackScore;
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
  }

  Future<void> _submitQueuedRatings() async {
    if (_deviceToken == null || _queuedRatings.isEmpty) return;

    final successfulIds = <String>[];
    for (final rating in _queuedRatings) {
      try {
        await ApiService.submitRating(
          deviceToken: _deviceToken!,
          score: rating['score'],
          answers: (rating['answers'] as List?)
                  ?.map((a) => RatingAnswer(
                        questionId: a['questionId'],
                        answerValue: a['answerValue'],
                      ))
                  .toList() ??
              [],
          customerName: rating['customerName'],
          contact: rating['contact'],
          comment: rating['comment'],
        );
        successfulIds.add(rating['id']);
        await StorageService.removeQueuedRating(rating['id']);
      } catch (e) {
        if (e.toString().contains('UNAUTHORIZED')) {
          await _exitKioskMode();
          return;
        }
        // Keep in queue for retry
      }
    }

    if (successfulIds.isNotEmpty) {
      setState(() {
        _queuedRatings = _queuedRatings
            .where((r) => !successfulIds.contains(r['id']))
            .toList();
      });
    }
  }

  void _handleLogoClick() {
    final now = DateTime.now();
    _logoClickTimes = _logoClickTimes
        .where((time) => now.difference(time).inSeconds < 2)
        .toList();
    _logoClickTimes.add(now);

    if (_logoClickTimes.length >= 10) {
      setState(() {
        _showPinDialog = true;
        _logoClickTimes = [];
      });
    }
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
      final isValid = await ApiService.verifyPin(
        vendorId: _vendorId!,
        pin: _pinInput.trim(),
      );

      if (isValid) {
        await _exitKioskMode();
      } else {
        setState(() {
          _pinError = 'Invalid PIN';
        });
      }
    } catch (e) {
      setState(() {
        _pinError = 'Failed to verify PIN';
      });
    } finally {
      if (mounted) {
        setState(() {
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
    _connectivitySubscription?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_deviceToken == null) {
      return const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
    }

    // Show PIN dialog if needed
    if (_showPinDialog) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        showDialog(
          context: context,
          barrierDismissible: false,
          builder: (_) => _buildPinDialog(),
        );
      });
    }

    return Scaffold(
      body: Stack(
        children: [
          if (_showThankYou && _clickedRating != null)
            _buildThankYouScreen()
          else if (_showFeedback)
            _buildFeedbackScreen()
          else
            _buildQuestionScreen(),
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
                  if (mounted && !_verifyingPin && _pinError == null) {
                    Navigator.of(context).pop();
                  }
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
                child: Container(
                  width: 96,
                  height: 96,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: CachedNetworkImage(
                    imageUrl: _deviceProfile!.vendorLogoUrl!,
                    fit: BoxFit.contain,
                  ),
                ),
              ),
              const SizedBox(height: 24),
            ],
            SizedBox(
              width: 288,
              height: 288,
              child: _ratingSubmitted
                  ? Lottie.network(
                      'https://lottie.host/embed/your-success-animation.json',
                      // Fallback to a simple animation or use local asset
                      repeat: false,
                    )
                  : _clickedRating != null &&
                          _deviceProfile?.emojiPack?[_clickedRating!] != null
                      ? _deviceProfile!.emojiPack![_clickedRating!]!.fileType ==
                              'lottie'
                          ? Lottie.network(
                              _deviceProfile!
                                  .emojiPack![_clickedRating!]!.fileUrl,
                              repeat: true,
                            )
                          : CachedNetworkImage(
                              imageUrl: _deviceProfile!
                                  .emojiPack![_clickedRating!]!.fileUrl,
                              fit: BoxFit.contain,
                            )
                      : const Icon(Icons.favorite, size: 200, color: Colors.red),
            ),
            const SizedBox(height: 32),
            const Text(
              'Thank you for rating!',
              style: TextStyle(
                fontSize: 36,
                fontWeight: FontWeight.bold,
              ),
              textAlign: TextAlign.center,
            ),
            if (!_ratingSubmitted && _showThankYou) ...[
              const SizedBox(height: 24),
              ElevatedButton(
                onPressed: () {
                  setState(() {
                    _showThankYou = false;
                    _clickedRating = null;
                    _showFeedback = true;
                    _lastFormInteraction = DateTime.now();
                  });
                },
                style: ElevatedButton.styleFrom(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 32,
                    vertical: 16,
                  ),
                ),
                child: const Text('Tell us more'),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildFeedbackScreen() {
    // Start inactivity timer when feedback screen is shown
    if (_lastFormInteraction == null) {
      _lastFormInteraction = DateTime.now();
    }

    // Auto-submit after 30 seconds of inactivity
    _formInactivityTimer?.cancel();
    _formInactivityTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (_lastFormInteraction != null && _score != null && !_submitting) {
        final timeSinceLastInteraction = DateTime.now().difference(_lastFormInteraction!);
        if (timeSinceLastInteraction.inSeconds >= 30) {
          timer.cancel();
          _submitRating(_score!);
        }
      }
    });

    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Card(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text(
                  'Tell us more',
                  style: TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 24),
                TextField(
                  decoration: const InputDecoration(
                    labelText: 'Name (optional)',
                    border: OutlineInputBorder(),
                  ),
                  onChanged: (value) {
                    _feedbackData['customerName'] = value;
                    setState(() {
                      _lastFormInteraction = DateTime.now();
                    });
                  },
                  maxLength: 120,
                ),
                const SizedBox(height: 16),
                TextField(
                  decoration: const InputDecoration(
                    labelText: 'Contact (optional)',
                    border: OutlineInputBorder(),
                  ),
                  onChanged: (value) {
                    _feedbackData['contact'] = value;
                    setState(() {
                      _lastFormInteraction = DateTime.now();
                    });
                  },
                  maxLength: 160,
                ),
                const SizedBox(height: 16),
                TextField(
                  decoration: const InputDecoration(
                    labelText: 'Comments (optional)',
                    border: OutlineInputBorder(),
                  ),
                  maxLines: 4,
                  onChanged: (value) {
                    _feedbackData['comment'] = value;
                    setState(() {
                      _lastFormInteraction = DateTime.now();
                    });
                  },
                  maxLength: 1000,
                ),
                const SizedBox(height: 24),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: _submitting
                            ? null
                            : () {
                                setState(() {
                                  _showFeedback = false;
                                  _feedbackData = {
                                    'customerName': '',
                                    'contact': '',
                                    'comment': '',
                                  };
                                  _lastFormInteraction = null;
                                });
                              },
                        child: const Text('Cancel'),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: ElevatedButton(
                        onPressed: _submitting
                            ? null
                            : () {
                                _submitRating(_score ?? 3);
                              },
                        child: _submitting
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Text('Submit'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildQuestionScreen() {
    if (_questions.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }

    final currentQuestion = _questions[_currentQuestionIndex];
    final progress = (_currentQuestionIndex / _questions.length) * 100;

    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (_deviceProfile?.vendorLogoUrl != null) ...[
              GestureDetector(
                onTap: _handleLogoClick,
                child: Container(
                  width: 80,
                  height: 80,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: CachedNetworkImage(
                    imageUrl: _deviceProfile!.vendorLogoUrl!,
                    fit: BoxFit.contain,
                  ),
                ),
              ),
              const SizedBox(height: 24),
            ],
            // Progress bar
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Question ${_currentQuestionIndex + 1} of ${_questions.length}',
                  style: const TextStyle(color: Colors.grey),
                ),
                Text(
                  '${progress.round()}%',
                  style: const TextStyle(color: Colors.grey),
                ),
              ],
            ),
            const SizedBox(height: 8),
            LinearProgressIndicator(value: progress / 100),
            const SizedBox(height: 16),
            // Step indicator dots
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: _questions.asMap().entries.map((entry) {
                final index = entry.key;
                final isCompleted = index < _currentQuestionIndex;
                final isCurrent = index == _currentQuestionIndex;
                final hasAnswer = _answers[entry.value.id.toString()] != null &&
                    _answers[entry.value.id.toString()]!.isNotEmpty;

                return Container(
                  width: isCurrent ? 16 : 12,
                  height: isCurrent ? 16 : 12,
                  margin: const EdgeInsets.symmetric(horizontal: 4),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: isCurrent
                        ? Theme.of(context).primaryColor
                        : (isCompleted || hasAnswer)
                            ? Theme.of(context).primaryColor.withOpacity(0.6)
                            : Colors.grey.shade300,
                  ),
                );
              }).toList(),
            ),
            const SizedBox(height: 32),
            // Question text
            Text(
              currentQuestion.questionText ?? currentQuestion.prompt ?? 'How was your experience?',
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
                style: TextStyle(color: Colors.grey, fontSize: 14),
              ),
            ],
            const SizedBox(height: 48),
            // Question input based on type
            _buildQuestionInput(currentQuestion),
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
                  if (currentQuestion.required != true) const SizedBox(width: 16),
                  ElevatedButton(
                    onPressed: (currentQuestion.required == true &&
                            (_answers[currentQuestion.id.toString()] == null ||
                                _answers[currentQuestion.id.toString()]!.isEmpty))
                        ? null
                        : () => _handleNext(),
                    style: ElevatedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 32,
                        vertical: 16,
                      ),
                    ),
                    child: Text(_currentQuestionIndex >= _questions.length - 1
                        ? 'Finish'
                        : 'Next'),
                  ),
                ],
              ),
          ],
        ),
      ),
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
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [1, 2, 3, 4, 5].map((num) {
        final emoji = _deviceProfile?.emojiPack?[num];
        final isSelected = _answers[question.id.toString()] == num.toString();

        return GestureDetector(
          onTap: () => _handleScoreClick(num),
          child: Container(
            width: 80,
            height: 80,
            margin: const EdgeInsets.symmetric(horizontal: 8),
            decoration: isSelected
                ? BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: Theme.of(context).primaryColor,
                      width: 4,
                    ),
                  )
                : null,
            child: emoji != null
                ? emoji.fileType == 'lottie'
                    ? Lottie.network(emoji.fileUrl, repeat: false)
                    : CachedNetworkImage(imageUrl: emoji.fileUrl, fit: BoxFit.contain)
                : const Icon(Icons.favorite, size: 60, color: Colors.red),
          ),
        );
      }).toList(),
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
                backgroundColor: isSelected
                    ? Theme.of(context).primaryColor
                    : null,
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
                ? Theme.of(context).primaryColor
                : null,
            padding: const EdgeInsets.symmetric(
              horizontal: 48,
              vertical: 20,
            ),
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
                ? Theme.of(context).primaryColor
                : null,
            padding: const EdgeInsets.symmetric(
              horizontal: 48,
              vertical: 20,
            ),
          ),
          child: const Text('No', style: TextStyle(fontSize: 20)),
        ),
      ],
    );
  }
}
