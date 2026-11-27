/*********************************************************************
 * 项目名称: AI 影视剧场 (QX 专属轻量高性能版 - 暗夜金 + dx150 加密播放)
 * 路径匹配: 127.0.0.1:9999/hgdj
 *********************************************************************/

const BASE_URL = 'https://huangguodrama.io';
const UA = 'Mozilla/5.0 (iPhone; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const _IMG_KEY = "f5d965df75336270";
const _IMG_IV = "97b60394abc2fbe1";
const STORE_FAV_KEY = 'HGDJ_FAVORITES_V1';
const STORE_HIS_KEY = 'HGDJ_HISTORY_V1';

const TABS = {
  '黄果原创': { '全部原创': 'original', '原创漫剧': 'original/manju/', '原创短剧': 'original/duanju/' },
  '短剧': { '最新更新': 'ai-duanju/', '当前热播': 'ai-duanju/hot/', '精选推荐': 'ai-duanju/random/' },
  '漫剧': { '最新更新': 'ai-manju/', '当前热播': 'ai-manju/hot/', '精选推荐': 'ai-manju/random/' },
  '排行榜': { '热播榜': 'ranks/hot/', '推荐榜': 'ranks/recommend/', '飙升榜': 'ranks/potential/' }
};

const CHANNEL_PANEL_MAP = {
  'original': 'drama', 'original/manju': 'comic', 'original/duanju': 'short',
  'ai-duanju': 'latest', 'ai-duanju/hot': 'hot', 'ai-duanju/random': 'random',
  'ai-manju': 'latest', 'ai-manju/hot': 'hot', 'ai-manju/random': 'random'
};

const _memPrefs = {};
const $ = {
  get: opts => new Promise((res, rej) => $task.fetch(opts).then(res, rej)),
  post: opts => new Promise((res, rej) => $task.fetch({ url: opts.url, method: 'POST', headers: opts.headers, body: opts.body }).then(res, rej)),
  read: k => (typeof $prefs !== 'undefined' && $prefs.valueForKey) ? $prefs.valueForKey(k) : (_memPrefs[k] || ''),
  write: (v, k) => (typeof $prefs !== 'undefined' && $prefs.setValueForKey) ? $prefs.setValueForKey(v, k) : (_memPrefs[k] = v, true)
};

// ==================== 1. 路由分发 ====================
async function main() {
  const url = (typeof $request !== 'undefined' && $request && $request.url) ? $request.url : '';
  try {
    if (url.includes('/hgdj/api/getVideos')) {
      const q = getParam(url, 'q') || '';
      const path = getParam(url, 'path') || (q ? '__search__' : 'original');
      const page = parseInt(getParam(url, 'p') || '1', 10) || 1;
      const data = q ? await fetchSearchVideos(q, page) : await fetchVideos(path, page);
      return sendJson(data);
    }
    if (url.includes('/hgdj/api/fetchImage')) {
      const targetUrl = getParam(url, 'url');
      if (!targetUrl) return sendRes(400, "text/plain", "missing url");
      const mOrigin = targetUrl.match(/^(https?:\/\/[^/]+)/i);
      const res = await $.get({
        url: targetUrl,
        binary: true,
        headers: { 'User-Agent': UA, 'Referer': mOrigin ? (mOrigin[1] + '/') : (BASE_URL + '/') }
      });
      let u8 = res && res.bodyBytes ? new Uint8Array(res.bodyBytes) : (res && res.body ? strToU8(res.body) : null);
      if (!u8 || !u8.length) return sendRes(500, "text/plain", "empty");
      return sendRes(200, "text/plain", u8ToB64(u8));
    }
    if (url.includes('/hgdj/api/getDetail')) {
      return sendJson(await fetchDetail(getParam(url, 'url') || getParam(url, 'id') || ''));
    }
    if (url.includes('/hgdj/api/getPlayUrl')) {
      return sendJson(await fetchPlayUrl(getParam(url, 'url') || getParam(url, 'id') || '', getParam(url, 'ep') || '1'));
    }
    if (url.includes('/hgdj/api/storage')) {
      return sendJson(handleStorage(url));
    }
    return sendRes(200, "text/html; charset=utf-8", getHTML());
  } catch (err) {
    return sendRes(500, "text/plain; charset=utf-8", "QX Error: " + (err.message || err));
  }
}

