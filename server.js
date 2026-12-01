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
    visible: s.visible !== false,
    isNew: !!s.isNew,
    note: String(s.note || '').slice(0, 200)
  }));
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
const publicItem = s => ({ id: s.id, name: s.name, icon: s.icon, iconImg: s.iconImg || '', color: s.color, version: s.version, versionLabel: s.versionLabel, updatedAt: s.updatedAt, changelog: s.changelog, icloudUrl: s.accessCode ? '' : s.icloudUrl, locked: !!s.accessCode, isNew: s.isNew, note: s.note });
const unlockToken = s => sha(s.id + ':' + s.accessCode + ':' + (data.unlockSecret || ''));
function unlockedIds(req) {
  const ck = req.headers.cookie || '';
  const set = new Set();
  data.shortcuts.forEach(s => { if (s.accessCode && ck.includes('suc_ul_' + s.id + '=' + unlockToken(s))) set.add(s.id); });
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
    const isLocked = !!s.accessCode && !(opts.unlocked && opts.unlocked.has(s.id));
    const btn = !s.icloudUrl
      ? `<span class="btn disabled">更新链接待添加</span>`
      : isLocked
        ? `<span id="btnwrap-${esc(s.id)}"><button class="btn lockbtn" onclick="openUnlock('${esc(s.id)}','${esc(s.name)}')">🔒 输入口令解锁更新</button><div class="micro center">这是付费指令，输入卖家发你的「更新口令」才能更新 · 只解锁这一个</div></span>`
        : `<a class="btn" href="${esc(s.icloudUrl)}">立即更新快捷指令</a><div class="micro center">适用于 iPhone / iPad · 请在 Safari 中打开</div>`;
    return `<section class="card item">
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
  const oneLocked = one && one.accessCode && !(opts.unlocked && opts.unlocked.has(one.id));
  const problemHtml = one && one.icloudUrl && !oneLocked ? `<section class="card"><div class="sect">🛟 遇到问题</div>
    <div class="check"><span class="ck" style="background:#ffb020">!</span><span><b>点击更新没反应？</b><br><span class="body">复制下方链接，粘贴到 Safari 浏览器中打开</span></span></div>
    <div class="linkbox"><span class="linktxt" id="ilink">${esc(one.icloudUrl)}</span><button class="copybtn" onclick="copyText(document.getElementById('ilink').textContent.trim(),'链接已复制，去 Safari 粘贴打开')">复制</button></div>
    <div class="check" style="margin-top:12px"><span class="ck" style="background:#b45cff">?</span><span><b>提示「无法打开，未受信任」？</b><br><span class="body">首次使用快捷指令需要简单设置，跟着新手教程走一遍即可。</span></span></div></section>` : '';
  const mainTitle = one ? `「${esc(one.name)}」<span class="grad">更新啦</span>` : `${esc(site.title).replace(/更新中心/, '')}<span class="grad">更新中心</span>`;
  return `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(site.title)}</title><style>
