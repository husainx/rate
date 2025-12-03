import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../services/api_service.dart';
import '../services/storage_service.dart';
import 'kiosk_screen.dart';

class SetupScreen extends StatefulWidget {
  const SetupScreen({super.key});

  @override
  State<SetupScreen> createState() => _SetupScreenState();
}

class _SetupScreenState extends State<SetupScreen> {
  String? _pairingToken;
  String _pin = '';
  String? _error;
  bool _isSubmitting = false;
  bool _showCamera = false;
  MobileScannerController? _scannerController;

  @override
  void initState() {
    super.initState();
    _checkExistingToken();
  }

  Future<void> _checkExistingToken() async {
    final token = await StorageService.getDeviceToken();
    if (token != null && mounted) {
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const KioskScreen()),
      );
    }
  }

  void _handleQRCode(String code) {
    try {
      final json = code;
      // Try to parse as JSON
      final data = json.contains('{')
          ? Map<String, dynamic>.from(
              Uri.splitQueryString(json.replaceAll('{', '').replaceAll('}', ''))
            )
          : {'token': json};

      if (data.containsKey('token') || json.contains('token')) {
        // Extract token from JSON string or direct value
        String token;
        if (json.contains('"token"')) {
          // JSON format: {"token":"..."}
          final match = RegExp(r'"token"\s*:\s*"([^"]+)"').firstMatch(json);
          token = match?.group(1) ?? json;
        } else {
          token = data['token'] ?? json;
        }

        setState(() {
          _pairingToken = token;
          _showCamera = false;
        });
        _scannerController?.stop();
      } else {
        setState(() {
          _error = 'Invalid QR code format';
        });
      }
    } catch (e) {
      setState(() {
        _error = 'Failed to parse QR code';
      });
    }
  }

  Future<void> _handlePairing() async {
    if (_pairingToken == null || _pin.length != 6) {
      setState(() {
        _error = 'Please scan QR code and enter 6-digit PIN';
      });
      return;
    }

    setState(() {
      _isSubmitting = true;
      _error = null;
    });

    try {
      final response = await ApiService.pairDevice(
        pairingToken: _pairingToken!,
        pairingPin: _pin,
      );

      await StorageService.setDeviceToken(response['deviceToken']);

      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => const KioskScreen()),
        );
      }
    } catch (e) {
      setState(() {
        _error = e.toString().replaceAll('Exception: ', '');
      });
    } finally {
      if (mounted) {
        setState(() {
          _isSubmitting = false;
        });
      }
    }
  }

  @override
  void dispose() {
    _scannerController?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Card(
              elevation: 4,
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Text(
                      'Device Setup',
                      style: TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Pair your device with the admin system',
                      style: TextStyle(fontSize: 16, color: Colors.grey),
                    ),
                    const SizedBox(height: 32),
                    if (_error != null)
                      Container(
                        padding: const EdgeInsets.all(12),
                        margin: const EdgeInsets.only(bottom: 16),
                        decoration: BoxDecoration(
                          color: Colors.red.shade50,
                          border: Border.all(color: Colors.red.shade200),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Row(
                          children: [
                            Icon(Icons.error_outline, color: Colors.red.shade700),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                _error!,
                                style: TextStyle(color: Colors.red.shade700),
                              ),
                            ),
                          ],
                        ),
                      ),
                    if (!_showCamera && _pairingToken == null) ...[
                      ElevatedButton.icon(
                        onPressed: () {
                          setState(() {
                            _showCamera = true;
                            _scannerController = MobileScannerController();
                          });
                        },
                        icon: const Icon(Icons.qr_code_scanner),
                        label: const Text('Open Camera Scanner'),
                        style: ElevatedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 24,
                            vertical: 16,
                          ),
                        ),
                      ),
                      const SizedBox(height: 24),
                      const Row(
                        children: [
                          Expanded(child: Divider()),
                          Padding(
                            padding: EdgeInsets.symmetric(horizontal: 16),
                            child: Text('OR'),
                          ),
                          Expanded(child: Divider()),
                        ],
                      ),
                      const SizedBox(height: 24),
                      TextField(
                        decoration: const InputDecoration(
                          labelText: 'Pairing Token',
                          hintText: 'Enter pairing token (UUID)',
                          border: OutlineInputBorder(),
                        ),
                        onChanged: (value) {
                          setState(() {
                            _pairingToken = value.isEmpty ? null : value;
                          });
                        },
                      ),
                    ],
                    if (_showCamera) ...[
                      SizedBox(
                        height: 300,
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: MobileScanner(
                            controller: _scannerController,
                            onDetect: (capture) {
                              final code = capture.barcodes.first.rawValue;
                              if (code != null) {
                                _handleQRCode(code);
                              }
                            },
                          ),
                        ),
                      ),
                      const SizedBox(height: 16),
                      OutlinedButton(
                        onPressed: () {
                          setState(() {
                            _showCamera = false;
                          });
                          _scannerController?.stop();
                        },
                        child: const Text('Cancel Scanning'),
                      ),
                    ],
                    if (_pairingToken != null && !_showCamera) ...[
                      TextField(
                        decoration: const InputDecoration(
                          labelText: 'Enter 6-digit PIN',
                          hintText: '000000',
                          border: OutlineInputBorder(),
                        ),
                        keyboardType: TextInputType.number,
                        maxLength: 6,
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          fontSize: 24,
                          letterSpacing: 8,
                          fontFamily: 'monospace',
                        ),
                        onChanged: (value) {
                          setState(() {
                            _pin = value.replaceAll(RegExp(r'\D'), '');
                          });
                        },
                        autofocus: true,
                      ),
                      const SizedBox(height: 24),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: _isSubmitting
                                  ? null
                                  : () {
                                      setState(() {
                                        _pairingToken = null;
                                        _pin = '';
                                        _error = null;
                                      });
                                    },
                              child: const Text('Back'),
                            ),
                          ),
                          const SizedBox(width: 16),
                          Expanded(
                            child: ElevatedButton(
                              onPressed: (_pin.length == 6 && !_isSubmitting)
                                  ? _handlePairing
                                  : null,
                              child: _isSubmitting
                                  ? const SizedBox(
                                      height: 20,
                                      width: 20,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                      ),
                                    )
                                  : const Text('Pair Device'),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