// ==================== 2. QX $prefs 永久存储 ====================
function readStore(key) {
  try { const a = JSON.parse($.read(key) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}
function writeStore(key, arr) {
  try { $.write(JSON.stringify(arr || []), key); } catch (e) {}
}
function cleanItem(raw) {
  const it = raw || {};
  return {
    id: String(it.id || ''), url: String(it.url || ''), img: String(it.img || ''),
    title: String(it.title || ''), epText: String(it.epText || ''), score: String(it.score || ''),
    hot: String(it.hot || ''), desc: String(it.desc || ''), ep: Number(it.ep || 1) || 1,
    updatedAt: Number(it.updatedAt || Date.now())
  };
}
function handleStorage(url) {
  const action = getParam(url, 'action') || 'getAll';
  const type = getParam(url, 'type') || 'favorites';
  const key = type === 'history' ? STORE_HIS_KEY : STORE_FAV_KEY;
  let body = {};
  try { if ($request && $request.body) body = JSON.parse($request.body); } catch (e) {}

  if (action === 'toggleFav') {
    const item = cleanItem(body.item);
    let list = readStore(STORE_FAV_KEY);
    const idx = list.findIndex(x => String(x.id) === item.id);
    let isFav = false;
    if (idx !== -1) list.splice(idx, 1);
    else if (item.id) { item.updatedAt = Date.now(); list.unshift(item); list = list.slice(0, 200); isFav = true; }
    writeStore(STORE_FAV_KEY, list);
    return { ok: true, isFav, favorites: list };
  }
  if (action === 'saveHistory') {
    const item = cleanItem(body.item);
    if (!item.id) return { ok: false, history: readStore(STORE_HIS_KEY) };
    let list = readStore(STORE_HIS_KEY).filter(x => String(x.id) !== item.id);
    item.updatedAt = Date.now();
    list.unshift(item);
    writeStore(STORE_HIS_KEY, list.slice(0, 200));
    return { ok: true, history: list.slice(0, 200) };
  }
  if (action === 'delete') {
    const id = String(getParam(url, 'id') || body.id || '');
    if (id) writeStore(key, readStore(key).filter(x => String(x.id) !== id));
  } else if (action === 'clear') {
    writeStore(key, []);
  }
  return { ok: true, favorites: readStore(STORE_FAV_KEY), history: readStore(STORE_HIS_KEY) };
}

// ==================== 3. 数据抓取与正则解析 ====================
const escRe = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const absUrl = u => !u ? '' : (u.startsWith('//') ? 'https:' + u : (u.startsWith('/') ? BASE_URL + u : u.trim()));
const normPath = p => String(p || '').replace(/^\/+|\/+$/g, '');
const withMobile = u => u.includes('__view=mobile') ? u : (u + (u.includes('?') ? '&' : '?') + '__view=mobile');
const isRealImg = u => u && !/cover-placeholder|logo-huangguo|\.svg|yandex|analytics|pixel|\/icons\//i.test(u) && /\.(jpg|jpeg|png|webp)(\?|$)/i.test(u);

function cleanText(s) {
  return String(s || '')
    .replace(/<span[^>]*class="[^"]*sr-only[^"]*"[^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

function cleanTitle(s) {
  return cleanText(s)
    .replace(/全集在线观看/g, '')
    .replace(/[-–—|]\s*黄果(?:短剧|AI)?(?:吃瓜社区|社区)?\s*$/i, '')
    .trim();
}

async function qxGet(url, isJson) {
  try {
    const res = await $.get({ url, headers: { 'User-Agent': UA, 'Referer': BASE_URL + '/' } });
    if (!res || !res.body) return isJson ? null : '';
    return isJson ? JSON.parse(res.body) : res.body;
  } catch (e) { return isJson ? null : ''; }
}

function parseCardsFromBlock(html) {
  const out = [], seen = {};
  const re = /hg-drama-card__cover-link"\shref="([^"]+)"[\s\S]*?data-src="([^"]+)"[\s\S]*?alt="([^"]+)"[\s\S]*?hg-drama-card__score">([\w\.]+)分<\/span><span class="hg-drama-card__episode">(\S+)<\/span>(?:[\s\S]*?decoding="async"(?:\/|>)(\S+)<\/span>)?/gi;
  let m;
  while ((m = re.exec(html))) {
    const idM = m[1].match(/\/(?:video|detail)\/(\d+)/i);
    const id = idM ? idM[1] : m[1].replace(/[^a-zA-Z0-9_-]/g, '');
    const title = cleanTitle(m[3]);
    if (!id || seen[id] || !title || /^\d+$/.test(title)) continue;
    seen[id] = 1;

    const win = html.slice(Math.max(0, m.index - 400), Math.min(html.length, m.index + m[0].length + 800));
    const hm = win.match(/(?:🔥|热度|播放)?\s*(\d+(?:\.\d+)?[wW万])/);
    const tags = [];
    const tm = win.match(/class="[^"]*(?:tags|tag-list|labels|genres)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|ul)>/i);
    if (tm) {
      const tr = /<(?:span|a|li)[^>]*>([\s\S]*?)<\/(?:span|a|li)>/gi;
      let x;
      while ((x = tr.exec(tm[1])) && tags.length < 3) {
        const v = cleanText(x[1]);
        if (v && v.length <= 10 && !tags.includes(v)) tags.push(v);
      }
    }
    if (!tags.length && m[6]) tags.push(cleanText(m[6]));

    out.push({
      id, url: withMobile(absUrl(m[1])),
      img: isRealImg(m[2]) ? absUrl(m[2]) : '',
      title, score: m[4] ? (m[4] + '分') : '',
      hot: hm ? hm[1].toUpperCase() : '',
      epText: cleanText(m[5]), tags, desc: ''
    });
  }
  return out;
}

function parseRankCards(html) {
  const out = [], seen = {};
  const re = /href="([^"]+)"\sclass[\s\S]*?data-src="([^"]+)"[\s\S]*?alt="([^"]+)"[\s\S]*?hg-rank-item__ep">(\S+)<\/span>[\s\S]*?height="11">([\d\.]+)分[\s\S]*?item__desc">([\s\S]*?)<\/p>[\s\S]*?heat-value">([\w\.]+)<\/span>/gi;
  let m;
  while ((m = re.exec(html)) && out.length < 20) {
    const idM = m[1].match(/\/(?:detail|video)\/(\d+)/i);
    const id = idM ? idM[1] : m[1].replace(/[^a-zA-Z0-9_-]/g, '');
    const title = cleanTitle(m[3]);
    if (!id || seen[id] || !title) continue;
    seen[id] = 1;
    const no = out.length + 1;
    out.push({
      id,
      rankNo: String(no).padStart(2, '0'),
      url: withMobile(absUrl(m[1])),
      img: isRealImg(m[2]) ? absUrl(m[2]) : '',
      title,
      epText: cleanText(m[4]),
      score: m[5] ? (m[5] + '分') : '',
      desc: cleanText(m[6]),
      hot: cleanText(m[7]),
      tags: []
    });
  }
  return out;
}

async function fetchSearchVideos(kw, page) {
  kw = String(kw || '').trim();
  if (!kw) return [];
  const u = BASE_URL + '/search/video/' + encodeURIComponent(kw) + (page > 1 ? ('/' + page + '/') : '/');
  const html = await qxGet(u, false);
  const box = (html.match(/div class="hg-search-results[\s\S]*?div class="hg-ssp-carousel-pair/i) || [html])[0];
  return parseCardsFromBlock(box);
}

async function fetchVideos(path, page) {
  const clean = normPath(path || 'original');
  // 排行榜固定只取第 1 页前 20 条,避免翻页混入其他榜单导致超出 20 条
  if (clean.startsWith('ranks/')) {
    if (page > 1) return [];
    const html = await qxGet(BASE_URL + '/' + clean + '/', false);
    const list = parseRankCards(html);
    if (list.length) return list.slice(0, 20);
    const api = await qxGet(BASE_URL + '/api/' + clean + '?page=1&size=20', true);
    if (api && api.data && Array.isArray(api.data.items)) {
      return api.data.items.slice(0, 20).map((it, i) => ({
        id: String(it.video_id || it.id || ''),
        rankNo: String(i + 1).padStart(2, '0'),
        url: withMobile(BASE_URL + '/video/' + (it.video_id || it.id) + '/'),
        img: isRealImg(it.cover) ? absUrl(it.cover) : '',
        title: cleanTitle(it.title),
        score: it.score ? (it.score + '分') : '',
        hot: String(it.metric_value || it.hot || ''),
        epText: it.total_episodes ? ('全' + it.total_episodes + '集') : (it.episode_count ? ('更新至' + it.episode_count + '集') : ''),
        desc: cleanText(it.description), tags: []
      }));
    }
    return [];
  }

  const panel = CHANNEL_PANEL_MAP[clean] || 'drama';
  const urls = page === 1
    ? [BASE_URL + '/' + clean + '/']
    : [BASE_URL + '/' + clean + '/' + page + '/', BASE_URL + '/' + clean + '/?page=' + page];

  for (const u of urls) {
    const html = await qxGet(u, false);
    if (!html) continue;
    const pm = html.match(new RegExp('class="hg-card-grid(?:\\sis-active)?\\s*"[^>]*data-channel-panel="' + escRe(panel) + '"[\\s\\S]*?(?:<div class="hg-ssp-carousel-pair">|data-channel-panel=|$)', 'i'));
    let items = parseCardsFromBlock((pm && pm[0].includes('hg-drama-card')) ? pm[0] : html);
    if (items.length) return items;
  }
  return [];
}

async function fetchDetail(raw) {
  const idM = String(raw || '').match(/\/(?:video|detail)\/(\d+)/) || String(raw || '').match(/^(\d+)$/);
  const id = idM ? idM[1] : '';
  if (!id) return { episodes: [1] };

  const [html, api] = await Promise.all([
    qxGet(BASE_URL + '/video/' + id + '/?__view=mobile', false),
    qxGet(BASE_URL + '/api/videos/' + id, true)
  ]);

  let title = '', desc = '', episodes = [];
  if (api && api.data) {
    title = cleanTitle(api.data.title);
    desc = cleanText(api.data.description);
    const cnt = Number(api.data.episode_count || api.data.total_episodes || (api.data.episodes && api.data.episodes.length) || 0);
    if (cnt > 0) episodes = Array.from({ length: cnt }, (_, i) => i + 1);
  }
  if (!desc) {
    const dm = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i);
    if (dm) desc = cleanText(dm[1]);
  }
  if (!episodes.length) {
    const em = html.match(/"(?:total_episodes?|episode_count)"\s*:\s*(\d+)/) || html.match(/(?:共|全|更新至)\s*(\d+)\s*集/);
    const total = em ? (parseInt(em[1], 10) || 1) : 1;
    episodes = Array.from({ length: Math.min(total, 500) }, (_, i) => i + 1);
  }
  return { id, title, desc, episodes };
}

// ==================== 4. dx150-edge-v1 加密协议 (使用原生 WebCrypto 加速) ====================
const dxSessions = {};
const b64u = u8 => u8ToB64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ub64u = s => {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return b64ToU8(s);
};

async function hkdfKey(sharedBits, salt, infoStr) {
  const ikm = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: utf8Enc(infoStr) },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function dxOpen(scope) {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const hr = await $.post({
    url: BASE_URL + '/api/' + scope + '/request',
    headers: { 'User-Agent': UA, 'Referer': BASE_URL + '/', 'Content-Type': 'application/json' },
    body: JSON.stringify({ v: 1, type: 'hello', client_pub: b64u(rawPub) })
  });
  const hello = JSON.parse(hr.body);
  const srvPub = await crypto.subtle.importKey('raw', ub64u(hello.server_pub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: srvPub }, kp.privateKey, 256);
  const salt = ub64u(hello.salt);
  const info = ['dx150-edge-v1', scope, hello.site, hello.kid, hello.sid].join('\n');
  const lt = Math.floor(Date.now() / 1000);
  return dxSessions[scope] = {
    info, kid: hello.kid, sid: hello.sid,
    off: hello.server_time - lt,
    exp: lt + hello.expires_at - hello.server_time,
    seq: 0,
    rk: await hkdfKey(shared, salt, info + '\nreq'),
    sk: await hkdfKey(shared, salt, info + '\nres')
  };
}

async function playViaDx(id, ep) {
  let s = dxSessions.playback;
  if (!s || s.exp <= Math.floor(Date.now() / 1000) + 5) s = await dxOpen('playback');
  const seq = ++s.seq, ts = Math.floor(Date.now() / 1000) + s.off;
  const iv = new Uint8Array(12);
  new DataView(iv.buffer).setUint32(8, seq, false);

  const pkt = { method: 'POST', path: '/api/videos/' + id + '/episodes/' + ep + '/playback', body: u8ToB64(utf8Enc('{}')), content_type: 'application/json', visitor_id: '' };
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: utf8Enc([s.info, 'req', seq, ts].join('\n')) },
    s.rk, utf8Enc(JSON.stringify({ request: pkt }))
  ));
  const rr = await $.post({
    url: BASE_URL + '/api/playback/request',
    headers: { 'User-Agent': UA, 'Referer': BASE_URL + '/', 'Content-Type': 'application/json' },
    body: JSON.stringify({ v: 1, type: 'call', kid: s.kid, sid: s.sid, seq, ts, ciphertext: b64u(ct) })
  });
  if (!rr || rr.statusCode !== 200) { delete dxSessions.playback; return ''; }
  const j = JSON.parse(rr.body);
  const pt = new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: utf8Enc([s.info, 'res', seq, ts].join('\n')) },
    s.sk, ub64u(j.ciphertext)
  ));
  const inner = JSON.parse(utf8Dec(pt));
  if (inner.status !== 200) return '';
  const d = JSON.parse(utf8Dec(b64ToU8(inner.body))).data || {};
  return (d.streams && (d.streams.main || d.streams.preview)) || '';
}

