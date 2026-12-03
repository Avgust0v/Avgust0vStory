# AvgustovStory 1.3.0 (25.11.2026): перенос карты и личных данных из старой версии сборки в новую.
# Запускается файлом "Perenos-karty.bat" из папки игры новой версии. Карта FTB Chunks (с метками), список серверов,
# закладки JEI и скриншоты хранятся у каждого игрока в папке экземпляра, а не на сервере, поэтому новая версия,
# поставленная отдельным экземпляром, начинается с пустой картой. Старая папка не меняется. Прежняя карта новой версии
# сохраняется в local\ftbchunks.backup-<дата>.
# 1.4.1 (03.12.2026): карта склеивается, а не копируется «свежий файл поверх». Если в новую версию уже заходили, у неё
# свои, более новые индексы карты (dimension.regions — список регионов, block_map.txt и biome_map.txt — палитры), и
# прежний скрипт оставлял их, а старые регионы игра не видела (у владельца и одного из друзей карта «не перенеслась»).
# Теперь индексы и метки объединяются, регионы, которые есть в обеих версиях, склеиваются почанково: из каждой
# берётся более свежий чанк (по времени из chunks.dat).
# Для проверки без окон: -OldDir <папка> -NewDir <папка> -NoGui
param([string]$OldDir, [string]$NewDir, [switch]$NoGui)

$ErrorActionPreference = 'Stop'
if (-not $NoGui) { Add-Type -AssemblyName System.Windows.Forms }

