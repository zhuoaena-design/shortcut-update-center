// 快捷指令更新中心（多指令版）· 零依赖 Node.js
// 买家页 / ：4-5 个指令同页展示，点按钮直达 iCloud 链接更替新版
// 管理页 /admin ：改版本号/更新说明/iCloud链接/上下架/新增删除，改完即时生效
// 检查接口 /api/check?slug=xxx&ver=1 或 POST {slug,ver} ：供各指令内部调用，判断是否有新版
// 数据：优先 Upstash Redis（防 Render 免费版磁盘回退丢数据），没配 Redis 时落本地 data.json
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 10000;
const DATA_FILE = path.join(__dirname, 'data.json');
const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL || '';
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const USE_REDIS = !!(REDIS_URL && REDIS_TOKEN);
const REDIS_KEY = 'shortcut-center:data';
let redisReady = false;

const seed = () => ({
  adminPassHash: null,
  site: {
    title: '快捷指令更新中心',
    subtitle: '这里是全部指令的最新版本。看到你用的指令有新版，点按钮就能直接更替，不用全网找链接。',
    shopUrl: 'https://xhslink.com/m/4ZWouTOYhVU',
    contactUrl: 'https://vlink.cc/yelan',
    wechat: 'T03270516',
    tutorialUrl: '',
    faq: '## 更新后要重新激活吗？\n不用。卡密和激活信息都在云端/许可文件里，换上新版直接用，不用重新填卡。\n## 添加时没有反应，或没出现替换选项怎么办？\n先确认是用 Safari 打开本页；添加过程中如果出现设置页，点「跳过设置」继续，最后选「替换」即可。还是不行就切换一次 WiFi/蜂窝网络再试。\n## 更新完旧版要删掉吗？\n要。新版确认能正常运行后，把旧版删掉，只留新版，避免下次点错旧的。\n## 点更新按钮打不开 iCloud 链接怎么办？\n把本页链接复制到 Safari 里重新打开再点；或检查网络后重试。多次失败就点下方「联系卖家」。',
    footerTip: '更新后不用重新激活、不用重新填卡密。添加新版时如果系统问是否替换，选「替换」；添加完记得把旧版删掉，避免点错。'
  },
  shortcuts: [
    { id: 'lu-saver', name: 'LU 保存助手 · 年卡版', icon: '📥', color: '#ff5a7a', version: 2, versionLabel: 'v2', updatedAt: '2026-12-01', changelog: '新增 YouTube 2160P（4K）选项；修复检查接口；优化更新提示。', icloudUrl: '', visible: true, isNew: true, note: '保存海内外平台视频/图片/年卡版' },
    { id: 'shortcut-2', name: '指令 2（在后台改名）', icon: '🧩', color: '#7c6cff', version: 1, versionLabel: 'v1', updatedAt: '', changelog: '', icloudUrl: '', visible: true, isNew: false, note: '' },
    { id: 'shortcut-3', name: '指令 3（在后台改名）', icon: '✨', color: '#ffb020', version: 1, versionLabel: 'v1', updatedAt: '', changelog: '', icloudUrl: '', visible: true, isNew: false, note: '' },
    { id: 'shortcut-4', name: '指令 4（在后台改名）', icon: '🛠️', color: '#22b573', version: 1, versionLabel: 'v1', updatedAt: '', changelog: '', icloudUrl: '', visible: true, isNew: false, note: '' },
    { id: 'shortcut-5', name: '指令 5（在后台改名）', icon: '🚀', color: '#2f9bff', version: 1, versionLabel: 'v1', updatedAt: '', changelog: '', icloudUrl: '', visible: false, isNew: false, note: '' }
  ]
});

let data = seed();
function normalize() {
  if (!data || typeof data !== 'object') data = seed();
  if (!data.unlockSecret) data.unlockSecret = crypto.randomBytes(16).toString('hex');
  if (!data.site || typeof data.site !== 'object') data.site = seed().site;
  data.site.tutorialUrl = String(data.site.tutorialUrl || '').slice(0, 800);
  data.site.wechat = String(data.site.wechat || '').slice(0, 64);
  data.site.contactUrl = String(data.site.contactUrl || '').slice(0, 800);
  data.site.faq = String(data.site.faq || '').slice(0, 8000);
  if (!Array.isArray(data.shortcuts)) data.shortcuts = [];
  data.shortcuts = data.shortcuts.map(s => ({
    id: String(s.id || ('s' + crypto.randomBytes(3).toString('hex'))).slice(0, 40),
    name: String(s.name || '未命名指令').slice(0, 60),
    icon: String(s.icon || '📲').slice(0, 8),
    iconImg: (typeof s.iconImg === 'string' && s.iconImg.startsWith('data:image/') && s.iconImg.length <= 400000) ? s.iconImg : '',
    color: /^#[0-9a-fA-F]{6}$/.test(s.color || '') ? s.color : '#ff5a7a',
    version: Math.max(0, parseInt(s.version) || 0),
    versionLabel: String(s.versionLabel || ('v' + (parseInt(s.version) || 0))).slice(0, 20),
    updatedAt: String(s.updatedAt || '').slice(0, 20),
    changelog: String(s.changelog || '').slice(0, 2000),
    icloudUrl: String(s.icloudUrl || '').slice(0, 800),
    accessCode: String(s.accessCode || '').slice(0, 64),
    lockMode: ['code', 'order', 'auto'].includes(s.lockMode) ? s.lockMode : (s.accessCode ? 'code' : 'open'),
    autoCode: (s.autoCode && typeof s.autoCode === 'object') ? { code: String(s.autoCode.code || '').slice(0, 12), prev: String(s.autoCode.prev || '').slice(0, 12), rotatedAt: Number(s.autoCode.rotatedAt) || 0 } : { code: '', prev: '', rotatedAt: 0 },
    visible: s.visible !== false,
    isNew: !!s.isNew,
    note: String(s.note || '').slice(0, 200)
  }));
  if (!Array.isArray(data.requests)) data.requests = [];
  data.requests = data.requests.filter(r => r && r.slug && r.orderNo).slice(0, 500).map(r => ({ id: String(r.id || ''), slug: String(r.slug).slice(0, 40), orderNo: String(r.orderNo).slice(0, 40), status: ['pending', 'approved', 'rejected'].includes(r.status) ? r.status : 'pending', createdAt: String(r.createdAt || ''), decidedAt: String(r.decidedAt || '') }));
}
async function redisCmd(cmd) {
  const r = await fetch(REDIS_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + REDIS_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d || d.error) throw new Error('redis HTTP ' + r.status);
  return d.result;
}
async function initData() {
  if (USE_REDIS) {
    try {
      const raw = await redisCmd(['GET', REDIS_KEY]);
      if (raw) { const p = JSON.parse(raw); if (p && Array.isArray(p.shortcuts)) data = p; }
      normalize(); redisReady = true;
      if (process.env.ADMIN_RESET === '1' && data.adminPassHash) { data.adminPassHash = null; await saveData(); console.log('[data] ADMIN_RESET: admin password cleared'); }
      console.log('[data] redis loaded, shortcuts=' + data.shortcuts.length);
      return;
    } catch (e) { console.log('[data] redis load FAIL, fallback file:', e.message); }
  }
  try { const p = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); if (p && Array.isArray(p.shortcuts)) data = p; } catch {}
  normalize();
  if (process.env.ADMIN_RESET === '1' && data.adminPassHash) { data.adminPassHash = null; await saveData(); console.log('[data] ADMIN_RESET: admin password cleared'); }
  console.log('[data] file loaded, shortcuts=' + data.shortcuts.length);
}
function saveData() {
  normalize();
  if (USE_REDIS && redisReady) { redisCmd(['SET', REDIS_KEY, JSON.stringify(data)]).catch(e => console.log('[data] redis save FAIL', e.message)); return; }
  try { fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2)); } catch {}
}
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function readBody(req) { return new Promise(r => { let b = ''; req.on('data', c => b += c); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); }); }
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); }
const sessions = new Set();
function isAdmin(req) { const t = (req.headers.cookie || '').match(/suc_admin=([a-f0-9]+)/); return t && sessions.has(t[1]); }
const isLockedMode = s => s.lockMode === 'code' || s.lockMode === 'order' || s.lockMode === 'auto';
const publicItem = s => ({ id: s.id, name: s.name, icon: s.icon, iconImg: s.iconImg || '', color: s.color, version: s.version, versionLabel: s.versionLabel, updatedAt: s.updatedAt, changelog: s.changelog, icloudUrl: isLockedMode(s) ? '' : s.icloudUrl, locked: isLockedMode(s), lockMode: s.lockMode || 'open', isNew: s.isNew, note: s.note });
const unlockToken = s => sha(s.id + ':' + s.accessCode + ':' + (data.unlockSecret || ''));
const autoToken = s => sha(s.id + ':auto:' + (data.unlockSecret || ''));
// ===== 自动口令（lockMode='auto'）：服务器生成 6 位数字码，每 30 分钟懒轮换一次，旧码降为 prev 多保留一代。
// 当前码会发布到共享 Redis 的 uc:update-code:<id>，供 mediasaver 的 /api/check 读出来塞进指令更新弹窗给买家。
const AUTO_ROTATE_MS = 30 * 60 * 1000;
const genAutoCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
async function publishAutoCode(s) {
  if (!USE_REDIS || !s || s.lockMode !== 'auto' || !s.autoCode || !s.autoCode.code) return;
  try { await redisCmd(['SET', 'uc:update-code:' + s.id, JSON.stringify({ code: s.autoCode.code, prev: s.autoCode.prev || '', rotatedAt: s.autoCode.rotatedAt || 0 })]); }
  catch (e) { console.log('[auto] publish FAIL', s.id, e.message); }
}
function ensureAutoCode(s) {
  if (!s || s.lockMode !== 'auto') return null;
  if (!s.autoCode || typeof s.autoCode !== 'object') s.autoCode = { code: '', prev: '', rotatedAt: 0 };
  const now = Date.now();
  let changed = false;
  if (!s.autoCode.code) { s.autoCode.code = genAutoCode(); s.autoCode.rotatedAt = now; changed = true; }
  else if (now - (s.autoCode.rotatedAt || 0) >= AUTO_ROTATE_MS) { s.autoCode.prev = s.autoCode.code; s.autoCode.code = genAutoCode(); s.autoCode.rotatedAt = now; changed = true; }
  if (changed) { saveData(); publishAutoCode(s); }
  return s.autoCode;
}
function ensureAllAutoCodes() {
  data.shortcuts.map(x => x.id).forEach(id => { const s = data.shortcuts.find(x => x.id === id); if (s && s.lockMode === 'auto') { ensureAutoCode(s); publishAutoCode(s); } });
}
function autoCodeOk(s, codeIn) {
  const ac = ensureAutoCode(s);
  if (!ac || !ac.code) return false;
  const c = String(codeIn || '').trim();
  return !!c && (c === ac.code || (!!ac.prev && c === ac.prev));
}
const orderToken = r => sha(r.slug + ':' + r.orderNo + ':' + (data.unlockSecret || ''));
function unlockedIds(req) {
  const ck = req.headers.cookie || '';
  const set = new Set();
  data.shortcuts.forEach(s => { if (s.accessCode && ck.includes('suc_ul_' + s.id + '=' + unlockToken(s))) set.add(s.id); if (s.lockMode === 'auto' && ck.includes('suc_ul_' + s.id + '=' + autoToken(s))) set.add(s.id); });
  (data.requests || []).forEach(r => { if (r.status === 'approved' && ck.includes('suc_ord_' + r.slug + '=' + orderToken(r))) set.add(r.slug); });
  return set;
}

