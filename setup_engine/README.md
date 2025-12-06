# Setup Engine - Device Admin Provisioning Tool

A Flutter desktop application (Windows and macOS) for provisioning Android devices with Device Admin privileges for the Rate App kiosk system.

## Features

- 📦 APK file selection and installation
- 🔌 Automatic device detection via ADB
- 🛡️ Device Owner provisioning
- 📊 Real-time progress tracking
- ⚠️ Optional factory reset support (with safety confirmation)
- ✅ Error handling and user feedback

## Prerequisites

1. **Flutter SDK** - Install Flutter for desktop development
   - [Flutter Installation Guide](https://docs.flutter.dev/get-started/install)

2. **Android Platform Tools (ADB)**
   - **macOS**: Install via Homebrew: `brew install android-platform-tools`
   - **Windows**: Download from [Android Developer](https://developer.android.com/studio/releases/platform-tools)
   - Ensure `adb` is in your system PATH

3. **Android Device**
   - USB debugging enabled
   - Device must be unprovisioned (fresh setup) for Device Owner to work

## Installation

1. Clone or navigate to this project directory
2. Install dependencies:
   ```bash
   flutter pub get
   ```

## Building

### macOS
```bash
flutter build macos
```
The app will be in `build/macos/Build/Products/Release/setup_engine.app`

### Windows
```bash
flutter build windows
```
The app will be in `build/windows/runner/Release/setup_engine.exe`

## Usage

1. **Launch the application**
   - Double-click the built app or run `flutter run -d macos` / `flutter run -d windows`

2. **Select APK file**
   - Click "Browse" and select your `rate_app.apk` file

3. **Optional: Factory Reset**
   - Check the "Factory Reset" checkbox if you need to wipe the device first
   - ⚠️ **WARNING**: This will erase all data on the device

4. **Start Provisioning**
   - Click "Start Provisioning"
   - If factory reset is enabled, you'll be prompted to type "ERASE" to confirm

5. **Follow the progress**
   - The app will:
     - Check ADB availability
     - Wait for device connection
     - Check for existing Device Owner
     - Install the APK
     - Launch the app
     - Wait for app to start
     - Set Device Owner

## Configuration

The app is configured for:
- **Package Name**: `com.example.rate_app`
- **Device Owner Component**: `com.example.rate_app/.DeviceAdminReceiver`
- **Main Activity**: `com.example.rate_app/.MainActivity`

To change these values, edit `lib/services/adb_service.dart`.

## Troubleshooting

### ADB not found
- Ensure Android platform-tools are installed
- Verify `adb` is in your PATH: `adb version`
- Restart the application after installing ADB

### Device not detected
- Enable USB debugging on the Android device
- Check USB connection
- Try `adb devices` in terminal to verify connection

### Device Owner already set
- Device Owner can only be set on unprovisioned devices
- Factory reset the device (via device settings or the app's factory reset option)
- Re-run provisioning after device setup screen appears

### App installation fails
- Check if device has enough storage
- Verify APK is valid and not corrupted
- Try installing manually: `adb install -r your_app.apk`

### Device Owner setting fails
- Ensure device is on the setup/welcome screen (not fully provisioned)
- Check that no other Device Owner is set
- Verify the DeviceAdminReceiver component exists in the APK

## Development

### Running in development mode
```bash
flutter run -d macos
# or
flutter run -d windows
```

### Project Structure
```
lib/
  ├── main.dart                    # Main UI and app entry point
  ├── services/
  │   ├── adb_service.dart        # ADB command execution
  │   └── provisioning_service.dart  # Provisioning workflow logic
```

## License

This project is part of the Rate App kiosk system.