Add-Type -ReferencedAssemblies System.Drawing, System.IO.Compression -TypeDefinition @'
using System; using System.IO; using System.IO.Compression; using System.Collections.Generic;
using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
// Регион FTB Chunks: XXXXX-ZZZZZ.zip (координата региона + 60000, hex) с chunks.dat и картинками 512x512
// (data, blocks, grass, foliage, water). chunks.dat: байт 0, байт версии, short число чанков, затем по 11 байт на чанк:
// версия, x, z (0..31 в регионе), long время изменения. Чанк (x, z) — квадрат 16x16 в точке (x*16, z*16).
public static class AvgMap {
  static List<KeyValuePair<string, byte[]>> ReadZip(string path) {
    var list = new List<KeyValuePair<string, byte[]>>();
    using (var fs = File.OpenRead(path)) using (var za = new ZipArchive(fs, ZipArchiveMode.Read))
      foreach (var e in za.Entries) using (var s = e.Open()) using (var ms = new MemoryStream()) { s.CopyTo(ms); list.Add(new KeyValuePair<string, byte[]>(e.FullName, ms.ToArray())); }
    return list;
  }
  static void WriteZip(string path, List<KeyValuePair<string, byte[]>> list) {
    string tmp = path + ".tmp";
    using (var fs = new FileStream(tmp, FileMode.Create)) using (var za = new ZipArchive(fs, ZipArchiveMode.Create))
      foreach (var kv in list) { var e = za.CreateEntry(kv.Key, CompressionLevel.Optimal); using (var s = e.Open()) s.Write(kv.Value, 0, kv.Value.Length); }
    File.Copy(tmp, path, true); File.Delete(tmp);
  }
  static byte[] Get(List<KeyValuePair<string, byte[]>> z, string name) { foreach (var kv in z) if (kv.Key == name) return kv.Value; return null; }
  static Dictionary<int, byte[]> Chunks(byte[] c) {
    var d = new Dictionary<int, byte[]>(); int n = (c[2] << 8) | c[3];
    for (int i = 0; i < n && 4 + i * 11 + 11 <= c.Length; i++) { var e = new byte[11]; Array.Copy(c, 4 + i * 11, e, 0, 11); d[e[1] * 32 + e[2]] = e; }
    return d;
  }
  static long Mod(byte[] e) { long t = 0; for (int i = 3; i < 11; i++) t = (t << 8) | e[i]; return t; }
  public static bool Same(string a, string b) {
    var fa = new FileInfo(a); var fb = new FileInfo(b); if (fa.Length != fb.Length) return false;
    byte[] x = File.ReadAllBytes(a), y = File.ReadAllBytes(b); for (int i = 0; i < x.Length; i++) if (x[i] != y[i]) return false; return true;
  }
  // Склеивает регион из старой версии в одноимённый регион новой. Возвращает число чанков, взятых из старой (0 — файл не менялся).
  public static int MergeRegion(string oldZip, string newZip) {
    var oz = ReadZip(oldZip); var nz = ReadZip(newZip);
    byte[] ocd = Get(oz, "chunks.dat"), ncd = Get(nz, "chunks.dat");
    if (ocd == null || ncd == null || ncd.Length < 4) return 0;
    var oc = Chunks(ocd); var nc = Chunks(ncd); var take = new List<int>();
    foreach (var kv in oc) { byte[] ne; if (!nc.TryGetValue(kv.Key, out ne) || Mod(kv.Value) > Mod(ne)) take.Add(kv.Key); }
    if (take.Count == 0) return 0;
    var result = new List<KeyValuePair<string, byte[]>>();
    foreach (var kv in nz) {
      if (kv.Key == "chunks.dat") {
        var all = new SortedDictionary<int, byte[]>(nc); foreach (int k in take) all[k] = oc[k];
        var ms = new MemoryStream(); ms.WriteByte(ncd[0]); ms.WriteByte(ncd[1]); ms.WriteByte((byte)(all.Count >> 8)); ms.WriteByte((byte)all.Count);
        foreach (var e in all.Values) ms.Write(e, 0, 11);
        result.Add(new KeyValuePair<string, byte[]>(kv.Key, ms.ToArray()));
      } else if (kv.Key.EndsWith(".png")) {
        byte[] op = Get(oz, kv.Key);
        result.Add(new KeyValuePair<string, byte[]>(kv.Key, op == null ? kv.Value : CopyChunks(op, kv.Value, take)));
      } else result.Add(kv);
    }
    WriteZip(newZip, result);
    return take.Count;
  }
  static byte[] CopyChunks(byte[] from, byte[] to, List<int> take) {
    using (var fms = new MemoryStream(from)) using (var tms = new MemoryStream(to)) using (var fb = new Bitmap(fms)) using (var tb = new Bitmap(tms)) {
      if (fb.Width != tb.Width || fb.Height != tb.Height) return to;
      var rect = new Rectangle(0, 0, tb.Width, tb.Height);
      var fd = fb.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
      var td = tb.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
      var fa = new byte[fd.Stride * fd.Height]; var ta = new byte[td.Stride * td.Height];
      Marshal.Copy(fd.Scan0, fa, 0, fa.Length); Marshal.Copy(td.Scan0, ta, 0, ta.Length);
      foreach (int k in take) {
        int cx = k / 32, cz = k % 32; if (cx * 16 + 16 > tb.Width) continue;
        for (int y = 0; y < 16; y++) { int row = cz * 16 + y; if (row >= tb.Height) break; Array.Copy(fa, row * fd.Stride + cx * 64, ta, row * td.Stride + cx * 64, 64); }
      }
      Marshal.Copy(ta, 0, td.Scan0, ta.Length);
      fb.UnlockBits(fd); tb.UnlockBits(td);
      using (var o = new MemoryStream()) { tb.Save(o, ImageFormat.Png); return o.ToArray(); }
    }
  }
  static byte[] Inflate(byte[] z) {
    using (var ms = new MemoryStream(z, 2, z.Length - 2)) using (var ds = new DeflateStream(ms, CompressionMode.Decompress)) using (var o = new MemoryStream()) { ds.CopyTo(o); return o.ToArray(); }
  }
  static byte[] Deflate(byte[] raw) {
    var o = new MemoryStream(); o.WriteByte(0x78); o.WriteByte(0x9C);
    using (var ds = new DeflateStream(o, CompressionMode.Compress, true)) ds.Write(raw, 0, raw.Length);
    uint a = 1, b = 0; foreach (byte x in raw) { a = (a + x) % 65521; b = (b + a) % 65521; }
    uint ad = (b << 16) | a; o.WriteByte((byte)(ad >> 24)); o.WriteByte((byte)(ad >> 16)); o.WriteByte((byte)(ad >> 8)); o.WriteByte((byte)ad);
    return o.ToArray();
  }
  // dimension.regions (zlib): байт 0, байт версии, short число, затем пары байт x, z. Объединяет старый и новый списки
  // и добавляет регионы, файлы которых лежат в папке. Возвращает, сколько регионов добавилось к списку новой версии.
  public static int MergeRegionIndex(string oldFile, string newFile, string[] zipNames) {
    byte[] nr = File.Exists(newFile) ? Inflate(File.ReadAllBytes(newFile)) : null;
    byte[] or = File.Exists(oldFile) ? Inflate(File.ReadAllBytes(oldFile)) : null;
    byte[] head = nr ?? or ?? new byte[] { 0, 1, 0, 0 };
    var list = new List<int>(); var seen = new HashSet<int>();
    foreach (var r in new byte[][] { nr, or }) {
      if (r == null || r.Length < 4) continue; int n = (r[2] << 8) | r[3];
      for (int i = 0; i < n && 5 + i * 2 < r.Length; i++) { int k = (r[4 + i * 2] << 8) | r[5 + i * 2]; if (seen.Add(k)) list.Add(k); }
    }
    int before = 0;
    if (nr != null) { var s0 = new HashSet<int>(); int n0 = (nr[2] << 8) | nr[3]; for (int i = 0; i < n0 && 5 + i * 2 < nr.Length; i++) s0.Add((nr[4 + i * 2] << 8) | nr[5 + i * 2]); before = s0.Count; }
    foreach (var name in zipNames) {
      var p = Path.GetFileNameWithoutExtension(name).Split('-'); if (p.Length != 2 || p[0].Length != 5 || p[1].Length != 5) continue;
      int x, z; try { x = Convert.ToInt32(p[0], 16) - 60000; z = Convert.ToInt32(p[1], 16) - 60000; } catch { continue; }
      if (x < -128 || x > 127 || z < -128 || z > 127) continue;
      int k = ((x & 255) << 8) | (z & 255); if (seen.Add(k)) list.Add(k);
    }
    var raw = new byte[4 + list.Count * 2]; raw[0] = head[0]; raw[1] = head[1]; raw[2] = (byte)(list.Count >> 8); raw[3] = (byte)list.Count;
    for (int i = 0; i < list.Count; i++) { raw[4 + i * 2] = (byte)(list[i] >> 8); raw[5 + i * 2] = (byte)list[i]; }
    File.WriteAllBytes(newFile, Deflate(raw));
    return list.Count - before;
  }
}
'@

