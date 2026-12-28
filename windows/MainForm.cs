using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace MetamarkerDesktop
{
    public class MainForm : Form
    {
        private WebView2 _webView;
        private readonly string _baseDataDir;
        private readonly string _webDataDir;
        private HttpListener _http;
        private string _webRoot;
        private int _port;

        private static readonly Dictionary<string, string> MimeMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            [".html"] = "text/html; charset=utf-8",
            [".htm"] = "text/html; charset=utf-8",
            [".js"] = "application/javascript; charset=utf-8",
            [".mjs"] = "application/javascript; charset=utf-8",
            [".css"] = "text/css; charset=utf-8",
            [".json"] = "application/json; charset=utf-8",
            [".wasm"] = "application/wasm",
            [".onnx"] = "application/octet-stream",
            [".gz"] = "application/gzip",
            [".txt"] = "text/plain; charset=utf-8",
            [".png"] = "image/png",
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".svg"] = "image/svg+xml",
            [".woff2"] = "font/woff2",
            [".woff"] = "font/woff",
            [".ico"] = "image/x-icon",
            [".mp3"] = "audio/mpeg",
            [".wav"] = "audio/wav"
        };

        private readonly bool _initialFallback;

        public MainForm(bool fallbackMode = false)
        {
            _initialFallback = fallbackMode;
            _fallbackMode = fallbackMode;
            Text = "体鉴 Metamarker · 个人健康档案";
            Width = 1400;
            Height = 940;
            MinimumSize = new Size(1024, 700);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(242, 246, 244);
            try
            {
                string icoPath = Path.Combine(AppContext.BaseDirectory, "icon.ico");
                if (File.Exists(icoPath)) Icon = new Icon(icoPath);
            }
            catch { }

            _baseDataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Metamarker");
            _webDataDir = Path.Combine(_baseDataDir, "WebView2Data");
            Directory.CreateDirectory(_webDataDir);

            _webView = new WebView2 { Dock = DockStyle.Fill };
            Controls.Add(_webView);
            Load += async (s, e) => await InitializeAsync();
            FormClosed += (s, e) => StopServer();
        }

        private void Log(string msg)
        {
            try
            {
                File.AppendAllText(Path.Combine(_baseDataDir, "desktop.log"),
                    $"[{DateTime.Now:HH:mm:ss.fff}] {msg}\r\n");
            }
            catch { }
        }

        private string EnsureWebAppExtracted()
        {
            string targetDir = Path.Combine(_baseDataDir, "webapp");
            string stampFile = Path.Combine(targetDir, ".bundle-version");
            string stamp = "2.0.0-polish1";

            bool needExtract = true;
            try
            {
                if (File.Exists(stampFile) && File.Exists(Path.Combine(targetDir, "index.html")))
                {
                    if (File.ReadAllText(stampFile).Trim() == stamp) needExtract = false;
                }
            }
            catch { needExtract = true; }

            if (needExtract)
            {
                Directory.CreateDirectory(targetDir);
                foreach (var entry in Directory.EnumerateFileSystemEntries(targetDir))
                {
                    try
                    {
                        if (Directory.Exists(entry)) Directory.Delete(entry, true);
                        else File.Delete(entry);
                    }
                    catch { }
                }
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("webapp.zip"))
                {
                    if (s == null) throw new Exception("内置前端资源 webapp.zip 缺失，请重新构建。");
                    using (var zip = new ZipArchive(s, ZipArchiveMode.Read))
                    {
                        foreach (var entry in zip.Entries)
                        {
                            string rel = entry.FullName.Replace('/', Path.DirectorySeparatorChar);
                            if (string.IsNullOrEmpty(rel) || rel.Contains("..")) continue;
                            string dest = Path.GetFullPath(Path.Combine(targetDir, rel));
                            if (!dest.StartsWith(Path.GetFullPath(targetDir), StringComparison.OrdinalIgnoreCase)) continue;
                            if (string.IsNullOrEmpty(entry.Name))
                                Directory.CreateDirectory(dest);
                            else
                            {
                                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                                entry.ExtractToFile(dest, true);
                            }
                        }
                    }
                }
                File.WriteAllText(stampFile, stamp);
            }
            Log("Web assets ready at " + targetDir);
            return targetDir;
        }

        private void StartServer(string rootDir)
        {
            _webRoot = rootDir;
            // Find free loopback port
            var tl = new TcpListener(IPAddress.Loopback, 0);
            try
            {
                tl.Start();
                _port = ((IPEndPoint)tl.LocalEndpoint).Port;
            }
            finally { tl.Stop(); }
            _http = new HttpListener();
            _http.Prefixes.Add($"http://127.0.0.1:{_port}/");
            _http.Start();
            Log($"Loopback HTTP listening on 127.0.0.1:{_port}");
            Task.Run(async () =>
            {
                while (_http != null && _http.IsListening)
                {
                    HttpListenerContext ctx;
                    try { ctx = await _http.GetContextAsync(); }
                    catch { break; }
                    _ = Task.Run(() => ServeOne(ctx));
                }
            });
        }

        private void ServeOne(HttpListenerContext ctx)
        {
            try
            {
                string rawPath = ctx.Request.Url?.AbsolutePath ?? "/";
                string rel = Uri.UnescapeDataString(rawPath.TrimStart('/'));
                if (string.IsNullOrEmpty(rel)) rel = "index.html";
                string full = Path.GetFullPath(Path.Combine(_webRoot, rel));
                string rootFull = Path.GetFullPath(_webRoot);

                ctx.Response.Headers.Add("Cache-Control", "no-cache");
                if (!full.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase) || !File.Exists(full))
                {
                    ctx.Response.StatusCode = 404;
                    byte[] msg = System.Text.Encoding.UTF8.GetBytes("404 Not Found");
                    ctx.Response.OutputStream.Write(msg, 0, msg.Length);
                    ctx.Response.Close();
                    return;
                }

                string ext = Path.GetExtension(full);
                ctx.Response.ContentType = MimeMap.TryGetValue(ext, out var mime) ? mime : "application/octet-stream";
                byte[] bytes = File.ReadAllBytes(full);
                ctx.Response.ContentLength64 = bytes.Length;
                ctx.Response.StatusCode = 200;
                ctx.Response.OutputStream.Write(bytes, 0, bytes.Length);
                ctx.Response.Close();
            }
            catch
            {
                try { ctx.Response.Abort(); } catch { }
            }
        }

        private void StopServer()
        {
            try { _http?.Stop(); _http?.Close(); } catch { }
            _http = null;
        }

        private bool _fallbackMode;
        private bool _recoveryRestarting = false;
        private bool _initializedOnce = false;
        private string _initialUrl;
        private bool _rebuilding = false;

        private async Task InitializeAsync()
        {
            try
            {
                if (!_initializedOnce)
                {
                    string webFolder = EnsureWebAppExtracted();
                    StartServer(webFolder);
                    _initialUrl = $"http://127.0.0.1:{_port}/index.html";
                    _initializedOnce = true;
                }
                await CreateWebViewCoreAsync();
            }
            catch (Exception ex)
            {
                Log("Initialize error: " + ex);
                MessageBox.Show(this,
                    "启动内置 WebView2 浏览器组件失败。请确认系统已安装 Microsoft Edge WebView2 运行时（Win10/11 通常已自带）。\n\n详情：" + ex.Message,
                    "体鉴 Metamarker 启动失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private async Task CreateWebViewCoreAsync()
        {
            if (_rebuilding) return;
            _rebuilding = true;
            try
            {
                // Dispose old control if rebuilding after renderer crash
                if (Controls.Contains(_webView))
                {
                    Controls.Remove(_webView);
                    _webView.Dispose();
                    _webView = new WebView2 { Dock = DockStyle.Fill };
                    Controls.Add(_webView);
                }

                // Security-first design: try normal Chromium sandbox first; only fall back to
                // '--no-sandbox' when local renderer sandbox is broken on this system (e.g. some
                // Insider builds). App loads ONLY bundled local assets and blocks external navigation.
                string extraArgs = _fallbackMode ? "--no-sandbox" : "";
                Log("Creating WebView2 environment (fallbackMode=" + _fallbackMode + ")");
                var options = string.IsNullOrEmpty(extraArgs) ? null : new CoreWebView2EnvironmentOptions(extraArgs);
                var env = await CoreWebView2Environment.CreateAsync(userDataFolder: _webDataDir, options: options);
                await _webView.EnsureCoreWebView2Async(env);

                var s = _webView.CoreWebView2.Settings;
                s.AreDefaultContextMenusEnabled = false;
                s.AreBrowserAcceleratorKeysEnabled = true;
                s.IsStatusBarEnabled = false;

                _webView.CoreWebView2.ProcessFailed += (sender, args) =>
                {
                    Log($"WebView2 ProcessFailed: kind={args.ProcessFailedKind} reason={args.Reason} fallback={_fallbackMode}");
                    if (!_fallbackMode && !_recoveryRestarting && args.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                    {
                        _recoveryRestarting = true;
                        BeginInvoke(new Action(() =>
                        {
                            try
                            {
                                string flagPath = Path.Combine(_baseDataDir, "use-sandbox-fallback.flag");
                                File.WriteAllText(flagPath, DateTime.Now.ToString("s"));
                                Log("Writing sandbox-fallback.flag and restarting app once into stable local fallback mode.");
                                var psi = new System.Diagnostics.ProcessStartInfo(Environment.ProcessPath, "--sandbox-fallback")
                                {
                                    UseShellExecute = false,
                                    WorkingDirectory = AppContext.BaseDirectory
                                };
                                System.Diagnostics.Process.Start(psi);
                            }
                            catch (Exception ex2) { Log("Restart into fallback failed: " + ex2.Message); }
                            finally
                            {
                                // Exit current process promptly so mutex & userDataFolder are released cleanly
                                try { Application.Exit(); } catch { }
                                Task.Run(async () => { await Task.Delay(500); Environment.Exit(0); });
                            }
                        }));
                    }
                };
                _webView.CoreWebView2.NavigationCompleted += (sender, args) =>
                {
                    Log($"NavigationCompleted success={args.IsSuccess} httpStatus={args.HttpStatusCode}");
                };

                _webView.CoreWebView2.AddHostObjectToScript("app", new AppHost(this));
                Log("Navigating to " + _initialUrl);
                _webView.CoreWebView2.Navigate(_initialUrl);
            }
            finally
            {
                _rebuilding = false;
            }
        }
    }
}
