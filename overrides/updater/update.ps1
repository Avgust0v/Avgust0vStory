# Программа обновления сборки AvgustovStory. Запускается перед игрой из папки экземпляра: updater\start.cmd
# (в XMCL: настройки экземпляра, «Команда предварительного запуска»). Сверяет папку с последним выпуском на GitHub и докачивает
# только изменившееся. Нужен только Windows PowerShell 5.1, он есть в любой Windows. Журнал: updater\updater.log
#   -Repair    сверить все файлы по хэшам, а не только список          -DryRun   показать, что изменится, и ничего не менять
#   -Shortcut  ярлык на рабочем столе «обновить и открыть лаунчер» (если лаунчер не умеет запускать команду перед игрой); то же делает shortcut.cmd
# Код выхода 0 — игру можно запускать (в том числе прошлую версию), 10 — игрок сам отменил запуск.
param([string]$Source = 'https://github.com/Avgust0v/Avgust0vStory/releases', [string]$Root = (Split-Path -Parent $PSScriptRoot), [switch]$Repair, [switch]$DryRun, [switch]$Quiet, [switch]$SelfUpdated, [string]$Answer, [string]$Toast, [switch]$Shortcut, [string]$ThenOpen, [string]$Downloads)
$ErrorActionPreference = 'Stop'; $script:Program = '1.0'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; [Net.ServicePointManager]::DefaultConnectionLimit = 16; [Net.ServicePointManager]::Expect100Continue = $false
$Root = [IO.Path]::GetFullPath($Root).TrimEnd('\'); $Up = "$Root\updater"; $LongRoot = '\\?\' + $Root
$Local = $Source -match '^http://127\.0\.0\.1:\d+(/|$)'   # проверка на своём компьютере; список адресов это не расширяет
$Hosts = @('github.com', 'raw.githubusercontent.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com', 'www.curseforge.com', 'edge.forgecdn.net', 'mediafilez.forgecdn.net')
$Tops = @('mods', 'config', 'kubejs', 'data', 'avgustov', 'resourcepacks', 'shaderpacks', 'defaultconfigs', 'CREDITS.txt', 'Perenos-karty.bat')
$Private = '^(options\.txt|servers\.dat|instance\.json|saves/|screenshots/|local/|logs/|updater/|config/jei/(world/|bookmarks))'
$utf8 = New-Object Text.UTF8Encoding $false; $ci = [StringComparer]::OrdinalIgnoreCase

function P([string]$rel) { $LongRoot + '\' + $rel.Replace('/', '\') }
function Log([string]$s) { try { [IO.File]::AppendAllText("$Up\updater.log", ('{0:dd.MM.yyyy HH:mm:ss}  {1}' -f (Get-Date), $s) + "`r`n", $utf8) } catch { } }
function Say([string]$s) { Log $s; try { [Console]::Out.WriteLine('AvgustovStory: ' + $s) } catch { } }   # эту строку лаунчер пишет в свой журнал
function MB([double]$n) { if ($n -lt 1048576) { '{0:0} КБ' -f [Math]::Ceiling($n / 1024) } elseif ($n -lt 10485760) { '{0:0.0} МБ' -f ($n / 1048576) } else { '{0:0} МБ' -f ($n / 1048576) } }
function Plural([int]$n, $one, $few, $many) { $d = $n % 10; $h = $n % 100; "$n " + $(if ($d -eq 1 -and $h -ne 11) { $one } elseif ($d -ge 2 -and $d -le 4 -and ($h -lt 12 -or $h -gt 14)) { $few } else { $many }) }
function New-Folder([string]$file) { $d = [IO.Path]::GetDirectoryName($file); if (-not [IO.Directory]::Exists($d)) { [void][IO.Directory]::CreateDirectory($d) } }
function Drop([string]$f) { if ([IO.File]::Exists($f)) { [IO.File]::SetAttributes($f, 'Normal'); [IO.File]::Delete($f) } }
function DropDir([string]$d) { if ([IO.Directory]::Exists($d)) { try { [IO.Directory]::Delete($d, $true) } catch { } } }
# Файлы экземпляра XMCL — жёсткие ссылки на общий склад лаунчера: писать внутрь существующего файла нельзя, только убрать и положить новый.
function Move-File([string]$from, [string]$to) { New-Folder $to; for ($i = 0; ; $i++) { try { [IO.File]::Move($from, $to); return } catch [IO.FileNotFoundException] { throw } catch { if ($i -ge 15) { throw }; Start-Sleep -Milliseconds 200 } } }
function Hash([string]$f) { $h = New-Object Security.Cryptography.SHA256CryptoServiceProvider; $s = [IO.File]::OpenRead($f); try { [BitConverter]::ToString($h.ComputeHash($s)).Replace('-', '').ToLower() } finally { $s.Close() } }

# ================= окно =================
$ui = $null
$Xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" Title="AvgustovStory" Width="500" SizeToContent="Height" WindowStartupLocation="CenterScreen" WindowStyle="None" ResizeMode="NoResize" AllowsTransparency="True" Background="Transparent" Topmost="True" FontFamily="Segoe UI" UseLayoutRounding="True">
 <Window.Resources><Style TargetType="Button"><Setter Property="Foreground" Value="#F0E6D2"/><Setter Property="FontSize" Value="13"/><Setter Property="Padding" Value="14,7"/><Setter Property="Margin" Value="8,0,0,0"/><Setter Property="Cursor" Value="Hand"/>
  <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button"><Border x:Name="b" Background="#3A332B" BorderBrush="#724731" BorderThickness="1" CornerRadius="3" Padding="{TemplateBinding Padding}"><ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/></Border>
   <ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter TargetName="b" Property="Background" Value="#4C4236"/><Setter TargetName="b" Property="BorderBrush" Value="#E4B763"/></Trigger><Trigger Property="IsEnabled" Value="False"><Setter TargetName="b" Property="Opacity" Value="0.45"/></Trigger></ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter></Style></Window.Resources>
 <Border Background="#23201C" BorderBrush="#9E6947" BorderThickness="1" CornerRadius="6"><StackPanel Margin="22,16,22,18">
  <TextBlock Text="AVGUSTOVSTORY" Foreground="#E4B763" FontSize="11" FontWeight="SemiBold"/>
  <TextBlock x:Name="Head" Foreground="#F0E6D2" FontSize="19" Margin="0,6,0,0" TextWrapping="Wrap"/>
  <TextBlock x:Name="Text" Foreground="#C9BFAE" FontSize="13" Margin="0,6,0,0" TextWrapping="Wrap" LineHeight="19"/>
  <Grid x:Name="Bar" Height="8" Margin="0,14,0,0"><Border Background="#15130F" CornerRadius="4"/><Border x:Name="Fill" Background="#E4B763" CornerRadius="4" HorizontalAlignment="Left" Width="0"/></Grid>
  <TextBlock x:Name="Note" Foreground="#A29A8A" FontSize="12" Margin="0,8,0,0" TextTrimming="CharacterEllipsis"/>
  <ScrollViewer x:Name="Scroll" MaxHeight="230" VerticalScrollBarVisibility="Auto" Margin="0,8,0,0" Visibility="Collapsed"><StackPanel x:Name="List"/></ScrollViewer>
  <StackPanel x:Name="Buttons" Orientation="Horizontal" HorizontalAlignment="Right" Margin="0,16,0,0"/>
 </StackPanel></Border></Window>
'@
function Pump { if ($ui) { $f = New-Object Windows.Threading.DispatcherFrame; [void]$ui.W.Dispatcher.BeginInvoke([Windows.Threading.DispatcherPriority]::Background, [Action] { $f.Continue = $false }.GetNewClosure()); [Windows.Threading.Dispatcher]::PushFrame($f) } }
function Open-Ui { if ($Quiet -or $ui) { return }; try { Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase; $w = [Windows.Markup.XamlReader]::Parse($Xaml); $script:ui = @{ W = $w; choice = $null; locked = $false }; foreach ($n in 'Head', 'Text', 'Bar', 'Fill', 'Note', 'Scroll', 'List', 'Buttons') { $ui[$n] = $w.FindName($n) }
  $w.Add_MouseLeftButtonDown({ try { $this.DragMove() } catch { } }); $w.Add_Closing({ if (-not $script:ui.closing) { $_.Cancel = $true; if (-not $script:ui.locked) { $script:ui.choice = 'close' } } }); $w.Show(); [void]$w.Activate(); Pump } catch { Log "Окно не открылось: $($_.Exception.Message)"; $script:ui = $null } }
function Close-Ui { if ($ui) { $ui.closing = $true; $ui.W.Close(); Pump; $script:ui = $null } }
function Show-Ui([string]$head, [string]$text, $buttons = @(), [bool]$bar = $true) { if (-not $ui) { return }; $ui.choice = $null; $ui.Head.Text = $head; $ui.Text.Text = $text; $ui.Text.Visibility = $(if ($text) { 'Visible' } else { 'Collapsed' }); $ui.Bar.Visibility = $(if ($bar) { 'Visible' } else { 'Collapsed' }); $ui.Note.Visibility = $ui.Bar.Visibility; $ui.Note.Text = ''; $ui.Fill.Width = 0; $ui.Scroll.Visibility = 'Collapsed'; $ui.Buttons.Children.Clear()
  foreach ($b in $buttons) { $x = New-Object Windows.Controls.Button; $x.Content = $b[1]; $x.Tag = $b[0]; $x.Add_Click({ $script:ui.choice = $this.Tag }); [void]$ui.Buttons.Children.Add($x) }; Pump }
function Progress([double]$part, [string]$note) { if ($ui) { $ui.Fill.Width = [Math]::Max(0.0, [Math]::Min(1.0, $part)) * $ui.Bar.ActualWidth; $ui.Note.Text = $note; Pump } }
# Вопрос игроку. Без ответа за $sec секунд берётся $default.
function Ask([string]$head, [string]$text, $buttons, [string]$default, [int]$sec = 0) { if (-not $ui) { return $(if ($Answer) { $Answer } else { $default }) }; Show-Ui $head $text $buttons $false; $t = [Diagnostics.Stopwatch]::StartNew(); while (-not $ui.choice -and (-not $sec -or $t.Elapsed.TotalSeconds -lt $sec)) { Pump; Start-Sleep -Milliseconds 40 }; if (-not $ui.choice -or $ui.choice -eq 'close') { $default } else { $ui.choice } }
# Короткая строка в углу экрана отдельным процессом: игра запускается сразу, не ждёт.
function Send-Toast([string]$s) { Say $s; if (-not $Quiet) { try { Start-Process powershell.exe -WindowStyle Hidden -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -STA -File "{0}" -Toast "{1}"' -f "$PSScriptRoot\update.ps1", $s.Replace('"', "'")) } catch { } } }
if ($Toast) {
  Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
  $w = [Windows.Markup.XamlReader]::Parse('<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" WindowStyle="None" ResizeMode="NoResize" AllowsTransparency="True" Background="Transparent" Topmost="True" ShowInTaskbar="False" ShowActivated="False" Width="360" SizeToContent="Height" FontFamily="Segoe UI"><Border Background="#23201C" BorderBrush="#9E6947" BorderThickness="1" CornerRadius="6"><StackPanel Margin="16,12,16,14"><TextBlock Text="AVGUSTOVSTORY" Foreground="#E4B763" FontSize="11" FontWeight="SemiBold"/><TextBlock x:Name="T" Foreground="#F0E6D2" FontSize="13" Margin="0,5,0,0" TextWrapping="Wrap" LineHeight="19"/></StackPanel></Border></Window>')
  $w.FindName('T').Text = $Toast; $w.Add_Loaded({ $a = [Windows.SystemParameters]::WorkArea; $this.Left = $a.Right - $this.ActualWidth - 16; $this.Top = $a.Bottom - $this.ActualHeight - 16 }); $w.Add_MouseLeftButtonDown({ $this.Close() })
  $t = New-Object Windows.Threading.DispatcherTimer; $t.Interval = [TimeSpan]::FromSeconds(7); $t.Add_Tick({ $w.Close() }); $t.Start(); [void]$w.ShowDialog(); exit 0
}
if ($Shortcut) {
  $app = Get-StartApps | Where-Object { $_.Name -match '^(XMCL|X Minecraft|KeyStone)' } | Select-Object -First 1; if (-not $app) { Write-Output 'Лаунчер XMCL в меню «Пуск» не нашёлся.'; exit 1 }
  $l = (New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop') + '\AvgustovStory Update.lnk'); $l.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"; $l.WindowStyle = 7; $l.WorkingDirectory = $Root
  $l.Arguments = '-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File "{0}\update.ps1" -ThenOpen "{1}"' -f $Up, $app.AppID; $l.Description = 'Обновить сборку AvgustovStory и открыть лаунчер'; $l.Save(); Write-Output 'Ярлык «AvgustovStory Update» лежит на рабочем столе.'; exit 0
}

# ================= сеть =================
# Общая часть для фоновых потоков. Адрес проверяется на каждом переходе: только https и только GitHub и CurseForge.
$NetLib = {
  function Open-Url([string]$url, [long]$from, $sh) {
    for ($i = 0; $i -lt 8; $i++) {
      $u = [Uri]$url; $own = $sh.local -and $u.Scheme -eq 'http' -and $u.Host -eq '127.0.0.1'
      if (-not $own -and ($u.Scheme -ne 'https' -or $sh.hosts -notcontains $u.Host)) { throw "адрес не из списка разрешённых: $($u.Scheme)://$($u.Host)" }
      $r = [Net.HttpWebRequest]::Create($u); $r.AllowAutoRedirect = $false; $r.Timeout = 15000; $r.ReadWriteTimeout = 20000; $r.UserAgent = 'AvgustovStory-Updater'; if ($own) { $r.Proxy = $null }; if ($from -gt 0) { $r.AddRange($from) }; if ($sh.stopAt) { $sh.request = $r }
      try { $a = $r.GetResponse() } catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; $w = $_.Exception.GetBaseException(); if ($w -is [Net.WebException] -and $w.Response) { $c = [int]$w.Response.StatusCode; $w.Response.Close(); throw "сервер $($u.Host) ответил $c" }; throw "$($u.Host): $($e.Message)" }
      $code = [int]$a.StatusCode; if ($code -ge 300 -and $code -lt 400) { $to = $a.Headers['Location']; $a.Close(); if (-not $to) { throw "пустой переход от $($u.Host)" }; $url = (New-Object Uri $u, $to).AbsoluteUri; if ($sh.stopAt -and $url -match $sh.stopAt) { return $url }; continue }
      return $a
    }; throw 'слишком много переходов'
  }
  function Get-Text([string]$url, $sh) { $a = Open-Url $url 0 $sh; try { $m = New-Object IO.MemoryStream; $a.GetResponseStream().CopyTo($m); , $m.ToArray() } finally { $a.Close() } }
}
$Fetch = {   # очередь загрузок: @{ sha; size; file; urls; name }
  param($q, $sh, $id)
  $hash = New-Object Security.Cryptography.SHA256CryptoServiceProvider; $buf = New-Object byte[] 131072; $it = $null
  while (-not $sh.cancel -and $q.TryDequeue([ref]$it)) {
    $part = $it.file + '.part'; $err = ''; $ok = $false; $got = 0
    for ($try = 0; $try -lt 4 -and -not $ok -and -not $sh.cancel; $try++) {
      if ($try) { for ($w = 0; $w -lt $try * 10 -and -not $sh.cancel; $w++) { Start-Sleep -Milliseconds 100 } }
      $url = $it.urls[$try % $it.urls.Count]; $a = $null; $f = $null
      try {
        $have = 0L; if ([IO.File]::Exists($part)) { $have = (New-Object IO.FileInfo $part).Length; if ($have -ge $it.size) { [IO.File]::Delete($part); $have = 0L } }
        $a = Open-Url $url $have $sh; if ($have -and [int]$a.StatusCode -ne 206) { $have = 0L }
        $sh["b$id"] += $have - $got; $got = $have
        $f = New-Object IO.FileStream $part, $(if ($have) { 'Append' } else { 'Create' }), 'Write', 'None'; $s = $a.GetResponseStream()
        while (-not $sh.cancel -and ($n = $s.Read($buf, 0, $buf.Length)) -gt 0) { $f.Write($buf, 0, $n); $got += $n; $sh["b$id"] += $n; if ($got -gt $it.size) { break } }
        $f.Close(); $f = $null; if ($sh.cancel) { break }
        if ($got -lt $it.size) { throw 'связь оборвалась' }
        $r = [IO.File]::OpenRead($part); try { $h = [BitConverter]::ToString($hash.ComputeHash($r)).Replace('-', '').ToLower() } finally { $r.Close() }
        if ($h -ne $it.sha) { [IO.File]::Delete($part); throw 'файл пришёл не тот (не сошёлся хэш)' }
        if ([IO.File]::Exists($it.file)) { [IO.File]::Delete($it.file) }; [IO.File]::Move($part, $it.file); $ok = $true
      } catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; $err = $e.Message; if ($err -match 'ответил 40[34]|не из списка' -and $try -ge $it.urls.Count - 1) { break } } finally { if ($f) { $f.Close() }; if ($a -and $a.Close) { $a.Close() } }
    }
    if ($ok) { $sh["n$id"]++ } elseif (-not $sh.cancel) { $sh["b$id"] -= $got; $sh.bad[$it.sha] = $err; if ($it.must) { $sh.fails++; if ($sh.fails -ge 6) { $sh.cancel = $true } } }
  }
}
$Hasher = { param($q, $sh, $id)
  $h = New-Object Security.Cryptography.SHA256CryptoServiceProvider; $it = $null
  while (-not $sh.cancel -and $q.TryDequeue([ref]$it)) { try { $s = New-Object IO.FileStream $it[1], 'Open', 'Read', 'ReadWrite, Delete', 262144; try { $sh.out[$it[0]] = [BitConverter]::ToString($h.ComputeHash($s)).Replace('-', '').ToLower() } finally { $s.Close() }; $sh["b$id"] += $it[2] } catch { $sh.out[$it[0]] = '?' } } }
function New-Shared { [hashtable]::Synchronized(@{ local = $Local; hosts = $Hosts; cancel = $false; fails = 0; bad = [hashtable]::Synchronized(@{}); out = [hashtable]::Synchronized(@{}); stopAt = $null }) }
function Start-Work($code, $items, $sh, [int]$n) {
  $q = New-Object 'Collections.Concurrent.ConcurrentQueue[object]'; foreach ($i in $items) { $q.Enqueue($i) }; $n = [Math]::Max(1, [Math]::Min($n, $q.Count))
  $text = $NetLib.ToString() + "`n& {" + $code.ToString() + "`n} @args"; foreach ($i in 1..$n) { $sh["b$i"] = 0L; $sh["n$i"] = 0; $p = [PowerShell]::Create(); [void]$p.AddScript($text).AddArgument($q).AddArgument($sh).AddArgument($i); @{ p = $p; h = $p.BeginInvoke() } }
}
function Sum-Work($sh, [string]$k) { $s = 0L; foreach ($i in 1..12) { $s += [long]$sh["$k$i"] }; $s }
# Ждёт потоки, обновляя окно. $tick получает (сделано байт); возвращает $false, если игрок нажал «играть на прошлой».
function Wait-Work($work, $sh, $tick) { while (@($work | Where-Object { -not $_.h.IsCompleted }).Count) { if ($ui -and $ui.choice -and -not $ui.locked) { $sh.cancel = $true }; & $tick (Sum-Work $sh 'b'); Start-Sleep -Milliseconds 60 }; foreach ($w in $work) { try { [void]$w.p.EndInvoke($w.h) } catch { Log "Сбой потока: $($_.Exception.Message)"; $sh.broken = $true }; if ($w.p.Streams.Error.Count) { Log "Сбой потока: $($w.p.Streams.Error[0])" }; $w.p.Dispose() } }
. $NetLib; $Net = New-Shared
function Get-Checked($ref, [string]$what) { $b = Get-Text $ref.url $Net; $h = New-Object Security.Cryptography.SHA256CryptoServiceProvider; if ([BitConverter]::ToString($h.ComputeHash($b)).Replace('-', '').ToLower() -ne $ref.sha256) { throw "$what пришёл не тот (не сошёлся хэш)" }; , $b }

# ================= списки =================
function Read-List([string]$text, [string]$version) {   # version — строки history.tsv одного выпуска
  $l = @{ head = @{}; rows = New-Object 'Collections.Generic.Dictionary[string,object]' $ci }; $k = [int][bool]$version
  foreach ($s in $text.Split("`n")) { if (-not $s) { continue }; if ($s[0] -eq '#') { $h = $s.Substring(1).Trim().Split("`t"); if ($h.Count -gt 1) { $l.head[$h[0]] = $h[1] }; continue }
    $c = $s.TrimEnd("`r").Split("`t"); if ($version) { if (",$($c[0])," -notlike "*,$version,*") { continue }; $r = @{ class = $c[1]; size = [long]$c[2]; sha = $c[3]; path = $c[4]; url = ''; ids = $c[5]; cf = $c[6] } } else { $r = @{ class = $c[0]; size = [long]$c[1]; sha = $c[2]; path = $c[3]; url = $c[4]; ids = $c[5]; cf = $c[6] } }
    if ($r.path -match '(^|/)\.{1,2}(/|$)|[\\:*?"<>|]|^/|//' -or $r.path -match $Private -or $Tops -notcontains $r.path.Split('/')[0] -or $r.sha -notmatch '^[0-9a-f]{64}$') { throw "в списке недопустимая строка: $($r.path)" }
    $l.rows[$r.path] = $r }
  $l }
function Read-State { $f = "$Up\state.tsv"; if (-not [IO.File]::Exists($f)) { return $null }; $s = @{ head = @{}; rows = New-Object 'Collections.Generic.Dictionary[string,object]' $ci }
  foreach ($l in [IO.File]::ReadAllText($f).Split("`n")) { if (-not $l) { continue }; $c = $l.Split("`t"); if ($l[0] -eq '#') { $s.head[$c[0].Substring(1)] = $c[1] } else { $s.rows[$c[0]] = $c } }; $s }   # путь на диске, размер, время, sha256, путь в списке
function Get-Disk { $d = New-Object 'Collections.Generic.HashSet[string]' $ci; $a = New-Object Collections.Generic.List[string]; foreach ($t in $Tops) { $p = P $t; if ([IO.Directory]::Exists($p)) { $a.AddRange([IO.Directory]::GetFiles($p, '*', 'AllDirectories')) } elseif ([IO.File]::Exists($p)) { $a.Add($p) } }
  if ($a.Count) { $d.UnionWith([string[]][string]::Join("`n", $a).Replace($LongRoot + '\', '').Replace('\', '/').Split("`n")) }; , $d }
function Test-Game {   # игра запущена из этой папки?
  $f = "$Root\logs\latest.log"; if ([IO.File]::Exists($f)) { try { $s = [IO.File]::Open($f, 'Open', 'ReadWrite', 'Read, Delete'); $s.Close() } catch [IO.IOException] { return $true } catch { } }
  $r = '(?i)' + [regex]::Escape($Root) + '(?=["\\/;\s]|$)'; try { foreach ($p in Get-CimInstance Win32_Process -Filter "Name='java.exe' OR Name='javaw.exe'") { if ($p.CommandLine -and $p.CommandLine.Replace('/', '\') -match $r) { return $true } } } catch { }; $false }

# ================= настройки: вносим изменения сборки, правки игрока оставляем =================
# Игра сама переписывает файлы config (порядок, комментарии, новые ключи), поэтому сравниваются значения, а не файлы целиком.
function Get-Norm([string]$t, [bool]$snbt) { if ($t -match '^["'']') { return 's:' + $t.Substring(1, $t.Length - 2).Replace('\"', '"').Replace("\'", "'").Replace('\\', '\') }; if ($snbt) { if ($t -eq 'true') { return 'n:1' }; if ($t -eq 'false') { return 'n:0' } }
  if ($t -match $(if ($snbt) { '^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)[bslfdBSLFD]?$' } else { '^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)$' })) { return 'n:' + [double]::Parse($Matches[1], [Globalization.CultureInfo]::InvariantCulture).ToString('R', [Globalization.CultureInfo]::InvariantCulture) }; 'b:' + $t }
function Get-Values([string]$text, [string]$path) {   # ключ -> @(начало, длина, значение)
  $v = New-Object 'Collections.Specialized.OrderedDictionary'; $ext = [IO.Path]::GetExtension($path).ToLower()
  if ($ext -in '.json', '.json5', '.jsonc', '.snbt') {
    $sn = $ext -eq '.snbt'; $rx = '(?s)//[^\n]*|/\*.*?\*/|"(?:\\.|[^"\\])*"|''(?:\\.|[^''\\])*''|[{}\[\]:,]|[^\s{}\[\]:,"''/]+|/' ; if ($sn) { $rx = '#[^\n]*|' + $rx }
    $tok = @([regex]::Matches($text, $rx) | Where-Object { $_.Value -notmatch '^(//|/\*)' -and -not ($sn -and $_.Value[0] -eq '#') }); if ($tok.Count -gt 20000) { throw 'слишком большой файл' }; $script:ti = 0
    function Read-Value([string]$key) { $t = $tok[$script:ti]; if (-not $t) { throw 'файл обрывается' }
      if ($t.Value -eq '{') { $script:ti++; while ($true) { $k = $tok[$script:ti]; if (-not $k) { throw 'файл обрывается' }; if ($k.Value -eq '}') { $script:ti++; return }; if ($k.Value -eq ',') { $script:ti++; continue }; if ($tok[$script:ti + 1].Value -ne ':') { throw 'непонятная запись' }; $script:ti += 2; Read-Value ($key + '/' + (Get-Norm $k.Value $false).Substring(2)) } }
      if ($t.Value -eq '[') { $n = 0; $p = @(); do { $x = $tok[$script:ti++]; if (-not $x) { throw 'файл обрывается' }; if ($x.Value -in '[', '{') { $n++ } elseif ($x.Value -in ']', '}') { $n-- }; if ($x.Value -ne ',') { $p += $(if ($x.Value -match '^[{}\[\]:]$') { $x.Value } else { Get-Norm $x.Value $sn }) } } while ($n); $e = $x.Index + 1; $v.Add($key, @($t.Index, ($e - $t.Index), ($p -join ' '))); return }
      if ($t.Value -match '^[}\]:,]$') { throw 'непонятная запись' }; $script:ti++; $v.Add($key, @($t.Index, $t.Length, (Get-Norm $t.Value $sn))) }
    Read-Value ''; if ($script:ti -lt $tok.Count) { throw 'непонятная запись' }
  } elseif ($ext -in '.toml', '.properties', '.ini', '.txt', '.local') {
    $toml = $ext -eq '.toml'; $eq = $toml -or $text -match '(?m)^[^#;!\r\n]*='; $sec = ''
    foreach ($m in [regex]::Matches($text, '[^\r\n]+')) { $l = $m.Value; $s = $l.Trim(); if (-not $s -or $s[0] -in '#', ';', '!') { continue }
      if ($s[0] -eq '[' -and $s -match '^\[([^\[\]]+)\]$') { $sec = $Matches[1].Trim() + '.'; continue }; $k = $l.IndexOf($(if ($eq) { '=' } else { ':' })); if ($s[0] -eq '[' -or $k -lt 1) { throw 'непонятная запись' }
      $a = $k + 1; while ($a -lt $l.Length -and $l[$a] -in ' ', "`t") { $a++ }; $val = $l.Substring($a).TrimEnd(); if ($toml -and (($val -replace '"(?:\\.|[^"\\])*"|''[^'']*''').Split('[').Count -ne ($val -replace '"(?:\\.|[^"\\])*"|''[^'']*''').Split(']').Count -or $val -match '^("""|'''''')')) { throw 'запись в несколько строк' }
      $n = if ($val -match '^\[') { ($val -replace '\s*,\s*', ',' -replace '\[\s+', '[' -replace '\s+\]', ']') } elseif ($val) { Get-Norm $val $false } else { '' }; $v.Add(($sec + $l.Substring(0, $k).Trim().Trim('"')), @(($m.Index + $a), $val.Length, $n)) }
  } else { throw 'такие файлы не разбираю' }
  $v }
function Set-Values([string]$text, $edits) { foreach ($e in $edits | Sort-Object { - $_[0] }) { $text = $text.Remove($e[0], $e[1]).Insert($e[0], $e[2]) }; $text }
# Возвращает @{ text; mine = правки игрока, которые остались вместо значений сборки }
function Merge-Config([string]$path, [string]$old, [string]$cur, [string]$new) {
  $o = Get-Values $old $path; $c = Get-Values $cur $path; $n = Get-Values $new $path; $edit = @(); $mine = @(); $gaps = $false; $must = @()
  foreach ($k in $n.Keys) { if ($o.Contains($k) -and $o[$k][2] -ceq $n[$k][2]) { continue }; if (-not $c.Contains($k)) { $gaps = $true; continue }; if ($c[$k][2] -ceq $n[$k][2]) { continue }
    if ($o.Contains($k) -and $c[$k][2] -cne $o[$k][2]) { $mine += $k } else { $must += $k; $edit += , @($c[$k][0], $c[$k][1], $new.Substring($n[$k][0], $n[$k][1])) } }
  if (-not $gaps) { $r = Set-Values $cur $edit } else {   # в файле игрока нет новых ключей: берём файл сборки и возвращаем в него значения игрока
    $edit = @(); foreach ($k in $n.Keys) { if ($c.Contains($k) -and $o.Contains($k) -and $c[$k][2] -cne $o[$k][2] -and $c[$k][2] -cne $n[$k][2]) { $edit += , @($n[$k][0], $n[$k][1], $cur.Substring($c[$k][0], $c[$k][1])) } }; $r = Set-Values $new $edit }
  $z = Get-Values $r $path; foreach ($k in $must) { if (-not $z.Contains($k) -or $z[$k][2] -cne $n[$k][2]) { throw 'после слияния не сошёлся ключ ' + $k } }; @{ text = $r; mine = $mine } }
function Get-ModIds([string]$jar) { Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem; try { $z = [IO.Compression.ZipFile]::OpenRead($jar); try { $e = $z.GetEntry('META-INF/neoforge.mods.toml'); if (-not $e) { return }; $r = New-Object IO.StreamReader $e.Open(); $in = $false; foreach ($l in $r.ReadToEnd().Split("`n")) { $l = $l.Trim(); if ($l.StartsWith('[')) { $in = $l -match '^\[\[\s*mods\s*\]\]' } elseif ($in -and $l -match '^modId\s*=\s*["'']([^"'']+)') { $Matches[1] } } } finally { $z.Dispose() } } catch { } }

# ================= что изменить =================
$Archive = 'mods', 'resourcepacks', 'shaderpacks'
function New-Plan($new, $old, $hist, $st, $disk, [bool]$force) {
  $plan = @{ put = @(); del = [ordered]@{}; merge = @(); closed = @(); state = New-Object Collections.Generic.List[string]; notes = @() }
  $known = New-Object 'Collections.Generic.HashSet[string]'; $sizes = New-Object 'Collections.Generic.HashSet[long]'; $want = New-Object 'Collections.Generic.HashSet[string]'
  foreach ($r in $new.rows.Values) { [void]$want.Add($r.sha); if ($Archive -contains $r.path.Split('/')[0]) { [void]$sizes.Add($r.size) } }
  $project = @{}; $past = New-Object 'Collections.Generic.HashSet[string]'; foreach ($l in $hist) { if ($l.class -eq 'config') { [void]$past.Add($l.path + '|' + $l.sha) } }; foreach ($l in @($old.rows.Values) + @($hist)) { if ($l -and $Archive -contains $l.path.Split('/')[0]) { [void]$known.Add($l.sha); [void]$sizes.Add($l.size); if ($l.cf) { $project[$l.sha] = $l.cf.Split('/')[0] } } }
  # --- хэши того, что лежит на диске (неизменившееся берётся из state.tsv)
  $info = New-Object 'Collections.Generic.Dictionary[string,object]' $ci; $sha = New-Object 'Collections.Generic.Dictionary[string,string]' $ci; $jobs = @(); $flat = @(); $bytes = 0L
  foreach ($p in $disk) { $s = $p.Split('/'); $top = $s.Count -eq 2 -and $Archive -contains $s[0]; if ($top) { $flat += $p }; $mine = $new.rows.ContainsKey($p) -or $old.rows.ContainsKey($p); if (-not $mine -and -not $top) { continue }
    $f = New-Object IO.FileInfo (P $p); $info[$p] = $f; if (-not $mine -and -not $sizes.Contains($f.Length)) { continue }
    $c = $null; if (-not $force -and $st -and $st.rows.TryGetValue($p, [ref]$c) -and $c[1] -eq "$($f.Length)" -and $c[2] -eq "$($f.LastWriteTimeUtc.Ticks)") { $sha[$p] = $c[3] } else { $jobs += , @($p, (P $p), $f.Length); $bytes += $f.Length } }
  if ($jobs.Count) { $sh = New-Shared; $w = @(Start-Work $Hasher @($jobs | Sort-Object { - $_[2] }) $sh 8); Wait-Work $w $sh { param($b) Progress ($b / [Math]::Max(1, $bytes)) "Проверено $(MB $b) из $(MB $bytes)" }; if ($sh.cancel) { return $null }; foreach ($k in $sh.out.Keys) { $sha[$k] = $sh.out[$k] } }
  $bySha = @{}; foreach ($p in $flat | Sort-Object { $_ -like '*.disabled' }) { $h = $null; if ($sha.TryGetValue($p, [ref]$h)) { $k = $p.Split('/')[0] + '|' + $h; if (-not $bySha[$k]) { $bySha[$k] = New-Object Collections.ArrayList }; [void]$bySha[$k].Add($p) } }
  # --- чужие jar: моды игрока и свои сборки, положенные руками
  $foreign = @{}; $ownIds = @{}; foreach ($r in $new.rows.Values) { if ($r.class -eq 'own' -and $r.ids) { foreach ($i in $r.ids.Split(',')) { $ownIds[$i] = $r } } }
  foreach ($p in $flat) { if ($p -notlike 'mods/*.jar') { continue }; $h = $null; [void]$sha.TryGetValue($p, [ref]$h); if ($h -and ($known.Contains($h) -or $want.Contains($h))) { continue }; if ($new.rows.ContainsKey($p) -and $new.rows[$p].class -eq 'own') { continue }; foreach ($i in Get-ModIds (P $p)) { if ($ownIds[$i]) { $plan.del[$p] = $true; $plan.notes += "$p — старая сборка нашего мода, убрана в updater\backup" } else { $foreign[$i] = $p } } }
  $oldCf = @{}; $off = @{}; foreach ($o in $old.rows.Values) { if ($o.cf) { $oldCf[$o.cf.Split('/')[0]] = $o }; if ($o.ids) { $a = $bySha[$o.path.Split('/')[0] + '|' + $o.sha]; if ($a -and $a[0] -like '*.disabled') { foreach ($i in $o.ids.Split(',')) { $off[$i] = $true } } } }
  $used = New-Object 'Collections.Generic.HashSet[string]' $ci
  $keep = { param($at, $r) if ($at) { [void]$used.Add($at); $f = $info[$at]; $plan.state.Add("$at`t$($f.Length)`t$($f.LastWriteTimeUtc.Ticks)`t$($sha[$at])`t$($r.path)") } else { $plan.state.Add("-`t0`t0`t-`t$($r.path)") } }
  $put = { param($at, $r, $backup) [void]$used.Add($at); $plan.put += @{ target = $at; row = $r; keep = [bool]$backup } }
  foreach ($n in $new.rows.Values) {
    $p = $n.path; $o = $null; [void]$old.rows.TryGetValue($p, [ref]$o); $cur = $null; $here = $disk.Contains($p); if ($here) { [void]$sha.TryGetValue($p, [ref]$cur) }
    if ($n.class -in 'cf', 'closed') {   # узнаём по содержимому: XMCL даёт тем же файлам чуть другие имена
      $a = $bySha[$p.Split('/')[0] + '|' + $n.sha]; if ($a) { $at = if ($cur -eq $n.sha) { $p } else { $a[0] }; & $keep $at $n; foreach ($x in $a) { if ($x -ne $at -and $x -notlike '*.disabled') { $plan.del[$x] = $false } }; continue }
      $was = $oldCf[$n.cf.Split('/')[0]]; $same = $was -and $was.sha -eq $n.sha; $alien = @(if ($n.ids) { $n.ids.Split(',') | ForEach-Object { $foreign[$_] } | Where-Object { $_ } | Select-Object -Unique }); if (-not $alien.Count -and $here -and -not $known.Contains($cur)) { $alien = @($p) }
      if ($same -and $alien.Count) { $plan.notes += "$($alien[0]) — ваш вариант файла $([IO.Path]::GetFileName($p)), оставлен"; & $keep $null $n; continue }
      foreach ($x in $alien) { if ($x -ne $p) { $plan.del[$x] = $true }; $plan.notes += "$x — заменён версией из сборки, прежний файл в updater\backup" }
      $to = $p; if ($n.ids -and $off[$n.ids.Split(',')[0]]) { $to += '.disabled' }
      if ($n.class -eq 'closed') { $num = $n.cf.Split('/')[0]; $plan.closed += @{ target = $to; row = $n; keep = $alien -contains $p; was = @($flat | Where-Object { $h = $null; $alien -contains $_ -or ($sha.TryGetValue($_, [ref]$h) -and $project[$h] -eq $num) }) } } else { & $put $to $n ($alien -contains $p) }; continue }
    if (-not $here) { if ($p -like 'mods/*.jar' -and $n.ids -and ($disk.Contains("$p.disabled") -or $off[$n.ids.Split(',')[0]])) { $d = "$p.disabled"; $h = $null; if ($disk.Contains($d)) { if (-not $info.ContainsKey($d)) { $info[$d] = New-Object IO.FileInfo (P $d) }; if (-not $sha.TryGetValue($d, [ref]$h)) { $h = Hash (P $d); $sha[$d] = $h } }; if ($h -eq $n.sha) { & $keep $d $n } else { & $put $d $n $false }; continue }; & $put $p $n $false; continue }
    if ($cur -eq $n.sha) { & $keep $p $n; continue }
    switch ($n.class) {
      'once' { & $keep $p $n }
      'own' { & $put $p $n (-not $o -or $cur -ne $o.sha) }
      'content' { if ($o -and $o.sha -eq $n.sha -and -not $force) { & $keep $p $n } else { & $put $p $n $false } }
      default { if ($past.Contains("$p|$cur")) { & $put $p $n $false } elseif ($o -and $o.sha -eq $n.sha) { & $keep $p $n } elseif ($o -and $cur -eq $o.sha) { & $put $p $n $false } elseif ($o) { [void]$used.Add($p); $plan.merge += @{ row = $n; old = $o } } else { & $put $p $n $true; $plan.notes += "$p — новая настройка сборки, прежний файл в updater\backup" } }
    } }
  # --- лишнее: только то, что поставила сборка
  foreach ($p in $flat) { $h = $null; if (-not $used.Contains($p) -and -not $plan.del.Contains($p) -and $sha.TryGetValue($p, [ref]$h) -and $known.Contains($h)) { $plan.del[$p] = $false } }
  foreach ($o in $old.rows.Values) { $p = $o.path; if ($new.rows.ContainsKey($p) -or $used.Contains($p) -or $plan.del.Contains($p) -or -not $disk.Contains($p) -or $o.class -in 'cf', 'closed', 'once') { continue }
    if ($sha[$p] -eq $o.sha) { $plan.del[$p] = $false } elseif ($o.class -eq 'config') { Log "$p больше не входит в сборку, но вы его меняли — оставлен" } else { $plan.del[$p] = $true } }
  $plan }

# ================= замена файлов: всё или ничего =================
# updater\apply.tsv — опись работ. Если компьютер выключился посередине, при следующем запуске работа доводится до конца по ней же.
function Invoke-Apply {
  $jobs = @([IO.File]::ReadAllText("$Up\apply.tsv").Split("`n") | Where-Object { $_ } | ForEach-Object { , $_.Split("`t") }); $from = $jobs[0][1]; $jobs = @($jobs | Select-Object -Skip 1); $i = 0
  try { foreach ($j in $jobs) { $t = P $j[1]; $u = P ('updater/undo/' + $j[1]); $i++
      if ($j[0] -eq 'put') { $r = P "updater/tmp/ready/$($j[2])"; if (-not [IO.File]::Exists($r)) { continue }; if ([IO.File]::Exists($t)) { if ([IO.File]::Exists($u)) { Drop $t } else { Move-File $t $u } }; Move-File $r $t }
      elseif ([IO.File]::Exists($t)) { Drop $u; Move-File $t $u }
      if ($i % 40 -eq 0) { Progress ($i / $jobs.Count) "Заменено $i из $($jobs.Count)" } }
  } catch {   # файл занят: возвращаем всё как было
    $e = $_; for ($i--; $i -ge 0; $i--) { $j = $jobs[$i]; $t = P $j[1]; $u = P ('updater/undo/' + $j[1]); if ($j[0] -eq 'put') { $r = P "updater/tmp/ready/$($j[2])"; if ([IO.File]::Exists($t) -and -not [IO.File]::Exists($r)) { Move-File $t $r } }; if ([IO.File]::Exists($u)) { Move-File $u $t } }
    Drop "$Up\apply.tsv"; throw $e }
  foreach ($f in 'state', 'files') { if ([IO.File]::Exists("$Up\tmp\$f.tsv")) { Drop "$Up\$f.tsv"; Move-File "$Up\tmp\$f.tsv" "$Up\$f.tsv" } }; Drop "$Up\apply.tsv"
  $b = 'updater/backup/' + $from + '-' + (Get-Date -Format 'yyyy-MM-dd_HHmmss') + '/'; foreach ($j in $jobs) { $u = P ('updater/undo/' + $j[1]); if ($j[3] -eq '1' -and [IO.File]::Exists($u)) { try { Move-File $u (P ($b + $j[1])) } catch { Log "Не убран в backup: $($j[1])" } } }
  DropDir (P 'updater/undo'); DropDir (P 'updater/tmp') }

# ================= авторы, закрывшие прямую раздачу =================
# Такие файлы программа не качает. Ищет уже скачанный игроком файл в «Загрузках», иначе показывает страницу мода.
function Find-Closed($list) { $d = $Downloads; if (-not $d) { try { $d = [Environment]::ExpandEnvironmentVariables((Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders').'{374DE290-123F-4565-9164-39C4925E467B}') } catch { } }; if (-not $d) { $d = "$env:USERPROFILE\Downloads" }
  if (-not [IO.Directory]::Exists($d)) { return }; $all = (New-Object IO.DirectoryInfo $d).GetFiles(); foreach ($c in $list) { if ($c.found) { continue }; $to = P "updater/tmp/$($c.row.sha)"; if ([IO.File]::Exists($to)) { $c.found = $true; continue }; foreach ($f in $all) { if ($f.Length -eq $c.row.size) { try { if ((Hash $f.FullName) -eq $c.row.sha) { New-Folder $to; [IO.File]::Copy($f.FullName, $to, $true); $c.found = $true; break } } catch { } } } } }
function Get-Closed($list) {   # 'ok' — всё нашлось, 'skip' — оставить прежние, 'old' — играть на прошлой версии
  Find-Closed $list; if (-not @($list | Where-Object { -not $_.found }).Count) { return 'ok' }; if (-not $ui) { return $(if ($Answer) { $Answer } else { 'skip' }) }
  Show-Ui 'Эти файлы нужно скачать самому' "Авторы разрешают скачивать их только со страницы CurseForge. Откройте страницу, дождитесь загрузки — программа найдёт файл в папке «Загрузки» сама. Можно пропустить: останутся прежние версии." @(@('old', 'Играть без обновления'), @('skip', 'Пропустить')) $false
  $ui.Scroll.Visibility = 'Visible'; $ui.List.Children.Clear(); foreach ($c in $list) { $g = New-Object Windows.Controls.DockPanel; $g.Margin = '0,3,0,3'; $b = New-Object Windows.Controls.Button; $b.Content = 'Открыть страницу'; $b.Tag = $c.row.url; $b.Add_Click({ if ($this.Tag -match '^https://www\.curseforge\.com/') { Start-Process $this.Tag } }); [Windows.Controls.DockPanel]::SetDock($b, 'Right'); $t = New-Object Windows.Controls.TextBlock; $t.Text = [IO.Path]::GetFileName($c.row.path); $t.Foreground = '#F0E6D2'; $t.VerticalAlignment = 'Center'; $t.TextTrimming = 'CharacterEllipsis'; [void]$g.Children.Add($b); [void]$g.Children.Add($t); [void]$ui.List.Children.Add($g); $c.button = $b }
  $n = 0; while ($true) { Pump; if ($ui.choice) { return $(if ($ui.choice -eq 'close') { 'old' } else { $ui.choice }) }; if (++$n % 40 -eq 0) { Find-Closed $list; foreach ($c in $list) { if ($c.found) { $c.button.Content = 'Есть'; $c.button.IsEnabled = $false } }; if (-not @($list | Where-Object { -not $_.found }).Count) { return 'ok' } }; Start-Sleep -Milliseconds 40 } }

# ================= ход работы =================
$Lock = New-Object Threading.Mutex $false, ('AvgustovStory-' + [BitConverter]::ToString((New-Object Security.Cryptography.SHA256CryptoServiceProvider).ComputeHash($utf8.GetBytes($Root.ToLower()))).Replace('-', '').Substring(0, 24))
function Quit([int]$code) { Close-Ui; if ($qh -and -not $qh.IsCompleted) { Start-Sleep -Milliseconds 200; if (-not $qh.IsCompleted) { [Console]::Out.Flush(); [Diagnostics.Process]::GetCurrentProcess().Kill() } }   # поток завис в сетевом вызове: иначе выход ждёт его; start.cmd вернёт 0
  try { $Lock.ReleaseMutex() } catch { }; if ($code -eq 0 -and $ThenOpen -match '^[^"/?*<>|]+$') { Start-Process "shell:AppsFolder\$ThenOpen" }; [Console]::Out.Flush(); exit $code }
function Stop-Old([string]$why) { $v = if ($Now -eq '?') { 'установленную версию' } else { "версию $Now" }; Say "$why Запускаю $v."; if ($ui) { $a = Ask 'Обновить не получилось' "$why`nЗапускаю $v. Что уже скачано, сохранится до следующего раза." @(@('stop', 'Не запускать'), @('play', 'Играть')) 'play' 12; if ($a -eq 'stop') { Quit 10 } } elseif ($Answer -eq 'stop') { Quit 10 }; Quit 0 }
try { [Console]::OutputEncoding = $utf8 } catch { }
try { if (-not $Lock.WaitOne(0)) { Say 'Обновление уже идёт в другом окне.'; exit 0 } } catch [Threading.AbandonedMutexException] { }
$Now = '?'
try {
  if ([IO.File]::Exists("$Up\updater.log") -and (New-Object IO.FileInfo "$Up\updater.log").Length -gt 500000) { $t = [IO.File]::ReadAllText("$Up\updater.log"); [IO.File]::WriteAllText("$Up\updater.log", $t.Substring($t.Length - 200000), $utf8) }
  # Последний выпуск узнаём одним запросом и параллельно проверяем, все ли файлы на месте.
  $ask = New-Shared; $ask.url = "$Source/latest"; $ask.stopAt = '/releases/tag/[^/?#]+$'; $q = [PowerShell]::Create(); [void]$q.AddScript($NetLib.ToString() + "`nforeach (`$i in 1..2) { if (`$args[0].quit) { break }; try { `$args[0].answer = Open-Url `$args[0].url 0 `$args[0]; break } catch { `$args[0].error = `$_.Exception.Message; if (-not `$args[0].quit) { Start-Sleep -Milliseconds 300 } } }").AddArgument($ask); $qh = $q.BeginInvoke()
  if ([IO.File]::Exists("$Up\apply.tsv")) { if (Test-Game) { Say 'Игра уже запущена, обновление закончу в следующий раз.'; Quit 0 }; Open-Ui; Show-Ui 'Заканчиваю прошлое обновление' 'Оно оборвалось на замене файлов. Это займёт несколько секунд.'; if ($ui) { $ui.locked = $true }; Invoke-Apply; Say 'Прошлое обновление доведено до конца.'; if ($ui) { $ui.locked = $false } }
  $st = Read-State; if ($st) { $Now = $st.head.version }; $disk = $null; $lost = @()
  if ($st) { $disk = Get-Disk; $need = New-Object 'Collections.Generic.HashSet[string]' $ci; foreach ($k in $st.rows.Keys) { if ($k -ne '-') { [void]$need.Add($k) } }; $need.ExceptWith($disk); $lost = @($need | Where-Object { -not ($_ -like 'mods/*' -and ($disk.Contains("$_.disabled") -or $disk.Contains(($_ -replace '\.disabled$')))) }) }
  $wait = [Diagnostics.Stopwatch]::StartNew(); while (-not $qh.IsCompleted -and $wait.ElapsedMilliseconds -lt 6000) { Start-Sleep -Milliseconds 15 }
  if (-not $qh.IsCompleted) { $ask.error = 'GitHub молчит'; $ask.quit = $true; if ($ask.request) { $ask.request.Abort() } }
  $tag = if ("$($ask.answer)" -match '/releases/tag/([^/?#]+)$') { [Uri]::UnescapeDataString($Matches[1]) }
  if (-not $tag) { Log "Нет ответа: $($ask.error)"; Send-Toast "Не удалось проверить обновления: нет связи с GitHub. Запускаю установленную версию$(if ($st) { " $Now" })."; Quit 0 }
  if ($st -and $st.head.tag -eq $tag -and -not $lost.Count -and -not $Repair) { Say "Версия $Now, обновлять нечего."; Quit 0 }
  if ($st -and $st.head.runtimeTold -eq $tag -and $st.head.tag -ne $tag -and -not $Repair) { Send-Toast "Вышла версия $tag, но ей нужна новая установка. Запускаю $Now."; Quit 0 }
  if (Test-Game) { Send-Toast 'Игра уже запущена. Обновление поставится при следующем запуске.'; Quit 0 }
  # --- указатель выпуска
  Open-Ui; Show-Ui "Вышла версия $($tag.TrimStart('v'))" 'Смотрю, что изменилось…' @(, @('old', 'Играть без обновления')); $latest = $null; try { $latest = $utf8.GetString((Get-Text "$Source/download/$([Uri]::EscapeDataString($tag))/latest.json" $Net)) | ConvertFrom-Json } catch { if ($_.Exception.Message -match 'ответил 404') { Say "У выпуска $tag нет списка файлов, обновлять не по чему."; Quit 0 }; throw }
  if ($latest.format -gt 1 -and $SelfUpdated) { Stop-Old 'Выпуск рассчитан на более новую программу обновления.' }; if ($latest.tag -ne $tag) { throw 'указатель от другого выпуска' }
  # --- сама программа
  $self = "$Up\update.ps1"; if (-not $SelfUpdated -and -not $DryRun -and [IO.File]::Exists($self) -and (Hash $self) -ne $latest.updater.sha256) {
    $b = Get-Checked $latest.updater 'Программа обновления'; [IO.File]::WriteAllBytes("$self.new", $b); $bad = $null; $tk = $null; [void][Management.Automation.Language.Parser]::ParseFile("$self.new", [ref]$tk, [ref]$bad)
    if ($bad.Count) { Drop "$self.new"; Log 'Новая программа обновления не читается, остаюсь на прежней' } else { Drop "$Up\update.prev.ps1"; Move-File $self "$Up\update.prev.ps1"; Move-File "$self.new" $self; Log 'Программа обновления обновила себя'; $Lock.ReleaseMutex()
      $pass = @('-SelfUpdated', '-Source', $Source, '-Root', $Root); foreach ($k in 'Repair', 'Quiet') { if ((Get-Variable $k).Value) { $pass += "-$k" } }; foreach ($k in 'Answer', 'ThenOpen', 'Downloads') { if ((Get-Variable $k).Value) { $pass += "-$k", (Get-Variable $k).Value } }
      & powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -File $self @pass; exit $LASTEXITCODE } }
  # --- Minecraft и NeoForge ставит лаунчер
  $run = $null; try { $run = ([IO.File]::ReadAllText("$Root\instance.json") | ConvertFrom-Json).runtime } catch { }; $mine = if ([IO.File]::Exists("$Up\files.tsv")) { Read-List ([IO.File]::ReadAllText("$Up\files.tsv")) }
  $mc = if ($run.minecraft) { $run.minecraft } elseif ($mine) { $mine.head.minecraft }; $neo = if ($run.neoForged) { $run.neoForged } elseif ($mine) { $mine.head.neoforge }
  if (($mc -and $mc -ne $latest.minecraft) -or ($neo -and $neo -ne $latest.neoforge)) {
    Say "Версии $($latest.version) нужны Minecraft $($latest.minecraft) и NeoForge $($latest.neoforge), а здесь $mc и $neo. Нужна новая установка."; Open-Ui
    $a = Ask "Вышла версия $($latest.version): нужна новая установка" "Она работает на Minecraft $($latest.minecraft) и NeoForge $($latest.neoforge), а здесь стоят $mc и $neo. Их ставит лаунчер, поэтому обновить эту папку на месте нельзя. Скачайте архив выпуска и импортируйте его как новый экземпляр. Карту и список серверов перенесёт Perenos-karty.bat." @(@('page', 'Открыть страницу'), @('play', 'Играть без обновления')) 'play'
    if ($st) { [IO.File]::WriteAllText("$Up\state.tsv", (([IO.File]::ReadAllText("$Up\state.tsv") -replace '(?m)^#runtimeTold\t.*\n') -replace '^', "#runtimeTold`t$tag`n"), $utf8) }; if ($a -eq 'page' -and "$($latest.page)" -match '^https://github\.com/') { Start-Process $latest.page; Quit 10 }; Quit 0 }

  # --- новый список, прошлый список, план
  Open-Ui; $what = if ($st -and $st.head.tag -eq $tag) { 'Возвращаю недостающие файлы' } elseif ($mine -and $mine.head.tag -eq $tag) { 'Проверяю сборку' } else { "Обновляю сборку до версии $($latest.version)" }; Show-Ui $what 'Сверяю файлы…' @(, @('old', 'Играть без обновления'))
  $newText = $utf8.GetString((Get-Checked $latest.files 'Список файлов')); $new = Read-List $newText; if (-not $disk) { $disk = Get-Disk }; $hist = @(); $old = $null
  if ($mine -and ($st -or -not @($mine.rows.Values | Where-Object { $_.class -eq 'own' -and $_.path -like 'mods/*' -and (-not $disk.Contains($_.path) -or (New-Object IO.FileInfo (P $_.path)).Length -ne $_.size) }).Count)) { $old = $mine; if (-not $st) { $Now = $mine.head.version } }
  else {   # папку ставил лаунчер: узнаём версию по файлам прошлых выпусков
    $ht = $utf8.GetString((Get-Checked $latest.history 'Список прошлых выпусков')); $hl = @{ raw = '' }; $rows = New-Object Collections.Generic.List[object]; foreach ($s in $ht.Split("`n")) { if ($s -match '^# raw\t(\S+)') { $hl.raw = $Matches[1] } elseif ($s -match '^# versions\t(\S+)') { $hl.versions = $Matches[1].Split(',') } elseif ($s -and $s[0] -ne '#') { $c = $s.Split("`t"); $rows.Add(@{ v = $c[0]; class = $c[1]; size = [long]$c[2]; sha = $c[3]; path = $c[4]; cf = $c[6].TrimEnd() }) } }
    $hist = $rows.ToArray(); $rows.AddRange([object[]]@($new.rows.Values | ForEach-Object { @{ v = $latest.version; class = $_.class; size = $_.size; sha = $_.sha; path = $_.path; cf = $_.cf } })); $vers = @($hl.versions) + $latest.version
    # различаем версии по тем файлам, что у них разные; имён своих модов хватает, чтобы понять, что папка вообще наша
    $own = @($rows.ToArray() | Where-Object { $_.class -eq 'own' -and $_.path -match '^(mods|kubejs/(server|client|startup)_scripts)/' }); $seen = @{}; $score = @{}; foreach ($v in $vers) { $score[$v] = 0 }; $total = @{}
    foreach ($r in $own) { if (-not $seen.ContainsKey($r.path)) { $seen[$r.path] = if ($disk.Contains($r.path)) { Hash (P $r.path) } else { '' } }; foreach ($v in $r.v.Split(',')) { if ($score.ContainsKey($v)) { $total[$v]++; if ($seen[$r.path] -eq $r.sha) { $score[$v]++ } } } }
    $rate = @{}; foreach ($v in $vers) { $rate[$v] = $score[$v] / [Math]::Max(1, $total[$v]) }; $top = ($rate.Values | Measure-Object -Maximum).Maximum; $tie = @($vers | Where-Object { $rate[$_] -eq $top }); $more = @{}; foreach ($v in $tie) { $more[$v] = 0 }
    if ($tie.Count -gt 1) { foreach ($r in $rows.ToArray()) { $in = @($r.v.Split(',') | Where-Object { $tie -contains $_ }); if ($in.Count -and $in.Count -lt $tie.Count -and $disk.Contains($r.path) -and (New-Object IO.FileInfo (P $r.path)).Length -eq $r.size -and (Hash (P $r.path)) -eq $r.sha) { foreach ($v in $in) { $more[$v]++ } } } }   # свои моды совпали у нескольких версий: смотрим на остальные файлы
    $best = $tie | Sort-Object { $more[$_] }, { [array]::IndexOf($vers, $_) } | Select-Object -Last 1; Log ('Узнаю версию: ' + (($vers | ForEach-Object { "$_ $($score[$_])/$($total[$_])" }) -join ', '))
    if ($score[$best] -lt $total[$best] * 0.6) { Say 'Не узнаю версию сборки в этой папке.'; $a = Ask 'Не узнаю версию сборки' "В этой папке сборка старше $($hl.versions[0]) или сильно изменена. Обновить её на месте не получится: импортируйте последний выпуск как новый экземпляр." @(@('page', 'Открыть страницу'), @('play', 'Играть как есть')) 'play'; if ($a -eq 'page' -and "$($latest.page)" -match '^https://github\.com/') { Start-Process $latest.page; Quit 10 }; Quit 0 }
    $Now = $best; if ($best -eq $latest.version) { $old = $new } else { $old = Read-List $ht $best; $old.head.own = "$($hl.raw)v$best/overrides/" } }
  Log "Установлена $Now, последняя $($latest.version)"; $plan = New-Plan $new $old $hist $st $disk ([bool]$Repair); if (-not $plan) { Say "Игрок отложил обновление. Запускаю $Now."; Quit 0 }
  if ($DryRun) { foreach ($x in $plan.put) { "+ $($x.target)$(if ($x.keep) { '  (прежний в backup)' })" }; foreach ($x in $plan.merge) { "~ $($x.row.path)" }; foreach ($x in $plan.closed) { "? $($x.target)  $($x.row.url)" }; foreach ($k in $plan.del.Keys) { "- $k$(if ($plan.del[$k]) { '  (в backup)' })" }; $plan.notes; "версия $Now -> $($latest.version): скачать $($plan.put.Count), слить $($plan.merge.Count), со страницы $($plan.closed.Count), убрать $($plan.del.Count)"; Quit 0 }
  # --- закрытая раздача
  if ($plan.closed.Count) { $a = Get-Closed $plan.closed; if ($a -eq 'stop') { Quit 10 }; if ($a -eq 'old') { Say "Игрок отложил обновление. Запускаю $Now."; Quit 0 }
    foreach ($c in $plan.closed) { if ($c.found) { $plan.put += @{ target = $c.target; row = $c.row; keep = $c.keep } } else { foreach ($w in $c.was) { $plan.del.Remove($w) }; $plan.state.Add("-`t0`t0`t-`t$($c.row.path)"); $plan.notes += "$([IO.Path]::GetFileName($c.row.path)) — не обновлён: автор раздаёт его только на странице $($c.row.url)" } }; Show-Ui $what 'Сверяю файлы…' @(, @('old', 'Играть без обновления')) }

  # --- загрузка во временную папку
  $queue = @{}; $esc = { param($p) ($p.Split('/') | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/' }; $tmp = P 'updater/tmp'; [void][IO.Directory]::CreateDirectory($tmp)
  $add = { param($r, $urls, $must, $own) if (-not $queue[$r.sha]) { $queue[$r.sha] = @{ sha = $r.sha; size = $r.size; file = "$tmp\$($r.sha)"; urls = @($urls); name = $r.path; must = $must; own = $own } } }
  foreach ($x in $plan.put) { $r = $x.row; if ($r.class -eq 'cf') { $c = $r.cf.Split('/'); & $add $r @($r.url, "https://www.curseforge.com/api/v1/mods/$($c[0])/files/$($c[1])/download") $true $false } elseif ($r.class -ne 'closed') { & $add $r ($new.head.own + (& $esc $r.path)) $true $true } }
  foreach ($x in $plan.merge) { & $add $x.row ($new.head.own + (& $esc $x.row.path)) $true $true; & $add $x.old ($old.head.own + (& $esc $x.old.path)) $false $false }
  $useZip = $false; $useful = { @($queue.Values | Where-Object { -not [IO.File]::Exists($_.file) }) }; $list = & $useful; $mineList = @($list | Where-Object { $_.own }); $sum = 0L; $mineList | ForEach-Object { $sum += $_.size }
  if ($latest.zip -and ($mineList.Count -gt 150 -or $sum -gt $latest.zip.size * 0.7)) { $useZip = $true }
  for ($round = 0; $round -lt 2 -and $list.Count; $round++) {
    if ($useZip) { $list = @($list | Where-Object { -not $_.own }) + @{ sha = $latest.zip.sha256; size = [long]$latest.zip.size; file = "$tmp\$($latest.zip.sha256)"; urls = @($latest.zip.url); name = 'архив выпуска'; must = $true; own = $false } }
    $all = 0L; $list | ForEach-Object { $all += $_.size }; $free = (New-Object IO.DriveInfo $Root.Substring(0, 1)).AvailableFreeSpace; if ($free -lt $all * 2 + 200MB) { Stop-Old "На диске мало места: нужно $(MB ($all * 2 + 200MB)), свободно $(MB $free)." }
    Log "Скачиваю: файлов $($list.Count), $(MB $all)$(if ($useZip) { ' (свои файлы из архива выпуска)' })"; Show-Ui $what "$(if ($Now -ne $latest.version) { "$Now → $($latest.version). " })Скачиваю $(Plural $list.Count 'файл' 'файла' 'файлов'), ваши настройки и миры останутся на месте." @(, @('old', 'Играть без обновления'))
    $sh = New-Shared; $clock = [Diagnostics.Stopwatch]::StartNew(); $speed = @{ t = 0.0; b = 0L; v = 0.0 }; $work = @(Start-Work $Fetch ($list | Sort-Object { - $_.size }) $sh 6)
    Wait-Work $work $sh { param($b) $s = $clock.Elapsed.TotalSeconds; if ($s - $speed.t -ge 1) { $speed.v = [Math]::Max(0.0, ($b - $speed.b) / ($s - $speed.t)); $speed.t = $s; $speed.b = $b }; Progress ($b / [Math]::Max(1, $all)) "$(MB $b) из $(MB $all)$(if ($speed.v -gt 1024) { ' · ' + (MB $speed.v) + '/с' })" }
    if ($ui -and $ui.choice) { Say "Игрок отложил обновление. Запускаю $Now."; Quit 0 }
    foreach ($k in @($sh.bad.Keys)) { Log "Не скачался $(($list | Where-Object { $_.sha -eq $k } | Select-Object -First 1).name): $($sh.bad[$k])" }
    if ($useZip -and [IO.File]::Exists("$tmp\$($latest.zip.sha256)")) { Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem; $z = [IO.Compression.ZipFile]::OpenRead("$tmp\$($latest.zip.sha256)"); try { foreach ($m in $mineList) { if ([IO.File]::Exists($m.file)) { continue }; $e = $z.GetEntry('overrides/' + $m.name); if (-not $e) { continue }; [IO.Compression.ZipFileExtensions]::ExtractToFile($e, "$($m.file).part", $true); if ((Hash "$($m.file).part") -eq $m.sha) { [IO.File]::SetLastWriteTimeUtc("$($m.file).part", [DateTime]::UtcNow); Move-File "$($m.file).part" $m.file }; Pump } } finally { $z.Dispose() } }
    $list = @(& $useful | Where-Object { $_.must }); if (-not $list.Count) { break }; if ($useZip -or -not $latest.zip -or -not @($list | Where-Object { $_.own }).Count) { break }; $useZip = $true; $mineList = @($list | Where-Object { $_.own }); Log 'Свои файлы по одному не скачались, беру архив выпуска' }
  $list = @(& $useful | Where-Object { $_.must }); if ($list.Count) { $why = @($sh.bad.Values)[0]; Stop-Old "Не скачалось: $(Plural $list.Count 'файл' 'файла' 'файлов')$(if ($why) { " ($why)" })." }

  # --- слияние настроек, опись работ
  if ($ui) { $ui.locked = $true }; Show-Ui $what 'Заменяю файлы. Не выключайте компьютер.'; DropDir (P 'updater/tmp/ready'); [void][IO.Directory]::CreateDirectory((P 'updater/tmp/ready')); $jobs = New-Object Collections.Generic.List[string]; $jobs.Add("#`t$Now"); $n = 0; $uses = @{}; foreach ($x in $plan.put) { $uses[$x.row.sha]++ }; foreach ($x in $plan.merge) { $uses[$x.row.sha]++ }
  foreach ($x in $plan.merge) { $p = $x.row.path; $cur = P $p; $m = $null; $ready = P "updater/tmp/ready/$n"
    try { $bytes = [IO.File]::ReadAllBytes($cur); $bom = $bytes.Length -gt 2 -and $bytes[0] -eq 239 -and $bytes[1] -eq 187; $m = Merge-Config $p ([IO.File]::ReadAllText("$tmp\$($x.old.sha)")) ([IO.File]::ReadAllText($cur)) ([IO.File]::ReadAllText("$tmp\$($x.row.sha)")) } catch { Log "$p — вы меняли этот файл, изменения сборки не внесены ($($_.Exception.Message))"; $plan.notes += "$p — ваш файл оставлен, изменения сборки не внесены" }
    if ($m) { foreach ($k in $m.mine) { $plan.notes += "$p — оставлено ваше значение: $k" }; [IO.File]::WriteAllText($ready, $m.text, (New-Object Text.UTF8Encoding $bom)); $f = New-Object IO.FileInfo $ready; $plan.state.Add("$p`t$($f.Length)`t$($f.LastWriteTimeUtc.Ticks)`t$(Hash $ready)`t$p"); $jobs.Add("put`t$p`t$n`t1"); $n++ } else { $f = New-Object IO.FileInfo $cur; $plan.state.Add("$p`t$($f.Length)`t$($f.LastWriteTimeUtc.Ticks)`t$(Hash $cur)`t$p") } }
  foreach ($x in $plan.put) { $s = $x.row.sha; $ready = P "updater/tmp/ready/$n"; if (--$uses[$s] -gt 0) { [IO.File]::Copy("$tmp\$s", $ready) } else { Move-File "$tmp\$s" $ready }; $f = New-Object IO.FileInfo $ready; $plan.state.Add("$($x.target)`t$($f.Length)`t$($f.LastWriteTimeUtc.Ticks)`t$s`t$($x.row.path)"); $jobs.Add("put`t$($x.target)`t$n`t$([int]$x.keep)"); $n++; if ($n % 200 -eq 0) { Pump } }
  foreach ($k in $plan.del.Keys) { $jobs.Add("del`t$k`t-`t$([int]$plan.del[$k])") }
  [IO.File]::WriteAllText("$Up\tmp\state.tsv", ("#version`t$($latest.version)`n#tag`t$tag`n" + ($plan.state -join "`n") + "`n"), $utf8); [IO.File]::WriteAllText("$Up\tmp\files.tsv", $newText, $utf8)
  if (Test-Game) { Send-Toast 'Игра запустилась, пока шла загрузка. Обновление поставится при следующем запуске.'; Quit 0 }
  DropDir (P 'updater/undo'); [IO.File]::WriteAllText("$Up\tmp\apply.tsv", (($jobs -join "`n") + "`n"), $utf8); Move-File "$Up\tmp\apply.tsv" "$Up\apply.tsv"   # с этой строки работа доводится до конца
  try { Invoke-Apply } catch { if ($ui) { $ui.locked = $false }; Log "Замена не удалась: $($_.Exception.Message)"; Stop-Old 'Один из файлов занят другой программой. Всё возвращено как было.' }
  foreach ($s in $plan.notes) { Log $s }; Say "$(if ($Now -eq $latest.version) { "Версия $Now восстановлена" } else { "Обновлено: $Now → $($latest.version)" }). Файлов заменено $($plan.put.Count), настроек дополнено $($plan.merge.Count), убрано $($plan.del.Count)."
  if ($ui) { $ui.locked = $false; $k = @($plan.notes).Count; Show-Ui "Готово: версия $($latest.version)" $(if ($k) { "Запускаю игру. Ваши изменения сохранены, подробности в updater\updater.log." } else { 'Запускаю игру.' }) @() $false; $t = [Diagnostics.Stopwatch]::StartNew(); while ($t.ElapsedMilliseconds -lt $(if ($k) { 3500 } else { 1500 }) -and -not $ui.choice) { Pump; Start-Sleep -Milliseconds 40 } }
  Quit 0
} catch { $e = $_; Log "Ошибка: $($e.Exception.Message) [строка $($e.InvocationInfo.ScriptLineNumber)]"; if ($ui) { $ui.locked = $false }; try { Stop-Old "Обновление прервалось: $($e.Exception.Message.TrimEnd('.'))." } catch { exit 0 } }
