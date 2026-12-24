// Собирает список файлов выпуска для программы обновления. Только Node и curl, без пакетов.
//   node build_list.js --pack <папка с manifest.json и overrides> --out <куда> [--tag v1.10.0] [--full <готовая папка игры>]
//        [--zip <zip выпуска>] [--since v1.7.0] [--search <папка>;<папка>] [--own <адрес>] [--assets <адрес>] [--lists <адрес>]
//        [--embed]  положить список внутрь overrides/updater перед упаковкой zip;  --latest --zip <zip>  дописать указатель, когда zip готов
//        [--check]  по адресам из latest.json лежит то же, что собрано
//   node build_list.js --audit --pack ...    обновить cf_projects.json: какие авторы закрыли прямую раздачу
// Выход: files.tsv (список), history.tsv (файлы прошлых выпусков), latest.json (указатель), update.ps1, updater.zip для тех, у кого сборка уже стоит.
// Хэши модов CurseForge лежат в cf_files.json рядом: файл на CurseForge по номеру не меняется. Чего там нет — берётся из --full
// (сверяется с CurseForge по MD5) или скачивается. Поэтому в GitHub Action скачивать нечего, если список собрали дома.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), zlib = require('zlib'), { execFileSync, spawnSync } = require('child_process');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : (process.argv[i + 1]?.startsWith('--') ? true : process.argv[i + 1] ?? true); };
const die = m => { console.error('ОШИБКА: ' + m); process.exit(1); };
const HERE = __dirname, PACK = path.resolve(arg('pack', path.join(HERE, '..'))), OUT = path.resolve(arg('out', path.join(HERE, 'dist'))), FULL = arg('full');
const RULES = JSON.parse(fs.readFileSync(path.join(HERE, 'rules.json'), 'utf8')), MAN = JSON.parse(fs.readFileSync(path.join(PACK, 'manifest.json'), 'utf8'));
const TAG = arg('tag', 'v' + MAN.version), VER = TAG.replace(/^v/, ''), RAW = `https://raw.githubusercontent.com/${RULES.repo}/`, REL = `https://github.com/${RULES.repo}/releases/`;
const OWN = arg('own', `${RAW}${TAG}/overrides/`), ASSETS = arg('assets', `${REL}download/${TAG}/`);
// На странице выпуска лежат только архивы и latest.json. Списки — в ветке updates, программа — прямо в репозитории. Один --assets без --lists: всё рядом, так устроены проверки.
const LISTS = arg('lists', arg('assets') ? null : `${RAW}updates/${TAG}/`);
const CACHE = path.join(HERE, 'cf_files.json'), cf = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {};
const PROJ = path.join(HERE, 'cf_projects.json'), proj = fs.existsSync(PROJ) ? JSON.parse(fs.readFileSync(PROJ, 'utf8')) : {};
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'avg-list-')); process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), md5 = b => crypto.createHash('md5').update(b).digest('hex');
const git = (...a) => execFileSync('git', ['-C', PACK, ...a], { maxBuffer: 1e9 });
const save = (f, o) => fs.writeFileSync(f, '{\n' + Object.keys(o).sort().map(k => JSON.stringify(k) + ': ' + JSON.stringify(o[k])).join(',\n') + '\n}\n');
const walk = (d, p = '') => fs.readdirSync(path.join(d, p), { withFileTypes: true }).flatMap(e => { const q = p ? p + '/' + e.name : e.name; return e.isDirectory() ? walk(d, q) : [q]; });
const CDN = (id, name) => `https://mediafilez.forgecdn.net/files/${Math.floor(id / 1000)}/${id % 1000}/${encodeURIComponent(name)}`;

