import 'dart:async';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:setup_engine/services/adb_service.dart';
import 'package:setup_engine/services/provisioning_service.dart';

void main() {
  runApp(const MyApp());
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Kiosk Provisioner',
      theme: ThemeData.dark(useMaterial3: true).copyWith(
        colorScheme: ColorScheme.fromSeed(
          seedColor: Colors.teal,
          brightness: Brightness.dark,
        ),
      ),
      debugShowCheckedModeBanner: false,
      home: const ProvisioningPage(),
    );
  }
}

class ProvisioningPage extends StatefulWidget {
  const ProvisioningPage({super.key});

  @override
  State<ProvisioningPage> createState() => _ProvisioningPageState();
}

class _ProvisioningPageState extends State<ProvisioningPage> {
  final ProvisioningService _provisioningService = ProvisioningService();
  final List<StreamSubscription> _subscriptions = [];
  final List<String> _logLines = [];
  List<String> _connectedDevices = [];
  String? _deviceListError;
  final TextEditingController _apkPathController = TextEditingController();
  final TextEditingController _adbPathController = TextEditingController();
  String? _resolvedAdbPath;

  String? _selectedApkPath;
  bool _isProvisioning = false;
  ProvisioningStep _currentStep = ProvisioningStep.checkingAdb;
  String _currentMessage = '';
  double _progress = 0.0;
  bool _factoryReset = false;
  bool _loadingDevices = false;

  @override
  void initState() {
    super.initState();
    _setupListeners();
    _initAdbPathAndDevices();
  }

  void _setupListeners() {
    _subscriptions.add(
      _provisioningService.stepStream.listen(
        (step) => setState(() => _currentStep = step),
      ),
    );

    _subscriptions.add(
      _provisioningService.messageStream.listen(
        (message) => setState(() => _currentMessage = message),
      ),
    );

    _subscriptions.add(
      _provisioningService.progressStream.listen(
        (progress) => setState(() => _progress = progress),
      ),
    );

    _subscriptions.add(
      _provisioningService.logStream.listen(
        (line) => setState(() => _logLines.add(line)),
      ),
    );
  }

  Future<void> _selectApkFile() async {
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['apk'],
      );

