# -*- coding: utf-8 -*-
"""Build single-file Windows Metamarker.exe (embeds shared app/ frontend).

Usage:
    python scripts/build_windows.py
Output:
    dist/windows/Metamarker.exe
"""
import hashlib
import os
import shutil
import subprocess
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def kill_running_output_exe(exe_path):
    """Terminate processes whose image path IS our target build output EXE (never touches other apps)."""
    if os.name != "nt":
        return
    import ctypes
    import ctypes.wintypes as wt
    target = os.path.normcase(os.path.abspath(exe_path))
    k32 = ctypes.windll.kernel32

    class PROCESSENTRY32W(ctypes.Structure):
        _fields_ = [("dwSize", wt.DWORD), ("cntUsage", wt.DWORD), ("th32ProcessID", wt.DWORD),
                    ("th32DefaultHeapID", ctypes.POINTER(ctypes.c_ulong)), ("th32ModuleID", wt.DWORD),
                    ("cntThreads", wt.DWORD), ("th32ParentProcessID", wt.DWORD), ("pcPriClassBase", wt.LONG),
                    ("dwFlags", wt.DWORD), ("szExeFile", wt.WCHAR * 260)]

    snap = k32.CreateToolhelp32Snapshot(0x2, 0)
    pe = PROCESSENTRY32W()
    pe.dwSize = ctypes.sizeof(pe)
    ok = k32.Process32FirstW(snap, ctypes.byref(pe))
    while ok:
        if pe.szExeFile.lower() == os.path.basename(target).lower():
            h = k32.OpenProcess(0x1000, False, pe.th32ProcessID)
            path = ""
            if h:
                sz = wt.DWORD(1024)
                buf = ctypes.create_unicode_buffer(1024)
                if k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(sz)):
                    path = buf.value
                k32.CloseHandle(h)
            if os.path.normcase(path) == target:
                subprocess.run(["taskkill", "/F", "/T", "/PID", str(pe.th32ProcessID)], capture_output=True)
        ok = k32.Process32NextW(snap, ctypes.byref(pe))
    k32.CloseHandle(snap)


def main():
    web_src = os.path.join(ROOT, "app")
    if not os.path.isfile(os.path.join(web_src, "index.html")):
        raise RuntimeError("找不到共享前端 app/index.html")
    # Hard privacy guard: never package personal identity strings into a release build
    for rel_check in ("index.html", os.path.join("js", "app.js")):
        txt = open(os.path.join(web_src, rel_check), encoding="utf-8").read()
        for banned in ("李炆", "Lorcandev", "metamarker.top"):
            if banned in txt:
                raise RuntimeError(f"隐私红线拦截：{rel_check} 中仍包含个人信息/旧私有域名「{banned}」，已拒绝打包！")

    # Pack canonical web app into windows/webapp.zip (embedded into single-file EXE)
    zip_tmp = os.path.join(ROOT, "windows", "webapp.zip")
    with zipfile.ZipFile(zip_tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for base, _, files in os.walk(web_src):
            for fn in sorted(files):
                full = os.path.join(base, fn)
                rel = os.path.relpath(full, web_src).replace("\\", "/")
                zf.write(full, arcname=rel)
    print(f"Packed embedded webapp.zip ({round(os.path.getsize(zip_tmp)/1048576, 1)} MB)")

    out_dir = os.path.join(ROOT, "dist", "windows")
    kill_running_output_exe(os.path.join(out_dir, "Metamarker.exe"))
    if os.path.exists(out_dir):
        shutil.rmtree(out_dir, ignore_errors=True)
    os.makedirs(out_dir, exist_ok=True)

    cmd = [
        "dotnet", "publish", os.path.join(ROOT, "windows", "Metamarker.csproj"),
        "-c", "Release", "-r", "win-x64", "--self-contained", "true",
        "-p:PublishSingleFile=true",
        "-p:IncludeNativeLibrariesForSelfExtract=true",
        "-p:PublishTrimmed=false",
        "-p:PublishReadyToRun=false",
        "-o", out_dir,
    ]
    print("+", " ".join(cmd))
    subprocess.run(cmd, cwd=ROOT, check=True)

    # Copy standalone icon alongside EXE so MainForm window/taskbar icon is crisp
    shutil.copyfile(os.path.join(ROOT, "windows", "icon.ico"), os.path.join(out_dir, "icon.ico"))
    exe = os.path.join(out_dir, "Metamarker.exe")
    size_mb = round(os.path.getsize(exe) / 1048576, 2)
    sha = hashlib.sha256(open(exe, "rb").read()).hexdigest()
    open(exe + ".sha256.txt", "w", encoding="ascii").write(f"{sha}  Metamarker.exe\n")
    print(f"\nWindows EXE build OK: {exe} ({size_mb} MB)\nSHA256: {sha}")


if __name__ == "__main__":
    main()
