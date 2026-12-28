# -*- coding: utf-8 -*-
"""Download offline Vosk Chinese ASR model for Android packaging (build-time only).

The app itself NEVER accesses the network at runtime. This helper only prepares
`android/app/src/main/assets/vosk-model` before compiling APK.
"""
import os
import shutil
import sys
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL_URL = os.environ.get("VOSK_MODEL_URL", "https://alphacephei.com/vosk/models/vosk-model-small-cn-0.22.zip")
CACHE_DIR = os.path.join(ROOT, ".cache")
CACHE_ZIP = os.path.join(CACHE_DIR, "vosk-model-small-cn-0.22.zip")
DEST_ASSETS = os.path.join(ROOT, "android", "app", "src", "main", "assets")
DEST_MODEL = os.path.join(DEST_ASSETS, "vosk-model")


def download_with_progress(url, dest):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    print(f"Downloading Vosk model from {url} ...")
    opener = urllib.request.build_opener()
    with opener.open(url, timeout=120) as r, open(dest, "wb") as f:
        shutil.copyfileobj(r, f, length=1024 * 512)
    print(f"Downloaded {round(os.path.getsize(dest)/1048576, 1)} MB")


def main():
    if os.path.isdir(os.path.join(DEST_MODEL, "am")) and os.path.isfile(os.path.join(DEST_MODEL, "conf", "mfcc.conf")):
        print("Vosk model already present in assets/vosk-model — skipping download.")
        return
    if not os.path.isfile(CACHE_ZIP) or os.path.getsize(CACHE_ZIP) < 10 * 1024 * 1024:
        download_with_progress(MODEL_URL, CACHE_ZIP)
    else:
        print("Using cached model zip:", CACHE_ZIP)

    tmp_extract = os.path.join(CACHE_DIR, "vosk-unpack")
    if os.path.exists(tmp_extract):
        shutil.rmtree(tmp_extract)
    os.makedirs(tmp_extract, exist_ok=True)
    with zipfile.ZipFile(CACHE_ZIP) as zf:
        zf.extractall(tmp_extract)
    # Zip usually wraps a single top folder 'vosk-model-small-cn-0.22'
    subdirs = [os.path.join(tmp_extract, d) for d in os.listdir(tmp_extract) if os.path.isdir(os.path.join(tmp_extract, d))]
    model_root = subdirs[0] if len(subdirs) == 1 else tmp_extract
    if os.path.exists(DEST_MODEL):
        shutil.rmtree(DEST_MODEL)
    os.makedirs(DEST_ASSETS, exist_ok=True)
    shutil.move(model_root, DEST_MODEL)
    print("Vosk model unpacked into android/app/src/main/assets/vosk-model")


if __name__ == "__main__":
    main()
