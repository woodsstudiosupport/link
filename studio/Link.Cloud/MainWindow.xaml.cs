using System.Diagnostics;
using System.IO.Ports;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Windows.Storage.Pickers;
using WinRT.Interop;
using Windows.Graphics;

namespace Link.Cloud;

public sealed partial class MainWindow : Window
{
    private const string Origin="https://linkscloud.pages.dev";
    private readonly HttpClient http=new(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false}){BaseAddress=new Uri(Origin),Timeout=TimeSpan.FromSeconds(20)};
    private readonly DispatcherTimer heartbeat=new(){Interval=TimeSpan.FromSeconds(30)};
    private string? token;
    private DateTimeOffset expiry;
    private bool busy,closed;
    private Project? selected;
    private sealed record Project(string Id,string Name,string Kind,int Revision,long UpdatedAt,string? Code)
    {
        public string Label=>Name+" · "+(Kind=="native"?"INO":"JS")+" · r"+Revision;
    }

    public MainWindow()
    {
        InitializeComponent();Title="Link Cloud — 0.2 Alpha 2";try { AppWindow.Resize(new SizeInt32(1050,740)); } catch { /* Default window size remains usable. */ }
        heartbeat.Tick+=async (_,_)=>{if(!busy&&token!=null)await Guard(Heartbeat);};
        Closed+=(_,_)=>{closed=true;heartbeat.Stop();token=null;http.Dispose();};
    }
    private async Task<JsonElement> Call(string path,HttpMethod method,object? body=null,bool useToken=true)
    {
        using var request=new HttpRequestMessage(method,path);
        if(useToken){if(token==null||expiry<=DateTimeOffset.UtcNow){Reset();throw new InvalidOperationException("Pair your PC again.");}request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",token);}
        if(body!=null)request.Content=JsonContent.Create(body);
        using var response=await http.SendAsync(request);
        if(response.StatusCode==HttpStatusCode.Unauthorized&&useToken){Reset();throw new InvalidOperationException("Pairing expired or was disconnected.");}
        var raw=await response.Content.ReadAsStringAsync();
        using var json=JsonDocument.Parse(raw);
        if(!response.IsSuccessStatusCode)throw new InvalidOperationException(json.RootElement.TryGetProperty("error",out var error)?error.GetString():("Cloud error "+(int)response.StatusCode));
        return json.RootElement.Clone();
    }
    private async Task Guard(Func<Task> work)
    {
        if(busy||closed)return;
        busy=true;Update();Status.Text="Working…";
        try{await work();if(!closed&&Status.Text=="Working…")Status.Text="Ready";}
        catch(Exception e){if(!closed)Status.Text=e is HttpRequestException or TaskCanceledException?"Could not reach Link Cloud. Check your internet connection.":e.Message;}
        finally{busy=false;if(!closed)Update();}
    }
    private void Update()
    {
        PairButton.IsEnabled=!busy&&token==null;PairCode.IsEnabled=DeviceName.IsEnabled=!busy&&token==null;
        Disconnect.IsEnabled=Refresh.IsEnabled=Import.IsEnabled=!busy&&token!=null;
        Download.IsEnabled=Replace.IsEnabled=!busy&&token!=null&&selected?.Code!=null;
        Projects.IsEnabled=!busy&&token!=null;
    }
    private void Reset()
    {
        heartbeat.Stop();token=null;expiry=default;selected=null;Projects.ItemsSource=null;Preview.Text="";
        Account.Text="Connect your Forma workspace";Instructions.Text="Sign in to Link Cloud in your browser, generate a one-time pairing code, and paste it here.";
        ProjectTitle.Text="Select a project";ProjectDetail.Text="";Ports.Text="Serial ports: not connected";Update();
    }
    private static Project Parse(JsonElement item)=>new(item.GetProperty("id").GetString()!,item.GetProperty("name").GetString()!,item.GetProperty("kind").GetString()!,item.GetProperty("revision").GetInt32(),item.GetProperty("updated_at").GetInt64(),item.TryGetProperty("code",out var code)?code.GetString():null);
    private static void OpenUrl()=>Process.Start(new ProcessStartInfo(Origin){UseShellExecute=true});
    private void Web_Click(object s,RoutedEventArgs e){try{OpenUrl();}catch(Exception ex){Status.Text=ex.Message;}}
    private async void Pair_Click(object s,RoutedEventArgs e)=>await Guard(async()=>{
        var code=PairCode.Password.Trim();var label=DeviceName.Text.Trim();
        if(code.Length<32||label.Length==0)throw new InvalidOperationException("Paste the entire pairing code and enter a PC label.");
        PairCode.Password="";
        var result=await Call("/api/device/claim",HttpMethod.Post,new{code,name=label},false);
        token=result.GetProperty("token").GetString();expiry=DateTimeOffset.FromUnixTimeMilliseconds(result.GetProperty("expiresAt").GetInt64());
        Account.Text=result.GetProperty("displayName").GetString()+" · Forma";
        Instructions.Text="Paired until "+expiry.ToLocalTime().ToString("t")+". Projects are synced only when you choose an action. Local code is never executed automatically.";
        heartbeat.Start();await Heartbeat();await RefreshProjects();
    });
    private async Task Heartbeat()
    {
        if(token==null)return;
        if(expiry<=DateTimeOffset.UtcNow){Reset();throw new InvalidOperationException("Session expired. Pair again.");}
        int count=Math.Min(64,SerialPort.GetPortNames().Length);
        await Call("/api/device/heartbeat",HttpMethod.Post,new{portCount=count});
        Ports.Text=count+" local serial port(s) detected · count shared only";Status.Text="Connected · "+DateTime.Now.ToString("t");
    }
    private async Task RefreshProjects()
    {
        var data=await Call("/api/projects",HttpMethod.Get);
        var keep=selected?.Id;selected=null;Preview.Text="";ProjectTitle.Text="Select a project";ProjectDetail.Text="";
        var list=data.GetProperty("projects").EnumerateArray().Select(Parse).ToArray();Projects.ItemsSource=list;
        if(keep!=null){var match=list.FirstOrDefault(x=>x.Id==keep);if(match!=null){Projects.SelectedItem=match;await LoadProject(match.Id);}}
        Status.Text=list.Length+" cloud project(s).";
    }
    private async Task LoadProject(string id)
    {
        selected=Parse(await Call("/api/projects/"+Uri.EscapeDataString(id),HttpMethod.Get));
        Preview.Text=selected.Code??"";ProjectTitle.Text=selected.Name;ProjectDetail.Text=(selected.Kind=="native"?"Arduino sketch":"Hosted JavaScript")+" · revision "+selected.Revision;
    }
    private async void Refresh_Click(object s,RoutedEventArgs e)=>await Guard(async()=>{await Heartbeat();await RefreshProjects();});
    private async void Selection_Changed(object s,SelectionChangedEventArgs e){if(!busy&&Projects.SelectedItem is Project item)await Guard(()=>LoadProject(item.Id));}
    private async Task<bool> Confirm(string title,string text,string action)
    {
        var dialog=new ContentDialog{XamlRoot=Root.XamlRoot,Title=title,Content=text,PrimaryButtonText=action,CloseButtonText="Cancel",DefaultButton=ContentDialogButton.Close};
        return await dialog.ShowAsync()==ContentDialogResult.Primary;
    }
    private async Task<(string name,string kind,string code)?> PickLocal()
    {
        var picker=new FileOpenPicker();InitializeWithWindow.Initialize(picker,WindowNative.GetWindowHandle(this));picker.FileTypeFilter.Add(".ino");picker.FileTypeFilter.Add(".mjs");
        var file=await picker.PickSingleFileAsync();if(file==null)return null;
        var info=new FileInfo(file.Path);if(info.Length>32768)throw new InvalidOperationException("Project limit is 32 KiB.");
        var code=await File.ReadAllTextAsync(file.Path);if(Encoding.UTF8.GetByteCount(code)>32768)throw new InvalidOperationException("Project limit is 32 KiB.");
        return (Path.GetFileNameWithoutExtension(file.Name),file.FileType==".ino"?"native":"hosted",code);
    }
    private async void Import_Click(object s,RoutedEventArgs e)=>await Guard(async()=>{
        var local=await PickLocal();if(local==null)return;var (name,kind,code)=local.Value;
        if(!await Confirm("Upload project","Upload the selected file to your private Link Cloud projects? Do not upload passwords, tokens or secrets.","Upload"))return;
        var result=await Call("/api/projects",HttpMethod.Post,new{name,kind,code});await RefreshProjects();
        Status.Text="Project uploaded. Select it to preview.";
    });
    private async void Replace_Click(object s,RoutedEventArgs e)=>await Guard(async()=>{
        var project=selected;if(project==null)return;var local=await PickLocal();if(local==null)return;
        if(!await Confirm("Update cloud project","Replace the selected cloud project's code with this local file? A revision mismatch prevents overwriting newer work.","Update"))return;
        await Call("/api/projects/"+project.Id,HttpMethod.Put,new{name=project.Name,kind=local.Value.kind,code=local.Value.code,revision=project.Revision});
        await RefreshProjects();Status.Text="Cloud project updated.";
    });
    private async void Download_Click(object s,RoutedEventArgs e)=>await Guard(async()=>{
        var project=selected;if(project?.Code==null)return;
        var picker=new FolderPicker();picker.FileTypeFilter.Add("*");InitializeWithWindow.Initialize(picker,WindowNative.GetWindowHandle(this));
        var destination=await picker.PickSingleFolderAsync();if(destination==null)return;
        var name=new string(project.Name.Select(c=>char.IsAsciiLetterOrDigit(c)||c=='_'?c:'_').Take(40).ToArray()).Trim('_');
        if(name.Length==0)name="LinkProject";name="Link_"+name+"_"+Guid.NewGuid().ToString("N")[..8];
        var folder=Path.Combine(destination.Path,name);Directory.CreateDirectory(folder);
        var file=Path.Combine(folder,name+(project.Kind=="native"?".ino":".mjs"));
        await using(var stream=new FileStream(file,FileMode.CreateNew,FileAccess.Write,FileShare.None))await using(var writer=new StreamWriter(stream,new UTF8Encoding(false)))await writer.WriteAsync(project.Code);
        Status.Text="Saved: "+file+" — open it in Link Studio.";
        Process.Start(new ProcessStartInfo(folder){UseShellExecute=true});
    });
    private async void Disconnect_Click(object s,RoutedEventArgs e)=>await Guard(async()=>{
        try{await Call("/api/device/disconnect",HttpMethod.Post,new{});}finally{Reset();}Status.Text="Disconnected.";
    });
}
