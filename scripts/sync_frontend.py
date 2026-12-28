# -*- coding: utf-8 -*-
"""Sync the single canonical web frontend `app/` into Android and HarmonyOS asset folders.

Usage:
    python scripts/sync_frontend.py
"""
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "app")

TARGETS = [
    ("Android assets/www", os.path.join(ROOT, "android", "app", "src", "main", "assets", "www")),
    ("Harmony rawfile", os.path.join(ROOT, "harmony", "entry", "src", "main", "resources", "rawfile")),
]


def sync_one(name, dst):
    # Preserve downloaded native models when syncing Android (only replace www subfolder)
    if os.path.exists(dst):
        shutil.rmtree(dst)
    shutil.copytree(SRC, dst)
    count = sum(len(files) for _, _, files in os.walk(dst))
    print(f"Synced {name}: {count} files -> {os.path.relpath(dst, ROOT)}")


def main():
    if not os.path.isfile(os.path.join(SRC, "index.html")):
        raise SystemExit("Canonical frontend app/index.html not found.")
    for name, dst in TARGETS:
        sync_one(name, dst)


if __name__ == "__main__":
    main()