      if (result != null && result.files.single.path != null) {
        final path = result.files.single.path!;
        setState(() {
          _selectedApkPath = path;
          _apkPathController.text = path;
        });
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Failed to open file picker: $e'),
          backgroundColor: Colors.red,
        ),
      );
    }
  }

  Future<void> _startProvisioning() async {
    AdbService.setCustomAdbPath(_adbPathController.text);

    final apkPath =
        (_apkPathController.text.isNotEmpty
                ? _apkPathController.text
                : _selectedApkPath ?? '')
            .trim();

    if (apkPath.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please select an APK file first'),
          backgroundColor: Colors.red,
        ),
      );
      return;
    }

    final resetRequested = _factoryReset;
    if (resetRequested) {
      String? confirmationText;
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (context) => StatefulBuilder(
          builder: (context, setDialogState) => AlertDialog(
            title: const Text('⚠ DANGER: Factory Reset'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'You requested FACTORY RESET.\n\n'
                  'This will erase ALL data on the connected device if supported by the ROM.\n\n'
                  'Type "ERASE" in ALL CAPS to continue.',
                ),
                const SizedBox(height: 16),
                TextField(
                  autofocus: true,
                  decoration: const InputDecoration(
                    labelText: 'Type ERASE to confirm',
                    border: OutlineInputBorder(),
                  ),
                  onChanged: (value) {
                    confirmationText = value;
                    setDialogState(() {});
                  },
                  onSubmitted: (value) {
                    if (value == 'ERASE') {
                      Navigator.of(context).pop(true);
                    }
                  },
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(context).pop(false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: confirmationText == 'ERASE'
                    ? () => Navigator.of(context).pop(true)
                    : null,
                style: FilledButton.styleFrom(
                  backgroundColor: Colors.red,
                  foregroundColor: Colors.white,
                ),
                child: const Text('Confirm ERASE'),
              ),
            ],
          ),
        ),
      );

      if (confirmed != true) {
        return;
      }
    }

    setState(() {
      _isProvisioning = true;
      _logLines.clear();
      _currentMessage = 'Starting provisioning...';
      _currentStep = ProvisioningStep.checkingAdb;
      _progress = 0.0;
    });

    // Quick device list refresh when starting.
    _refreshDevices();

    final success = await _provisioningService.provisionDevice(
      apkPath,
      factoryReset: resetRequested,
    );

    setState(() {
      _isProvisioning = false;
    });

    if (!mounted) return;

    if (!success) {
      final errorMessage = _provisioningService.errorMessage ?? 'Unknown error';
      showDialog(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('❌ Provisioning Failed'),
          content: Text(errorMessage),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('OK'),
            ),
          ],
        ),
      );
      return;
    }

    final successMessage = resetRequested
        ? 'Factory reset command sent. Device may reboot. After it restarts and setup completes, rerun provisioning.'
        : 'Device provisioning completed successfully!';

    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('✅ Success'),
        content: Text(successMessage),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }

  String _getStepIcon(ProvisioningStep step) {
    switch (step) {
      case ProvisioningStep.checkingAdb:
        return '🔍';
      case ProvisioningStep.waitingForDevice:
        return '🔌';
      case ProvisioningStep.checkingDeviceOwner:
        return '🛡️';
      case ProvisioningStep.installingApk:
        return '📥';
      case ProvisioningStep.launchingApp:
        return '🚀';
      case ProvisioningStep.waitingForApp:
        return '⏳';
      case ProvisioningStep.settingDeviceOwner:
        return '🎯';
      case ProvisioningStep.complete:
        return '✅';
      case ProvisioningStep.error:
        return '❌';
    }
  }

  Color _getStepColor(ProvisioningStep step) {
    switch (step) {
      case ProvisioningStep.complete:
        return Colors.green;
      case ProvisioningStep.error:
        return Colors.red;
      default:
        return Colors.tealAccent;
    }
  }

  Widget _buildStatusCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Text(
                  _getStepIcon(_currentStep),
                  style: const TextStyle(fontSize: 26),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    _currentMessage.isEmpty
                        ? 'Waiting to start provisioning'
                        : _currentMessage,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            LinearProgressIndicator(
              value: _progress.clamp(0.0, 1.0),
              backgroundColor: Colors.white12,
              valueColor: AlwaysStoppedAnimation<Color>(
                _getStepColor(_currentStep),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              '${(_progress * 100).toInt()}%',
              style: const TextStyle(fontSize: 12, color: Colors.white70),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLogPanel(bool isWide) {
    final Widget logList = _logLines.isEmpty
        ? const Center(
            child: Text(
              'Logs will appear here once provisioning starts.',
              style: TextStyle(color: Colors.white70),
            ),
          )
        : ListView.builder(
            itemCount: _logLines.length,
            itemBuilder: (context, index) => Text(
              _logLines[index],
              style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
            ),
          );

    if (isWide) {
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(16.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Log Output',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 8),
              Expanded(
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.black.withOpacity(0.35),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Colors.white24),
                  ),
                  child: logList,
                ),
              ),
            ],
          ),
        ),
      );
    }

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Log Output',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            Container(
              height: 320,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.black.withOpacity(0.35),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: Colors.white24),
              ),
              child: logList,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildInfoCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Checklist',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
            ),
            const SizedBox(height: 8),
            const Text('• APK must be selected'),
            const Text('• USB debugging must be enabled'),
            const Text(
              '• Device Owner only works on a fresh/unprovisioned device',
            ),
            Text('• Package: ${AdbService.packageName}'),
            Text('• Device Owner: ${AdbService.deviceOwnerComponent}'),
          ],
        ),
      ),
    );
  }

  Widget _buildDevicesCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Text(
                  'Connected devices (adb devices -l)',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                ),
                const Spacer(),
                IconButton(
                  tooltip: 'Refresh devices',
                  onPressed: _loadingDevices ? null : _refreshDevices,
                  icon: _loadingDevices
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.refresh),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              _adbPathController.text.isNotEmpty
                  ? 'Using adb: ${_adbPathController.text}'
                  : (_resolvedAdbPath != null
                        ? 'Using adb: $_resolvedAdbPath'
                        : 'Using adb from PATH/SDK (auto-detect)'),
              style: const TextStyle(fontSize: 11, color: Colors.white70),
            ),
            const SizedBox(height: 8),
            if (_loadingDevices)
              const Text(
                'Loading devices...',
                style: TextStyle(fontSize: 12, color: Colors.white70),
              )
            else if (_deviceListError != null)
              Text(
                'Error: $_deviceListError',
                style: const TextStyle(fontSize: 12, color: Colors.redAccent),
              )
            else if (_connectedDevices.isEmpty)
              const Text(
                'No devices detected. Ensure USB debugging is enabled and adb sees the device.',
                style: TextStyle(fontSize: 12, color: Colors.white70),
              )
            else
              ..._connectedDevices.map(
                (d) => Text('• $d', style: const TextStyle(fontSize: 12)),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Kiosk Provisioner (Android Device Owner)'),
        backgroundColor: Theme.of(context).colorScheme.inversePrimary,
      ),
      body: LayoutBuilder(
        builder: (context, constraints) {
          final isWide = constraints.maxWidth > 900;

          final configColumn = Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Configuration',
                style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 12),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16.0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'ADB Path (optional)',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _adbPathController,
                              decoration: const InputDecoration(
                                labelText: 'adb executable',
                                hintText:
                                    '/Users/you/Library/Android/sdk/platform-tools/adb',
                                border: OutlineInputBorder(),
                              ),
                              enabled: !_isProvisioning,
                            ),
                          ),
                          const SizedBox(width: 12),
                          FilledButton.icon(
                            onPressed: _isProvisioning
                                ? null
                                : () async {
                                    try {
                                      final result = await FilePicker.platform
                                          .pickFiles();
                                      if (result != null &&
                                          result.files.single.path != null) {
                                        final path = result.files.single.path!;
                                        setState(() {
                                          _adbPathController.text = path;
                                        });
                                        AdbService.setCustomAdbPath(path);
                                        _refreshDevices();
                                      }
                                    } catch (e) {
                                      if (!mounted) return;
                                      ScaffoldMessenger.of(
                                        context,
                                      ).showSnackBar(
                                        SnackBar(
                                          content: Text(
                                            'Failed to select adb: $e',
                                          ),
                                          backgroundColor: Colors.red,
                                        ),
                                      );
                                    }
                                  },
                            icon: const Icon(Icons.folder_open),
                            label: const Text('Browse'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16.0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Package Info',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text('Package: ${AdbService.packageName}'),
                      Text('Device Owner: ${AdbService.deviceOwnerComponent}'),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16.0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'APK File',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _apkPathController,
                              decoration: const InputDecoration(
                                labelText: 'APK path',
                                hintText: 'Select or paste an .apk path',
                                border: OutlineInputBorder(),
                              ),
                              enabled: !_isProvisioning,
                            ),
                          ),
                          const SizedBox(width: 12),
                          FilledButton.icon(
                            onPressed: _isProvisioning ? null : _selectApkFile,
                            icon: const Icon(Icons.file_open),
                            label: const Text('Browse'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Card(
                child: CheckboxListTile(
                  contentPadding: const EdgeInsets.all(16.0),
                  title: const Text(
                    'Attempt factory reset (MASTER_CLEAR) before provisioning',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  subtitle: const Text(
                    'Dangerous: may wipe ALL data on the device. '
                    'If used, rerun provisioning after the device reboots.',
                    style: TextStyle(fontSize: 12),
                  ),
                  value: _factoryReset,
                  onChanged: _isProvisioning
                      ? null
                      : (value) {
                          setState(() {
                            _factoryReset = value ?? false;
                          });
                        },
                ),
              ),
              const SizedBox(height: 12),
              _buildStatusCard(),
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: (_isProvisioning || _selectedApkPath == null)
                    ? null
                    : _startProvisioning,
                icon: _isProvisioning
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.play_arrow),
                label: Text(
                  _isProvisioning ? 'Working…' : 'Start Provisioning',
                ),
                style: FilledButton.styleFrom(
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  backgroundColor: Colors.tealAccent.shade700,
                  foregroundColor: Colors.black,
                ),
              ),
              const SizedBox(height: 12),
              _buildDevicesCard(),
              const SizedBox(height: 12),
              _buildInfoCard(),
            ],
          );

          final logPanel = isWide
              ? Column(children: [Expanded(child: _buildLogPanel(true))])
              : _buildLogPanel(false);

          if (isWide) {
            return Padding(
              padding: const EdgeInsets.all(16.0),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    flex: 2,
                    child: SingleChildScrollView(child: configColumn),
                  ),
                  const SizedBox(width: 16),
                  Expanded(flex: 3, child: logPanel),
                ],
              ),
            );
          }

          return Padding(
            padding: const EdgeInsets.all(16.0),
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [configColumn, const SizedBox(height: 16), logPanel],
              ),
            ),
          );
        },
      ),
    );
  }

  @override
  void dispose() {
    for (final sub in _subscriptions) {
      sub.cancel();
    }
    _provisioningService.dispose();
    _apkPathController.dispose();
    _adbPathController.dispose();
    super.dispose();
  }

  Future<void> _refreshDevices() async {
    setState(() {
      _loadingDevices = true;
      _deviceListError = null;
    });

    try {
      // Move setCustomAdbPath inside try block to catch potential errors
      AdbService.setCustomAdbPath(_adbPathController.text);

      final resolved = await AdbService.currentAdbPath();
      final result = await AdbService.listDevices();
      if (!mounted) return;
      setState(() {
        _resolvedAdbPath = resolved ?? _resolvedAdbPath;
        _connectedDevices = result.devices;
        _deviceListError = result.error;
        _loadingDevices = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _deviceListError = 'Failed to list devices: $e';
        _connectedDevices = [];
        _loadingDevices = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Failed to list devices: $e'),
          backgroundColor: Colors.red,
        ),
      );
    }
  }

  Future<void> _initAdbPathAndDevices() async {
    final path = await AdbService.currentAdbPath();
    if (mounted && path != null && path.isNotEmpty) {
      setState(() {
        _resolvedAdbPath = path;
      });
    }
    await _refreshDevices();
  }
}
