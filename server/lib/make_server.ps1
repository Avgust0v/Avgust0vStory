# Собирает папку сервера AvgustovStory: настройки и скрипты лежат рядом (files), моды берутся из установленной сборки, NeoForge — с его сайта.
# Повторный запуск на той же папке обновляет сервер: мир, server.properties и списки игроков не трогаются.
# Без вопросов: make_server.cmd -Game <папка игры> -Out <папка сервера> -License yes|no [-Players ник,ник] [-Eula] [-Memory 10] [-Java <java.exe>]
param([string]$Game, [string]$Out, [ValidateSet('', 'yes', 'no')][string]$License = '', [string]$Players = '', [switch]$Eula, [int]$Memory = 0, [string]$Java = '', [switch]$NoInstall)
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8; [Console]::InputEncoding = [Text.Encoding]::UTF8 } catch {}
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072
$Here = Split-Path $PSScriptRoot; $Quiet = [bool]$Out; $Utf = New-Object Text.UTF8Encoding $false
function Say($t, $c = 'Gray') { Write-Host $t -ForegroundColor $c }
function Stop-Work($t) { Say ''; Say $t 'Red'; exit 1 }
function Ask($t) { if ($Quiet) { return '' }; Write-Host "$t " -NoNewline -ForegroundColor Cyan; $a = Read-Host; if ($a) { $a.Trim().Trim('"') } else { '' } }
function Sha($f) { $s = [Security.Cryptography.SHA256]::Create(); $h = [IO.File]::OpenRead($f); try { -join ($s.ComputeHash($h) | ForEach-Object { $_.ToString('x2') }) } finally { $h.Dispose(); $s.Dispose() } }
function Full($root, $rel) { [IO.Path]::Combine($root, $rel.Replace('/', '\')) }
Add-Type -AssemblyName System.IO.Compression.FileSystem
function Is-Game($d) { $d -and (Test-Path -LiteralPath "$d\mods") -and @(Get-ChildItem -LiteralPath "$d\mods" -Filter 'avgustov_village*.jar' -ErrorAction SilentlyContinue).Count -gt 0 }

# ---- что должно оказаться на сервере
$info = Get-Content -LiteralPath "$PSScriptRoot\server.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$rows = @(Get-Content -LiteralPath "$PSScriptRoot\files.tsv" -Encoding UTF8 | Where-Object { $_ -and $_[0] -ne '#' } | ForEach-Object { $c = $_.Split("`t"); [pscustomobject]@{ class = $c[0]; size = [long]$c[1]; sha = $c[2]; path = $c[3]; url = $c[4] } })
Say "AvgustovStory $($info.version): папка сервера" 'Yellow'; Say ''

# ---- папка игры: из неё берутся моды
if (-not $Game) {
  $u = $env:USERPROFILE; $a = $env:APPDATA
  $look = @("$u\.minecraftx\instances\*", "$a\.minecraftx\instances\*", "$u\curseforge\minecraft\Instances\*", "$a\PrismLauncher\instances\*\.minecraft", "$a\PrismLauncher\instances\*\minecraft", "$a\ModrinthApp\profiles\*")
  $found = @((Split-Path $Here), (Split-Path (Split-Path $Here))) + @($look | ForEach-Object { Get-Item $_ -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName } }) | Where-Object { Is-Game $_ } | Select-Object -Unique
  $found = @($found)
  if ($found.Count -eq 1) { $Game = $found[0]; Say "Сборка нашлась: $Game" }
  elseif ($found.Count) { Say 'Нашлось несколько установленных сборок:'; for ($i = 0; $i -lt $found.Count; $i++) { Say "  $($i + 1). $($found[$i])" }
    $n = 0; if (-not [int]::TryParse((Ask 'Из какой брать моды? Номер (Enter — первая):'), [ref]$n) -or $n -lt 1 -or $n -gt $found.Count) { $n = 1 }; $Game = $found[$n - 1] }
  else { Say 'Установленная сборка сама не нашлась. В лаунчере откройте папку экземпляра (в ней лежат mods и config) и скопируйте её адрес.'; $Game = Ask 'Адрес папки:' }
}
if (-not (Is-Game $Game)) { Stop-Work "В папке «$Game» нет сборки AvgustovStory. Сначала установите её через лаунчер и один раз запустите." }

# ---- куда класть
if (-not $Out) { $def = "$env:SystemDrive\AvgustovStory-Server"; Say ''; Say "Сервер появится здесь: $def"; $Out = Ask 'Enter — согласиться, или впишите другую папку (для обновления — папку старого сервера):'; if (-not $Out) { $Out = $def } }
$Out = [IO.Path]::GetFullPath($Out).TrimEnd('\')
$long = ($rows | ForEach-Object { $_.path.Length } | Measure-Object -Maximum).Maximum; if ($Out.Length + $long -gt 250) { Stop-Work "Слишком длинный путь: «$Out». Windows не примет часть файлов. Выберите папку поближе к корню диска, например $env:SystemDrive\AvgustovStory-Server." }
if (Is-Game $Out) { if (Test-Path -LiteralPath "$Out\options.txt") { Stop-Work 'Это папка игры. Серверу нужна своя папка.' } }
$state = Join-Path $Out 'avgustov_server.tsv'; $old = @{}; $update = Test-Path -LiteralPath $state
if ($update) { Get-Content -LiteralPath $state -Encoding UTF8 | Where-Object { $_ -and $_[0] -ne '#' } | ForEach-Object { $c = $_.Split("`t"); $old[$c[1]] = $c[0] } }
elseif ((Test-Path -LiteralPath $Out) -and @(Get-ChildItem -LiteralPath $Out -Force).Count) { Stop-Work "Папка «$Out» не пустая, и это не сервер, собранный этой программой. Выберите пустую." }
New-Item -ItemType Directory -Force $Out | Out-Null
if (Test-Path -LiteralPath "$Out\logs\latest.log") { try { [IO.File]::Open("$Out\logs\latest.log", 'Open', 'ReadWrite', 'None').Dispose() } catch { Stop-Work 'Сервер сейчас работает. Остановите его командой stop и запустите программу ещё раз.' } }

# ---- вопросы (только при первой сборке)
$nicks = @()
if (-not (Test-Path -LiteralPath "$Out\server.properties")) {
  Say ''
  if (-not $License) { $License = if ((Ask 'У всех игроков лицензионный Minecraft? (да/нет):') -match '^(да|д|y|yes)$') { 'yes' } else { 'no' } }
  if ($License -eq 'no') {
    if (-not $Players) { Say 'Без лицензии сервер не проверяет, кто заходит, поэтому пускаем только своих.'; $Players = Ask 'Ники игроков через запятую, буква в букву:' }
    $nicks = @($Players.Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    $bad = @($nicks | Where-Object { $_ -notmatch '^[A-Za-z0-9_]{1,16}$' }); if ($bad.Count) { Stop-Work "Такого ника быть не может: $($bad -join ', '). Только латинские буквы, цифры и подчёркивание." }
  }
}

# ---- моды: ищем по содержимому, имена у лаунчеров разные
Say ''; Say 'Ищу моды в установленной сборке...'
$jars = @($rows | Where-Object { $_.class -in 'cf', 'closed' }); $need = @{}; foreach ($r in $jars) { $need[$r.sha] = $r }; $sizes = @{}; foreach ($r in $jars) { $sizes[$r.size] = 1 }
$have = @{}; $down = Join-Path $env:USERPROFILE 'Downloads'
foreach ($d in @("$Out\mods", "$Game\mods", $down)) { foreach ($f in @(Get-ChildItem -LiteralPath $d -File -ErrorAction SilentlyContinue)) { if ($sizes.ContainsKey($f.Length)) { $h = Sha $f.FullName; if ($need.ContainsKey($h) -and -not $have.ContainsKey($h)) { $have[$h] = $f.FullName } } } }
$tmp = Join-Path $Out '.download'; $lost = @()
$miss = @($jars | Where-Object { -not $have.ContainsKey($_.sha) })
if ($miss.Count) { New-Item -ItemType Directory -Force $tmp | Out-Null; $n = 0
  foreach ($r in $miss) { $n++
    if ($r.class -eq 'closed') { $lost += $r; continue }
    $to = Join-Path $tmp ([IO.Path]::GetFileName($r.path)); Say "  скачиваю $n из $($miss.Count): $([IO.Path]::GetFileName($r.path))"
    for ($t = 0; $t -lt 3 -and -not $have.ContainsKey($r.sha); $t++) { try { Invoke-WebRequest -UseBasicParsing -Uri $r.url -OutFile $to; if ((Sha $to) -eq $r.sha) { $have[$r.sha] = $to } } catch { Start-Sleep 2 } }
    if (-not $have.ContainsKey($r.sha)) { $lost += $r } } }
if ($lost.Count) { Say ''; Say 'Этих модов в сборке нет. Их авторы разрешают скачивать только со своей страницы, или страница не ответила:' 'Yellow'
  foreach ($r in $lost) { Say "  $([IO.Path]::GetFileName($r.path))"; Say "    $($r.url)" 'White' }
  Stop-Work 'Проще всего запустить сборку в лаунчере, чтобы он докачал моды. Либо скачайте эти файлы в «Загрузки». Потом запустите программу ещё раз.' }
Say "Моды на месте: $($jars.Count + @($rows | Where-Object { $_.class -eq 'own' -and $_.path -like 'mods/*' }).Count)." 'Green'

# ---- раскладываем: файл меняется, только если его изменила сборка; прежний уходит в backup
$back = Join-Path $Out ("backup\{0:yyyy-MM-dd_HH-mm}" -f (Get-Date)); $kept = New-Object Collections.Generic.List[string]; $put = 0; $gone = 0; $new = New-Object Collections.Generic.List[string]; $names = @{}
function Save-Old($rel) { $f = Full $Out $rel; $b = Full $back $rel; New-Item -ItemType Directory -Force (Split-Path $b) | Out-Null; Move-Item -LiteralPath $f -Destination $b -Force }
$zip = [IO.Compression.ZipFile]::OpenRead("$PSScriptRoot\files.zip"); $inside = @{}; foreach ($e in $zip.Entries) { $inside[$e.FullName] = $e }
foreach ($r in $rows) {
  $names[$r.path] = 1; $new.Add("$($r.sha)`t$($r.path)"); $to = Full $Out $r.path; $there = Test-Path -LiteralPath $to
  if ($there -and $old[$r.path] -eq $r.sha) { continue }
  if ($there) { $h = Sha $to; if ($h -eq $r.sha) { continue }; if ($r.path -notlike 'mods/*' -and $old.ContainsKey($r.path) -and $h -ne $old[$r.path]) { $kept.Add($r.path); Save-Old $r.path } }
  New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null; $put++
  if ($r.class -in 'cf', 'closed') { if ($have[$r.sha] -ne $to) { Copy-Item -LiteralPath $have[$r.sha] -Destination $to -Force } } else { [IO.Compression.ZipFileExtensions]::ExtractToFile($inside[$r.path], $to, $true) }
}
$zip.Dispose()
foreach ($p in @($old.Keys)) { if (-not $names.ContainsKey($p) -and (Test-Path -LiteralPath (Full $Out $p))) { Save-Old $p; $gone++ } }
if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
$new.Insert(0, "# AvgustovStory $($info.version)"); [IO.File]::WriteAllLines($state, $new, $Utf)
Say "Файлов положено: $put, убрано старых: $gone." 'Green'
if ($kept.Count) { Say "Сборка обновила настройки, которые вы меняли. Ваши прежние файлы лежат в $back :" 'Yellow'; $kept | Select-Object -First 20 | ForEach-Object { Say "  $_" } }

# ---- Java 21 и NeoForge
function Java-Ok($j) { if (-not $j -or -not (Test-Path -LiteralPath $j)) { return $false }; $v = (cmd /c "`"$j`" -version 2>&1" | Out-String); $v -match 'version "21[."]' -and $v -match '64-Bit' }
if (-not (Java-Ok $Java)) { $u = $env:USERPROFILE; $a = $env:APPDATA; $c = @()
  if ($env:JAVA_HOME) { $c += "$env:JAVA_HOME\bin\java.exe" }; $w = Get-Command java.exe -ErrorAction SilentlyContinue; if ($w) { $c += $w.Source }
  $c += @("$env:ProgramFiles\Eclipse Adoptium\*\bin\java.exe", "$env:ProgramFiles\Java\*\bin\java.exe", "$env:ProgramFiles\Microsoft\jdk*\bin\java.exe", "$u\.minecraftx\jre\*\bin\java.exe", "$a\.minecraftx\jre\*\bin\java.exe", "$a\PrismLauncher\java\*\bin\java.exe", "$a\.minecraft\runtime\java-runtime-delta\*\*\bin\java.exe", "$u\curseforge\minecraft\Install\runtime\java-runtime-delta\*\*\bin\java.exe") | ForEach-Object { Get-Item $_ -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName } }
  $Java = $c | Where-Object { Java-Ok $_ } | Select-Object -First 1 }
if (-not $Java) { Stop-Work 'Не нашлась Java 21. Поставьте её с https://adoptium.net/temurin/releases/?version=21 (Windows, x64, JRE, файл .msi) и запустите программу ещё раз.' }
Say "Java 21: $Java"
$args1 = "libraries/net/neoforged/neoforge/$($info.neoforge)/win_args.txt"
if (-not $NoInstall -and -not (Test-Path -LiteralPath (Full $Out $args1))) {
  Say "Ставлю NeoForge $($info.neoforge), это пара минут..."; $jar = Join-Path $Out 'neoforge-installer.jar'; $log = Join-Path $Out 'neoforge-installer.log'
  try { Invoke-WebRequest -UseBasicParsing -Uri "https://maven.neoforged.net/releases/net/neoforged/neoforge/$($info.neoforge)/neoforge-$($info.neoforge)-installer.jar" -OutFile $jar } catch { Stop-Work "Сайт NeoForge не ответил: $($_.Exception.Message). Проверьте интернет и запустите программу ещё раз, готовое она не переделывает." }
  if ((Sha $jar) -ne $info.sha256) { Remove-Item -LiteralPath $jar; Stop-Work 'Установщик NeoForge скачался с ошибкой. Запустите программу ещё раз.' }
  $p = Start-Process -FilePath $Java -ArgumentList '-Djava.net.useSystemProxies=true', '-jar', 'neoforge-installer.jar', '--installServer', '.' -WorkingDirectory $Out -Wait -PassThru -WindowStyle Hidden -RedirectStandardOutput $log
  if ($p.ExitCode -ne 0 -or -not (Test-Path -LiteralPath (Full $Out $args1))) { Stop-Work "NeoForge не поставился. Проверьте интернет (VPN тоже может мешать) и запустите программу ещё раз. Подробности: $log" }
  Remove-Item -LiteralPath $jar, $log, "$Out\neoforge-installer.jar.log" -Force -ErrorAction SilentlyContinue; Say 'NeoForge поставлен.' 'Green' }

# ---- личное: только если файла ещё нет
$mem = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
if ($Memory -lt 1) { $Memory = if ($mem -ge 60) { 14 } elseif ($mem -ge 30) { 10 } else { 8 } }
if (-not (Test-Path -LiteralPath "$Out\user_jvm_args.txt") -or (Get-Content -LiteralPath "$Out\user_jvm_args.txt" -Raw) -notmatch '(?m)^\s*-Xmx') { [IO.File]::WriteAllText("$Out\user_jvm_args.txt", "# Память сервера: -Xmx это предел`r`n-Xms4G`r`n-Xmx${Memory}G`r`n", $Utf) }
[IO.File]::WriteAllText("$Out\start.cmd", "@echo off`r`nchcp 65001 >nul`r`ntitle AvgustovStory Server`r`ncd /d `"%~dp0`"`r`nset `"JAVA=$Java`"`r`nif not exist `"%JAVA%`" set `"JAVA=java`"`r`n`"%JAVA%`" @user_jvm_args.txt @$args1 nogui`r`necho.`r`npause`r`n", $Utf)
if (-not (Test-Path -LiteralPath "$Out\server.properties")) {
  $sp = [IO.File]::ReadAllText("$PSScriptRoot\server.properties"); if ($License -eq 'no') { $sp = $sp -replace '(?m)^online-mode=true', 'online-mode=false' }
  if ($License -eq 'no' -and -not $nicks.Count) { $sp = $sp -replace '(?m)^(white-list|enforce-whitelist)=true', '$1=false'; Say 'Ников нет, поэтому белый список выключен: зайти сможет любой, кто знает адрес.' 'Yellow' }
  [IO.File]::WriteAllText("$Out\server.properties", $sp, $Utf)
  if ($nicks.Count) { $m = [Security.Cryptography.MD5]::Create()
    $l = @($nicks | Select-Object -Unique | ForEach-Object { $b = $m.ComputeHash([Text.Encoding]::UTF8.GetBytes("OfflinePlayer:$_")); $b[6] = ($b[6] -band 15) -bor 48; $b[8] = ($b[8] -band 63) -bor 128; $h = -join ($b | ForEach-Object { $_.ToString('x2') })
      "  {`n    `"uuid`": `"$($h.Substring(0,8))-$($h.Substring(8,4))-$($h.Substring(12,4))-$($h.Substring(16,4))-$($h.Substring(20))`",`n    `"name`": `"$_`"`n  }" })
    [IO.File]::WriteAllText("$Out\whitelist.json", "[`n" + ($l -join ",`n") + "`n]`n", $Utf); Say "В белом списке: $(($nicks | Select-Object -Unique) -join ', ')." 'Green' }
}
if (-not (Test-Path -LiteralPath "$Out\eula.txt") -or (Get-Content -LiteralPath "$Out\eula.txt" -Raw) -notmatch 'eula=true') {
  Say ''; Say 'Сервер запустится, только если вы согласны с лицензией Minecraft: https://aka.ms/MinecraftEULA'
  $yes = $Eula -or ((Ask 'Согласны? (да/нет):') -match '^(да|д|y|yes)$'); [IO.File]::WriteAllText("$Out\eula.txt", "# https://aka.ms/MinecraftEULA`r`neula=$(([string][bool]$yes).ToLower())`r`n", $Utf)
  if (-not $yes) { Say 'Хорошо. Передумаете — впишите eula=true в файл eula.txt в папке сервера.' 'Yellow' } }

Say ''; Say $(if ($update) { "Сервер обновлён до $($info.version)." } else { 'Готово.' }) 'Green'
Say "Папка: $Out"; Say 'Запуск на этом компьютере: start.cmd. На хостинг загрузите содержимое папки целиком.'
if ($License -eq 'yes') { Say 'Белый список включён и пока пуст. Когда сервер запустится, впишите в его окно: whitelist add ник' }
if ($mem -lt 24) { Say "На этом компьютере $mem ГБ памяти: сервер и игра вместе сюда не поместятся." 'Yellow' }
Say "Гайд: $($info.guide)"
