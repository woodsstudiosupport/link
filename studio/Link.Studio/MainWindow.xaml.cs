using System.Diagnostics;
using System.IO.Ports;
using System.Text.Json;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Windowing;
using Windows.Storage.Pickers;
using WinRT.Interop;
using Windows.Graphics;

namespace Link.Studio;

public sealed partial class MainWindow : Window
{
    private const string Board = "arduino:avr:uno";
    private readonly string root = AppContext.BaseDirectory;
    private readonly string work = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Link Projects");
    private readonly DispatcherTimer monitorTimer = new() { Interval = TimeSpan.FromMilliseconds(150) };
    private string? current;
    private bool dirty, busy, initializing;
    private Process? running;
    private bool cancelRequested;
    private SerialPort? serial;

    public MainWindow()
    {
        InitializeComponent();
        Title = "Link Studio — 0.2 Alpha 2";
        try { AppWindow.Resize(new SizeInt32(1280, 800)); } catch { /* Default window size remains usable. */ }
        monitorTimer.Tick += (_,_) => ReadSerial();
        Ports.SelectionChanged += (_,_) => DeviceInfo.Text = SelectedPort is string p ? p + " · selected (UNO R3 target)" : "No port selected";
        Mode.SelectionChanged += (_,_) => UpdateStatus();
        Closed += (_,_) => { StopSerial(); TryStop(); };
        // Create the project folder only when a project is requested, not while starting.
        Editor.Text = "// Create a project or open a sketch to begin.";
        dirty = false;
        RefreshPorts();
        Log("Link Studio 0.2 Alpha 2. Use Setup-Toolchain.ps1 to configure the tools.");
    }

