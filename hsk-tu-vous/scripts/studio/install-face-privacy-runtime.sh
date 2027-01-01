#!/usr/bin/env bash
set -euo pipefail

# Installs the locked, zero-cost ($0) automatic faceless-skin runtime
# (MediaPipe 478-point FaceLandmarker + OpenCV YuNet) identically on Linux and macOS.
# Every model binary is verified by exact SHA-256 checksum before acceptance.

CACHE_ROOT="${KANTENT_FACE_PRIVACY_CACHE:-$HOME/.cache/kantent-face-privacy}"
VENV_DIR="$CACHE_ROOT/venv"
MODEL_DIR="$CACHE_ROOT/models"
mkdir -p "$MODEL_DIR"

choose_python() {
  if [[ -n "${KANTENT_FACE_PRIVACY_BASE_PYTHON:-}" ]]; then
    echo "$KANTENT_FACE_PRIVACY_BASE_PYTHON"
    return
  fi
  for cand in python3.12 python3.11 python3.13 python3; do
    if command -v "$cand" >/dev/null 2>&1; then
      if "$cand" -c 'import sys; assert (3, 9) <= sys.version_info[:2] <= (3, 13)' >/dev/null 2>&1; then
        command -v "$cand"
        return
      fi
    fi
  done
  echo "ERROR: Python 3.9-3.13 is required for MediaPipe FaceLandmarker." >&2
  exit 1
}

verify_sha256() {
  local expected="$1"
  local file="$2"
  local actual
  if command -v sha256sum >/dev/null 2>&1; then
    actual="$(sha256sum "$file" | awk '{print $1}')"
  else
    actual="$(shasum -a 256 "$file" | awk '{print $1}')"
  fi
  if [[ "$actual" != "$expected" ]]; then
    echo "ERROR: SHA-256 mismatch for $file (expected $expected, got $actual)" >&2
    rm -f "$file"
    exit 1
  fi
}

download_verified() {
  local url="$1"
  local dest="$2"
  local expected_sha="$3"
  if [[ -f "$dest" ]]; then
    if (verify_sha256 "$expected_sha" "$dest") 2>/dev/null; then
      return
    fi
    rm -f "$dest"
  fi
  local tmp="${dest}.tmp.$$"
  curl -fsSL --retry 3 --max-time 180 -o "$tmp" "$url"
  verify_sha256 "$expected_sha" "$tmp"
  mv "$tmp" "$dest"
}

if [[ ! -x "$VENV_DIR/bin/python" ]]; then
  PY_BIN="$(choose_python)"
  "$PY_BIN" -m venv "$VENV_DIR"
fi

if ! "$VENV_DIR/bin/python" -c "import cv2, mediapipe, numpy; assert hasattr(cv2, 'FaceDetectorYN')" >/dev/null 2>&1; then
  "$VENV_DIR/bin/python" -m pip install --no-input --upgrade pip >/dev/null 2>&1 || true
  if [[ "$(uname -s)" == "Linux" ]]; then
    # Headless OpenCV on Linux avoids libGL GUI dependencies on GitHub Actions / Docker.
    "$VENV_DIR/bin/python" -m pip install --no-input --retries 3 --timeout 120 \
      "mediapipe>=0.10.14,<0.11" "numpy>=1.26,<3"
    "$VENV_DIR/bin/python" -m pip uninstall -y opencv-contrib-python opencv-python >/dev/null 2>&1 || true
    "$VENV_DIR/bin/python" -m pip install --no-input --retries 3 --timeout 120 \
      "opencv-contrib-python-headless>=4.10,<6"
  else
    "$VENV_DIR/bin/python" -m pip install --no-input --retries 3 --timeout 120 \
      "mediapipe>=0.10.14,<0.11" "opencv-contrib-python>=4.10,<6" "numpy>=1.26,<3"
  fi
fi

# Official Apache-2.0 MediaPipe FaceLandmarker (float16, 478 landmarks)
download_verified \
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task" \
  "$MODEL_DIR/face_landmarker.task" \
  "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff"

# Official MIT OpenCV Zoo YuNet (profile + distant + multi-face detector)
download_verified \
  "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx" \
  "$MODEL_DIR/face_detection_yunet_2023mar.onnx" \
  "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"

"$VENV_DIR/bin/python" -c "import cv2, mediapipe, numpy; assert hasattr(cv2, 'FaceDetectorYN'); print('FACE_PRIVACY_RUNTIME_OK', cv2.__version__, mediapipe.__version__, numpy.__version__)"

if [[ -n "${GITHUB_ENV:-}" ]]; then
  echo "KANTENT_FACE_PRIVACY_CACHE=$CACHE_ROOT" >> "$GITHUB_ENV"
  echo "KANTENT_FACE_PRIVACY_PYTHON=$VENV_DIR/bin/python" >> "$GITHUB_ENV"
  echo "KANTENT_FACE_LANDMARKER_MODEL=$MODEL_DIR/face_landmarker.task" >> "$GITHUB_ENV"
  echo "KANTENT_YUNET_MODEL=$MODEL_DIR/face_detection_yunet_2023mar.onnx" >> "$GITHUB_ENV"
fi