// ---- сеть: curl параллельно; возвращает тело или null
function get(urls, head) {
  const cfg = urls.map((u, i) => `url = "${u}"\noutput = "${path.join(TMP, 'g' + i).replace(/\\/g, '/')}"`).join('\n'), f = path.join(TMP, 'cfg');
  for (let i = 0; i < urls.length; i++) fs.rmSync(path.join(TMP, 'g' + i), { force: true });
  fs.writeFileSync(f, cfg);
  spawnSync('curl', ['-sS', '-f', '-L', '--retry', '4', '--retry-all-errors', '--connect-timeout', '20', '-A', 'AvgustovStory-build', '-Z', '--parallel-max', '10', ...(head ? ['-I'] : []), '-K', f], { stdio: ['ignore', 'ignore', 'inherit'] });
  return urls.map((u, i) => { const p = path.join(TMP, 'g' + i); return fs.existsSync(p) ? fs.readFileSync(p) : null; });
}
// ---- zip: чтение (нужны modId) и запись
function zipEntries(b) {
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) return [];
  const n = b.readUInt16LE(e + 10), r = []; let o = b.readUInt32LE(e + 16);
  for (let i = 0; i < n && b.readUInt32LE(o) === 0x02014b50; i++) { const nl = b.readUInt16LE(o + 28); r.push({ name: b.toString('utf8', o + 46, o + 46 + nl), m: b.readUInt16LE(o + 10), cs: b.readUInt32LE(o + 20), at: b.readUInt32LE(o + 42) }); o += 46 + nl + b.readUInt16LE(o + 30) + b.readUInt16LE(o + 32); }
  return r;
}
const zipRead = (b, e) => { const s = e.at + 30 + b.readUInt16LE(e.at + 26) + b.readUInt16LE(e.at + 28), d = b.subarray(s, s + e.cs); return e.m ? zlib.inflateRawSync(d) : d; };
function zipWrite(files) {
  const T = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = b => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const out = [], cd = []; let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), z = zlib.deflateRawSync(data, { level: 9 }), h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x5a21, 12); h.writeUInt32LE(crc(data), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42); cd.push(c, n); out.push(h, n, z); at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(cd), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...out, d, e]);
}
function jarIds(b) {
  const e = zipEntries(b).find(x => x.name === 'META-INF/neoforge.mods.toml'); if (!e) return '';
  const ids = []; let mods = false; for (const l of zipRead(b, e).toString('utf8').split(/\r?\n/)) { const s = l.trim(); if (s.startsWith('[')) mods = /^\[\[\s*mods\s*\]\]/.test(s); else if (mods) { const m = /^modId\s*=\s*["']([^"']+)/.exec(s); if (m) ids.push(m[1]); } } return ids.join(',');
}
const kindDir = (b, name) => { if (/\.jar$/i.test(name)) return 'mods'; const n = zipEntries(b).map(e => e.name); return n.some(x => /^([^/]+\/)?shaders\//.test(x)) && !n.includes('pack.mcmeta') ? 'shaderpacks' : 'resourcepacks'; };

// ---- закрытая раздача
function audit(ids) {
  console.log('Спрашиваю, какие авторы закрыли прямую раздачу:', ids.length); const q = path.join(TMP, 'q.json'), r = path.join(TMP, 'r.json'); fs.writeFileSync(q, JSON.stringify({ modIds: ids, filterPcOnly: false }));
  const c = spawnSync('curl', ['-sS', '-f', '-m', '90', '-o', r, '-H', 'content-type: application/json', '--data', '@' + q, 'https://api.curse.tools/v1/mods']); if (c.status) return false;
  for (const m of JSON.parse(fs.readFileSync(r, 'utf8')).data) proj[m.id] = { page: (m.links?.websiteUrl || '').replace('https://www.curseforge.com/minecraft/', ''), closed: m.allowModDistribution !== true }; save(PROJ, proj); return true;
}
if (arg('audit')) { if (!audit(MAN.files.map(f => f.projectID))) die('справочник не ответил'); console.log('закрыты:', MAN.files.filter(f => proj[f.projectID]?.closed).map(f => proj[f.projectID].page).join(', ')); process.exit(0); }

// ---- файлы CurseForge: дописать cf_files.json
function resolve(files) {
  const need = files.filter(f => !cf[f.projectID + ':' + f.fileID]); if (!need.length) return;
  const fresh = [...new Set(need.map(f => f.projectID))].filter(p => !proj[p]); if (fresh.length && !audit(fresh)) console.log('ВНИМАНИЕ: не узнать, открыта ли раздача у', fresh.join(', '), '- считаю закрытой');
  console.log('Новые файлы CurseForge:', need.length); const local = {};
  for (const d of [FULL, ...(arg('search', '') || '').split(';')].filter(Boolean)) for (const s of ['mods', 'resourcepacks', 'shaderpacks']) { const p = path.join(d, s); if (fs.existsSync(p)) for (const n of fs.readdirSync(p)) { const z = fs.statSync(path.join(p, n)); if (z.isFile()) (local[z.size] ??= []).push([s, n, path.join(p, n)]); } }
  const meta = get(need.map(f => `https://www.curseforge.com/api/v1/mods/${f.projectID}/files/${f.fileID}`)).map((b, i) => b ? JSON.parse(b).data : die('CurseForge не ответил про файл ' + need[i].projectID + ':' + need[i].fileID));
  const open = need.map((f, i) => proj[f.projectID] && !proj[f.projectID].closed ? CDN(f.fileID, meta[i].fileName) : null), oi = open.map((u, i) => u ? i : -1).filter(i => i >= 0), tags = {};
  get(oi.map(i => open[i]), true).forEach((b, k) => { const m = b && /etag:\s*"([0-9a-f]{32})"/i.exec(b.toString()); tags[oi[k]] = m ? m[1].toLowerCase() : ''; });
  const flat = s => s.replace(/\u00a7./g, '').replace(/[^a-z0-9]/gi, '').toLowerCase(), later = [];
  const put = (i, b, dir, name) => { const f = need[i]; cf[f.projectID + ':' + f.fileID] = { path: (dir || kindDir(b, meta[i].fileName)) + '/' + (name || meta[i].fileName), size: b.length, sha: sha(b), ids: jarIds(b) }; };
  need.forEach((f, i) => {
    const c = (local[meta[i].fileLength] || []).map(x => ({ x, b: fs.readFileSync(x[2]) })), hit = open[i] && tags[i] ? c.find(k => md5(k.b) === tags[i]) : c.find(k => flat(k.x[1]) === flat(meta[i].fileName));
    if (hit) put(i, hit.b, hit.x[0], hit.x[1]); else if (open[i]) later.push(i); else console.log('НЕТ ФАЙЛА: раздача закрыта, дома не нашёлся', meta[i].fileName, 'нужен', meta[i].fileLength);
  });
  if (later.length) { console.log('Скачиваю:', later.map(i => meta[i].fileName).join(', ')); get(later.map(i => open[i])).forEach((b, k) => b && b.length === meta[later[k]].fileLength ? put(later[k], b) : die('не скачался ' + meta[later[k]].fileName)); }
  save(CACHE, cf);
}
// ---- строки списка: класс, размер, sha256, путь, адрес, modId, номера CurseForge
const rx = g => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0001').replace(/\*/g, '[^/]*').replace(/\u0001/g, '.*') + '$'), rules = RULES.rules.map(([g, c]) => [rx(g), c]);
const PRIVATE = /^(options\.txt|servers\.dat.*|instance\.json|saves\/|screenshots\/|local\/|logs\/|updater\/|config\/jei\/(world\/|bookmarks))/i;
function ownRow(p, b) { if (p.startsWith('updater/')) return null; if (PRIVATE.test(p) || /(^|\/)\.\.?(\/|$)|[\\:*?"<>|\t]/.test(p) || !RULES.top.includes(p.split('/')[0])) die('такой файл в сборку класть нельзя: ' + p); return [(rules.find(r => r[0].test(p)) || [0, 'own'])[1], b.length, sha(b), p, '', /^mods\/.*\.jar$/i.test(p) ? jarIds(b) : '', '']; }
function cfRow(f) { const k = cf[f.projectID + ':' + f.fileID], closed = proj[f.projectID]?.closed !== false; if (!k) return null; return [closed ? 'closed' : 'cf', k.size, k.sha, k.path, closed ? `https://www.curseforge.com/minecraft/${proj[f.projectID]?.page || 'mc-mods/' + f.projectID}/download/${f.fileID}` : CDN(f.fileID, k.name || path.posix.basename(k.path)), k.ids, `${f.projectID}/${f.fileID}`]; }

const MC = MAN.minecraft.version, NEO = MAN.minecraft.modLoaders.find(l => l.primary).id.replace('neoforge-', '');
// указатель latest.json: программа читает его первым. Пишется ещё раз, когда готов zip выпуска: node build_list.js --latest --zip <файл>
function pointer() { const ref = (n, f, at = ASSETS) => { const b = fs.readFileSync(f); return { url: at + encodeURIComponent(n), size: b.length, sha256: sha(b) }; }, zip = arg('zip'), o = { format: 1, version: VER, tag: TAG, minecraft: MC, neoforge: NEO, page: REL + 'tag/' + TAG }; for (const [k, n] of [['files', 'files.tsv'], ['history', 'history.tsv'], ['updater', 'update.ps1']]) o[k] = ref(n, path.join(OUT, n), !LISTS ? ASSETS : k === 'updater' ? OWN + 'updater/' : LISTS); if (zip) o.zip = ref(path.basename(zip), zip); fs.writeFileSync(path.join(OUT, 'latest.json'), JSON.stringify(o, null, 1) + '\n'); }
// --check: по адресам из latest.json лежит то, что в нём записано (кроме zip: его кладут вместе с выпуском)
if (arg('check')) { const o = JSON.parse(fs.readFileSync(path.join(OUT, 'latest.json'), 'utf8')), ks = ['files', 'history', 'updater']; for (let i = 0; ; i++) { const bad = ks.filter(k => { const r = spawnSync('curl', ['-sfL', '--max-time', '30', o[k].url], { maxBuffer: 1e8 }); return r.status || sha(r.stdout) !== o[k].sha256; }); if (!bad.length) break; if (i > 11) die('не лежит или другой: ' + bad.map(k => o[k].url).join(', ')); spawnSync(process.execPath, ['-e', 'setTimeout(()=>{},5000)']); } console.log('списки и программа на месте'); process.exit(0); }
if (arg('latest')) { pointer(); console.log('latest.json готов'); process.exit(0); }

resolve(MAN.files);
const files = walk(path.join(PACK, 'overrides')), skip = new Set(spawnSync('git', ['-C', PACK, 'check-ignore', '-z', '--stdin'], { input: files.map(p => 'overrides/' + p).join('\0') + '\0', encoding: 'utf8', maxBuffer: 1e8 }).stdout.split('\0').filter(Boolean).map(p => p.slice(10)));
if (skip.size) console.log('В выпуск не попадут (git их не берёт):', [...skip].join(', '));
const rows = [...files.filter(p => !skip.has(p)).map(p => ownRow(p, fs.readFileSync(path.join(PACK, 'overrides', p)))).filter(Boolean), ...MAN.files.map(f => cfRow(f) || die('нет данных о файле CurseForge ' + f.projectID + ':' + f.fileID))].sort((a, b) => a[3] < b[3] ? -1 : 1);
const twice = rows.map(r => r[3].toLowerCase()).filter((p, i, a) => a.indexOf(p) !== i); if (twice.length) die('один путь дважды: ' + twice.join(', '));
const head = (t, x) => ['# AvgustovStory ' + t, '# format\t1', ...Object.entries(x).map(([k, v]) => `# ${k}\t${v}`)];
fs.mkdirSync(OUT, { recursive: true }); const write = (n, l) => fs.writeFileSync(path.join(OUT, n), l.join('\n') + '\n');
write('files.tsv', [...head('files', { version: VER, tag: TAG, minecraft: MC, neoforge: NEO, own: OWN }), ...rows.map(r => r.join('\t'))]);
if (arg('embed')) fs.copyFileSync(path.join(OUT, 'files.tsv'), path.join(PACK, 'overrides/updater/files.tsv'));   // список внутри zip: свежая установка знает, что в ней стоит

// ---- прошлые выпуски: чтобы узнать папку, которую ставил лаунчер
const vn = t => t.slice(1).split(/[.-]/).map(x => +x || 0), cmp = (a, b) => { for (let i = 0; i < 4; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0); return 0; };
const since = vn(arg('since', 'v1.7.0')), tags = git('tag').toString().split(/\s+/).filter(t => /^v\d+\.\d+\.\d+$/.test(t) && cmp(vn(t), since) >= 0 && cmp(vn(t), vn(TAG)) < 0).sort((a, b) => cmp(vn(a), vn(b)));
const H = new Map(), blobs = {}, mans = tags.map(t => JSON.parse(git('show', t + ':manifest.json'))); resolve(mans.flatMap(m => m.files).filter((f, i, a) => a.findIndex(x => x.fileID === f.fileID) === i));
tags.forEach((t, i) => {
  const ls = git('ls-tree', '-r', '-z', t, 'overrides/').toString().split('\0').filter(Boolean).map(l => [l.split(/[ \t]/)[2], l.slice(l.indexOf('\t') + 1 + 10)]), miss = [...new Set(ls.map(l => l[0]))].filter(b => !blobs[b]);
  if (miss.length) { const o = execFileSync('git', ['-C', PACK, 'cat-file', '--batch'], { input: miss.join('\n') + '\n', maxBuffer: 2e9 }); let at = 0; for (const b of miss) { const nl = o.indexOf(10, at), n = +o.toString('latin1', at, nl).split(' ')[2]; blobs[b] = o.subarray(nl + 1, nl + 1 + n); at = nl + 2 + n; } }
  for (const r of [...ls.map(([b, p]) => PRIVATE.test(p) ? null : ownRow(p, blobs[b])), ...mans[i].files.map(cfRow)]) if (r) { const k = r[3] + '\t' + r[2], h = H.get(k); if (h) h[0] += ',' + t.slice(1); else H.set(k, [t.slice(1), r[0], r[1], r[2], r[3], r[5], r[6]]); }
});
write('history.tsv', [...head('history', { versions: tags.map(t => t.slice(1)).join(',') || '-', raw: RAW }), ...[...H.values()].sort((a, b) => a[4] < b[4] ? -1 : 1).map(r => r.join('\t'))]);

// ---- программа, маленькие архивы и указатель
const client = n => fs.readFileSync([path.join(PACK, 'overrides/updater', n), path.join(HERE, 'client', n)].find(fs.existsSync) || die('нет ' + n));
if (!client('update.ps1').subarray(0, 3).equals(Buffer.from([0xEF, 0xBB, 0xBF]))) die('update.ps1 должен быть в UTF-8 с BOM, иначе Windows PowerShell испортит русский текст');
const up = client('update.ps1'), cmd = client('start.cmd'); fs.writeFileSync(path.join(OUT, 'update.ps1'), up);
fs.writeFileSync(path.join(OUT, 'updater.zip'), zipWrite([['updater/start.cmd', cmd], ['updater/shortcut.cmd', client('shortcut.cmd')], ['updater/update.ps1', up]]));
pointer();
const sum = {}; rows.forEach(r => { (sum[r[0]] ??= [0, 0])[0]++; sum[r[0]][1] += r[1]; });
console.log(`${VER}: файлов ${rows.length};`, Object.entries(sum).map(([k, v]) => `${k} ${v[0]} (${(v[1] / 1048576).toFixed(1)} МБ)`).join(', '), `; прошлых выпусков ${tags.length}, строк ${H.size}`);

// ---- сверка с готовой папкой
if (FULL) {
  const have = new Map(walk(FULL).filter(p => !p.startsWith('updater/')).map(p => [p, null])), hs = p => sha(fs.readFileSync(path.join(FULL, p))), bad = [];
  for (const r of rows) if (have.has(r[3])) { if (hs(r[3]) !== r[2]) bad.push('другой: ' + r[3]); have.delete(r[3]); } else bad.push('нет в готовой папке: ' + r[3]);
  for (const p of have.keys()) bad.push('лишний в готовой папке: ' + p); console.log(bad.length ? `Готовая папка расходится с выпуском, ${bad.length}:\n  ` + bad.slice(0, 40).join('\n  ') : 'Готовая папка совпадает с выпуском.');
}