    private string? SelectedPort => Ports.SelectedItem as string;
    private string SelectedMode => (Mode.SelectedItem as ComboBoxItem)?.Content.ToString() ?? "Native";
    private bool IsVirtual => SelectedMode == "Virtual";
    private void UpdateStatus() => Status.Text = busy ? "Working…" : SelectedMode + " · " + (SelectedPort ?? "no serial port") + (dirty ? " · unsaved" : "");
    private void Log(string text)
    {
        Output.Text += text + Environment.NewLine;
        if (Output.Text.Length > 50000) Output.Text = Output.Text[^40000..];
        if (Output.IsLoaded) Output.Select(Output.Text.Length, 0);
    }
    private void Editor_Changed(object sender, TextChangedEventArgs e)
    {
        if (!initializing && current != null) { dirty = true; EditorLabel.Text = Path.GetFileName(current) + "  •"; UpdateStatus(); }
    }
    private void RefreshPorts()
    {
        var old = SelectedPort;
        try {
            Ports.ItemsSource = SerialPort.GetPortNames().OrderBy(x => x).ToArray();
            if (old != null && Ports.Items.Contains(old)) Ports.SelectedItem = old;
            else if (Ports.Items.Count == 1) Ports.SelectedIndex = 0;
            else Ports.SelectedIndex = -1;
            UpdateStatus();
        } catch(Exception e) { Log(e.Message); }
    }
    private async void Refresh_Click(object s, RoutedEventArgs e)
    {
        if (busy) return;
        RefreshPorts();
        await Guard(async () => {
            // List actual board matches when Arduino CLI recognizes the USB VID/PID.
            var result = await Execute(Cli(), new[]{"board","list","--json"}, logOutput:false);
            if (result.Code != 0) { Log(result.Output); return; }
            using var json = JsonDocument.Parse(result.Stdout);
            if (json.RootElement.TryGetProperty("detected_ports", out var found)) {
                foreach (var p in found.EnumerateArray()) {
                    if (!p.TryGetProperty("port", out var port) || !port.TryGetProperty("address",out var addr)) continue;
                    if (p.TryGetProperty("matching_boards",out var boards)) {
                        var names = boards.EnumerateArray().Select(b => b.TryGetProperty("name",out var n)?n.GetString():"Unknown");
                        var label = string.Join(", ", names);
                        if (!string.IsNullOrWhiteSpace(label)) { Log(addr.GetString()+": "+label); if(addr.GetString()==SelectedPort) DeviceInfo.Text=addr.GetString()+" · "+label; }
                    }
                }
            }
        });
    }
    private async Task<bool> Confirm(string title, string message, string primary="Continue")
    {
        var dialog = new ContentDialog { XamlRoot=Root.XamlRoot,Title=title,Content=message,PrimaryButtonText=primary,CloseButtonText="Cancel",DefaultButton=ContentDialogButton.Close };
        return await dialog.ShowAsync() == ContentDialogResult.Primary;
    }
    private async Task<bool> MaySwitch() => !dirty || await Confirm("Unsaved changes","Discard changes to the current file?","Discard");
    private void Load(string path)
    {
        var contents=File.ReadAllText(path);
        initializing=true; current=path; Editor.Text=contents; initializing=false; dirty=false;
        ProjectName.Text=Path.GetFileName(Path.GetDirectoryName(path)) ?? Path.GetFileName(path);
        ProjectPath.Text=path; EditorLabel.Text=Path.GetFileName(path);
        Mode.SelectedIndex=path.EndsWith(".mjs",StringComparison.OrdinalIgnoreCase)?2:0;
        UpdateStatus(); Log("Opened "+path);
    }
    private void Save()
    {
        if (current == null) throw new InvalidOperationException("Create or open a file first.");
        var temp=current+".link-"+Guid.NewGuid().ToString("N")+".tmp";
        try{File.WriteAllText(temp,Editor.Text);File.Move(temp,current,true);}finally{if(File.Exists(temp))File.Delete(temp);} dirty=false; EditorLabel.Text=Path.GetFileName(current); UpdateStatus();
    }
    private async Task Template(string name, string relative, string extension)
    {
        if (busy || !await MaySwitch()) return;
        try {
            var projectName=name+"-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+"-"+Guid.NewGuid().ToString("N")[..4];
            var folder=Path.Combine(work,projectName); // Arduino sketch names cannot contain hyphens? normalize for compatibility.
            projectName=projectName.Replace('-','_'); folder=Path.Combine(work,projectName);
            Directory.CreateDirectory(folder);
            var path=Path.Combine(folder,projectName+extension);
            File.Copy(Path.Combine(root,relative),path);
            Load(path);
        } catch(Exception ex) { Log(ex.Message); }
    }
    private async void New_Click(object s,RoutedEventArgs e)
    {
        if(SelectedMode=="Native") await Template("Native","examples/native/Blink/Blink.ino",".ino");
        else await Template("Hosted","examples/hosted/hello.mjs",".mjs");
    }
    private async void Reference_Click(object s,RoutedEventArgs e) => await Template("LinkReference","firmware/LinkReference/LinkReference.ino",".ino");
    private async void Blink_Click(object s,RoutedEventArgs e) => await Template("Blink","examples/native/Blink/Blink.ino",".ino");
    private async void Hosted_Click(object s,RoutedEventArgs e) => await Template("Hosted","examples/hosted/hello.mjs",".mjs");
    private async void Open_Click(object s,RoutedEventArgs e)
    {
        if(busy || !await MaySwitch()) return;
        try {
            var picker=new FileOpenPicker(); InitializeWithWindow.Initialize(picker,WindowNative.GetWindowHandle(this));
            picker.FileTypeFilter.Add(".ino"); picker.FileTypeFilter.Add(".mjs");
            var file=await picker.PickSingleFileAsync(); if(file!=null) Load(file.Path);
        }catch(Exception ex){Log(ex.Message);}
    }
    private void Save_Click(object s,RoutedEventArgs e) { if(busy)return; try{Save();Log("Saved "+current);}catch(Exception ex){Log(ex.Message);} }
    private void Clear_Click(object s,RoutedEventArgs e) => Output.Text="";
    private string Cli() => Environment.GetEnvironmentVariable("LINK_ARDUINO_CLI") ?? "arduino-cli.exe";
    private string Node() => Environment.GetEnvironmentVariable("LINK_NODE") ?? "node.exe";
    private string Port() => SelectedPort ?? throw new InvalidOperationException("Select a COM port first.");
    private string Sketch()
    {
        if(current==null || !current.EndsWith(".ino",StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Open an Arduino .ino sketch.");
        var folder=Path.GetDirectoryName(current)!;
        if(!File.Exists(Path.Combine(folder,Path.GetFileName(folder)+".ino"))) throw new InvalidOperationException("Arduino sketch folder must contain a .ino file matching the folder name.");
        Save(); return folder;
    }
    private async Task Guard(Func<Task> action)
    {
        if(busy) return;
        busy=true; cancelRequested=false; Editor.IsReadOnly=true; StopButton.IsEnabled=true; UpdateStatus();
        try { await action(); } catch(Exception ex) { Log("Error: "+ex.Message); }
        finally { running=null; busy=false; Editor.IsReadOnly=false; StopButton.IsEnabled=false; UpdateStatus(); }
    }
    private record Result(int Code,string Stdout,string Stderr) { public string Output=>Stdout+Environment.NewLine+Stderr; }
    private async Task<Result> Execute(string executable,IEnumerable<string> args,bool logOutput=true)
    {
        using var proc=new Process { StartInfo=new ProcessStartInfo(executable) { UseShellExecute=false,RedirectStandardOutput=true,RedirectStandardError=true,CreateNoWindow=true,WorkingDirectory=root } };
        foreach(var arg in args) proc.StartInfo.ArgumentList.Add(arg);
        Log("> "+Path.GetFileName(executable)+" "+string.Join(" ",proc.StartInfo.ArgumentList.Select(a=>a.Contains(' ')? "\""+a+"\"":a)));
        if(cancelRequested) throw new OperationCanceledException("Operation cancelled.");
        if(!proc.Start()) throw new InvalidOperationException("Could not start tool.");
        running=proc;
        var stdout=ReadOutput(proc.StandardOutput,logOutput); var stderr=ReadOutput(proc.StandardError,logOutput);
        await proc.WaitForExitAsync();
        var result=new Result(proc.ExitCode,await stdout,await stderr);
        if(logOutput) Log("Exit code: "+result.Code);
        running=null; return result;
    }
    private async Task<string> ReadOutput(StreamReader reader,bool logOutput)
    {
        var buffer=new System.Text.StringBuilder();
        while(await reader.ReadLineAsync() is string line)
        {
            if(buffer.Length<200000) buffer.AppendLine(line);
            if(logOutput) Log(line);
        }
        return buffer.ToString();
    }
    private async Task Compile(bool upload)
    {
        var sketch=Sketch(); string? port=upload?Port():null;
        if(upload && !await Confirm("Upload firmware","This replaces the sketch on "+port+". Close other applications using the board first.","Upload"))return;
        StopSerial();
        var build=Path.Combine(Path.GetTempPath(),"link-build-"+Guid.NewGuid().ToString("N")); Directory.CreateDirectory(build);
        try {
            var result=await Execute(Cli(),new[]{"compile","--fqbn",Board,"--libraries",Path.Combine(root,"firmware","libraries"),"--output-dir",build,sketch});
            if(cancelRequested) throw new OperationCanceledException("Operation cancelled.");
            if(result.Code!=0) throw new InvalidOperationException("Compilation failed. See output.");
            if(upload) {
                var flash=await Execute(Cli(),new[]{"upload","--port",port!,"--fqbn",Board,"--input-dir",build,sketch});
                if(flash.Code!=0)throw new InvalidOperationException("Upload failed. See output.");
                Log("Firmware uploaded.");
            } else Log("Build complete.");
        } finally {try{Directory.Delete(build,true);}catch{}}
    }
    private async void Build_Click(object s,RoutedEventArgs e) => await Guard(()=>Compile(false));
    private async void Upload_Click(object s,RoutedEventArgs e) => await Guard(()=>Compile(true));
    private async void Install_Click(object s,RoutedEventArgs e) => await Guard(async ()=>{
        if(!await Confirm("Install Arduino AVR core","Download the standard Arduino board package and toolchain?","Install"))return;
        if((await Execute(Cli(),new[]{"core","update-index"})).Code==0)await Execute(Cli(),new[]{"core","install","arduino:avr"});
    });
    private async Task Runtime(string command)
    {
        StopSerial();
        var args=new List<string>{Path.Combine(root,"runtime","src","cli.mjs"),command};
        if(command=="run"){
            if(current==null||!current.EndsWith(".mjs",StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException("Open a hosted .mjs file.");
            if(SelectedMode=="Native")throw new InvalidOperationException("Choose Hosted or Virtual mode.");
            if(!await Confirm("Run hosted code","Hosted JavaScript executes with your Windows account's permissions. Only run code you trust.","Run"))return;
            Save();args.Add(current);
        }
        if (IsVirtual)args.Add("--virtual"); else {args.Add("--port");args.Add(Port());}
        var result=await Execute(Node(),args);
        if(result.Code!=0)throw new InvalidOperationException("Runtime failed. Check output and firmware.");
    }
    private async void Run_Click(object s,RoutedEventArgs e)=>await Guard(()=>Runtime("run"));
    private async void Identify_Click(object s,RoutedEventArgs e)=>await Guard(()=>Runtime("info"));
    private async void Led_Click(object s,RoutedEventArgs e)=>await Guard(()=>Runtime("blink"));
    private void Monitor_Click(object s,RoutedEventArgs e)
    {
        if(busy)return;
        if(serial!=null){StopSerial();return;}
        try {
            int baud=int.Parse((Baud.SelectedItem as ComboBoxItem)!.Content.ToString()!);
            serial=new SerialPort(Port(),baud){DtrEnable=true,ReadTimeout=500,WriteTimeout=500,NewLine="\n"};
            serial.Open();monitorTimer.Start();MonitorButton.Content="Close serial monitor";Log("Serial monitor opened.");
        } catch(Exception ex){ Log(ex.Message); StopSerial(); }
    }
    private void ReadSerial()
    {
        try{if(serial is {IsOpen:true}){var data=serial.ReadExisting();if(data.Length>0) Log(data.TrimEnd('\r','\n'));}else StopSerial();}
        catch(Exception ex){Log(ex.Message);StopSerial();}
    }
    private void StopSerial()
    {
        monitorTimer.Stop();
        try{serial?.Dispose();}catch{}serial=null;MonitorButton.Content="Open serial monitor";
    }
    private void Send_Click(object s,RoutedEventArgs e)
    {
        try{if(serial is not {IsOpen:true})throw new InvalidOperationException("Open serial monitor first.");serial.WriteLine(SerialInput.Text);Log("> "+SerialInput.Text);SerialInput.Text="";}
        catch(Exception ex){Log(ex.Message);}
    }
    private void TryStop(){cancelRequested=true;try{if(running is {HasExited:false})running.Kill(entireProcessTree:true);}catch{}}
    private void Stop_Click(object s,RoutedEventArgs e)=>TryStop();
    private void OpenExternal(string path){try{Process.Start(new ProcessStartInfo(path){UseShellExecute=true});}catch(Exception ex){Log(ex.Message);}}
    private void Folder_Click(object s,RoutedEventArgs e)=>OpenExternal(current!=null?Path.GetDirectoryName(current)!:work);
    private void Cloud_Click(object s,RoutedEventArgs e)=>OpenExternal("https://linkscloud.pages.dev");
    private void Guides_Click(object s,RoutedEventArgs e)=>OpenExternal(Path.Combine(root,"docs"));
    private void Catalogue_Click(object s,RoutedEventArgs e)=>OpenExternal(Path.Combine(root,"registry","packages.json"));
}
