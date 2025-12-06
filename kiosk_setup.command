#!/usr/bin/env bash
# Safe-ish: don't exit on every error automatically, but error on unset vars
set -u

### ===================== CONFIG ===================== ###
PKG_NAME="com.example.rate_app"                     # <-- change to your package
DEVICE_OWNER_COMPONENT="${PKG_NAME}/.DeviceAdminReceiver"  # <-- change if needed

# If you know the app’s main Activity, set it here (recommended):
# APP_MAIN_ACTIVITY="${PKG_NAME}/.MainActivity"
APP_MAIN_ACTIVITY=""   # leave empty to use monkey launcher

AUTO_LAUNCH_APP=true   # auto-open app after install
FACTORY_RESET_FLAG="--factory-reset"
### ================================================== ###

GREEN="\033[1;32m"
RED="\033[1;31m"
YELLOW="\033[1;33m"
BLUE="\033[1;34m"
NC="\033[0m"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

pause_end() {
  echo
  read -rp "Press ENTER to close this window..."
  exit "${1:-0}"
}

usage() {
  cat <<EOF
Usage:
  $(basename "$0") [${FACTORY_RESET_FLAG}]

Options:
  ${FACTORY_RESET_FLAG}   Attempt factory reset via MASTER_CLEAR before provisioning (DANGEROUS)

Notes:
  - Put your .apk files in the SAME FOLDER as this script.
  - adb must be installed and in your PATH (Android platform-tools).
  - Device Owner requires a factory-fresh / unprovisioned device.
EOF
}

if [[ "${1-}" == "-h" || "${1-}" == "--help" ]]; then
  usage
  pause_end 0
fi

FACTORY_RESET=false
if [[ "${1-}" == "${FACTORY_RESET_FLAG}" ]]; then
  FACTORY_RESET=true
fi

### ---------- Helper: collect APKs and let user choose ---------- ###
select_apk() {
  local apk_list=()
  local apk

  # Enable nullglob so *.apk expands to nothing if no matches
  shopt -s nullglob
  for apk in "$SCRIPT_DIR"/*.apk; do
    apk_list+=( "$apk" )
  done
  shopt -u nullglob

  if ((${#apk_list[@]} == 0)); then
    echo -e "${RED}❌ No .apk files found in: ${SCRIPT_DIR}${NC}"
    echo -e "${YELLOW}Place your APK(s) next to this .command file and try again.${NC}"
    pause_end 1
  fi

  if ((${#apk_list[@]} == 1)); then
    echo -e "${BLUE}📦 Found single APK: ${apk_list[0]}${NC}"
    APK_FILE="${apk_list[0]}"
    return
  fi

  echo -e "${BLUE}📦 Multiple APKs found:${NC}"
  local i=0
  for apk in "${apk_list[@]}"; do
    i=$((i+1))
    echo "  $i) $(basename "$apk")"
  done

  local choice
  while true; do
    read -rp "Select APK [1-${#apk_list[@]}]: " choice
    if [[ "$choice" =~ ^[0-9]+$ ]] && (( choice >= 1 && choice <= ${#apk_list[@]} )); then
      APK_FILE="${apk_list[$((choice-1))]}"
      echo -e "${GREEN}✔ Selected APK: ${APK_FILE}${NC}"
      break
    else
      echo -e "${RED}Invalid choice. Try again.${NC}"
    fi
  done
}

### ---------- Helpers: version info (device & APK) ---------- ###
get_device_version_code() {
  adb shell dumpsys package "$PKG_NAME" 2>/dev/null \
    | grep -m 1 'versionCode=' \
    | sed -E 's/.*versionCode=([0-9]+).*/\1/' \
    || true
}

get_device_version_name() {
  adb shell dumpsys package "$PKG_NAME" 2>/dev/null \
    | grep -m 1 'versionName=' \
    | sed -E 's/.*versionName=([0-9A-Za-z\.\-_]+).*/\1/' \
    || true
}