function Say([string]$text, [string]$kind = 'Information') {
  if ($NoGui) { Write-Output $text; return }
  [void][System.Windows.Forms.MessageBox]::Show($text, 'AvgustovStory: перенос карты', 'OK', $kind)
}
function Ask([string]$text) {
  if ($NoGui) { return $true }
  return [System.Windows.Forms.MessageBox]::Show($text, 'AvgustovStory: перенос карты', 'OKCancel', 'Question') -eq 'OK'
}
# Папка игры: та, где лежат mods и config. Лаунчеры вроде Prism держат её внутри экземпляра (.minecraft или minecraft).
function Find-GameDir([string]$dir) {
  if (-not $dir -or -not (Test-Path -LiteralPath $dir)) { return $null }
  foreach ($c in @($dir, (Join-Path $dir '.minecraft'), (Join-Path $dir 'minecraft'))) {
    if ((Test-Path -LiteralPath (Join-Path $c 'mods')) -and (Test-Path -LiteralPath (Join-Path $c 'config'))) { return (Resolve-Path -LiteralPath $c).Path }
  }
  return $null
}
# Копирует дерево папок, не трогая источник: новых файлов кладёт все, одноимённые заменяет, только если в источнике свежее.
function Merge-Tree([string]$from, [string]$to) {
  $n = 0
  if (-not (Test-Path -LiteralPath $from)) { return 0 }
  foreach ($f in Get-ChildItem -LiteralPath $from -Recurse -File) {
    $rel = $f.FullName.Substring($from.Length).TrimStart('\')
    $dst = Join-Path $to $rel
    if ((Test-Path -LiteralPath $dst) -and ((Get-Item -LiteralPath $dst).LastWriteTimeUtc -ge $f.LastWriteTimeUtc)) { continue }
    $parent = Split-Path -Parent $dst
    if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
    Copy-Item -LiteralPath $f.FullName -Destination $dst -Force
    $n++
  }
  return $n
}
$utf8 = New-Object System.Text.UTF8Encoding $false
# Объединяет строки текстовых индексов. -ByKey: ключ — первое слово ("#BB6E56 minecraft:acacia_leaves"), иначе вся строка.
function Merge-Lines([string]$from, [string]$to, [switch]$ByKey) {
  $have = New-Object 'System.Collections.Generic.HashSet[string]'
  $lines = New-Object 'System.Collections.Generic.List[string]'
  foreach ($l in [IO.File]::ReadAllLines($to)) { if ($l.Trim()) { [void]$have.Add($(if ($ByKey) { ($l -split ' ', 2)[0] } else { $l })); $lines.Add($l) } }
  $n = 0
  foreach ($l in [IO.File]::ReadAllLines($from)) {
    if (-not $l.Trim()) { continue }
    if ($have.Add($(if ($ByKey) { ($l -split ' ', 2)[0] } else { $l }))) { $lines.Add($l); $n++ }
  }
  if ($n) { [IO.File]::WriteAllLines($to, $lines, $utf8) }
  return $n
}
# Метки: добавляет старые, которых нет в новой версии (по имени и типу; одноимённая метка новой версии остаётся).
function Merge-Waypoints([string]$from, [string]$to) {
  $o = [IO.File]::ReadAllText($from, $utf8) | ConvertFrom-Json
  $nw = [IO.File]::ReadAllText($to, $utf8) | ConvertFrom-Json
  $keys = New-Object 'System.Collections.Generic.HashSet[string]'
  foreach ($w in @($nw.waypoints)) { if ($w) { [void]$keys.Add("$($w.name)|$($w.type)") } }
  $add = @(@($o.waypoints) | Where-Object { $_ -and -not $keys.Contains("$($_.name)|$($_.type)") })
  if ($add.Count -eq 0) { return 0 }
  $all = New-Object System.Collections.ArrayList
  foreach ($w in @($nw.waypoints) + $add) { if ($w) { [void]$all.Add($w) } }
  $nw.waypoints = $all
  [IO.File]::WriteAllText($to, (ConvertTo-Json -InputObject $nw -Depth 10 -Compress), $utf8)
  return $add.Count
}
# Карта FTB Chunks: склеивает старую карту с картой новой версии (подробности — в шапке файла).
function Merge-FtbMap([string]$from, [string]$to) {
  $r = @{ files = 0; regions = 0; chunks = 0; marks = 0 }
  foreach ($f in Get-ChildItem -LiteralPath $from -Recurse -File) {
    $rel = $f.FullName.Substring($from.Length).TrimStart('\')
    $dst = Join-Path $to $rel
    $parent = Split-Path -Parent $dst
    if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
    if (-not (Test-Path -LiteralPath $dst)) { Copy-Item -LiteralPath $f.FullName -Destination $dst -Force; $r.files++; continue }
    if ($f.Name -match '^[0-9A-Fa-f]{5}-[0-9A-Fa-f]{5}\.zip$') {
      if ([AvgMap]::Same($f.FullName, $dst)) { continue }
      try { $k = [AvgMap]::MergeRegion($f.FullName, $dst) } catch { $k = 0 }
      if ($k -gt 0) { $r.regions++; $r.chunks += $k }
    } elseif ($f.Name -eq 'dimension.regions') {
      continue  # ниже, когда все регионы на месте
    } elseif ($f.Name -match '^(block|biome)_map\.txt$') {
      [void](Merge-Lines $f.FullName $dst -ByKey)
    } elseif ($f.Name -eq 'dimensions.txt') {
      [void](Merge-Lines $f.FullName $dst)
    } elseif ($f.Name -eq 'waypoints.json') {
      try { $r.marks += Merge-Waypoints $f.FullName $dst } catch { }
    } elseif ($f.LastWriteTimeUtc -gt (Get-Item -LiteralPath $dst).LastWriteTimeUtc) {
      Copy-Item -LiteralPath $f.FullName -Destination $dst -Force; $r.files++
    }
  }
  foreach ($ri in Get-ChildItem -LiteralPath $from -Recurse -File -Filter 'dimension.regions') {
    $dir = Split-Path -Parent (Join-Path $to $ri.FullName.Substring($from.Length).TrimStart('\'))
    $zips = [string[]]@(Get-ChildItem -LiteralPath $dir -File -Filter '*.zip' | ForEach-Object { $_.Name })
    [void][AvgMap]::MergeRegionIndex($ri.FullName, (Join-Path $dir 'dimension.regions'), $zips)
  }
  return $r
}

try {
  if (-not $NewDir) { $NewDir = Split-Path -Parent $PSScriptRoot }
  $new = Find-GameDir $NewDir
  if (-not $new) { Say "Не нашёл папку игры новой версии рядом со скриптом:`n$NewDir`n`nЗапустите Perenos-karty.bat из папки игры новой версии (там, где папки mods и config)." 'Error'; exit 1 }

  if (-not (Ask "Скрипт перенесёт из старой версии сборки в эту:`n`n- карту FTB Chunks вместе с метками;`n- список серверов;`n- закладки JEI;`n- скриншоты.`n`nЕсли в новую версию уже заходили, карты склеятся: ничего из новой не пропадёт. Старая папка не изменится.`n`nПеред продолжением закройте игру — обе версии.`n`nДальше выберите папку старой версии.")) { exit 0 }

  if (-not $OldDir) {
    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
    $dlg.Description = 'Папка СТАРОЙ версии AvgustovStory (в ней есть папки mods и config)'
    $dlg.SelectedPath = Split-Path -Parent $new
    if ($dlg.ShowDialog() -ne 'OK') { exit 0 }
    $OldDir = $dlg.SelectedPath
  }
  $old = Find-GameDir $OldDir
  if (-not $old) { Say "В выбранной папке нет папок mods и config:`n$OldDir`n`nВыберите папку старой версии сборки." 'Error'; exit 1 }
  if ($old -eq $new) { Say 'Выбрана та же папка, что и у новой версии. Выберите папку старой версии.' 'Error'; exit 1 }

  $report = @()
  # 1. Карта FTB Chunks и метки
  $oldMap = Join-Path $old 'local\ftbchunks'; $newMap = Join-Path $new 'local\ftbchunks'
  if (Test-Path -LiteralPath $oldMap) {
    if (Test-Path -LiteralPath $newMap) {
      $bak = "$newMap.backup-" + (Get-Date -Format 'yyyy-MM-dd_HH-mm-ss')
      Copy-Item -LiteralPath $newMap -Destination $bak -Recurse -Force
      $report += "Прежняя карта этой версии сохранена: local\" + (Split-Path -Leaf $bak)
    }
    $m = Merge-FtbMap $oldMap $newMap
    $report += "Карта FTB Chunks: файлов добавлено — $($m.files), регионов склеено — $($m.regions) (чанков из старой версии — $($m.chunks)), меток добавлено — $($m.marks)"
  } else { $report += 'Карта FTB Chunks: в старой версии её нет.' }
  # 2. Список серверов
  $oldSrv = Join-Path $old 'servers.dat'; $newSrv = Join-Path $new 'servers.dat'
  if (Test-Path -LiteralPath $oldSrv) {
    if (Test-Path -LiteralPath $newSrv) { Copy-Item -LiteralPath $newSrv -Destination "$newSrv.bak" -Force }
    Copy-Item -LiteralPath $oldSrv -Destination $newSrv -Force
    $report += 'Список серверов перенесён' + $(if (Test-Path -LiteralPath "$newSrv.bak") { ' (прежний — servers.dat.bak).' } else { '.' })
  }
  # 3. Закладки JEI (общие и по мирам)
  $oldJei = Join-Path $old 'config\jei'; $newJei = Join-Path $new 'config\jei'
  # только закладки: настройки JEI новой версии (jei-client.ini и др.) не трогаем
  $j = 0
  $ob = Join-Path $oldJei 'bookmarks.ini'; $nb = Join-Path $newJei 'bookmarks.ini'
  if ((Test-Path -LiteralPath $ob) -and (-not (Test-Path -LiteralPath $nb) -or (Get-Item -LiteralPath $nb).LastWriteTimeUtc -lt (Get-Item -LiteralPath $ob).LastWriteTimeUtc)) {
    if (-not (Test-Path -LiteralPath $newJei)) { New-Item -ItemType Directory -Path $newJei -Force | Out-Null }
    Copy-Item -LiteralPath $ob -Destination $nb -Force; $j++
  }
  $j += Merge-Tree (Join-Path $oldJei 'world') (Join-Path $newJei 'world')
  if ($j -gt 0) { $report += "Закладки JEI: файлов перенесено — $j" }
  # 4. Скриншоты
  $s = Merge-Tree (Join-Path $old 'screenshots') (Join-Path $new 'screenshots')
  if ($s -gt 0) { $report += "Скриншоты: перенесено — $s" }

  Say ("Готово.`n`n" + ($report -join "`n") + "`n`nМожно запускать игру.")
} catch {
  Say ("Перенос прервался с ошибкой:`n" + $_.Exception.Message + "`n`nСтарая папка не тронута.") 'Error'
  exit 1
}