async function fetchPlayUrl(raw, epOverride) {
  const idM = String(raw || '').match(/\/video\/(\d+)/) || String(raw || '').match(/^(\d+)$/);
  const id = idM ? idM[1] : '';
  const ep = String(epOverride || (String(raw || '').match(/\/ep-(\d+)/) || [, '1'])[1]);
  let stream = '';

  if (id) {
    try { stream = await playViaDx(id, ep); } catch (e) {}
    if (!stream) {
      const api = await qxGet(BASE_URL + '/api/videos/' + id + '/play?ep=' + ep, true);
      if (api && api.data && api.data.video_url) stream = api.data.video_url;
    }
  }
  if (!stream) {
    const html = await qxGet(id ? (BASE_URL + '/video/' + id + (ep === '1' ? '/' : ('/ep-' + ep + '/')) + '?__view=mobile') : raw, false);
    const m = html.match(/id=["']videoInitialData["'][^>]*>([\s\S]*?)<\/script>/i);
    if (m) { try { const d = JSON.parse(m[1]); stream = (d.epPlaySrcs && d.epPlaySrcs[ep]) || d.videoSrc || d.previewSrc || ''; } catch (e) {} }
    if (!stream) { const mm = html.match(/https?:\/\/[^"'<>\s]+?\.(?:m3u8|mp4)(?:\?[^"'<>\s]*)?/i); if (mm) stream = mm[0]; }
  }
  stream = String(stream).replace(/\\u0026|&amp;/g, '&').replace(/\\u002F|\\\//gi, '/');
  return { url: stream, id, ep };
}

// ==================== 5. 编解码与响应工具 ====================
const utf8Enc = s => new Uint8Array(unescape(encodeURIComponent(s)).split('').map(c => c.charCodeAt(0)));
const utf8Dec = u8 => decodeURIComponent(escape(String.fromCharCode.apply(null, u8)));
const strToU8 = s => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; };
function u8ToB64(b) {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
  return btoa(s);
}
function b64ToU8(s) {
  const bin = atob(s), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return a;
}
const getParam = (u, k) => { const m = String(u || '').match(new RegExp('[?&]' + k + '=([^&]*)')); return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : null; };
const sendJson = obj => sendRes(200, "application/json; charset=utf-8", JSON.stringify(obj));
const sendRes = (st, type, body) => $done({ status: "HTTP/1.1 " + st, headers: { "Content-Type": type, "Access-Control-Allow-Origin": "*" }, body });

// ==================== 6. 前端页面 ====================
function getHTML() {
  const defTab = Object.keys(TABS)[0];
  const defPath = TABS[defTab][Object.keys(TABS[defTab])[0]];

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
  <title>AI 影视剧场</title>
  <style>
    :root{--bg:#0b0b0d;--card:#151518;--text:#f5f5f7;--sub:#9a9aa2;--nav:#111114;--active:#facc15}
    *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
    html,body{margin:0;padding:0;background:var(--bg);color:var(--text);min-height:100vh;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif}
    .nav{position:fixed;top:0;left:0;right:0;z-index:100;background:var(--nav);border-bottom:1px solid rgba(255,255,255,.06);transition:transform .25s}
    .nav.hide{transform:translateY(-100%)}
    .top-bar{display:flex;align-items:center;padding:8px 12px 0;gap:10px}
    .p-tabs{display:flex;gap:20px;overflow-x:auto;scrollbar-width:none;flex:1}
    .p-tabs::-webkit-scrollbar{display:none}
    .p-tab{position:relative;padding:8px 0 10px;font-size:16px;color:#a1a1aa;white-space:nowrap;cursor:pointer}
    .p-tab.active{color:#fff;font-weight:700}
    .p-tab.active::after{content:"";position:absolute;left:50%;bottom:2px;transform:translateX(-50%);width:18px;height:3px;border-radius:2px;background:var(--active)}
    .search-ico{width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.08);color:#fff;font-size:15px;cursor:pointer;flex-shrink:0}
    .search-ico.active{background:var(--active);color:#111}
    .sub-tabs{display:flex;gap:8px;padding:8px 12px;overflow-x:auto;scrollbar-width:none}
    .sub-tabs::-webkit-scrollbar{display:none}
    .sub-chip{font-size:12px;padding:4px 11px;border-radius:999px;background:rgba(255,255,255,.07);color:#a1a1aa;white-space:nowrap;cursor:pointer;flex-shrink:0}
    .sub-chip.active{background:var(--active);color:#111;font-weight:600}

    .wrap{padding:86px 0 90px}
    .search-box{padding:10px 12px 4px}
    .search-bar{display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.08);border:1px solid rgba(250,204,21,.3);border-radius:10px;padding:6px 8px 6px 12px}
    .search-bar input{flex:1;min-width:0;background:transparent;border:none;outline:none;color:#fff;font-size:14px}
    .search-btn{background:var(--active);color:#111;border:none;border-radius:7px;padding:5px 14px;font-size:13px;font-weight:700}
    .sec-head{display:flex;align-items:center;gap:6px;padding:10px 12px 6px;font-size:15px;font-weight:600}
    .sec-bar{width:3px;height:14px;border-radius:2px;background:var(--active)}

    .grid{display:flex;flex-wrap:wrap;padding:0 5px}
    .card{width:calc(50% - 10px);margin:5px;cursor:pointer}
    .cover{width:100%;height:220px;background:var(--card);border-radius:10px;overflow:hidden;position:relative;display:flex;align-items:center;justify-content:center}
    .cover img{width:100%;height:100%;object-fit:cover}
    .spinner{width:20px;height:20px;border:2px solid rgba(250,204,21,.25);border-top-color:var(--active);border-radius:50%;animation:spin .8s linear infinite}
    @keyframes spin{to{transform:rotate(360deg)}}
    .heart{position:absolute;top:7px;left:7px;width:28px;height:28px;border-radius:50%;background:rgba(0,0,0,.55);color:#ef4444;font-size:15px;display:flex;align-items:center;justify-content:center;z-index:3}
    .b-score{position:absolute;top:7px;right:7px;background:rgba(22,163,74,.9);color:#fff;font-size:11px;font-weight:700;padding:2px 6px;border-radius:4px}
    .b-hot{position:absolute;bottom:7px;left:7px;background:rgba(0,0,0,.72);color:#fb923c;font-size:11px;padding:2px 6px;border-radius:4px}
    .b-ep{position:absolute;bottom:7px;right:7px;background:rgba(0,0,0,.75);color:#fff;font-size:11px;padding:2px 6px;border-radius:4px}
    .v-title{padding:7px 2px 3px;font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .v-tags{display:flex;gap:4px;flex-wrap:wrap;padding:0 2px}
    .v-tag{font-size:11px;color:#b4b4bc;background:rgba(255,255,255,.08);padding:2px 6px;border-radius:4px}

    .rank-list{display:flex;flex-direction:column;gap:12px;padding:4px 12px}
    .rank-card{display:flex;gap:12px;padding:10px;border-radius:12px;background:#18181c;border:1px solid rgba(255,255,255,.06)}
    .rank-cov{position:relative;width:96px;height:128px;border-radius:8px;overflow:hidden;background:#1c1c20;flex-shrink:0;display:flex;align-items:center;justify-content:center}
    .rank-cov img{width:100%;height:100%;object-fit:cover}
    .rank-top{position:absolute;top:0;left:0;padding:3px 7px;border-bottom-right-radius:8px;background:linear-gradient(135deg,#f97316,#ea580c);color:#fff;font-size:11px;font-weight:800;letter-spacing:.3px}
    .rank-info{flex:1;min-width:0}
    .rank-row{display:flex;justify-content:space-between;align-items:center;gap:8px}
    .rank-t{font-size:16px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .rank-desc{margin-top:8px;font-size:12px;line-height:1.5;color:var(--sub);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
    .status-tip{text-align:center;padding:18px;font-size:13px;color:var(--sub)}

    .fab{position:fixed;right:16px;bottom:34px;z-index:250;display:flex;flex-direction:column;align-items:center;gap:10px}
    .fab-sub{width:46px;height:46px;border-radius:50%;background:#18181c;border:1.5px solid rgba(250,204,21,.75);color:#fff;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,.5)}
    .fab-main{width:50px;height:50px;border-radius:50%;background:#f5b800;color:#111;font-size:22px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 16px rgba(0,0,0,.6)}

    .mask{position:fixed;inset:0;z-index:400;background:rgba(0,0,0,.65);display:flex;flex-direction:column;justify-content:flex-end}
    .sheet{background:#1a1a1d;border-radius:16px 16px 0 0;height:68vh;padding:14px 16px 24px;display:flex;flex-direction:column}
    .sheet-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
    .sheet-actions{display:flex;align-items:center;gap:14px}
    .sheet-close{width:28px;height:28px;border-radius:50%;background:rgba(255,255,255,.1);color:#e4e4e7;display:flex;align-items:center;justify-content:center;font-size:14px;cursor:pointer}
    .sheet-body{flex:1;overflow-y:auto}
    .rec-item{display:flex;align-items:center;gap:12px;padding:8px 10px;border-radius:10px;background:#26262a;margin-bottom:10px}
    .rec-img{width:48px;height:64px;border-radius:6px;overflow:hidden;background:#151518;flex-shrink:0;display:flex;align-items:center;justify-content:center}
    .rec-img img{width:100%;height:100%;object-fit:cover}
    .ep-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
    .ep-cell{background:#242429;color:#e4e4e7;border-radius:6px;padding:11px 0;text-align:center;font-size:14px;font-weight:600;border:1.5px solid transparent}
    .ep-cell.active{color:var(--active);border-color:var(--active);background:rgba(250,204,21,.1)}

    .player{position:fixed;inset:0;z-index:300;background:#000;display:flex;flex-direction:column;justify-content:space-between;touch-action:none}
    .p-top{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;font-size:20px}
    .p-stage{flex:1;display:flex;align-items:center;justify-content:center;min-height:0}
    .p-stage video{width:100%;height:100%;object-fit:contain}
    .p-bot{padding:12px 16px 24px;background:linear-gradient(to top,rgba(0,0,0,.95),transparent)}
    .ep-bar{display:flex;justify-content:space-between;align-items:center;padding-top:10px;margin-top:8px;border-top:1px solid rgba(255,255,255,.15);font-size:13px}
    .toast{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:999;background:rgba(20,20,22,.92);color:#fff;padding:10px 18px;border-radius:8px;font-size:14px;border:1px solid rgba(255,255,255,.1);pointer-events:none}
  </style>
</head>
<body>
  <div id="app">
    <div class="nav" :class="{hide:!showNav && !showPlayer}">
      <div class="top-bar">
        <div class="p-tabs">
          <div v-for="k in tabKeys" :key="k" class="p-tab" :class="{active:!isSearch && activeTab===k}" @click="switchTab(k)">{{k}}</div>
        </div>
        <div class="search-ico" :class="{active:isSearch}" @click="openSearch">🔍</div>
      </div>
      <div class="sub-tabs" v-if="!isSearch">
        <span v-for="s in subTabs" :key="s.path" class="sub-chip" :class="{active:activePath===s.path}" @click="switchSub(s.path)">{{s.name}}</span>
      </div>
    </div>

    <div class="wrap">
      <div class="search-box" v-if="isSearch">
        <div class="search-bar">
          <input ref="sInput" type="search" v-model.trim="searchInput" placeholder="输入剧名关键词搜索" @keyup.enter="doSearch">
          <button class="search-btn" @click="doSearch">搜索</button>
        </div>
      </div>

      <div class="sec-head" v-if="!isSearch || searchQuery">
        <span class="sec-bar"></span><span>{{sectionTitle}}</span>
      </div>

      <div class="rank-list" v-if="isRank">
        <div class="rank-card" v-for="(it,i) in list" :key="it.id" @click="openVideo(it)">
          <div class="rank-cov">
            <div v-if="!it.dImg" class="spinner"></div>
            <img v-else :src="it.dImg">
            <div class="rank-top">TOP {{it.rankNo || String(i+1).padStart(2,'0')}}</div>
          </div>
          <div class="rank-info">
            <div class="rank-row">
              <div class="rank-t">{{it.title}}</div>
              <div v-if="it.hot" style="color:#fb923c;font-size:13px;font-weight:700;white-space:nowrap">🔥{{it.hot}}</div>
            </div>
            <div style="margin-top:5px;font-size:12px;color:#a1a1aa">
              <span v-if="it.epText">{{it.epText}}</span>
              <span v-if="it.epText && it.score"> · </span>
              <span v-if="it.score" style="color:#facc15">{{it.score}}</span>
            </div>
            <div class="rank-desc" v-if="it.desc">{{it.desc}}</div>
          </div>
        </div>
      </div>

      <div class="grid" v-else>
        <div class="card" v-for="it in list" :key="it.id" @click="openVideo(it)">
          <div class="cover">
            <div v-if="!it.dImg" class="spinner"></div>
            <img v-else :src="it.dImg">
            <div class="heart" @click.stop="toggleFav(it)">{{isFav(it.id)?'❤️':'♡'}}</div>
            <div v-if="it.score" class="b-score">{{it.score}}</div>
            <div v-if="it.hot" class="b-hot">🔥{{it.hot}}</div>
            <div v-if="it.epText" class="b-ep">{{it.epText}}</div>
          </div>
          <div class="v-title">{{it.title}}</div>
          <div class="v-tags" v-if="it.tags && it.tags.length">
            <span class="v-tag" v-for="t in it.tags" :key="t">{{t}}</span>
          </div>
        </div>
      </div>

      <div ref="sentinel" class="status-tip">{{loading ? '加载中...' : (finished ? (isRank ? '— 排行榜共 ' + list.length + ' 部 —' : '— 已经到底了 —') : '')}}</div>
    </div>

    <div class="fab" v-if="!showPlayer">
      <template v-if="fabOpen">
        <div class="fab-sub" @click="fabOpen=false;openSearch()">搜索</div>
        <div class="fab-sub" @click="fabOpen=false;openRecord('favorites')">收藏</div>
        <div class="fab-sub" @click="fabOpen=false;openRecord('history')">历史</div>
      </template>
      <div class="fab-main" @click="fabOpen=!fabOpen">{{fabOpen?'×':'⚙️'}}</div>
    </div>

    <!-- 收藏 & 历史抽屉(带明显关闭按钮) -->
    <div class="mask" v-if="recType" @click.self="recType=''">
      <div class="sheet">
        <div class="sheet-head">
          <b style="font-size:16px">{{recType==='favorites'?'我的收藏':'观看历史'}}</b>
          <div class="sheet-actions">
            <span v-if="recList.length" style="color:#f87171;font-size:13px;cursor:pointer" @click="clearRec">清空</span>
            <div class="sheet-close" @click="recType=''" title="关闭">✕</div>
          </div>
        </div>
        <div class="sheet-body">
          <div class="rec-item" v-for="r in recList" :key="r.id" @click="recType='';openVideo(r, recType==='history'?r.ep:1)">
            <div class="rec-img"><img v-if="r.dImg" :src="r.dImg"></div>
            <div style="flex:1;min-width:0">
              <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{{r.title}}</div>
              <div style="font-size:12px;color:#9a9aa2;margin-top:4px">{{recType==='favorites'?(r.epText||'已收藏'):('看到第 '+(r.ep||1)+' 集')}}</div>
            </div>
            <span style="padding:8px;color:#9a9aa2" @click.stop="delRec(r.id)">✕</span>
          </div>
          <div v-if="!recList.length" class="status-tip">暂无记录</div>
        </div>
      </div>
    </div>

    <div class="player" v-if="showPlayer" @touchstart.passive="onTS" @touchend.passive="onTE">
      <div class="p-top">
        <span @click="closePlayer" style="padding:4px 12px 4px 0;cursor:pointer">❮ 返回</span>
        <span @click="toggleFav(curVideo)" style="font-size:14px;background:rgba(255,255,255,.15);padding:4px 12px;border-radius:99px">{{isFav(curVideo.id)?'❤️ 已收藏':'♡ 收藏'}}</span>
      </div>
      <div class="p-stage"><video id="vid" controls playsinline webkit-playsinline autoplay @ended="nextEp"></video></div>
      <div class="p-bot">
        <div style="font-size:17px;font-weight:700">{{curVideo.title}}</div>
        <div class="ep-bar" @click="showDrawer=true">
          <span>选集 · 共 {{epList.length}} 集 · 当前第 {{curEp}} 集</span>
          <span>▲ 展开</span>
        </div>
      </div>
    </div>

    <div class="mask" v-if="showDrawer" @click.self="showDrawer=false">
      <div class="sheet">
        <div class="sheet-head">
          <div>
            <span :style="{fontWeight:dTab==='ep'?'700':'400',color:dTab==='ep'?'#facc15':'#9a9aa2',marginRight:'16px'}" @click="dTab='ep'">选集 ({{epList.length}})</span>
            <span :style="{fontWeight:dTab==='desc'?'700':'400',color:dTab==='desc'?'#facc15':'#9a9aa2'}" @click="dTab='desc'">简介</span>
          </div>
          <div class="sheet-close" @click="showDrawer=false" title="关闭">✕</div>
        </div>
        <div class="sheet-body">
          <div class="ep-grid" v-if="dTab==='ep'">
            <div v-for="e in epList" :key="e" class="ep-cell" :class="{active:curEp===e}" @click="showDrawer=false;playEp(e)">{{e<10?'0'+e:e}}</div>
          </div>
          <div v-else style="font-size:14px;line-height:1.6;color:#d4d4d8">{{detail.desc||curVideo.desc||'暂无简介'}}</div>
        </div>
      </div>
    </div>

    <div class="toast" v-if="toastMsg">{{toastMsg}}</div>
  </div>

  <script src="https://cdn.staticfile.org/vue/2.6.12/vue.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js"></script>
  <script>
    const _imgCache = {};
    let _aesKeyPromise = null;
    const _enc = new TextEncoder();
    const _ivBytes = _enc.encode("${_IMG_IV}");
    function getImgKey() {
      if (!_aesKeyPromise) _aesKeyPromise = crypto.subtle.importKey('raw', _enc.encode("${_IMG_KEY}"), { name: 'AES-CBC' }, false, ['decrypt']);
      return _aesKeyPromise;
    }

    const _queue = [];
    let _activeReq = 0;
    function enqueueImg(fn) {
      return new Promise(resolve => {
        _queue.push(() => fn().then(resolve));
        drainQueue();
      });
    }
    function drainQueue() {
      while (_activeReq < 4 && _queue.length) {
        _activeReq++;
        const task = _queue.shift();
        task().finally(() => { _activeReq--; drainQueue(); });
      }
    }

    function decryptImg(url) {
      if (!url) return Promise.resolve('');
      if (_imgCache[url]) return Promise.resolve(_imgCache[url]);
      return enqueueImg(async () => {
        if (_imgCache[url]) return _imgCache[url];
        try {
          const r = await fetch('/hgdj/api/fetchImage?url=' + encodeURIComponent(url));
          const b64 = await r.text();
          const bin = atob(b64);
          const u8 = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          const isPlain = (u8[0]===0xFF && u8[1]===0xD8) || (u8[0]===0x89 && u8[1]===0x50) || (u8[0]===0x52 && u8[1]===0x49) || (u8[0]===0x47 && u8[1]===0x49);
          let outBytes = u8;
          if (!isPlain) {
            const key = await getImgKey();
            outBytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: _ivBytes }, key, u8));
          }
          const blobUrl = URL.createObjectURL(new Blob([outBytes], { type: 'image/jpeg' }));
          _imgCache[url] = blobUrl;
          return blobUrl;
        } catch (e) { return url; }
      });
    }

    new Vue({
      el: '#app',
      data: {
        tabs: ${JSON.stringify(TABS)},
        activeTab: ${JSON.stringify(defTab)},
        activePath: ${JSON.stringify(defPath)},
        searchInput: '', searchQuery: '',
        list: [], page: 1, loading: false, finished: false,
        fabOpen: false, recType: '', favs: [], hist: [],
        showPlayer: false, showDrawer: false, dTab: 'ep',
        curVideo: {}, detail: {}, epList: [1], curEp: 1,
        hls: null, showNav: true, lastST: 0, tx: 0, ty: 0, toastMsg: '', toastTimer: null
      },
      computed: {
        tabKeys() { return Object.keys(this.tabs); },
        subTabs() { const g = this.tabs[this.activeTab] || {}; return Object.keys(g).map(k => ({ name: k, path: g[k] })); },
        isSearch() { return this.activePath === '__search__'; },
        isRank() { return !this.isSearch && this.activeTab === '排行榜'; },
        sectionTitle() {
          if (this.isSearch) return '搜索“' + this.searchQuery + '”';
          const sub = this.subTabs.find(s => s.path === this.activePath);
          return this.activeTab + (sub ? (' · ' + sub.name) : '');
        },
        recList() { return this.recType === 'favorites' ? this.favs : this.hist; }
      },
      mounted() {
        window.addEventListener('scroll', this.onScroll, { passive: true });
        new IntersectionObserver(es => { if (es[0].isIntersecting && !this.loading && !this.finished) this.loadMore(); }).observe(this.$refs.sentinel);
        fetch('/hgdj/api/storage?action=getAll').then(r => r.json()).then(d => {
          if (d && d.ok) { this.favs = d.favorites || []; this.hist = d.history || []; }
        });
        this.loadMore();
      },
      methods: {
        toast(m) {
          this.toastMsg = m;
          clearTimeout(this.toastTimer);
          this.toastTimer = setTimeout(() => this.toastMsg = '', 1800);
        },
        isFav(id) { return this.favs.some(x => String(x.id) === String(id)); },
        toggleFav(it) {
          fetch('/hgdj/api/storage?action=toggleFav', { method: 'POST', body: JSON.stringify({ item: it }) })
            .then(r => r.json()).then(d => { if (d && d.ok) { this.favs = d.favorites; this.toast(d.isFav ? '已收藏 ❤️' : '已取消收藏'); } });
        },
        openRecord(t) {
          this.recType = t;
          this.recList.forEach(it => { if (it.img && !it.dImg) decryptImg(it.img).then(u => this.$set(it, 'dImg', u)); });
        },
        delRec(id) {
          fetch('/hgdj/api/storage?action=delete&type=' + this.recType + '&id=' + id)
            .then(r => r.json()).then(d => { if (d && d.ok) { this.favs = d.favorites; this.hist = d.history; } });
        },
        clearRec() {
          fetch('/hgdj/api/storage?action=clear&type=' + this.recType)
            .then(r => r.json()).then(d => { if (d && d.ok) { this.favs = d.favorites; this.hist = d.history; } });
        },
        openSearch() {
          this.activePath = '__search__'; this.list = []; this.page = 1; this.finished = !this.searchQuery;
          this.$nextTick(() => this.$refs.sInput && this.$refs.sInput.focus());
        },
        switchTab(k) {
          if (!this.isSearch && this.activeTab === k) return;
          this.activeTab = k;
          const g = this.tabs[k];
          this.activePath = g[Object.keys(g)[0]];
          this.resetAndLoad();
        },
        switchSub(p) { if (this.activePath !== p) { this.activePath = p; this.resetAndLoad(); } },
        doSearch() { if (this.searchInput) { this.searchQuery = this.searchInput; this.resetAndLoad(); } },
        resetAndLoad() { this.list = []; this.page = 1; this.finished = false; window.scrollTo(0, 0); this.loadMore(); },
        loadMore() {
          if (this.loading || (this.isSearch && !this.searchQuery)) return;
          this.loading = true;
          const u = this.isSearch
            ? ('/hgdj/api/getVideos?q=' + encodeURIComponent(this.searchQuery) + '&p=' + this.page)
            : ('/hgdj/api/getVideos?path=' + encodeURIComponent(this.activePath) + '&p=' + this.page);
          fetch(u).then(r => r.json()).then(arr => {
            const seen = new Set(this.list.map(x => String(x.id)));
            let fresh = (Array.isArray(arr) ? arr : []).filter(x => x && x.id && !seen.has(String(x.id)));
            if (this.isRank) {
              fresh = fresh.slice(0, Math.max(0, 20 - this.list.length));
              this.finished = true;
            }
            if (fresh.length) {
              this.list.push(...fresh);
              this.page++;
              fresh.forEach(it => decryptImg(it.img).then(u => this.$set(it, 'dImg', u)));
            } else { this.finished = true; }
          }).catch(() => this.finished = true).finally(() => this.loading = false);
        },
        openVideo(it, ep = 1) {
          this.curVideo = it; this.detail = {}; this.curEp = Number(ep) || 1;
          const m = String(it.epText || '').match(/(\d+)/);
          const cnt = Math.max(m ? +m[1] : 1, this.curEp);
          this.epList = Array.from({ length: Math.min(cnt, 500) }, (_, i) => i + 1);
          this.showDrawer = false; this.showPlayer = true;
          this.playEp(this.curEp);
          fetch('/hgdj/api/getDetail?url=' + encodeURIComponent(it.url)).then(r => r.json()).then(d => {
            if (d) { this.detail = d; if (d.episodes && d.episodes.length) this.epList = d.episodes; }
          });
        },
        playEp(ep) {
          this.curEp = Number(ep) || 1;
          fetch('/hgdj/api/storage?action=saveHistory', { method: 'POST', body: JSON.stringify({ item: { ...this.curVideo, ep: this.curEp } }) })
            .then(r => r.json()).then(d => { if (d && d.ok) this.hist = d.history; });
          this.toast('正在解析第 ' + this.curEp + ' 集...');
          fetch('/hgdj/api/getPlayUrl?url=' + encodeURIComponent(this.curVideo.url) + '&ep=' + this.curEp)
            .then(r => r.json()).then(d => {
              if (!d || !d.url) return this.toast('播放地址解析失败');
              this.$nextTick(() => {
                const v = document.getElementById('vid');
                if (!v) return;
                if (this.hls) { this.hls.destroy(); this.hls = null; }
                if (/\.m3u8/i.test(d.url) && !v.canPlayType('application/vnd.apple.mpegurl') && window.Hls && Hls.isSupported()) {
                  this.hls = new Hls(); this.hls.loadSource(d.url); this.hls.attachMedia(v);
                  this.hls.on(Hls.Events.MANIFEST_PARSED, () => v.play());
                } else { v.src = d.url; v.play(); }
              });
            }).catch(() => this.toast('解析请求异常'));
        },
        nextEp() { const i = this.epList.indexOf(this.curEp); if (i >= 0 && i + 1 < this.epList.length) this.playEp(this.epList[i + 1]); else this.toast('已是最后一集'); },
        prevEp() { const i = this.epList.indexOf(this.curEp); if (i > 0) this.playEp(this.epList[i - 1]); else this.toast('已是第一集'); },
        closePlayer() {
          this.showDrawer = false; this.showPlayer = false;
          if (this.hls) { this.hls.destroy(); this.hls = null; }
          const v = document.getElementById('vid');
          if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
        },
        onTS(e) { if (!this.showDrawer && e.touches[0]) { this.tx = e.touches[0].clientX; this.ty = e.touches[0].clientY; } },
        onTE(e) {
          if (this.showDrawer || !e.changedTouches[0]) return;
          const dx = e.changedTouches[0].clientX - this.tx, dy = e.changedTouches[0].clientY - this.ty;
          if (Math.abs(dx) > Math.abs(dy) && dx > 60) this.closePlayer();
          else if (Math.abs(dy) > Math.abs(dx) && dy < -60) this.nextEp();
          else if (Math.abs(dy) > Math.abs(dx) && dy > 60) this.prevEp();
        },
        onScroll() {
          if (this.showPlayer || this.recType) return;
          const st = window.pageYOffset || document.documentElement.scrollTop || 0;
          this.showNav = !(st > this.lastST && st > 100);
          this.lastST = Math.max(0, st);
        }
      }
    });
  </script>
</body>
</html>`;
}

main();