get_apk_version_code() {
  if ! command -v aapt >/dev/null 2>&1; then
    # aapt not available, can't inspect APK
    echo ""
    return
  fi
  aapt dump badging "$APK_FILE" 2>/dev/null \
    | awk -F"'" '/versionCode=/{print $2; exit}' \
    || true
}

get_apk_version_name() {
  if ! command -v aapt >/dev/null 2>&1; then
    echo ""
    return
  fi
  aapt dump badging "$APK_FILE" 2>/dev/null \
    | awk -F"'" '/versionName=/{print $4; exit}' \
    || true
}

### ---------- Select APK first ---------- ###
clear
echo -e "${BLUE}📺 Kiosk / Rate App Provisioning (macOS)${NC}"
echo "==============================================="
select_apk

echo -e "${BLUE}📦 Using APK: ${APK_FILE}${NC}"

if ! command -v adb >/dev/null 2>&1; then
  echo -e "${RED}❌ adb not found in PATH.${NC}"
  echo -e "${YELLOW}Install Android platform-tools and try again.${NC}"
  pause_end 1
fi

echo -e "${BLUE}🔌 Waiting for device...${NC}"
adb wait-for-device

### ---------- MODE SELECTION ---------- ###
echo
echo -e "${BLUE}Select mode:${NC}"
echo "  1) Full provisioning  (install APK + set Device Owner)"
echo "  2) Update app only    (install/update APK only, no Device Owner; only if APK version is newer)"
echo
read -rp "Enter choice [1/2]: " MODE_CHOICE

PROVISION_MODE=""
case "$MODE_CHOICE" in
  1) PROVISION_MODE="full" ;;
  2) PROVISION_MODE="update" ;;
  *)
    echo -e "${RED}Invalid choice. Exiting.${NC}"
    pause_end 1
    ;;
esac

echo -e "${GREEN}Selected mode: ${PROVISION_MODE}${NC}"

### ---------- Optional "zero-touch style" factory reset ---------- ###
if $FACTORY_RESET; then
  if [[ "$PROVISION_MODE" == "update" ]]; then
    echo -e "${YELLOW}⚠ ${FACTORY_RESET_FLAG} is ignored in UPDATE mode (no provisioning).${NC}"
  else
    echo -e "${RED}⚠ DANGER: FACTORY RESET REQUESTED (${FACTORY_RESET_FLAG}).${NC}"
    echo -e "${YELLOW}This may ERASE ALL DATA on the connected device if the ROM allows it.${NC}"
    echo
    read -rp "Type \"ERASE\" in ALL CAPS to continue: " CONFIRM
    if [[ "$CONFIRM" != "ERASE" ]]; then
      echo "Aborted."
      pause_end 0
    fi

    echo -e "${BLUE}🧨 Sending factory reset broadcast (MASTER_CLEAR)...${NC}"
    adb shell 'am broadcast -a android.intent.action.MASTER_CLEAR' || {
      echo -e "${YELLOW}Broadcast failed or not supported by ROM. You may need to factory reset manually.${NC}"
    }

    echo -e "${YELLOW}If accepted, device will reboot. After reset, run this script again WITHOUT the flag.${NC}"
    pause_end 0
  fi
fi

### ---------- Version check (used for UPDATE mode, informative for FULL) ---------- ###
echo -e "${BLUE}🔍 Checking installed app version (if any)...${NC}"
DEV_VC="$(get_device_version_code)"
DEV_VN="$(get_device_version_name)"
APK_VC="$(get_apk_version_code)"
APK_VN="$(get_apk_version_name)"

if [[ -n "$DEV_VC" ]]; then
  echo "📱 Device has $PKG_NAME:"
  echo "   versionCode=$DEV_VC  versionName=${DEV_VN:-unknown}"
else
  echo "📱 App not installed on device (no versionCode found)."
fi

if [[ -n "$APK_VC" ]]; then
  echo "📦 APK version:"
  echo "   versionCode=$APK_VC  versionName=${APK_VN:-unknown}"
