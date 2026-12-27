// Собирает папку архива для своего сервера: AvgustovStory-Server-<версия>. Только Node, без пакетов и без скачивания.
//   node build_server.js [--tag v1.13.1] [--list <files.tsv>] [--out dist/server]
// Свои настройки, скрипты и моды из overrides кладутся в архив. Чужие моды не кладутся: в списке остаются их хэши, а сами файлы
// программа make_server берёт из сборки, которую игрок уже поставил через лаунчер.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const die = m => { console.error('ОШИБКА: ' + m); process.exit(1); };
const PACK = path.resolve(__dirname, '..'), SRC = path.join(PACK, 'server'), OVR = path.join(PACK, 'overrides');
const MAN = JSON.parse(fs.readFileSync(path.join(PACK, 'manifest.json'), 'utf8')), TAG = arg('tag', 'v' + MAN.version), VER = TAG.replace(/^v/, '');
const RULES = JSON.parse(fs.readFileSync(path.join(__dirname, 'rules.json'), 'utf8')), NEO = JSON.parse(fs.readFileSync(path.join(SRC, 'neoforge.json'), 'utf8'));
const LIST = path.resolve(arg('list', path.join(__dirname, 'dist', 'files.tsv'))), OUT = path.resolve(arg('out', path.join(__dirname, 'dist', 'server')));
if (!MAN.minecraft.modLoaders.some(l => l.id === 'neoforge-' + NEO.version)) die(`в server/neoforge.json версия ${NEO.version}, а в manifest.json другая`);

const only = fs.readFileSync(path.join(SRC, 'client_only.txt'), 'utf8').split(/\r?\n/).map(s => s.trim()).filter(s => s && s[0] !== '#');
const ids = new Set(only.filter(s => !s.startsWith('file:'))), heads = only.filter(s => s.startsWith('file:')).map(s => s.slice(5).toLowerCase()), used = new Set();
function jarId(f) {
  const b = fs.readFileSync(f); let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) return '';
  for (let i = 0, n = b.readUInt16LE(e + 10), o = b.readUInt32LE(e + 16); i < n; i++) {
    const nl = b.readUInt16LE(o + 28);
    if (b.toString('utf8', o + 46, o + 46 + nl) === 'META-INF/neoforge.mods.toml') { const at = b.readUInt32LE(o + 42), s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), d = b.subarray(s, s + b.readUInt32LE(o + 20)); return /\[\[\s*mods\s*\]\][\s\S]*?^\s*modId\s*=\s*["']([^"']+)/m.exec((b.readUInt16LE(o + 10) ? zlib.inflateRawSync(d) : d).toString())?.[1] || ''; }
    o += 46 + nl + b.readUInt16LE(o + 30) + b.readUInt16LE(o + 32);
  }
  return '';
}
function zipWrite(files) {
  const T = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = b => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const out = [], cd = []; let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), jar = /\.jar$/.test(name), z = jar ? data : zlib.deflateRawSync(data, { level: 9 }), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(jar ? 0 : 8, 8); h.writeUInt16LE(0x5a21, 12); h.writeUInt32LE(crc(data), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42); cd.push(c, n); out.push(h, n, z); at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(cd), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...out, d, e]);
}
const clientJar = (name, id) => { const h = heads.find(x => name.toLowerCase().startsWith(x)); if (h) { used.add('file:' + h); return true; } for (const i of id.split(',')) if (ids.has(i)) { used.add(i); return true; } return false; };
// что из настроек и скриптов серверу не нужно
const SKIP = [/^config\/(fancymenu|defaultoptions|particlerain|crash_assistant|iris|drippyloadingscreen|jei|immediatelyfast|sound_physics_remastered)\//, /^config\/voicechat\/(?!voicechat-server)/, /^config\/[^/]*(-client\.|^iris|sodium|entityculling|resourceful-config-web)/, /^kubejs\/(assets|client_scripts)\//];
const TOP = /^(mods|config|kubejs|data|defaultconfigs)\//;

fs.rmSync(OUT, { recursive: true, force: true });
const DIR = path.join(OUT, `AvgustovStory-Server-${VER}`), own = [], rows = [], n = { own: 0, cf: 0, closed: 0 }; let bytes = 0;
const put = (rel, data) => { const f = path.join(DIR, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
for (const l of fs.readFileSync(LIST, 'utf8').split('\n')) {
  if (!l || l[0] === '#') { const v = /^# tag\s+(\S+)/.exec(l); if (v && v[1] !== TAG) die(`список ${LIST} собран для ${v[1]}, а не для ${TAG}`); continue; }
  let [cls, size, sha, p, url = '', id = ''] = l.replace(/\r$/, '').split('\t'); if (!TOP.test(p)) continue;
  if (cls === 'cf' || cls === 'closed') { if (!/\.jar$/i.test(p) || clientJar(path.basename(p), id)) continue; rows.push([cls, size, sha, p, url]); n[cls]++; continue; }
  if (SKIP.some(r => r.test(p))) continue;
  const f = path.join(OVR, p); if (!fs.existsSync(f)) die('в overrides нет ' + p);
  if (p.startsWith('mods/') && clientJar(path.basename(p), jarId(f))) continue;
  let b = fs.readFileSync(f); if (p === 'config/voicechat/voicechat-server.properties') b = Buffer.from(b.toString('utf8').replace(/^#.*\r?\n/gm, '').replace(/^port=.*$/m, 'port=24454'));
  own.push([p, b]); rows.push(['own', b.length, crypto.createHash('sha256').update(b).digest('hex'), p, '']); n.own++; bytes += b.length;
}
const extra = [...ids, ...heads.map(h => 'file:' + h)].filter(x => !used.has(x)); if (extra.length) die('в client_only.txt есть моды, которых в сборке уже нет: ' + extra.join(', '));
// одним архивом: у части файлов такие длинные пути, что Проводник Windows не распаковал бы их из «Загрузок»
put('lib/files.zip', zipWrite(own));
put('lib/files.tsv', `# AvgustovStory ${VER}: что должно лежать на сервере\n` + rows.map(r => r.join('\t')).join('\n') + '\n');
put('lib/server.json', JSON.stringify({ version: VER, neoforge: NEO.version, sha256: NEO.sha256, guide: `https://github.com/${RULES.repo}/blob/main/wiki/own-server.md` }, null, 1) + '\n');
// PowerShell 5.1 читает кириллицу в скрипте только с меткой в начале файла
put('lib/make_server.ps1', '\ufeff' + fs.readFileSync(path.join(SRC, 'lib/make_server.ps1'), 'utf8').replace(/^\ufeff/, '').replace(/\r?\n/g, '\r\n'));
for (const [a, b] of [['make_server.cmd', 'make_server.cmd'], ['server.properties', 'lib/server.properties'], ['README.txt', 'README.txt']]) put(b, fs.readFileSync(path.join(SRC, a), 'utf8').replace(/\r?\n/g, a.endsWith('.properties') ? '\n' : '\r\n'));
fs.copyFileSync(path.join(OVR, 'CREDITS.txt'), path.join(DIR, 'CREDITS.txt'));
const text = own.filter(([p, b]) => !p.endsWith('.jar') && /minerent\.io|188\.127\.241/.test(b.toString('latin1'))).map(x => x[0]); if (text.length) die('в архиве остался адрес сервера: ' + text.join(', '));
console.log(`${path.basename(DIR)}: своих файлов ${n.own} (${(bytes / 1048576).toFixed(1)} МБ), модов из сборки игрока ${n.cf + n.closed} (из них закрытых ${n.closed})`);