function parseFaq(text) {
  const blocks = [];
  let cur = null;
  String(text || '').split(/\n/).forEach(line => {
    if (line.startsWith('##')) { cur = { t: line.replace(/^#+\s*/, '').trim(), body: [] }; blocks.push(cur); }
    else if (cur) cur.body.push(line);
    else if (line.trim()) { cur = { t: line.trim(), body: [] }; blocks.push(cur); }
  });
  return blocks.filter(b => b.t);
}
// ===== 吉祥物图片（与 server.js 同目录部署，启动时读入内存；文件缺失时页面会自动隐藏图片，不影响功能）=====
const ASSETS = {};
for (const n of ['lu-sleep.jpg', 'pikachu-sleep.jpg']) {
  try { ASSETS['/assets/' + n] = fs.readFileSync(path.join(__dirname, n)); } catch {}
}
// ===== 随机配色主题（每次打开随机一款，纯展示，不存任何数据；默认 sky = 原工作台配色）=====
const THEME_SCRIPT = `<script>(function(){var t=['dream','candy','mint','rainbow','confetti','sky'];try{document.documentElement.dataset.theme=t[Math.floor(Math.random()*t.length)]}catch(e){}})();</script>`;
const THEME_CSS = `
:root{
--bgimg:radial-gradient(420px 300px at 8% -4%,rgba(255,217,160,.55),transparent 70%),radial-gradient(460px 320px at 96% 12%,rgba(191,227,255,.55),transparent 70%),radial-gradient(420px 300px at 12% 88%,rgba(221,214,255,.50),transparent 70%),radial-gradient(380px 280px at 92% 92%,rgba(255,211,220,.50),transparent 70%),linear-gradient(180deg,#e9f1fd 0%,#f2f4fb 45%,#f7f3ec 100%);
--gradimg:linear-gradient(90deg,#ff8a5c,#ff5a7a 48%,#8f7bff);
--heroimg:linear-gradient(120deg,#ddd6ff,#bfe3ff 55%,#ffd9a0);
--tintimg:linear-gradient(135deg,#f3efff,#eef6ff);
--lockimg:linear-gradient(90deg,#ddd6ff,#bfe3ff);
--dash:#c9b8ff;--deep:#3b2f7a;--focus:rgba(143,123,255,.35);--plusc:#8f7bff;--acfade:rgba(184,169,255,.30);
}
:root[data-theme="dream"]{
--bgimg:radial-gradient(420px 300px at 8% -4%,rgba(255,183,77,.55),transparent 70%),radial-gradient(460px 320px at 96% 12%,rgba(255,217,160,.60),transparent 70%),radial-gradient(420px 300px at 12% 88%,rgba(255,167,107,.45),transparent 70%),radial-gradient(380px 280px at 92% 92%,rgba(255,236,190,.60),transparent 70%),linear-gradient(180deg,#fff0d2 0%,#fff8ea 48%,#ffedd5 100%);
--gradimg:linear-gradient(90deg,#ff9a3c,#ffb020 45%,#ff7a59);
--heroimg:linear-gradient(120deg,#ffd9a0,#ffc987 55%,#ffb37b);
--tintimg:linear-gradient(135deg,#fff4e0,#ffe9c4);
--lockimg:linear-gradient(90deg,#ffd9a0,#ffb37b);
--dash:#f0b45c;--deep:#7a4a12;--focus:rgba(255,150,50,.38);--plusc:#ef8f14;--acfade:rgba(255,170,60,.32);
}
:root[data-theme="candy"]{
--bgimg:radial-gradient(420px 300px at 8% -4%,rgba(255,150,205,.50),transparent 70%),radial-gradient(460px 320px at 96% 12%,rgba(168,230,255,.55),transparent 70%),radial-gradient(420px 300px at 12% 88%,rgba(217,184,255,.50),transparent 70%),radial-gradient(380px 280px at 92% 92%,rgba(255,194,221,.55),transparent 70%),linear-gradient(180deg,#ffe3f1 0%,#f3e9ff 48%,#e0f7ff 100%);
--gradimg:linear-gradient(90deg,#ff5aa5,#b45cff 50%,#22a8e0);
--heroimg:linear-gradient(120deg,#ffc2dd,#d9b8ff 55%,#a8e6ff);
--tintimg:linear-gradient(135deg,#ffe9f5,#e9f7ff);
--lockimg:linear-gradient(90deg,#ffc2dd,#a8e6ff);
--dash:#dd9bd8;--deep:#6d2a6e;--focus:rgba(200,90,220,.32);--plusc:#c44fd6;--acfade:rgba(255,120,190,.30);
}
:root[data-theme="mint"]{
--bgimg:radial-gradient(420px 300px at 8% -4%,rgba(140,240,170,.50),transparent 70%),radial-gradient(460px 320px at 96% 12%,rgba(190,255,200,.55),transparent 70%),radial-gradient(420px 300px at 12% 88%,rgba(120,230,160,.40),transparent 70%),radial-gradient(380px 280px at 92% 92%,rgba(220,255,190,.55),transparent 70%),linear-gradient(180deg,#d9ffd4 0%,#eaffea 48%,#f2ffec 100%);
--gradimg:linear-gradient(90deg,#2fbf71,#1d9d74 50%,#8ed94f);
--heroimg:linear-gradient(120deg,#c9f7c0,#a5ecb0 55%,#dcffb0);
--tintimg:linear-gradient(135deg,#eaffea,#d6f5cf);
--lockimg:linear-gradient(90deg,#b8f0ae,#8fe388);
--dash:#4db56f;--deep:#14532d;--focus:rgba(46,160,90,.35);--plusc:#1d9d5c;--acfade:rgba(90,200,120,.32);
}
:root[data-theme="rainbow"]{
--bgimg:radial-gradient(400px 280px at 6% -4%,rgba(255,160,200,.50),transparent 70%),radial-gradient(420px 300px at 94% 8%,rgba(255,230,150,.55),transparent 70%),radial-gradient(420px 300px at 10% 90%,rgba(160,240,180,.50),transparent 70%),radial-gradient(400px 300px at 94% 92%,rgba(170,200,255,.55),transparent 70%),linear-gradient(180deg,#ffeef7 0%,#fefbe8 40%,#eafaf1 72%,#eef3ff 100%);
--gradimg:linear-gradient(90deg,#ff8fb2,#ffb35c 25%,#eec93f 45%,#7ed957 65%,#5cb8ff 85%,#b48cff);
--heroimg:linear-gradient(120deg,#ffd3e8,#ffe9a8 35%,#c8f2c0 65%,#bfe3ff);
--tintimg:linear-gradient(135deg,#fff0f7,#eef7ff);
--lockimg:linear-gradient(90deg,#ffd3e8,#bfe3ff);
--dash:#d9a8e0;--deep:#5b3a7a;--focus:rgba(170,120,230,.32);--plusc:#a06cd5;--acfade:rgba(255,170,200,.32);
}
:root[data-theme="confetti"]{
--bgimg:radial-gradient(circle 4px at 10% 20%,rgba(255,90,122,.55) 98%,transparent),radial-gradient(circle 3px at 22% 64%,rgba(255,176,32,.60) 98%,transparent),radial-gradient(circle 5px at 34% 12%,rgba(124,108,255,.50) 98%,transparent),radial-gradient(circle 3px at 46% 82%,rgba(34,181,115,.55) 98%,transparent),radial-gradient(circle 4px at 58% 30%,rgba(47,155,255,.50) 98%,transparent),radial-gradient(circle 3px at 66% 70%,rgba(255,90,122,.50) 98%,transparent),radial-gradient(circle 5px at 76% 16%,rgba(255,143,178,.55) 98%,transparent),radial-gradient(circle 3px at 84% 52%,rgba(255,176,32,.55) 98%,transparent),radial-gradient(circle 4px at 92% 84%,rgba(124,108,255,.50) 98%,transparent),radial-gradient(circle 3px at 16% 90%,rgba(47,155,255,.50) 98%,transparent),radial-gradient(420px 300px at 8% -4%,rgba(255,217,160,.50),transparent 70%),radial-gradient(460px 320px at 96% 12%,rgba(255,194,221,.55),transparent 70%),radial-gradient(420px 300px at 12% 88%,rgba(221,214,255,.50),transparent 70%),linear-gradient(180deg,#fff1e6 0%,#ffeef5 50%,#f3efff 100%);
--gradimg:linear-gradient(90deg,#ff7a59,#ff5a7a 45%,#b45cff);
--heroimg:linear-gradient(120deg,#ffd9a0,#ffc2dd 55%,#ddd6ff);
--tintimg:linear-gradient(135deg,#fff3e8,#ffeef7);
--lockimg:linear-gradient(90deg,#ffc2dd,#ddd6ff);
--dash:#f0a6c0;--deep:#7a2a4a;--focus:rgba(255,90,140,.32);--plusc:#e5488f;--acfade:rgba(255,140,170,.32);
}
`;

function buyerPage(opts = {}) {
  const site = data.site;
  const code = String(opts.code || '').slice(0, 200);
  const items = data.shortcuts.filter(s => s.visible && (!opts.onlyId || s.id === opts.onlyId));
  const single = !!opts.single;
  const one = single && items[0] ? items[0] : null;
  const cards = items.map(s => {
    const feats = String(s.changelog || '').split(/[\n；;]+/).map(x => x.trim()).filter(Boolean);
    const chips = feats.slice(0, 3).map(f => `<span class="chip"><span class="chipdot" style="background:${esc(s.color)}"></span>${esc(f)}${s.isNew ? '<span class="new">NEW</span>' : ''}</span>`).join('');
    const checks = feats.map(f => `<div class="check"><span class="ck" style="background:${esc(s.color)}">✓</span><span>${esc(f)}</span></div>`).join('');
    const isLocked = isLockedMode(s) && !(opts.unlocked && opts.unlocked.has(s.id));
    const btn = !s.icloudUrl
      ? `<span class="btn disabled">更新链接待添加</span>`
      : isLocked && s.lockMode === 'order'
        ? `<span id="btnwrap-${esc(s.id)}"><button class="btn lockbtn" onclick="openOrder('${esc(s.id)}','${esc(s.name)}')">🧾 输入订单号更新</button><div class="micro center">这是付费指令：填你在小红书下单的订单号，卖家核对通过后就能更新 · 只解锁这一个</div></span>`
        : isLocked && s.lockMode === 'auto'
          ? `<span id="btnwrap-${esc(s.id)}"><button class="btn lockbtn" onclick="openUnlock('${esc(s.id)}','${esc(s.name)}')">🔒 输入口令解锁更新</button><div class="micro center">这是付费指令，在快捷指令的更新弹窗里查看「更新口令」，输入即可解锁 · 只解锁这一个</div></span>`
          : isLocked
          ? `<span id="btnwrap-${esc(s.id)}"><button class="btn lockbtn" onclick="openUnlock('${esc(s.id)}','${esc(s.name)}')">🔒 输入口令解锁更新</button><div class="micro center">这是付费指令，输入卖家发你的「更新口令」才能更新 · 只解锁这一个</div></span>`
          : `<a class="btn" href="${esc(s.icloudUrl)}">立即更新快捷指令</a><div class="micro center">适用于 iPhone / iPad · 请在 Safari 中打开</div>`;
    return `<section class="card item" style="--ac:${esc(s.color)}">
      <div class="head"><div class="icon" style="background:linear-gradient(135deg,${esc(s.color)},${esc(s.color)}bb)">${s.iconImg ? `<img src="${s.iconImg}" alt="">` : esc(s.icon)}</div>
      <div class="ttl"><h2>${esc(s.name)}</h2>
      <div><span class="badge" style="background:${esc(s.color)}">新版本 · ${esc(s.versionLabel)}${s.updatedAt ? ' · ' + esc(s.updatedAt) + ' 更新' : ''}</span></div>
      ${s.note ? `<div class="note1">${esc(s.note)}</div>` : ''}</div></div>
      ${btn}
      ${feats.length ? `<div class="divider"></div><div class="sect">本次更新</div>${chips ? `<div class="chips">${chips}</div>` : ''}${checks}` : ''}
    </section>`;
  }).join('');
  const faqHtml = parseFaq(site.faq).map(b => `<details class="faq"><summary>${esc(b.t)}<span class="plus">＋</span></summary><div class="faqbody">${esc(b.body.join('\n')).replace(/\n/g, '<br>')}</div></details>`).join('');
  const codeHtml = code ? `<section class="card"><div class="sect">🔑 授权码提醒</div>
    <div class="micro" style="margin:0 0 8px">你的授权码 / 卡密（从指令里带过来的，先存好）</div>
    <div class="codebox" id="codebox">${esc(code)}</div>
    <div class="rowbtns"><button class="mini" onclick="copyText(document.getElementById('codebox').textContent.trim(),'已复制，去新版指令里粘贴即可')">一键复制</button>${site.shopUrl ? `<a class="mini alt" href="${esc(site.shopUrl)}">去店铺续费</a>` : ''}</div>
    <div class="micro">更新快捷指令后如果它让你重新填卡密，把上面这串粘回去就行。</div></section>` : '';
  const dialogName = one ? esc(one.name) : '…';
  const replaceHtml = `<section class="card"><div class="sect">📲 已安装旧版本？</div>
    <p class="body">点上面的更新按钮后，在弹窗中选择 <b class="red">替换</b>，即可用新版覆盖旧版，不用先删旧的。</p>
    <div class="dialog"><div class="dtitle">您已经有名为“${dialogName}”的快捷指令。</div><div class="dtitle">您要替换快捷指令吗？</div>
    <div class="dbtns"><span class="dbtn replace">替换</span><span class="dbtn">保留两者</span><span class="dbtn">取消</span></div></div>
    <div class="red center" style="font-size:13px;font-weight:700;margin-top:8px">↑ 请点击「替换」</div></section>`;
  const oneLocked = one && isLockedMode(one) && !(opts.unlocked && opts.unlocked.has(one.id));
  const problemHtml = one && one.icloudUrl && !oneLocked ? `<section class="card"><div class="sect">🛟 遇到问题</div>
    <div class="check"><span class="ck" style="background:#b45cff">?</span><span><b>提示「无法打开，未受信任」？</b><br><span class="body">首次使用快捷指令需要简单设置，跟着新手教程走一遍即可。</span></span></div></section>` : '';
  const mainTitle = one ? `「${esc(one.name)}」<span class="grad">更新啦</span>` : `${esc(site.title).replace(/更新中心/, '')}<span class="grad">更新中心</span>`;
  return `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(site.title)}</title>${THEME_SCRIPT}<style>${THEME_CSS}
*{box-sizing:border-box}body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;margin:0;color:#23262b;background:#eef3fb;background-image:var(--bgimg);background-attachment:fixed}
.wrap{max-width:520px;margin:0 auto;padding:26px 16px 44px}
.topbar{display:flex;align-items:center;justify-content:space-between;background:rgba(255,255,255,.88);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(231,231,226,.9);border-radius:999px;padding:10px 18px;font-weight:800;box-shadow:0 8px 24px rgba(90,110,180,.10);margin-bottom:20px}
.topbar .brand{color:#111214}.topbar a{color:#5f666e;text-decoration:none;font-size:13px;font-weight:600}
h1.title{font-size:31px;line-height:1.3;margin:6px 0 10px;font-weight:900;letter-spacing:.5px;text-align:center}
.grad{background:var(--gradimg);-webkit-background-clip:text;background-clip:text;color:transparent}
.hero{display:flex;align-items:center;gap:16px;justify-content:center;margin:2px 0 6px}
.mascot{width:100px;height:100px;border-radius:22px;object-fit:cover;flex:0 0 auto;box-shadow:0 10px 24px rgba(90,80,60,.22);border:3px solid rgba(255,255,255,.85)}
.hero.single .mascot{width:78px;height:78px;border-radius:18px}
.herotxt{flex:1;min-width:0}
.hero .title{text-align:left;margin:0 0 6px}
.hero .sub{text-align:left;margin:0;max-width:none}
.sub{color:#5f666e;font-size:14px;line-height:1.8;margin:0 auto 16px;text-align:center;max-width:420px}
.center{text-align:center}.red{color:#e0245e}
.pill{display:block;width:fit-content;margin:0 auto 18px;background:#fff;border:1px solid rgba(231,231,226,.9);border-radius:999px;padding:10px 20px;font-size:14px;font-weight:700;color:#23262b;text-decoration:none;box-shadow:0 8px 20px rgba(90,110,180,.12)}
.herobadge{display:block;width:fit-content;margin:0 auto 14px;background:#111214;color:#fff;border-radius:999px;padding:8px 18px;font-size:13px;font-weight:700;box-shadow:0 8px 20px rgba(17,18,20,.20)}
.card{background:#fff;border:1px solid rgba(231,231,226,.9);border-radius:20px;padding:24px;margin-bottom:20px;box-shadow:0 10px 30px rgba(90,110,180,.10)}
.card.item{position:relative;overflow:hidden}
.card.item::before{content:'';position:absolute;top:0;left:0;right:0;height:6px;background:linear-gradient(90deg,var(--ac,#b8a9ff),var(--acfade) 85%)}
.sect{font-weight:800;font-size:16px;margin-bottom:12px}
.head{display:flex;gap:14px;align-items:flex-start}.icon{width:56px;height:56px;border-radius:16px;display:flex;align-items:center;justify-content:center;font-size:29px;flex:0 0 auto;box-shadow:0 6px 14px rgba(0,0,0,.12);overflow:hidden}.icon img{width:100%;height:100%;object-fit:cover;display:block}
.wxmask{position:fixed;inset:0;background:rgba(30,34,48,.45);display:none;align-items:center;justify-content:center;z-index:50;padding:20px}.wxmask.show{display:flex}
.wxbox{background:#fff;border-radius:20px;padding:26px 22px;max-width:340px;width:100%;text-align:center;box-shadow:0 18px 44px rgba(60,60,120,.28)}
.wxid{border:2px dashed var(--dash);border-radius:14px;padding:12px;font-size:18px;font-weight:900;letter-spacing:.5px;background:var(--tintimg);color:var(--deep);margin:12px 0;word-break:break-all}
.wxsteps{color:#5f666e;font-size:13.5px;line-height:1.9;text-align:left;margin:10px 0 4px}
.btn.lockbtn{border:0;width:100%;cursor:pointer;font-family:inherit;background:var(--lockimg);color:#23262b;box-shadow:0 10px 22px rgba(140,150,220,.28)}
.unlockinput{width:100%;padding:14px;border:1.5px solid #dfe4ee;border-radius:14px;font-size:17px;margin:12px 0 4px;text-align:center;box-sizing:border-box;background:#fbfcfe;color:#23262b}
.unlockinput:focus{outline:2px solid var(--focus);border-color:var(--dash)}
.unlockerr{color:#b42318;font-size:13px;min-height:18px;margin-top:6px}
.ttl{flex:1}.ttl h2{font-size:19px;margin:2px 0 8px;font-weight:900}
.badge{display:inline-block;color:#fff;font-size:12px;font-weight:700;padding:5px 11px;border-radius:999px}
.note1{color:#5f666e;font-size:13px;margin-top:7px;line-height:1.6}
.btn{display:block;text-align:center;background:#111214;color:#fff;text-decoration:none;font-size:17px;font-weight:800;padding:16px;border-radius:999px;margin-top:18px;box-shadow:0 12px 24px rgba(17,18,20,.22);letter-spacing:1px}
.btn.disabled{background:#e8eaf0;color:#5f666e;box-shadow:none}
.micro{color:#5f666e;font-size:12.5px;line-height:1.7;margin-top:9px}
.divider{height:1px;background:#eef0f4;margin:20px 0 16px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
.chip{display:inline-flex;align-items:center;gap:7px;background:#fbfcfe;border:1.5px solid #eef0f4;border-radius:999px;padding:8px 12px;font-size:13px;font-weight:700}
.chipdot{width:9px;height:9px;border-radius:50%;display:inline-block}
.new{background:#ff3b5c;color:#fff;font-size:10px;padding:2px 6px;border-radius:999px;font-weight:800}
.check{display:flex;gap:10px;align-items:flex-start;font-size:14px;line-height:1.65;margin-bottom:9px;color:#3d4450}
.ck{width:21px;height:21px;border-radius:50%;color:#fff;font-size:12px;font-weight:900;display:flex;align-items:center;justify-content:center;flex:0 0 auto;margin-top:2px}
.body{color:#5f666e;font-size:14px;line-height:1.8}
.dialog{background:#f6f8fc;border:1px solid #e7ecf4;border-radius:16px;padding:18px 16px;margin-top:12px}
.dtitle{font-size:14.5px;font-weight:700;line-height:1.7}
.dbtns{display:flex;gap:10px;margin-top:14px;flex-wrap:wrap}
.dbtn{padding:9px 16px;border-radius:999px;color:#2f7bff;font-size:14px;font-weight:600;background:#fff;border:1px solid #e7ecf4}
.dbtn.replace{color:#e0245e;border:1.5px solid #ff8fa5;background:#fff0f3;font-weight:800}
.linkbox{display:flex;gap:9px;align-items:center;background:#fff;border:1.5px solid #e7ecf4;border-radius:14px;padding:9px 9px 9px 13px;margin-top:10px}
.linktxt{flex:1;font-family:ui-monospace,Menlo,monospace;font-size:12px;color:#5f666e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.copybtn{background:#111214;color:#fff;border:0;border-radius:999px;padding:9px 15px;font-size:13px;font-weight:800;cursor:pointer}
.codebox{border:2px dashed var(--dash);border-radius:14px;padding:13px;font-size:16px;font-weight:800;word-break:break-all;background:var(--tintimg);color:var(--deep)}
.rowbtns{display:flex;gap:10px;margin-top:12px}.mini{flex:1;text-align:center;background:#111214;color:#fff;border:0;text-decoration:none;padding:12px;border-radius:999px;font-size:14px;font-weight:800;cursor:pointer;font-family:inherit}.mini.alt{background:#eef0f6;color:#23262b}
.search{width:100%;padding:14px 18px;border:1px solid #e7ecf4;border-radius:999px;font-size:16px;margin-bottom:20px;box-shadow:0 8px 20px rgba(90,110,180,.10);background:#fff;color:#23262b}
.search:focus{outline:2px solid var(--focus);border-color:var(--dash)}
.faq{background:#fff;border:1px solid rgba(231,231,226,.9);border-radius:16px;padding:15px 18px;margin-bottom:10px;box-shadow:0 6px 18px rgba(90,110,180,.07)}
.faq summary{cursor:pointer;font-weight:800;font-size:14.5px;list-style:none;display:flex;justify-content:space-between;gap:10px}.faq summary::-webkit-details-marker{display:none}.plus{color:var(--plusc)}.faqbody{color:#5f666e;font-size:13.5px;line-height:1.8;padding-top:10px}
.explore{display:flex;gap:9px;margin-top:18px}.explore a{flex:1;text-align:center;background:#fff;color:#23262b;text-decoration:none;padding:13px 6px;border-radius:999px;font-size:14px;font-weight:800;box-shadow:0 6px 16px rgba(90,110,180,.10);border:1px solid rgba(231,231,226,.9)}
.tip{color:#5f666e;font-size:12.5px;line-height:1.8;margin-top:18px;text-align:center}
.empty{color:#5f666e;text-align:center;padding:28px}
.stepline{display:flex;gap:10px;align-items:flex-start;font-size:14px;line-height:1.7;margin-bottom:10px}
.stepn{width:24px;height:24px;border-radius:50%;color:#fff;font-size:13px;font-weight:900;display:flex;align-items:center;justify-content:center;flex:0 0 auto;margin-top:1px}
</style></head><body><div class="wrap">
<div class="topbar"><span class="brand">🎈 ${esc(site.title)}</span>${site.wechat ? `<a href="#" onclick="contactSeller(event)">联系卖家</a>` : (site.contactUrl ? `<a href="${esc(site.contactUrl)}">联系卖家</a>` : '')}</div>
<span class="herobadge">✦ 持续更新中 · 共 ${items.length} 个指令 ✦</span>
<div class="hero${single ? ' single' : ''}"><img class="mascot" src="/assets/lu-sleep.jpg" alt="LU 保存助手" onerror="this.style.display='none'"><div class="herotxt"><h1 class="title">${mainTitle}</h1>
<p class="sub">${esc(site.subtitle)}</p></div></div>
${site.tutorialUrl ? `<a class="pill" href="${esc(site.tutorialUrl)}">▶ 查看视频教程</a>` : ''}
${single ? '' : `<input class="search" id="q" placeholder="🔍 搜索你的指令名称…" oninput="filt()">`}
<div id="list">${cards || '<div class="empty">暂时还没有上架的指令</div>'}</div>
${codeHtml}
${replaceHtml}
${problemHtml}
<section class="card"><div class="sect">🌈 更新只要 3 步</div>
<div class="stepline"><span class="stepn" style="background:#ff5a7a">1</span><span>点对应指令的「立即更新快捷指令」按钮</span></div>
<div class="stepline"><span class="stepn" style="background:#ff9f1c">2</span><span>打开后点「添加快捷指令」，弹窗里选 <b class="red">替换</b></span></div>
<div class="stepline"><span class="stepn" style="background:#b45cff">3</span><span>回快捷指令 App 把旧版删掉，只留新版，开用</span></div></section>
${faqHtml ? `<div class="sect" style="margin:20px 2px 12px">💬 重要说明 / 常见问题</div>` + faqHtml : ''}
<div class="explore">${single ? `<a href="/">全部指令</a>` : ''}${site.shopUrl ? `<a href="${esc(site.shopUrl)}">🛒 去店铺</a>` : ''}${site.wechat ? `<a href="#" onclick="contactSeller(event)">💬 联系卖家</a>` : (site.contactUrl ? `<a href="${esc(site.contactUrl)}">💬 联系卖家</a>` : '')}<a href="#" onclick="window.scrollTo({top:0,behavior:'smooth'});return false">↑ 回顶部</a></div>
<div class="wxmask" id="wxmask"><div class="wxbox"><div style="font-size:19px;font-weight:900">✅ 微信号已复制</div>
<div class="wxid" id="wxid">${esc(site.wechat || '')}</div>
<div class="wxsteps">这是卖家的 <b>微信号</b>，接下来：<br>1️⃣ 打开微信<br>2️⃣ 点右上角「＋」→「添加朋友」<br>3️⃣ 把微信号粘贴到搜索框，搜索添加即可</div>
<div class="rowbtns"><button class="mini alt" onclick="copyWx()">再复制一次</button><button class="mini" onclick="document.getElementById('wxmask').classList.remove('show')">知道了</button></div></div></div>
<div class="wxmask" id="unlockmask"><div class="wxbox"><div style="font-size:19px;font-weight:900">🔒 解锁更新</div>
<div class="micro" style="margin-top:6px">输入卖家发你的「<span id="unlockname"></span>」更新口令</div>
<input class="unlockinput" id="unlockcode" placeholder="输入更新口令" autocomplete="off">
<div class="unlockerr" id="unlockerr"></div>
<div class="rowbtns"><button class="mini alt" onclick="document.getElementById('unlockmask').classList.remove('show')">取消</button><button class="mini" onclick="doUnlock()">解锁</button></div>
<div class="micro">没收到口令？点「联系卖家」找卖家要。解锁一次后，这台设备下次自动解锁这个指令。</div></div></div>
<div class="wxmask" id="ordermask"><div class="wxbox"><div style="font-size:19px;font-weight:900">🧾 订单号核对更新</div>
<div class="micro" style="margin-top:6px">填你在小红书购买「<span id="ordername"></span>」时的订单号<br>（小红书 App → 我的订单 里能找到）</div>
<input class="unlockinput" id="orderno" placeholder="输入订单号" autocomplete="off">
<div class="unlockerr" id="ordermsg" style="color:#7a7488"></div>
<div class="rowbtns"><button class="mini alt" onclick="document.getElementById('ordermask').classList.remove('show')">取消</button><button class="mini" onclick="doOrder()">提交核对</button></div>
<div class="micro">第一次提交后要等卖家在后台核对通过；通过后回来再输一次同一个订单号，就能直接更新。这台设备通过后会记住，下次不用再输。</div></div></div>
<div class="tip">${esc(site.footerTip)}</div>
</div><script>
function filt(){var q=document.getElementById('q').value.trim().toLowerCase();document.querySelectorAll('.item').forEach(function(c){c.style.display=!q||c.textContent.toLowerCase().includes(q)?'':'none'})}
function copyText(t,msg){if(navigator.clipboard&&t)navigator.clipboard.writeText(t).then(function(){alert(msg||'已复制')});}
var WXID=${JSON.stringify(site.wechat || '')};
function copyWx(){if(!WXID)return;function done(){document.getElementById('wxmask').classList.add('show')}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(WXID).then(done).catch(function(){fallback()})}else fallback();function fallback(){var ta=document.createElement('textarea');ta.value=WXID;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();try{document.execCommand('copy')}catch(e){}document.body.removeChild(ta);done()}}
function contactSeller(e){if(e)e.preventDefault();copyWx();}
var unlockSlug='';
function openUnlock(slug,name){unlockSlug=slug;document.getElementById('unlockname').textContent=name;document.getElementById('unlockerr').textContent='';document.getElementById('unlockcode').value='';document.getElementById('unlockmask').classList.add('show');setTimeout(function(){document.getElementById('unlockcode').focus()},80)}
async function doUnlock(){var code=document.getElementById('unlockcode').value.trim();var err=document.getElementById('unlockerr');if(!code){err.textContent='先输入口令';return}
try{const r=await fetch('/api/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slug:unlockSlug,code:code})});const d=await r.json();
if(d.ok&&d.icloudUrl){document.getElementById('unlockmask').classList.remove('show');var w=document.getElementById('btnwrap-'+unlockSlug);if(w){w.innerHTML='<a class="btn" href="'+d.icloudUrl+'">立即更新快捷指令</a><div class="micro center">已解锁 ✅ 适用于 iPhone / iPad · 请在 Safari 中打开</div>'}else{location.reload()}}
else err.textContent=d.error||'口令不对，再检查一下'}catch(e){err.textContent='网络不太好，再试一次'}}
var orderSlug='';
function openOrder(slug,name){orderSlug=slug;document.getElementById('ordername').textContent=name;var m=document.getElementById('ordermsg');m.textContent='';document.getElementById('orderno').value='';document.getElementById('ordermask').classList.add('show');setTimeout(function(){document.getElementById('orderno').focus()},80)}
async function doOrder(){var no=document.getElementById('orderno').value.trim();var m=document.getElementById('ordermsg');if(!no){m.textContent='先输入订单号';return}
m.textContent='提交中…';
try{const r=await fetch('/api/order-access',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slug:orderSlug,orderNo:no})});const d=await r.json();
if(d.status==='approved'&&d.icloudUrl){document.getElementById('ordermask').classList.remove('show');var w=document.getElementById('btnwrap-'+orderSlug);if(w){w.innerHTML='<a class="btn" href="'+d.icloudUrl+'">立即更新快捷指令</a><div class="micro center">订单已核对 ✅ 适用于 iPhone / iPad · 请在 Safari 中打开</div>'}else{location.reload()}}
else if(d.status==='pending'||d.status==='submitted'){m.innerHTML='✅ 已提交！卖家核对通过后，你再回来输一次这个订单号就能更新。<br>着急的话可以点「联系卖家」催一下。'}
else if(d.status==='rejected'){m.textContent='这个订单号没通过核对 😢 检查一下有没有输错，或点「联系卖家」问卖家'}
else m.textContent=d.error||'提交失败，再试一次'}catch(e){m.textContent='网络不太好，再试一次'}}
</script></body></html>`;
}

const ADMIN_HTML = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>指令更新中心 · 管理后台</title>${THEME_SCRIPT}<style>${THEME_CSS}
*{box-sizing:border-box}body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;max-width:980px;margin:0 auto;padding:26px 16px 48px;color:#23262b;background:#eef3fb;background-image:var(--bgimg);background-attachment:fixed}
input,button,textarea,select{font-size:14px;padding:10px 12px;border-radius:10px;border:1px solid #dfe4ee;background:#fff;color:#23262b;font-family:inherit}
input:focus,textarea:focus,select:focus{outline:2px solid var(--focus);border-color:var(--dash)}
button{background:#111214;color:#fff;border:0;cursor:pointer;padding:10px 18px;border-radius:999px;font-weight:700}
button.ghost{background:#eef0f6;color:#23262b}
button.danger{background:#fef3f2;color:#b42318}
.card{background:#fff;padding:22px;border-radius:20px;margin-bottom:20px;box-shadow:0 10px 30px rgba(90,110,180,.10);border:1px solid #e7e7e2}
label{font-size:12.5px;color:#5f666e;display:block;margin:10px 0 4px}
.row{display:flex;gap:8px;flex-wrap:wrap}.row>*{flex:1;min-width:120px}
textarea{width:100%;box-sizing:border-box}
.tip{color:#5f666e;font-size:12.5px;line-height:1.7}
h3{margin:4px 0 10px;font-size:17px;font-weight:800}
code{background:#f1f4fa;border-radius:6px;padding:1px 5px}
.hero{background:var(--heroimg);border-radius:20px;padding:24px 22px;margin-bottom:20px;box-shadow:0 10px 30px rgba(90,110,180,.12);display:flex;align-items:center;gap:16px}
.hero .pika{width:84px;height:84px;border-radius:18px;object-fit:cover;flex:0 0 auto;box-shadow:0 8px 20px rgba(90,80,60,.25);border:3px solid rgba(255,255,255,.8)}
.hero h2{margin:0 0 6px;font-size:22px;font-weight:900;color:#111214}
.hero p{margin:0;color:#3d4450;font-size:13.5px}
.scbox{border:1px solid #e7e7e2;border-radius:16px;padding:16px;margin-bottom:14px;overflow-x:auto;background:#fff}
.reqbox{border:1px solid #e7e7e2;border-radius:14px;padding:12px 14px;margin:8px 0;overflow-x:auto;background:#fff}
.xnav{position:sticky;top:8px;z-index:60;display:flex;gap:6px;background:rgba(255,255,255,.92);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(231,231,226,.9);border-radius:999px;padding:6px;box-shadow:0 8px 24px rgba(90,110,180,.12);margin-bottom:16px}
.xnav a{flex:1;text-align:center;text-decoration:none;font-size:15px;font-weight:700;padding:10px 6px;border-radius:999px;color:#23262b;background:transparent}
.xnav a.on{background:#111214;color:#fff}
</style></head>
<body><nav class="xnav"><a href="https://mediasaver-fafo.onrender.com/admin">🎫 卡密后台</a><a class="on" href="https://shortcut-update-center.onrender.com/admin">🔄 指令更新中心</a></nav><div class="hero"><img class="pika" src="/assets/pikachu-sleep.jpg" alt="" onerror="this.style.display='none'"><div><h2>你好，这里是 指令更新中心工作台</h2><p id="heroDate">买家更新与版本管理</p></div></div>
<div class="card" id="loginBox"><p>输入管理员口令（首次使用时输入即设为口令，请记牢）</p><input type="password" id="pw" placeholder="管理员口令"> <button onclick="login()">登录</button></div>
<div id="main" style="display:none">
<div class="card"><h3>站点设置</h3>
<label>页面标题</label><input id="sTitle" style="width:100%">
<label>副标题 / 说明</label><textarea id="sSub" rows="2"></textarea>
<div class="row"><div><label>店铺链接</label><input id="sShop" style="width:100%"></div><div><label>联系卖家链接（备用）</label><input id="sContact" style="width:100%"></div></div>
<label>客服微信号（买家点「联系卖家」时自动复制这个微信号，并弹窗提示去微信粘贴搜索添加；填了微信号就优先用微信号，联系链接作备用）</label><input id="sWechat" style="width:100%" placeholder="如 T03270516">
<label>视频教程链接（可空，填了买家页顶部会出现「▶ 查看视频教程」胶囊按钮）</label><input id="sTut" style="width:100%" placeholder="https://…">
<label>重要说明 / 常见问题（买家页底部折叠区；每个问题以 ## 开头，下一行起写答案）</label><textarea id="sFaq" rows="7" placeholder="## 更新后要重新激活吗？&#10;不用，…"></textarea>
<label>底部提示</label><textarea id="sTip" rows="2"></textarea>
<p><button onclick="saveSite()">保存站点设置</button> <span id="siteTip" class="tip"></span></p>
<p class="tip">买家页地址就是本站首页 <b>/</b>，把这个链接放进每个指令的更新提示里、或发给买家即可。导出备份很重要：定期点下面导出，丢了可导入恢复。</p>
<p><button class="ghost" onclick="exp()">导出数据 JSON 备份</button> <label style="display:inline-block;border:1px solid #ccc;padding:8px;border-radius:8px;cursor:pointer">导入备份<input type="file" style="display:none" onchange="impF(this)"></label></p>
</div>
<div class="card"><h3>📥 更新申请 · 订单号核对（待核对 <span id="reqCnt">0</span> 条）</h3><div id="reqList"></div><p class="tip">买家在更新页提交订单号后会出现在这里。你去小红书后台核对这个订单确实买了对应指令，点「通过」；买家再输一次订单号就能更新。通过后买家那台设备会记住，也可以在这里「撤销」。</p></div>
<div class="card"><h3>指令列表（共 <span id="cnt"></span> 个）</h3><div id="list"></div>
<p><button onclick="addOne()">＋ 新增一个指令</button></p>
<p class="tip">发新版流程：① 在快捷指令 App 导出新版 iCloud 链接 ② 在对应指令这里把版本号改大（如 2→3）、更新说明写清、iCloud 链接换成新链接、勾上「标记 NEW」、日期改今天 ③ 保存。买家打开更新页就能点按钮更替；已接入检查接口的指令还会自动弹窗提醒。<br>每个指令的检查接口：<code>/api/check?slug=指令ID&ver=买家当前版本号</code>，返回 hasUpdate / latestVer / updateUrl / updateNote。</p></div>
</div>
<script>
async function api(u,o={}){const r=await fetch(u,{headers:{'Content-Type':'application/json'},...o});return r.json()}
let S=[];
async function login(){const d=await api('/api/admin/login',{method:'POST',body:JSON.stringify({password:pw.value})});if(d.ok){loginBox.style.display='none';main.style.display='block';load()}else alert(d.error||'口令错误')}
async function load(){const d=await api('/api/admin/data');if(!d.ok)return;S=d.shortcuts;sTitle.value=d.site.title||'';sSub.value=d.site.subtitle||'';sShop.value=d.site.shopUrl||'';sContact.value=d.site.contactUrl||'';sWechat.value=d.site.wechat||'';sTut.value=d.site.tutorialUrl||'';sFaq.value=d.site.faq||'';sTip.value=d.site.footerTip||'';render();loadReq()}
var RQ=[];
function reqName(slug){var s=S.find(function(x){return x.id===slug});return s?s.name:slug}
async function loadReq(){const d=await api('/api/admin/requests');if(!d.ok)return;RQ=d.requests||[];var pend=RQ.filter(function(r){return r.status==='pending'}).length;reqCnt.textContent=pend;
reqList.innerHTML=RQ.length?RQ.map(function(r,ix){var pill=r.status==='approved'?'<b style="color:#0a9d58">已通过</b>':r.status==='rejected'?'<b style="color:#e5484d">已拒绝</b>':'<b style="color:#e8890c">待核对</b>';
var btns=r.status==='pending'?'<button onclick="decide('+ix+',1)">✅ 通过</button> <button class="ghost" onclick="decide('+ix+',2)">拒绝</button>':(r.status==='approved'?'<button class="ghost" onclick="decide('+ix+',2)">撤销通过</button>':'<button class="ghost" onclick="decide('+ix+',3)">恢复待核对</button>');
return '<div class="reqbox"><b>'+reqName(r.slug)+'</b> · 订单号 <code style="font-size:14px">'+r.orderNo+'</code> · '+pill+'<br><span class="tip">提交：'+String(r.createdAt||'').replace('T',' ').slice(0,16)+(r.decidedAt?' · 处理：'+String(r.decidedAt).replace('T',' ').slice(0,16):'')+'</span><div style="margin-top:6px">'+btns+'</div></div>'}).join(''):'<p class="tip">还没有买家提交订单号。</p>'}
async function decide(ix,code){const r=RQ[ix];if(!r)return;const st=['','approved','rejected','pending'][code]||'pending';const d=await api('/api/admin/requests/decision',{method:'POST',body:JSON.stringify({id:r.id,decision:st})});if(d.ok)loadReq();else alert(d.error||'操作失败')}
function render(){cnt.textContent=S.length;list.innerHTML=S.map((s,i)=>'<div class="scbox">'
+'<div class="row"><div><label>指令名称</label><input style="width:100%" value="'+ea(s.name)+'" onchange="S['+i+'].name=this.value"></div><div style="flex:0 0 90px;min-width:90px"><label>图标 emoji</label><input style="width:100%" value="'+ea(s.icon)+'" onchange="S['+i+'].icon=this.value"></div><div style="flex:0 0 110px;min-width:110px"><label>主题色</label><input type="color" style="width:100%;height:38px" value="'+ea(s.color)+'" onchange="S['+i+'].color=this.value"></div></div>'
+'<div style="display:flex;gap:10px;align-items:center;margin-top:8px">'+(s.iconImg?'<img src="'+s.iconImg+'" style="width:44px;height:44px;border-radius:11px;object-fit:cover;border:1px solid #eee">':'<span class="tip">图标图片：未上传（现在用上面的 emoji）</span>')+'<label style="display:inline-block;border:1px solid #ccc;padding:7px 10px;border-radius:8px;cursor:pointer;margin:0">上传图标图片<input type="file" accept="image/*" style="display:none" onchange="upIcon('+i+',this)"></label>'+(s.iconImg?'<button class="ghost" onclick="clearIcon(\'+i+\')">清除图片，用 emoji</button>':'')+'<span class="tip">上传后自动压成小图；记得点下面「保存这个指令」才生效</span></div>'
+'<div class="row"><div><label>指令 ID（slug，检查接口用，别随便改）</label><input style="width:100%" value="'+ea(s.id)+'" onchange="S['+i+'].id=this.value"></div><div><label>版本号（数字，越大越新）</label><input type="number" style="width:100%" value="'+s.version+'" onchange="S['+i+'].version=+this.value"></div><div><label>显示版本（如 v3）</label><input style="width:100%" value="'+ea(s.versionLabel)+'" onchange="S['+i+'].versionLabel=this.value"></div><div><label>更新日期</label><input style="width:100%" placeholder="2026-12-01" value="'+ea(s.updatedAt)+'" onchange="S['+i+'].updatedAt=this.value"></div></div>'
+'<label>一句话简介</label><input style="width:100%" value="'+ea(s.note)+'" onchange="S['+i+'].note=this.value">'
+'<label>新版 iCloud 链接（买家点按钮跳这里）</label><input style="width:100%" placeholder="https://www.icloud.com/shortcuts/…" value="'+ea(s.icloudUrl)+'" onchange="S['+i+'].icloudUrl=this.value">'
+'<label>更新方式（分通道加密，防止买一个装全部）</label><select onchange="S['+i+'].lockMode=this.value;syncLockUI('+i+')"><option value="open"'+(s.lockMode==='open'?' selected':'')+'>不加密 · 任何人可更新</option><option value="order"'+(s.lockMode==='order'?' selected':'')+'>订单号核对 · 买家提交小红书订单号，你在后台通过（推荐）</option><option value="code"'+(s.lockMode==='code'?' selected':'')+'>共享口令 · 买家输下面的口令解锁</option><option value="auto"'+(s.lockMode==='auto'?' selected':'')+'>自动口令 · 每 30 分钟自动轮换（口令在指令更新弹窗里给买家）</option></select>'
+'<div id="autoInfo'+i+'" class="tip" style="'+(s.lockMode==='auto'?'':'display:none;')+'background:#f4f1fd;border-radius:10px;padding:10px;margin-top:8px">🔄 自动口令（系统生成，你不用管）：当前口令 <b style="font-size:17px;color:#5b21b6">'+ea((s.autoCode&&s.autoCode.code)||'保存后自动生成')+'</b>'+(s.autoCode&&s.autoCode.rotatedAt?' · 下次轮换：'+new Date(s.autoCode.rotatedAt+1800000).toLocaleString():'')+'<br>每 30 分钟自动换新码，上一个码多保留一代，买家刚看到旧码也不会卡住。当前口令会同步到 LU 指令的更新弹窗里，买家输它解锁这一个。</div>'
+'<label>更新口令（仅「共享口令」方式用：卖出时把口令发给买家，泄露了就在这里换一个）</label><input id="ac'+i+'" style="width:100%" placeholder="如 lu-kami-2026" value="'+ea(s.accessCode||'')+'"'+(s.lockMode==='auto'?' disabled':'')+' onchange="S['+i+'].accessCode=this.value">'
+'<label>更新说明（可多行）</label><textarea rows="3" onchange="S['+i+'].changelog=this.value">'+ea(s.changelog)+'</textarea>'
+'<p><label style="display:inline"><input type="checkbox" '+(s.visible?'checked':'')+' onchange="S['+i+'].visible=this.checked"> 在买家页显示</label> &nbsp; <label style="display:inline"><input type="checkbox" '+(s.isNew?'checked':'')+' onchange="S['+i+'].isNew=this.checked"> 标记 NEW 有更新</label></p>'
+'<p><button onclick="saveOne('+i+')">保存这个指令</button> <button class="ghost" onclick="move('+i+',-1)">↑ 上移</button> <button class="ghost" onclick="move('+i+',1)">↓ 下移</button> <button class="danger" onclick="delOne('+i+')">删除</button> <span class="tip" id="tip'+i+'"></span></p></div>').join('')}
function syncLockUI(i){var m=S[i].lockMode;var ac=document.getElementById('ac'+i);if(ac)ac.disabled=(m==='auto');var ai=document.getElementById('autoInfo'+i);if(ai)ai.style.display=(m==='auto')?'':'none'}
function ea(v){return String(v??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')}
async function saveOne(i){const d=await api('/api/admin/shortcuts',{method:'POST',body:JSON.stringify({shortcut:S[i]})});document.getElementById('tip'+i).textContent=d.ok?'已保存 ✅ 买家页即时生效':'保存失败：'+(d.error||'');if(d.ok)load()}
async function saveSite(){const d=await api('/api/admin/site',{method:'POST',body:JSON.stringify({site:{title:sTitle.value,subtitle:sSub.value,shopUrl:sShop.value.trim(),contactUrl:sContact.value.trim(),wechat:sWechat.value.trim(),tutorialUrl:sTut.value.trim(),faq:sFaq.value,footerTip:sTip.value}})});siteTip.textContent=d.ok?'已保存 ✅':(d.error||'失败')}
async function addOne(){S.push({id:'shortcut-'+Date.now(),name:'新指令',icon:'📲',iconImg:'',color:'#ff5a7a',version:1,versionLabel:'v1',updatedAt:'',changelog:'',icloudUrl:'',accessCode:'',lockMode:'order',visible:true,isNew:true,note:''});render();window.scrollTo(0,document.body.scrollHeight)}
function clearIcon(i){S[i].iconImg='';render()}
function upIcon(i,inp){const f=inp.files&&inp.files[0];if(!f)return;const img=new Image();img.onload=function(){const c=document.createElement('canvas');const sz=192;c.width=sz;c.height=sz;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,sz,sz);const sc=Math.max(sz/img.width,sz/img.height);const w=img.width*sc,h=img.height*sc;x.drawImage(img,(sz-w)/2,(sz-h)/2,w,h);URL.revokeObjectURL(img.src);S[i].iconImg=c.toDataURL('image/jpeg',0.85);render()};img.src=URL.createObjectURL(f)}
async function delOne(i){if(!confirm('删除「'+S[i].name+'」？'))return;await api('/api/admin/delete',{method:'POST',body:JSON.stringify({id:S[i].id})});load()}
async function move(i,dir){const j=i+dir;if(j<0||j>=S.length)return;const t=S[i];S[i]=S[j];S[j]=t;await api('/api/admin/reorder',{method:'POST',body:JSON.stringify({ids:S.map(x=>x.id)})});load()}
async function exp(){const d=await api('/api/admin/export');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}));a.download='shortcut-update-center-backup.json';a.click()}
function impF(inp){const f=inp.files[0];f.text().then(async t=>{await api('/api/admin/import',{method:'POST',body:t});alert('导入完成，请重新登录');location.reload()})}
try{document.getElementById('heroDate').textContent='今天是 '+new Date().toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long'})+' · 买家更新与版本管理'}catch(e){}
</script></body></html>`;

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && ASSETS[u.pathname]) { const buf = ASSETS[u.pathname]; res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400', 'Content-Length': buf.length }); return res.end(buf); }
    if (req.method === 'GET' && u.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(buyerPage({ code: u.searchParams.get('code') || '', unlocked: unlockedIds(req) })); }
    if (req.method === 'POST' && u.pathname === '/api/unlock') {
      const b = await readBody(req);
      const s = data.shortcuts.find(x => x.id === String(b.slug || ''));
      if (!s) return json(res, 404, { ok: false, error: '指令不存在' });
      if (s.lockMode === 'auto') {
        ensureAutoCode(s);
        if (!autoCodeOk(s, b.code)) return json(res, 401, { ok: false, error: '口令不对或已换新，回到快捷指令的更新弹窗里看当前口令' });
        res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': `suc_ul_${s.id}=${autoToken(s)}; Path=/; HttpOnly; Max-Age=2592000` });
        return res.end(JSON.stringify({ ok: true, icloudUrl: s.icloudUrl }));
      }
      if (s.accessCode && sha(String(b.code || '')) !== sha(s.accessCode)) return json(res, 401, { ok: false, error: '口令不对，再检查一下卖家发你的口令' });
      if (s.accessCode) { res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': `suc_ul_${s.id}=${unlockToken(s)}; Path=/; HttpOnly; Max-Age=2592000` }); return res.end(JSON.stringify({ ok: true, icloudUrl: s.icloudUrl })); }
      return json(res, 200, { ok: true, icloudUrl: s.icloudUrl });
    }
    if (req.method === 'POST' && u.pathname === '/api/order-access') {
      const b = await readBody(req);
      const s = data.shortcuts.find(x => x.id === String(b.slug || ''));
      if (!s) return json(res, 404, { ok: false, error: '指令不存在' });
      if (s.lockMode !== 'order') return json(res, 400, { ok: false, error: '这个指令不是订单号核对方式' });
      const orderNo = String(b.orderNo || '').trim().slice(0, 40);
      if (orderNo.length < 6) return json(res, 400, { ok: false, error: '订单号太短，检查一下小红书订单' });
      let r = data.requests.find(x => x.slug === s.id && x.orderNo === orderNo);
      if (!r) { r = { id: 'r' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), slug: s.id, orderNo, status: 'pending', createdAt: new Date().toISOString(), decidedAt: '' }; data.requests.unshift(r); await saveData(); return json(res, 200, { ok: true, status: 'submitted' }); }
      if (r.status === 'approved') { res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': `suc_ord_${s.id}=${orderToken(r)}; Path=/; HttpOnly; Max-Age=2592000` }); return res.end(JSON.stringify({ ok: true, status: 'approved', icloudUrl: s.icloudUrl })); }
      return json(res, 200, { ok: true, status: r.status });
    }
    if (req.method === 'GET' && u.pathname === '/updates') { res.writeHead(302, { Location: '/' }); return res.end(); }
    if (req.method === 'GET' && u.pathname === '/health') return json(res, 200, { ok: true, service: 'shortcut-update-center', store: USE_REDIS && redisReady ? 'redis' : 'file', count: data.shortcuts.length });
    if (req.method === 'GET' && u.pathname === '/admin') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(ADMIN_HTML); }
    if (req.method === 'GET' && u.pathname === '/api/shortcuts') return json(res, 200, { ok: true, site: data.site, shortcuts: data.shortcuts.filter(s => s.visible).map(publicItem) });
    // 检查接口：GET ?slug=&ver=  /  POST {slug,ver}
    if (u.pathname === '/api/check' && (req.method === 'GET' || req.method === 'POST')) {
      const b = req.method === 'POST' ? await readBody(req) : {};
      const slug = String(u.searchParams.get('slug') || b.slug || b.id || '');
      const ver = parseInt(u.searchParams.get('ver') ?? b.ver ?? b.version) || 0;
      const s = data.shortcuts.find(x => x.id === slug);
      if (!s) return json(res, 404, { ok: false, error: '指令不存在', slug });
      const codeIn = String(u.searchParams.get('code') || b.code || '');
      if (s.lockMode === 'auto') ensureAutoCode(s);
      const codeOk = s.lockMode === 'order' ? data.requests.some(x => x.slug === s.id && x.orderNo === codeIn && x.status === 'approved')
        : s.lockMode === 'code' ? codeIn === s.accessCode
        : s.lockMode === 'auto' ? autoCodeOk(s, codeIn)
        : true;
      return json(res, 200, { ok: true, slug: s.id, name: s.name, currentVer: ver, latestVer: s.version, versionLabel: s.versionLabel, hasUpdate: s.version > ver, updateNote: s.changelog, updateUrl: codeOk ? s.icloudUrl : '', locked: isLockedMode(s) && !codeOk, updatesPage: '/update/' + s.id, updatedAt: s.updatedAt });
    }
    if (req.method === 'GET' && u.pathname.startsWith('/update/')) {
      const slug = decodeURIComponent(u.pathname.slice('/update/'.length));
      const s = data.shortcuts.find(x => x.id === slug && x.visible);
      if (!s) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(`<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>没找到这个指令</title>${THEME_SCRIPT}<style>${THEME_CSS}body{font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;margin:0;color:#23262b;background:#eef3fb;background-image:var(--bgimg);background-attachment:fixed;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}.c{background:#fff;border-radius:20px;padding:30px 26px;box-shadow:0 10px 30px rgba(90,110,180,.12);text-align:center;max-width:340px}p{font-size:16px;font-weight:700;margin:0 0 18px}a{display:inline-block;background:#111214;color:#fff;text-decoration:none;font-weight:800;padding:12px 26px;border-radius:999px}</style></head><body><div class="c"><p>没找到这个指令</p><a href="/">回更新中心</a></div></body></html>`); }
      // 单指令更新页：指令内部弹窗跳这里，只显示这一个；?code= 会回显买家的卡密方便更新后重填
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(buyerPage({ single: true, onlyId: s.id, code: u.searchParams.get('code') || '', unlocked: unlockedIds(req) }));
    }
    if (req.method === 'POST' && u.pathname === '/api/admin/login') {
      const b = await readBody(req);
      if (!b.password) return json(res, 400, { ok: false, error: '口令不能为空' });
      if (!data.adminPassHash) { data.adminPassHash = sha(b.password); saveData(); }
      if (sha(b.password) !== data.adminPassHash) return json(res, 401, { ok: false, error: '口令错误' });
      const t = crypto.randomBytes(16).toString('hex'); sessions.add(t);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': `suc_admin=${t}; Path=/; HttpOnly` });
      return res.end(JSON.stringify({ ok: true }));
    }
    if (u.pathname.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: '未登录' });
      if (req.method === 'GET' && u.pathname === '/api/admin/data') { ensureAllAutoCodes(); return json(res, 200, { ok: true, site: data.site, shortcuts: data.shortcuts }); }
      if (req.method === 'GET' && u.pathname === '/api/admin/requests') return json(res, 200, { ok: true, requests: data.requests });
      if (req.method === 'GET' && u.pathname === '/api/admin/export') return json(res, 200, data);
      const b = await readBody(req);
if (u.pathname === '/api/admin/requests/decision') { const r = data.requests.find(x => x.id === b.id); if (!r) return json(res, 404, { ok: false, error: '申请不存在' }); if (!['approved', 'rejected', 'pending'].includes(b.decision)) return json(res, 400, { ok: false, error: 'decision 无效' }); r.status = b.decision; r.decidedAt = new Date().toISOString(); saveData(); return json(res, 200, { ok: true, requests: data.requests }); }
      if (u.pathname === '/api/admin/site') { data.site = { ...data.site, ...(b.site || {}) }; saveData(); return json(res, 200, { ok: true, site: data.site }); }
      if (u.pathname === '/api/admin/shortcuts') {
        const s = b.shortcut || {};
        if (!s.id) return json(res, 400, { ok: false, error: '缺少指令ID' });
        const idx = data.shortcuts.findIndex(x => x.id === s.id);
        // 若改了ID导致找不到，按提交的当新增处理前先尝试用 oldId
        if (idx >= 0) data.shortcuts[idx] = s; else data.shortcuts.push(s);
        saveData();
        const saved = data.shortcuts.find(x => x.id === s.id);
        if (saved && saved.lockMode === 'auto') { ensureAutoCode(saved); publishAutoCode(saved); }
        return json(res, 200, { ok: true });
      }
      if (u.pathname === '/api/admin/delete') { data.shortcuts = data.shortcuts.filter(x => x.id !== b.id); saveData(); return json(res, 200, { ok: true }); }
      if (u.pathname === '/api/admin/reorder') { const ids = Array.isArray(b.ids) ? b.ids : []; data.shortcuts.sort((a, b2) => ids.indexOf(a.id) - ids.indexOf(b2.id)); saveData(); return json(res, 200, { ok: true }); }
      if (u.pathname === '/api/admin/import') { data = b; normalize(); saveData(); sessions.clear(); return json(res, 200, { ok: true }); }
    }
    return json(res, 404, { ok: false, error: 'not found' });
  } catch (e) { return json(res, 500, { ok: false, error: String(e.message || e) }); }
});
initData().finally(() => { ensureAllAutoCodes(); server.listen(PORT, () => console.log('listening on ' + PORT + ', store=' + (USE_REDIS && redisReady ? 'redis' : 'file'))); });