else
  echo "📦 APK versionCode/versionName could not be read (aapt missing or output unknown)."
fi

### ---------- Decide whether to install based on mode & versions ---------- ###
INSTALL_NEEDED=true

if [[ "$PROVISION_MODE" == "update" ]]; then
  if [[ -z "$DEV_VC" ]]; then
    echo -e "${YELLOW}ℹ App not installed yet → will install APK.${NC}"
    INSTALL_NEEDED=true
  elif [[ -n "$DEV_VC" && -n "$APK_VC" ]]; then
    if (( APK_VC > DEV_VC )); then
      echo -e "${GREEN}✔ APK versionCode ($APK_VC) is newer than installed ($DEV_VC) → will install.${NC}"
      INSTALL_NEEDED=true
    else
      echo -e "${YELLOW}⏭ Installed versionCode ($DEV_VC) >= APK ($APK_VC). Skipping install in UPDATE mode.${NC}"
      INSTALL_NEEDED=false
    fi
  else
    echo -e "${YELLOW}⚠ Could not reliably compare versions (missing versionCode).${NC}"
    echo -e "${YELLOW}   In UPDATE mode, this script will still install to be safe.${NC}"
    INSTALL_NEEDED=true
  fi
fi

### ---------- INSTALL / UPDATE APK (if needed) ---------- ###
if $INSTALL_NEEDED; then
  echo -e "${BLUE}📥 Installing / updating APK...${NC}"
  adb install -r "$APK_FILE"
  INSTALL_EXIT=$?
  echo "adb install exit code: ${INSTALL_EXIT}"

  if [[ $INSTALL_EXIT -ne 0 ]]; then
    echo -e "${RED}❌ Failed to install/update APK.${NC}"
    pause_end 1
  else
    echo -e "${GREEN}✔ APK installed/updated successfully.${NC}"
  fi
else
  echo -e "${GREEN}✅ No install needed (UPDATE mode, existing version is same or newer).${NC}"
fi

### ---------- Auto-launch app (for both modes) ---------- ###
if $AUTO_LAUNCH_APP; then
  echo -e "${BLUE}🚀 Launching app...${NC}"
  if [[ -n "$APP_MAIN_ACTIVITY" ]]; then
    adb shell am start -n "$APP_MAIN_ACTIVITY" || echo -e "${YELLOW}⚠ Failed to start via explicit activity, will still continue.${NC}"
  else
    adb shell monkey -p "$PKG_NAME" -c android.intent.category.LAUNCHER 1 || echo -e "${YELLOW}⚠ monkey launch failed, please open the app manually.${NC}"
  fi
  echo -e "${YELLOW}If app didn’t open, manually open it on the device now.${NC}"
else
  echo -e "${YELLOW}📱 Please manually open the app on the device: ${PKG_NAME}${NC}"
fi

### ---------- If mode is UPDATE ONLY, we stop here ---------- ###
if [[ "$PROVISION_MODE" == "update" ]]; then
  echo -e "${GREEN}✅ Update-only mode complete.${NC}"
  pause_end 0
fi

### ---------- From here on: FULL PROVISIONING (Device Owner) ---------- ###

### ---------- Detect existing Device Owner (get-device-owner + list-owners fallback) ---------- ###
echo -e "${BLUE}🔍 Checking existing Device Owner...${NC}"

DO_OUTPUT="$(adb shell dpm get-device-owner 2>&1 || true)"
DO_EXIT=$?

echo "dpm get-device-owner exit code: ${DO_EXIT}"
echo "Raw dpm output:"
echo "--------------------"
echo "$DO_OUTPUT"
echo "--------------------"

LOWER_DO_OUTPUT="$(printf '%s' "$DO_OUTPUT" | tr 'A-Z' 'a-z')"

