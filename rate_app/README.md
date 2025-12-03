# Rate App - Flutter Kiosk Mode

A Flutter tablet application for customer rating kiosks. This app replicates the web KIOSK UI functionality without the admin dashboard, designed for tablet devices in kiosk mode.

## Features

- **Device Pairing**: QR code scanning or manual pairing token + PIN entry
- **Multi-Question Flow**: Support for rating, multiple choice, text, and yes/no questions
- **Progress Indicators**: Visual progress bar and step indicator dots
- **Emoji/Lottie Animations**: Animated rating emojis and success animations
- **Thank You Screen**: Success screen with optional feedback form
- **Offline Support**: Queue ratings when offline and auto-submit when online
- **Background Polling**: Heartbeat, ping check, and exit request monitoring
- **PIN Exit**: Exit kiosk mode by clicking logo 10 times and entering vendor PIN
- **Kiosk Mode**: Fullscreen immersive mode with no system UI

## Setup

### 1. Install Dependencies

```bash
cd rate_app
flutter pub get
```

### 2. Configure API Base URL

Update the API base URL in `lib/services/api_service.dart`:

```dart
static const String baseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'http://localhost:3000', // Change to your API URL
);
```

Or set it when running:

```bash
flutter run --dart-define=API_BASE_URL=https://your-api-url.com
```

### 3. Android Configuration

The app is already configured for kiosk mode on Android:
- Immersive fullscreen mode
- Screen stays on
- Single task launch mode
- Sensor-based orientation

### 4. iOS Configuration

For iOS kiosk mode, you may need to:
- Enable guided access in iOS settings
- Configure the app to run in single app mode

## Running the App

### Development

```bash
flutter run
```

### Release Build

```bash
flutter build apk --release  # For Android
flutter build ios --release  # For iOS
```

## Usage

1. **First Launch**: The app will show the setup screen
2. **Pair Device**: Scan QR code or enter pairing token + PIN
3. **Kiosk Mode**: After pairing, the app enters kiosk mode
4. **Exit Kiosk**: Click the vendor logo 10 times quickly, then enter vendor PIN

## API Endpoints

The app communicates with the following endpoints:

- `POST /api/devices/pair` - Pair device
- `GET /api/devices/profile?deviceToken=...` - Get device profile
- `GET /api/rating-questions?deviceProfileId=...` - Get questions
- `POST /api/ratings` - Submit rating
- `POST /api/devices/heartbeat` - Send heartbeat
- `GET /api/devices/ping?deviceToken=...` - Check for ping
- `GET /api/devices/exit-check?deviceToken=...` - Check for exit request
- `POST /api/vendors/verify-pin` - Verify PIN to exit

## Project Structure

```
lib/
├── main.dart                 # App entry point
├── models/                   # Data models
│   ├── rating_question.dart
│   ├── rating_answer.dart
│   └── device_profile.dart
├── services/                 # API and storage services
│   ├── api_service.dart
│   └── storage_service.dart
└── screens/                  # UI screens
    ├── setup_screen.dart
    └── kiosk_screen.dart
```

## Notes

- The app automatically queues ratings when offline
- Heartbeat is sent every 10 minutes
- Ping check runs every 10 seconds
- Exit check runs every 30 minutes
- Auto-submit thank you screen after 5 seconds if user doesn't click "Tell us more"
- Auto-submit feedback form after 30 seconds of inactivity
