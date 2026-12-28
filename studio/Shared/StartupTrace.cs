using System.Runtime.InteropServices;

namespace Link.Diagnostics;

internal static class StartupTrace
{
    private static string? file;
    private static bool failed;
    private static readonly object gate = new();

    public static void Begin(string app)
    {
        try
        {
            var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "WoodsStudio", "Link", "Logs");
            Directory.CreateDirectory(dir);
            file = Path.Combine(dir, app + "-startup.log");
            File.WriteAllText(file, $"{DateTimeOffset.Now:O} {app} {System.Reflection.Assembly.GetEntryAssembly()?.GetName().Version}\r\n");
        }
        catch { /* Diagnostics must not become a startup dependency. */ }
        Stage("Managed entry point");
    }

    public static void Stage(string stage)
    {
        lock (gate)
        {
            try { if (file != null) File.AppendAllText(file, $"{DateTimeOffset.Now:O} {stage}\r\n"); }
            catch { }
        }
    }

    public static void Failure(Exception exception)
    {
        lock (gate)
        {
            if (failed) return;
            failed = true;
            Stage($"Startup failure: {exception.GetType().FullName} (0x{exception.HResult:X8})\r\n{exception}");
        }
        try
        {
            MessageBoxW(IntPtr.Zero,
                $"Link could not start.\n\n{exception.GetType().Name} (0x{exception.HResult:X8}): {exception.Message}\n\nStartup log: {file ?? "unavailable"}\n\nKeep all files from the ZIP together and make sure the Microsoft Visual C++ x64 Redistributable is installed.",
                "Woods Studio Link — Startup error", 0x10u);
        }
        catch { }
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int MessageBoxW(IntPtr owner, string text, string caption, uint type);
}