if echo "$LOWER_DO_OUTPUT" | grep -q "unknown command: get-device-owner"; then
  echo -e "${YELLOW}⚠ This Android build does not support 'dpm get-device-owner'.${NC}"
  echo -e "${BLUE}🔍 Falling back to: dpm list-owners${NC}"

  OWNERS_OUTPUT="$(adb shell dpm list-owners 2>&1 || true)"
  echo "Raw dpm list-owners output:"
  echo "--------------------"
  echo "$OWNERS_OUTPUT"
  echo "--------------------"

  LOWER_OWNERS_OUTPUT="$(printf '%s' "$OWNERS_OUTPUT" | tr 'A-Z' 'a-z')"

  if echo "$LOWER_OWNERS_OUTPUT" | grep -q "device owner"; then
    echo -e "${YELLOW}⚠ A Device Owner is already set on this device.${NC}"
    echo "Reported by 'dpm list-owners':"
    echo "$OWNERS_OUTPUT"
    echo -e "${YELLOW}Factory reset is required to change Device Owner.${NC}"
    pause_end 0
  else
    echo -e "${GREEN}✔ No explicit Device Owner found in 'dpm list-owners'. Continuing…${NC}"
  fi

elif echo "$LOWER_DO_OUTPUT" | grep -q "device owner:"; then
  echo -e "${YELLOW}⚠ A Device Owner is already set on this device.${NC}"
  echo "Reported by 'dpm get-device-owner':"
  echo "  $DO_OUTPUT"
  echo -e "${YELLOW}Factory reset is required to change Device Owner.${NC}"
  pause_end 0

elif echo "$LOWER_DO_OUTPUT" | grep -Eq "not enabled|null|no active admin|no device owner"; then
  echo -e "${GREEN}✔ No existing Device Owner detected (policy not enabled).${NC}"

elif [[ -z "$DO_OUTPUT" ]]; then
  echo -e "${YELLOW}⚠ dpm returned no output. Assuming no Device Owner, continuing…${NC}"

else
  echo -e "${YELLOW}⚠ Could not clearly interpret dpm output.${NC}"
  echo -e "${YELLOW}It may indicate an existing Device Owner or custom policy.${NC}"
  echo
  echo "Full 'dpm get-device-owner' output was:"
  echo "  $DO_OUTPUT"
  echo
  echo -e "${YELLOW}For safety, provisioning is aborted.${NC}"
  pause_end 1
fi

### ---------- Wait for app to be running (needed before set-device-owner) ---------- ###
echo -e "${BLUE}⏳ Waiting for app process to start...${NC}"
while true; do
  if adb shell pidof "$PKG_NAME" >/dev/null 2>&1; then
    echo -e "${GREEN}✔ App detected running (pidof).${NC}"
    break
  fi

  if adb shell "ps | grep -w $PKG_NAME | grep -v grep" >/dev/null 2>&1; then
    echo -e "${GREEN}✔ App detected running (ps).${NC}"
    break
  fi

  if ! adb get-state >/dev/null 2>&1; then
    echo -e "${RED}❌ Device disconnected while waiting for app.${NC}"
    pause_end 1
  fi

  sleep 2
done

### ---------- Set Device Owner ---------- ###
echo -e "${BLUE}🛡 Setting Device Owner:${NC}"
echo "    adb shell dpm set-device-owner ${DEVICE_OWNER_COMPONENT}"

adb shell dpm set-device-owner "$DEVICE_OWNER_COMPONENT"
DPM_EXIT=$?
echo "dpm set-device-owner exit code: ${DPM_EXIT}"

if [[ $DPM_EXIT -ne 0 ]]; then
  echo -e "${RED}❌ Failed to set Device Owner.${NC}"
  echo -e "${YELLOW}Common reasons:${NC}"
  echo "  - Device is already provisioned (normal user setup done)."
  echo "  - Another Device Owner is already set."
  echo "  - Component is wrong: ${DEVICE_OWNER_COMPONENT}"
  pause_end 1
fi

echo -e "${GREEN}✅ Device Owner set successfully. Full provisioning complete.${NC}"
pause_end 0