*{box-sizing:border-box}body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;margin:0;color:#22202a;background:#fbf8ff;background-image:radial-gradient(420px 300px at 8% -4%,rgba(255,138,190,.38),transparent 70%),radial-gradient(460px 320px at 96% 12%,rgba(167,139,250,.36),transparent 70%),radial-gradient(420px 300px at 12% 88%,rgba(120,190,255,.30),transparent 70%),radial-gradient(380px 280px at 92% 92%,rgba(255,196,86,.32),transparent 70%);background-attachment:fixed}
.wrap{max-width:520px;margin:0 auto;padding:26px 16px 44px}
.topbar{display:flex;align-items:center;justify-content:space-between;padding:2px 2px 18px;font-weight:800}
.topbar .brand{color:#7c5cff}.topbar a{color:#8a8496;text-decoration:none;font-size:13px;font-weight:400}
h1.title{font-size:31px;line-height:1.3;margin:6px 0 10px;font-weight:900;letter-spacing:.5px;text-align:center}
.grad{background:linear-gradient(90deg,#ff5a7a,#ff9f1c 48%,#b45cff);-webkit-background-clip:text;background-clip:text;color:transparent}
.sub{color:#7a7488;font-size:14px;line-height:1.8;margin:0 auto 16px;text-align:center;max-width:420px}
.center{text-align:center}.red{color:#ff3b5c}
.pill{display:block;width:fit-content;margin:0 auto 18px;background:#fff;border-radius:999px;padding:10px 20px;font-size:14px;font-weight:700;color:#5b21b6;text-decoration:none;box-shadow:0 4px 14px rgba(150,110,255,.16)}
.herobadge{display:block;width:fit-content;margin:0 auto 12px;background:linear-gradient(90deg,#9070e7,#6145be);color:#fff;border-radius:999px;padding:7px 16px;font-size:13px;font-weight:700;box-shadow:0 4px 12px rgba(110,80,220,.28)}
.card{background:#fffdfd;border-radius:24px;padding:24px;margin-bottom:20px;box-shadow:0 8px 28px rgba(120,90,200,.10)}
.sect{font-weight:900;font-size:16px;margin-bottom:12px}
.head{display:flex;gap:14px;align-items:flex-start}.icon{width:56px;height:56px;border-radius:16px;display:flex;align-items:center;justify-content:center;font-size:29px;flex:0 0 auto;box-shadow:0 6px 14px rgba(0,0,0,.12);overflow:hidden}.icon img{width:100%;height:100%;object-fit:cover;display:block}
.wxmask{position:fixed;inset:0;background:rgba(30,20,50,.45);display:none;align-items:center;justify-content:center;z-index:50;padding:20px}.wxmask.show{display:flex}
.wxbox{background:#fff;border-radius:22px;padding:26px 22px;max-width:340px;width:100%;text-align:center;box-shadow:0 18px 44px rgba(60,30,120,.3)}
.wxid{border:2px dashed #b7a6f5;border-radius:13px;padding:12px;font-size:18px;font-weight:900;letter-spacing:.5px;background:#f7f4ff;color:#4c2f9e;margin:12px 0;word-break:break-all}
.wxsteps{color:#7a7488;font-size:13.5px;line-height:1.9;text-align:left;margin:10px 0 4px}
.btn.lockbtn{border:0;width:100%;cursor:pointer;font-family:inherit;background:linear-gradient(90deg,#6145be,#9070e7)}
.unlockinput{width:100%;padding:13px;border:1.5px solid #e4dcf7;border-radius:12px;font-size:16px;margin:12px 0 4px;text-align:center;box-sizing:border-box}
.unlockerr{color:#ff3b5c;font-size:13px;min-height:18px;margin-top:6px}
.ttl{flex:1}.ttl h2{font-size:19px;margin:2px 0 8px;font-weight:900}
.badge{display:inline-block;color:#fff;font-size:12px;font-weight:700;padding:5px 11px;border-radius:999px}
.note1{color:#7a7488;font-size:13px;margin-top:7px;line-height:1.6}
.btn{display:block;text-align:center;background:linear-gradient(90deg,#ff5a7a,#ff9f1c 52%,#b45cff);color:#fff;text-decoration:none;font-size:17px;font-weight:900;padding:16px;border-radius:999px;margin-top:18px;box-shadow:0 10px 22px rgba(255,110,120,.30);letter-spacing:1px}
.btn.disabled{background:#e9e4f2;color:#a49db5;box-shadow:none}
.micro{color:#a49db5;font-size:12.5px;line-height:1.7;margin-top:9px}
.divider{height:1px;background:#f0ebfa;margin:20px 0 16px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
.chip{display:inline-flex;align-items:center;gap:7px;background:#fff;border:1.5px solid #f0ebfa;border-radius:999px;padding:8px 12px;font-size:13px;font-weight:700}
.chipdot{width:9px;height:9px;border-radius:50%;display:inline-block}
.new{background:#ff3b5c;color:#fff;font-size:10px;padding:2px 6px;border-radius:999px;font-weight:800}
.check{display:flex;gap:10px;align-items:flex-start;font-size:14px;line-height:1.65;margin-bottom:9px;color:#3d3948}
.ck{width:21px;height:21px;border-radius:50%;color:#fff;font-size:12px;font-weight:900;display:flex;align-items:center;justify-content:center;flex:0 0 auto;margin-top:2px}
.body{color:#7a7488;font-size:14px;line-height:1.8}
.dialog{background:#f7f5fb;border-radius:16px;padding:18px 16px;margin-top:12px}
.dtitle{font-size:14.5px;font-weight:700;line-height:1.7}
.dbtns{display:flex;gap:10px;margin-top:14px;flex-wrap:wrap}
.dbtn{padding:9px 16px;border-radius:10px;color:#2f7bff;font-size:14px;font-weight:600;background:#fff}
.dbtn.replace{color:#ff3b5c;border:1.5px solid #ff8fa5;background:#fff0f3;font-weight:800}
.linkbox{display:flex;gap:9px;align-items:center;background:#fff;border:1.5px solid #eee8fb;border-radius:13px;padding:9px 9px 9px 13px;margin-top:10px}
.linktxt{flex:1;font-family:ui-monospace,Menlo,monospace;font-size:12px;color:#8a8496;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.copybtn{background:linear-gradient(90deg,#9070e7,#6145be);color:#fff;border:0;border-radius:10px;padding:9px 15px;font-size:13px;font-weight:800;cursor:pointer}
.codebox{border:2px dashed #ff8fb0;border-radius:13px;padding:13px;font-size:16px;font-weight:800;word-break:break-all;background:#fff7fa;color:#d81b60}
.rowbtns{display:flex;gap:10px;margin-top:12px}.mini{flex:1;text-align:center;background:#fff0f5;color:#d81b60;border:0;text-decoration:none;padding:11px;border-radius:11px;font-size:14px;font-weight:800;cursor:pointer}.mini.alt{background:#f4f1fd;color:#5b21b6}
.search{width:100%;padding:14px 16px;border:0;border-radius:999px;font-size:16px;margin-bottom:20px;box-shadow:0 4px 16px rgba(150,110,255,.12);background:#fff}
.faq{background:#fffdfd;border-radius:16px;padding:15px 18px;margin-bottom:10px;box-shadow:0 4px 16px rgba(120,90,200,.07)}
.faq summary{cursor:pointer;font-weight:800;font-size:14.5px;list-style:none;display:flex;justify-content:space-between;gap:10px}.faq summary::-webkit-details-marker{display:none}.plus{color:#b45cff}.faqbody{color:#7a7488;font-size:13.5px;line-height:1.8;padding-top:10px}
.explore{display:flex;gap:9px;margin-top:18px}.explore a{flex:1;text-align:center;background:#fff;color:#3d3948;text-decoration:none;padding:13px 6px;border-radius:999px;font-size:14px;font-weight:800;box-shadow:0 4px 14px rgba(150,110,255,.12)}
.tip{color:#a49db5;font-size:12.5px;line-height:1.8;margin-top:18px;text-align:center}
.empty{color:#a49db5;text-align:center;padding:28px}
.stepline{display:flex;gap:10px;align-items:flex-start;font-size:14px;line-height:1.7;margin-bottom:10px}
.stepn{width:24px;height:24px;border-radius:50%;color:#fff;font-size:13px;font-weight:900;display:flex;align-items:center;justify-content:center;flex:0 0 auto;margin-top:1px}
</style></head><body><div class="wrap">
<div class="topbar"><span class="brand">🎈 ${esc(site.title)}</span>${site.wechat ? `<a href="#" onclick="contactSeller(event)">联系卖家</a>` : (site.contactUrl ? `<a href="${esc(site.contactUrl)}">联系卖家</a>` : '')}</div>
<span class="herobadge">✦ 持续更新中 · 共 ${items.length} 个指令 ✦</span>
<h1 class="title">${mainTitle}</h1>
<p class="sub">${esc(site.subtitle)}</p>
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
</script></body></html>`;
}

const ADMIN_HTML = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>指令更新中心 · 管理后台</title><style>body{font-family:-apple-system,sans-serif;max-width:920px;margin:24px auto;padding:0 16px 40px;background:#f7f7f8;color:#222}input,button,textarea,select{font-size:14px;padding:8px;border-radius:8px;border:1px solid #ccc}button{background:#111;color:#fff;border:0;cursor:pointer;padding:9px 14px}button.ghost{background:#fff;color:#111;border:1px solid #ccc}button.danger{background:#e33}.card{background:#fff;padding:16px;border-radius:12px;margin-bottom:16px}label{font-size:12px;color:#777;display:block;margin:10px 0 4px}.row{display:flex;gap:8px;flex-wrap:wrap}.row>*{flex:1;min-width:120px}textarea{width:100%;box-sizing:border-box}.tip{color:#888;font-size:12px;line-height:1.7}h3{margin:4px 0}</style></head>
<body><h2>📲 指令更新中心 · 管理后台</h2>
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
<div class="card"><h3>指令列表（共 <span id="cnt"></span> 个）</h3><div id="list"></div>
<p><button onclick="addOne()">＋ 新增一个指令</button></p>
<p class="tip">发新版流程：① 在快捷指令 App 导出新版 iCloud 链接 ② 在对应指令这里把版本号改大（如 2→3）、更新说明写清、iCloud 链接换成新链接、勾上「标记 NEW」、日期改今天 ③ 保存。买家打开更新页就能点按钮更替；已接入检查接口的指令还会自动弹窗提醒。<br>每个指令的检查接口：<code>/api/check?slug=指令ID&ver=买家当前版本号</code>，返回 hasUpdate / latestVer / updateUrl / updateNote。</p></div>
</div>
<script>
async function api(u,o={}){const r=await fetch(u,{headers:{'Content-Type':'application/json'},...o});return r.json()}
let S=[];
async function login(){const d=await api('/api/admin/login',{method:'POST',body:JSON.stringify({password:pw.value})});if(d.ok){loginBox.style.display='none';main.style.display='block';load()}else alert(d.error||'口令错误')}
async function load(){const d=await api('/api/admin/data');if(!d.ok)return;S=d.shortcuts;sTitle.value=d.site.title||'';sSub.value=d.site.subtitle||'';sShop.value=d.site.shopUrl||'';sContact.value=d.site.contactUrl||'';sWechat.value=d.site.wechat||'';sTut.value=d.site.tutorialUrl||'';sFaq.value=d.site.faq||'';sTip.value=d.site.footerTip||'';render()}
function render(){cnt.textContent=S.length;list.innerHTML=S.map((s,i)=>'<div style="border:1px solid #eee;border-radius:12px;padding:14px;margin-bottom:12px">'
+'<div class="row"><div><label>指令名称</label><input style="width:100%" value="'+ea(s.name)+'" onchange="S['+i+'].name=this.value"></div><div style="flex:0 0 90px;min-width:90px"><label>图标 emoji</label><input style="width:100%" value="'+ea(s.icon)+'" onchange="S['+i+'].icon=this.value"></div><div style="flex:0 0 110px;min-width:110px"><label>主题色</label><input type="color" style="width:100%;height:38px" value="'+ea(s.color)+'" onchange="S['+i+'].color=this.value"></div></div>'
+'<div style="display:flex;gap:10px;align-items:center;margin-top:8px">'+(s.iconImg?'<img src="'+s.iconImg+'" style="width:44px;height:44px;border-radius:11px;object-fit:cover;border:1px solid #eee">':'<span class="tip">图标图片：未上传（现在用上面的 emoji）</span>')+'<label style="display:inline-block;border:1px solid #ccc;padding:7px 10px;border-radius:8px;cursor:pointer;margin:0">上传图标图片<input type="file" accept="image/*" style="display:none" onchange="upIcon('+i+',this)"></label>'+(s.iconImg?'<button class="ghost" onclick="clearIcon(\'+i+\')">清除图片，用 emoji</button>':'')+'<span class="tip">上传后自动压成小图；记得点下面「保存这个指令」才生效</span></div>'
+'<div class="row"><div><label>指令 ID（slug，检查接口用，别随便改）</label><input style="width:100%" value="'+ea(s.id)+'" onchange="S['+i+'].id=this.value"></div><div><label>版本号（数字，越大越新）</label><input type="number" style="width:100%" value="'+s.version+'" onchange="S['+i+'].version=+this.value"></div><div><label>显示版本（如 v3）</label><input style="width:100%" value="'+ea(s.versionLabel)+'" onchange="S['+i+'].versionLabel=this.value"></div><div><label>更新日期</label><input style="width:100%" placeholder="2026-12-01" value="'+ea(s.updatedAt)+'" onchange="S['+i+'].updatedAt=this.value"></div></div>'
+'<label>一句话简介</label><input style="width:100%" value="'+ea(s.note)+'" onchange="S['+i+'].note=this.value">'
+'<label>新版 iCloud 链接（买家点按钮跳这里）</label><input style="width:100%" placeholder="https://www.icloud.com/shortcuts/…" value="'+ea(s.icloudUrl)+'" onchange="S['+i+'].icloudUrl=this.value">'
+'<label>更新口令（分通道加密：买家输对这个口令才能解锁这个指令的更新按钮，只解锁这一个；卖出时把口令发给买家，泄露了就在这里换一个。留空 = 不加密）</label><input style="width:100%" placeholder="如 lu-kami-2026" value="'+ea(s.accessCode||'')+'" onchange="S['+i+'].accessCode=this.value">'
+'<label>更新说明（可多行）</label><textarea rows="3" onchange="S['+i+'].changelog=this.value">'+ea(s.changelog)+'</textarea>'
+'<p><label style="display:inline"><input type="checkbox" '+(s.visible?'checked':'')+' onchange="S['+i+'].visible=this.checked"> 在买家页显示</label> &nbsp; <label style="display:inline"><input type="checkbox" '+(s.isNew?'checked':'')+' onchange="S['+i+'].isNew=this.checked"> 标记 NEW 有更新</label></p>'
+'<p><button onclick="saveOne('+i+')">保存这个指令</button> <button class="ghost" onclick="move('+i+',-1)">↑ 上移</button> <button class="ghost" onclick="move('+i+',1)">↓ 下移</button> <button class="danger" onclick="delOne('+i+')">删除</button> <span class="tip" id="tip'+i+'"></span></p></div>').join('')}
function ea(v){return String(v??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')}
async function saveOne(i){const d=await api('/api/admin/shortcuts',{method:'POST',body:JSON.stringify({shortcut:S[i]})});document.getElementById('tip'+i).textContent=d.ok?'已保存 ✅ 买家页即时生效':'保存失败：'+(d.error||'');if(d.ok)load()}
async function saveSite(){const d=await api('/api/admin/site',{method:'POST',body:JSON.stringify({site:{title:sTitle.value,subtitle:sSub.value,shopUrl:sShop.value.trim(),contactUrl:sContact.value.trim(),wechat:sWechat.value.trim(),tutorialUrl:sTut.value.trim(),faq:sFaq.value,footerTip:sTip.value}})});siteTip.textContent=d.ok?'已保存 ✅':(d.error||'失败')}
async function addOne(){S.push({id:'shortcut-'+Date.now(),name:'新指令',icon:'📲',iconImg:'',color:'#ff5a7a',version:1,versionLabel:'v1',updatedAt:'',changelog:'',icloudUrl:'',accessCode:'',visible:true,isNew:true,note:''});render();window.scrollTo(0,document.body.scrollHeight)}
function clearIcon(i){S[i].iconImg='';render()}
function upIcon(i,inp){const f=inp.files&&inp.files[0];if(!f)return;const img=new Image();img.onload=function(){const c=document.createElement('canvas');const sz=192;c.width=sz;c.height=sz;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,sz,sz);const sc=Math.max(sz/img.width,sz/img.height);const w=img.width*sc,h=img.height*sc;x.drawImage(img,(sz-w)/2,(sz-h)/2,w,h);URL.revokeObjectURL(img.src);S[i].iconImg=c.toDataURL('image/jpeg',0.85);render()};img.src=URL.createObjectURL(f)}
async function delOne(i){if(!confirm('删除「'+S[i].name+'」？'))return;await api('/api/admin/delete',{method:'POST',body:JSON.stringify({id:S[i].id})});load()}
async function move(i,dir){const j=i+dir;if(j<0||j>=S.length)return;const t=S[i];S[i]=S[j];S[j]=t;await api('/api/admin/reorder',{method:'POST',body:JSON.stringify({ids:S.map(x=>x.id)})});load()}
async function exp(){const d=await api('/api/admin/export');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}));a.download='shortcut-update-center-backup.json';a.click()}
function impF(inp){const f=inp.files[0];f.text().then(async t=>{await api('/api/admin/import',{method:'POST',body:t});alert('导入完成，请重新登录');location.reload()})}
</script></body></html>`;

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && u.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(buyerPage({ code: u.searchParams.get('code') || '', unlocked: unlockedIds(req) })); }
    if (req.method === 'POST' && u.pathname === '/api/unlock') {
      const b = await readBody(req);
      const s = data.shortcuts.find(x => x.id === String(b.slug || ''));
      if (!s) return json(res, 404, { ok: false, error: '指令不存在' });
      if (s.accessCode && sha(String(b.code || '')) !== sha(s.accessCode)) return json(res, 401, { ok: false, error: '口令不对，再检查一下卖家发你的口令' });
      if (s.accessCode) { res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': `suc_ul_${s.id}=${unlockToken(s)}; Path=/; HttpOnly; Max-Age=2592000` }); return res.end(JSON.stringify({ ok: true, icloudUrl: s.icloudUrl })); }
      return json(res, 200, { ok: true, icloudUrl: s.icloudUrl });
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
      const codeOk = !s.accessCode || String(u.searchParams.get('code') || b.code || '') === s.accessCode;
      return json(res, 200, { ok: true, slug: s.id, name: s.name, currentVer: ver, latestVer: s.version, versionLabel: s.versionLabel, hasUpdate: s.version > ver, updateNote: s.changelog, updateUrl: codeOk ? s.icloudUrl : '', locked: !!s.accessCode && !codeOk, updatesPage: '/update/' + s.id, updatedAt: s.updatedAt });
    }
    if (req.method === 'GET' && u.pathname.startsWith('/update/')) {
      const slug = decodeURIComponent(u.pathname.slice('/update/'.length));
      const s = data.shortcuts.find(x => x.id === slug && x.visible);
      if (!s) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('没找到这个指令，<a href="/">回更新中心</a>'); }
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
      if (req.method === 'GET' && u.pathname === '/api/admin/data') return json(res, 200, { ok: true, site: data.site, shortcuts: data.shortcuts });
      if (req.method === 'GET' && u.pathname === '/api/admin/export') return json(res, 200, data);
      const b = await readBody(req);
      if (u.pathname === '/api/admin/site') { data.site = { ...data.site, ...(b.site || {}) }; saveData(); return json(res, 200, { ok: true, site: data.site }); }
      if (u.pathname === '/api/admin/shortcuts') {
        const s = b.shortcut || {};
        if (!s.id) return json(res, 400, { ok: false, error: '缺少指令ID' });
        const idx = data.shortcuts.findIndex(x => x.id === s.id);
        // 若改了ID导致找不到，按提交的当新增处理前先尝试用 oldId
        if (idx >= 0) data.shortcuts[idx] = s; else data.shortcuts.push(s);
        saveData(); return json(res, 200, { ok: true });
      }
      if (u.pathname === '/api/admin/delete') { data.shortcuts = data.shortcuts.filter(x => x.id !== b.id); saveData(); return json(res, 200, { ok: true }); }
      if (u.pathname === '/api/admin/reorder') { const ids = Array.isArray(b.ids) ? b.ids : []; data.shortcuts.sort((a, b2) => ids.indexOf(a.id) - ids.indexOf(b2.id)); saveData(); return json(res, 200, { ok: true }); }
      if (u.pathname === '/api/admin/import') { data = b; normalize(); saveData(); sessions.clear(); return json(res, 200, { ok: true }); }
    }
    return json(res, 404, { ok: false, error: 'not found' });
  } catch (e) { return json(res, 500, { ok: false, error: String(e.message || e) }); }
});
initData().finally(() => server.listen(PORT, () => console.log('listening on ' + PORT + ', store=' + (USE_REDIS && redisReady ? 'redis' : 'file'))));
