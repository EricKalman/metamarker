using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace MetamarkerDesktop
{
    /// <summary>
    /// Exposed to JS as chrome.webview.hostObjects.app.
    /// Contract used by the shared frontend:
    ///  - SaveFile(name, b64) / SaveFile(name, mime, b64)
    ///  - SaveFileBase64(name, mime, b64)
    ///  - OpenFile(accept) -> JSON string {"name":..., "data": base64} or "" on cancel
    /// </summary>
    [ComVisible(true)]
    [ClassInterface(ClassInterfaceType.AutoDual)]
    public class AppHost
    {
        private readonly IWin32Window _owner;
        private string _lastSaveDir;

        public AppHost(IWin32Window owner)
        {
            _owner = owner;
            _lastSaveDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Metamarker导出");
        }

        private string ShowSavePath(string suggestedName)
        {
            string result = null;
            Action action = () =>
            {
                try
                {
                    using (var dlg = new SaveFileDialog())
                    {
                        dlg.Title = "保存到本机";
                        string ext = Path.GetExtension(suggestedName ?? "");
                        string cleanName = string.IsNullOrWhiteSpace(suggestedName) ? "metamarker" : Path.GetFileName(suggestedName);
                        dlg.FileName = cleanName;
                        string dir = _lastSaveDir;
                        try { if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir); } catch { dir = null; }
                        dlg.InitialDirectory = (!string.IsNullOrEmpty(dir) && Directory.Exists(dir)) ? dir : Environment.GetFolderPath(Environment.SpecialFolder.Desktop);
                        dlg.Filter = string.IsNullOrEmpty(ext) ? "所有文件 (*.*)|*.*" : ($"{ext} 文件 (*{ext})|*{ext}|所有文件 (*.*)|*.*");
                        dlg.RestoreDirectory = false;
                        if (dlg.ShowDialog(_owner) == DialogResult.OK)
                        {
                            result = dlg.FileName;
                            string parent = Path.GetDirectoryName(result);
                            if (!string.IsNullOrEmpty(parent)) _lastSaveDir = parent;
                        }
                    }
                }
                catch (Exception ex)
                {
                    MessageBox.Show(_owner, "无法打开保存对话框：" + ex.Message, "Metamarker", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            };
            if (_owner is Form f && f.InvokeRequired) f.Invoke(action);
            else action();
            return result;
        }

        private static string DecodeB64Clean(string b64)
        {
            if (string.IsNullOrEmpty(b64)) return "";
            string s = b64.Trim();
            int idx = s.IndexOf(";base64,", StringComparison.OrdinalIgnoreCase);
            if (idx >= 0) s = s.Substring(idx + 8);
            s = s.Replace("\r", "").Replace("\n", "").Replace(" ", "");
            return s;
        }

        /// <summary>Lightweight bridge health-check method used by diagnostics and smoke tests.</summary>
        public string PingBridge(string message)
        {
            return "pong:" + (message ?? "");
        }

        public void SaveFileBase64(string name, string mime, string b64)
        {
            SaveFileInternal(name, b64);
        }

        public void SaveFile(string name, string arg2, string arg3 = "")
        {
            // Supports both SaveFile(name, b64) and SaveFile(name, mime, b64)
            string b64 = string.IsNullOrEmpty(arg3) ? arg2 : arg3;
            SaveFileInternal(name, b64);
        }

        private void SaveFileInternal(string name, string b64)
        {
            try
            {
                byte[] bytes = Convert.FromBase64String(DecodeB64Clean(b64));
                string path = ShowSavePath(name);
                if (string.IsNullOrEmpty(path)) return; // User cancelled — silent, no error
                File.WriteAllBytes(path, bytes);
            }
            catch (Exception ex)
            {
                string msg = ex.Message;
                if (_owner is Form f && f.InvokeRequired)
                    f.BeginInvoke((Action)(() => MessageBox.Show(f, "保存文件失败：" + msg, "Metamarker", MessageBoxButtons.OK, MessageBoxIcon.Warning)));
                else
                    MessageBox.Show(_owner, "保存文件失败：" + msg, "Metamarker", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        public string OpenFile(string accept)
        {
            string result = "";
            Action action = () =>
            {
                try
                {
                    using (var dlg = new OpenFileDialog())
                    {
                        dlg.Title = "选择要导入的文件";
                        string ext = string.IsNullOrWhiteSpace(accept) ? ".json" : accept.Replace("*", "").Trim();
                        if (string.IsNullOrEmpty(ext) || ext.Length > 8) ext = ".json";
                        if (!ext.StartsWith(".")) ext = "." + ext;
                        dlg.Filter = $"可导入文件 (*{ext})|*{ext}|所有文件 (*.*)|*.*";
                        if (dlg.ShowDialog(_owner) == DialogResult.OK)
                        {
                            byte[] bytes = File.ReadAllBytes(dlg.FileName);
                            string b64 = Convert.ToBase64String(bytes);
                            var json = new StringBuilder();
                            json.Append("{\"name\":");
                            json.Append(System.Text.Json.JsonSerializer.Serialize(Path.GetFileName(dlg.FileName)));
                            json.Append(",\"data\":\"");
                            json.Append(b64);
                            json.Append("\"}");
                            result = json.ToString();
                        }
                    }
                }
                catch (Exception ex)
                {
                    MessageBox.Show(_owner, "无法打开文件：" + ex.Message, "Metamarker", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            };
            if (_owner is Form f && f.InvokeRequired) f.Invoke(action);
            else action();
            return result;
        }
    }

}
