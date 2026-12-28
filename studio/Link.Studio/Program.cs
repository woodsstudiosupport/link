using Link.Diagnostics;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;

namespace Link.Studio;

internal static class Program
{
    [STAThread]
    public static int Main(string[] args)
    {
        StartupTrace.Begin("Link.Studio");
        try
        {
            WinRT.ComWrappersSupport.InitializeComWrappers();
            StartupTrace.Stage("WinRT COM wrappers initialized");
            Application.Start(initialization =>
            {
                SynchronizationContext.SetSynchronizationContext(new DispatcherQueueSynchronizationContext(DispatcherQueue.GetForCurrentThread()));
                StartupTrace.Stage("XAML application starting");
                _ = new App();
            });
            return 0;
        }
        catch (Exception exception)
        {
            StartupTrace.Failure(exception);
            return 1;
        }
    }
}
