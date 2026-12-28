using System;
using System.Linq;
using System.Threading;
using System.Windows.Forms;

namespace MetamarkerDesktop
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            bool fallbackMode = args.Contains("--sandbox-fallback");
            string baseDir = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Metamarker");
            string flagFile = System.IO.Path.Combine(baseDir, "use-sandbox-fallback.flag");
            if (System.IO.File.Exists(flagFile)) fallbackMode = true;

            // Managed single-instance mutex with brief retry so auto-restart handover never drops a launch
            Mutex mutex = null;
            bool createdNew = false;
            for (int i = 0; i < 30; i++)
            {
                bool isNew = false;
                var m = new Mutex(initiallyOwned: true, name: "Local\\MetamarkerDesktopAppMutex_v2", createdNew: out isNew);
                if (isNew) { mutex = m; createdNew = true; break; }
                m.Dispose();
                Thread.Sleep(200);
            }
            if (!createdNew || mutex == null) return;
            GC.KeepAlive(mutex);

            ApplicationConfiguration.Initialize();
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += (s, e) =>
            {
                MessageBox.Show("发生了一个未预期的界面错误：\n\n" + e.Exception.Message,
                    "体鉴 Metamarker", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            };
            Application.Run(new MainForm(fallbackMode));
        }
    }
}
