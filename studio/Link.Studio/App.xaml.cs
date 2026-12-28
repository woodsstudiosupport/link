using Link.Diagnostics;
using Microsoft.UI.Xaml;

namespace Link.Studio;

public partial class App : Application
{
    private Window? window;

    public App()
    {
        UnhandledException += (_, args) => StartupTrace.Failure(args.Exception);
        StartupTrace.Stage("Loading application XAML");
        InitializeComponent();
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        StartupTrace.Stage("Creating main window");
        window = new MainWindow();
        StartupTrace.Stage("Activating main window");
        window.Activate();
        StartupTrace.Stage("Main window activated");
    }
}
