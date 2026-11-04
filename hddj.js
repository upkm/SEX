/*************************************
项目名称: AI 影视剧场 (HDDJ 接口 - 恢复点击空白关闭播放器版)
路径匹配: 127.0.0.1:9999/hddj
*************************************/

const BASE_URL = 'https://hddj.zen-vip.com/api/app';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.5 Mobile/15E148 Safari/604.1',
  'Host': 'hddj.zen-vip.com',
  'Origin': 'https://hddj8888.com',
  'Referer': 'https://hddj8888.com/'
};

const $ = new Env("HDDJ_Backend");

async function main() {
  const url = ($request && $request.url) ? $request.url : '';
  
  try {
    if (url.indexOf('/hddj/api/getVideos') !== -1) {
      const category = getParam(url, 'category') || 'original-original';
      const page = getParam(url, 'page') || '1';
      const snapshot = getParam(url, 'snapshot') || '';
      const keyword = getParam(url, 'keyword') || '';
      const data = await fetchVideos(category, page, snapshot, keyword);
      sendResponse(200, "application/json; charset=utf-8", JSON.stringify(data));
    } else if (url.indexOf('/hddj/api/getDetail') !== -1) {
      const id = getParam(url, 'id');
      const data = await fetchDetail(id);
      sendResponse(200, "application/json; charset=utf-8", JSON.stringify(data));
    } else if (url.indexOf('/hddj/api/getPlayUrl') !== -1) {
      const episodeId = getParam(url, 'episodeId');
      const playUrl = await fetchPlayUrl(episodeId);
      sendResponse(200, "application/json; charset=utf-8", JSON.stringify({ url: playUrl }));
    } else {
      sendResponse(200, "text/html; charset=utf-8", getHTML());
    }
  } catch (err) {
    console.log(`[QX全局错误] ${err.stack || err}`);
    sendResponse(500, "text/html; charset=utf-8", `<h3>QX 脚本出错:</h3><pre>${err.stack || err}</pre>`);
  }
}

// 1. 获取视频列表 (自动处理 webp 与搜索逻辑)
async function fetchVideos(category, page, snapshot, keyword) {
  try {
    let requestUrl = '';
    
    if (keyword) {
      requestUrl = `${BASE_URL}/videos?q=${encodeURIComponent(keyword)}&page=${page}&take=30`;
    } else {
      requestUrl = `${BASE_URL}/videos?category=${encodeURIComponent(category)}&page=${page}&take=20&order=home`;
      if (snapshot) {
        requestUrl += `&snapshot=${encodeURIComponent(snapshot)}`;
      }
    }

    const res = await $.get({ url: requestUrl, headers: HEADERS });
    if (!res || !res.body) return { items: [], snapshot: '' };
    
    const data = JSON.parse(res.body);
    const items = data.items || data.data || [];
    const currentSnapshot = data.catalogSnapshot || data.snapshot || '';

    return {
      snapshot: currentSnapshot,
      items: items.map(xq => {
        let rawImg = xq.cover || xq.pic || '';
        if (rawImg && (rawImg.startsWith('/') || rawImg.indexOf('.webp') !== -1 || !rawImg.startsWith('http'))) {
          if (rawImg.startsWith('/')) {
            rawImg = 'https://hddj.zen-vip.com' + rawImg;
          } else if (!rawImg.startsWith('http')) {
            rawImg = 'https://hddj.zen-vip.com/' + rawImg;
          }
        }
        return {
          id: xq.id,
          title: xq.title || xq.name,
          img: rawImg,
          remarks: xq.remarks || xq.update_info || ''
        };
      })
    };
  } catch (e) {
    console.log(`[fetchVideos 错误] ${e}`);
    return { items: [], snapshot: '' };
  }
}

// 2. 获取视频详情及集数
async function fetchDetail(id) {
  try {
    const requestUrl = `${BASE_URL}/videos/${id}`;
    const res = await $.get({ url: requestUrl, headers: HEADERS });
    if (!res || !res.body) return { episodes: [] };
    
    const data = JSON.parse(res.body);
    const episodes = data.item?.episodes || data.episodes || [];

    return {
      episodes: episodes.map(ep => ({
        id: ep.id,
        title: ep.seq !== undefined ? String(ep.seq) : (ep.title || ep.name || '')
      }))
    };
  } catch (e) {
    return { episodes: [] };
  }
}

// 3. 获取播放链接
async function fetchPlayUrl(episodeId) {
  try {
    const requestUrl = `${BASE_URL}/play?episodeId=${episodeId}`;
    const res = await $.get({ url: requestUrl, headers: HEADERS });
    if (!res || !res.body) return "";
    
    const data = JSON.parse(res.body);
    const playUrl = data.playUrl || data.url || '';
    if (!playUrl) return "";
    
    if (playUrl.startsWith('http')) {
      return playUrl;
    }
    return 'https://hddj.zen-vip.com' + playUrl;
  } catch (e) {
    return "";
  }
}

function sendResponse(status, type, body) {
  $done({ 
    status: "HTTP/1.1 " + status, 
    headers: { "Content-Type": type, "Access-Control-Allow-Origin": "*" }, 
    body: body 
  });
}

function Env(name) {
  return { get: (opts) => new Promise((res, rej) => { $task.fetch(opts).then(r => res(r), e => rej(e)); }) };
}

function getParam(url, name) {
  try {
    return new URLSearchParams(url.split('?')[1] || '').get(name);
  } catch (e) {
    const m = url.match(new RegExp('[?&]' + name + '=([^&]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  }
}

// --- 前端 UI 界面 ---
function getHTML() {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
  <title>黄豆短剧</title>
  <link rel="stylesheet" href="https://cdn.staticfile.org/vant/2.12.25/index.css">
  <style>
    :root {
      --bg: #121317;
      --card-bg: #1c1e23;
      --text-main: #ffffff;
      --text-sub: #8b8e99;
      --accent: #f5b000;
    }
    
    html, body { 
      margin: 0; padding: 0; 
      background-color: var(--bg) !important; 
      color: var(--text-main); 
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      min-height: 100vh;
    }
    
    #app { background-color: var(--bg); min-height: 100vh; padding-bottom: 40px; }

    .header-fixed {
      position: fixed; top: 0; left: 0; right: 0; z-index: 100;
      background-color: var(--bg);
      padding-bottom: 6px;
    }

    .nav-level-1 {
      display: flex; overflow-x: auto; white-space: nowrap;
      padding: 10px 12px 6px; gap: 8px; align-items: center;
      scrollbar-width: none;
    }
    .nav-level-1::-webkit-scrollbar { display: none; }
    .tab-item-l1 {
      display: inline-block; padding: 6px 14px; border-radius: 18px;
      font-size: 14px; font-weight: 500; color: #999999;
      background: #1e2026; transition: all 0.2s ease;
      cursor: pointer; flex-shrink: 0;
    }
    .tab-item-l1.active {
      background: var(--accent); color: #000000; font-weight: bold;
    }
    .tab-search-btn {
      background: #2a2d36; color: var(--accent); font-weight: bold;
    }

    .nav-level-2 {
      display: flex; overflow-x: auto; white-space: nowrap;
      padding: 4px 14px; gap: 16px;
      scrollbar-width: none;
    }
    .nav-level-2::-webkit-scrollbar { display: none; }
    .tab-item-l2 {
      font-size: 13px; color: var(--text-sub); position: relative; padding-bottom: 4px; cursor: pointer; flex-shrink: 0;
    }
    .tab-item-l2.active {
      color: var(--text-main); font-weight: bold;
    }
    .tab-item-l2.active::after {
      content: ''; position: absolute; bottom: 0; left: 0; right: 0;
      height: 2px; background: var(--accent); border-radius: 2px;
    }

    .content-container { margin-top: 86px; padding: 6px; }
    .video-grid { display: flex; flex-wrap: wrap; }
    .video-card {
      width: calc(50% - 12px); margin: 6px;
      border-radius: 10px; overflow: hidden; background: transparent;
      display: flex; flex-direction: column; cursor: pointer;
    }

    .img-wrapper {
      width: 100%; padding-top: 135%;
      position: relative; background: #23252b; border-radius: 8px; overflow: hidden;
    }
    .img-wrapper img {
      position: absolute; top: 0; left: 0; width: 100%; height: 100%;
      object-fit: cover; display: block;
    }

    .remarks-tag {
      position: absolute; bottom: 6px; right: 6px;
      background: rgba(0, 0, 0, 0.75); color: #fff;
      font-size: 10px; padding: 2px 6px; border-radius: 4px; z-index: 2;
    }

    .card-info { padding: 8px 2px 4px; }
    .video-title {
      font-size: 14px; font-weight: 600; color: var(--text-main);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }

    .loading-tip, .no-more-tip {
      text-align: center; padding: 15px; font-size: 13px; color: var(--text-sub); width: 100%;
    }

    /* 顶部悬浮搜索面板样式 */
    .top-search-overlay {
      position: fixed; top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(0, 0, 0, 0.7); z-index: 200;
      display: flex; flex-direction: column;
    }
    .top-search-panel {
      background: var(--card-bg); padding: 16px;
      border-bottom-left-radius: 16px; border-bottom-right-radius: 16px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5);
    }
    .search-top-header {
      display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;
    }
    .search-title {
      font-size: 15px; font-weight: bold; color: var(--text-main);
    }
    .search-close-btn {
      font-size: 18px; color: var(--text-sub); cursor: pointer; padding: 0 4px;
    }
    .search-box-row {
      display: flex; gap: 8px; align-items: center;
    }
    .search-input-wrap {
      flex: 1; background: #2a2d36; border-radius: 20px; padding: 0 14px; height: 38px; display: flex; align-items: center;
    }
    .search-input-wrap input {
      background: transparent; border: none; outline: none; color: #fff; font-size: 14px; width: 100%;
    }
    .search-confirm-btn {
      background: var(--accent); color: #000; font-weight: bold; border: none; border-radius: 19px; padding: 0 16px; height: 38px; font-size: 13px; cursor: pointer;
    }
    .hot-keywords-wrap {
      margin-top: 16px;
    }
    .hot-title {
      font-size: 12px; color: var(--text-sub); margin-bottom: 10px;
    }
    .keywords-list {
      display: flex; flex-wrap: wrap; gap: 10px;
    }
    .keyword-tag {
      background: #2a2d36; color: var(--text-main); padding: 6px 14px; border-radius: 14px; font-size: 12px; cursor: pointer;
    }

    .episodes-container {
      padding: 16px; background: var(--card-bg); max-height: 55vh;
      overflow-y: auto; display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px;
    }
    .ep-btn {
      background: #2a2d36; color: var(--text-main); padding: 12px 0;
      text-align: center; border-radius: 6px; font-size: 13px;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer;
    }
    .van-action-sheet { background-color: var(--card-bg) !important; color: var(--text-main) !important; }
    .van-action-sheet__title { color: var(--text-main) !important; }
  </style>
</head>
<body>
  <div id="app">
    <div class="header-fixed">
      <!-- 导航栏第1排 -->
      <div class="nav-level-1">
        <div 
          v-for="(subCats, mainCat) in TABS" 
          :key="mainCat"
          class="tab-item-l1"
          :class="{ active: currentMainCat === mainCat && !isSearching }"
          @click="selectMainCat(mainCat)"
        >
          {{ mainCat }}
        </div>
        <div class="tab-item-l1 tab-search-btn" :class="{ active: isSearching }" @click="showSearch = true">
          🔍 搜索
        </div>
      </div>

      <!-- 导航栏第2排 -->
      <div class="nav-level-2" v-if="!isSearching">
        <div 
          v-for="(catCode, subName) in currentSubCats" 
          :key="catCode"
          class="tab-item-l2"
          :class="{ active: currentCategory === catCode }"
          @click="selectSubCat(catCode)"
        >
          {{ subName }}
        </div>
      </div>
      <div class="nav-level-2" v-else style="padding: 4px 14px; font-size: 13px; color: var(--accent); display:flex; justify-content:space-between; align-items:center;">
        <span>搜索结果: "{{ searchKeyword }}"</span>
        <span @click="exitSearch" style="text-decoration: underline; cursor: pointer; color:#fff;">返回分类</span>
      </div>
    </div>

    <div class="content-container">
      <div class="video-grid">
        <div class="video-card" v-for="item in list" :key="item.id + '_' + Math.random()" @click="openDetail(item)">
          <div class="img-wrapper">
            <img :src="item.img" referrerpolicy="no-referrer">
            <div v-if="item.remarks" class="remarks-tag">{{ item.remarks }}</div>
          </div>
          <div class="card-info">
            <div class="video-title">{{ item.title }}</div>
          </div>
        </div>
      </div>
      <div class="loading-tip" v-if="loading">正在加载中...</div>
      <div class="no-more-tip" v-if="finished && list.length > 0">已经到底了</div>
      <div class="no-more-tip" v-if="finished && list.length === 0">未找到相关短剧</div>
    </div>

    <!-- 顶部悬浮搜索面板 -->
    <div class="top-search-overlay" v-if="showSearch" @click.self="showSearch = false">
      <div class="top-search-panel">
        <div class="search-top-header">
          <span class="search-title">搜索短剧</span>
          <span class="search-close-btn" @click="showSearch = false">✕</span>
        </div>
        
        <div class="search-box-row">
          <div class="search-input-wrap">
            <input type="text" v-model="searchKeyword" placeholder="输入短剧名称搜索..." @keyup.enter="onSearch">
          </div>
          <button class="search-confirm-btn" @click="onSearch">搜索</button>
        </div>

        <!-- 推荐关键词列表 -->
        <div class="hot-keywords-wrap">
          <div class="hot-title">热门搜索关键词:</div>
          <div class="keywords-list">
            <div 
              class="keyword-tag" 
              v-for="kw in hotKeywords" 
              :key="kw"
              @click="clickHotKeyword(kw)"
            >
              {{ kw }}
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 选集列表弹窗:保留锁定(禁止点击空白关闭) -->
    <van-action-sheet v-model="showDetail" :title="currentVideo.title || '选集播放'" :close-on-click-overlay="false">
      <div class="episodes-container">
        <div v-for="ep in episodeList" :key="ep.id" class="ep-btn" @click="playEpisode(ep)">第 {{ ep.title }} 集</div>
      </div>
    </van-action-sheet>

    <!-- 播放器弹窗:恢复点击空白处(遮罩层)即可关闭播放器 -->
    <van-action-sheet v-model="showPlayer" :title="playingTitle" @closed="onPlayerClosed">
      <div style="background:#000;">
        <video id="mainPlayer" controls playsinline disablepictureinpicture controlslist="nodownload noplaybackrate" style="width:100%; max-height:80vh;"></video>
      </div>
    </van-action-sheet>
  </div>

  <script src="https://cdn.staticfile.org/vue/2.6.12/vue.min.js"></script>
  <script src="https://cdn.staticfile.org/vant/2.12.25/vant.min.js"></script>
  <script src="https://cdn.staticfile.org/axios/0.21.1/axios.min.js"></script>

  <script>
    const TABS = ${JSON.stringify({
      '黄豆原创': {'黄豆原创':'original-original', 'UP原创':'original-up'},
      '魔改短剧': {'大神精选':'magic-picked', '单体作品':'magic-single', '影视魔改':'magic-remix', '国漫AI':'magic-ai', '魔改短剧':'magic-short'},
      '擦边短剧': {'最新':'edge-latest', '推荐':'edge-recommended', '全部':'edge-all'},
      '真人短剧': {'都市':'reality-city', '古装':'reality-costume', '民国':'reality-republic', '重生':'reality-rebirth', '异能':'reality-powers'},
      '动漫': {'里番':'anime-mature', '国漫':'anime-cn', '日漫':'anime-jp', '动画同人':'anime-fan', '游戏同人':'anime-game'},
      '影院': {'美剧':'movie-us', '韩剧':'movie-kr', '漫剧':'movie-comic'},
      '贤者': {'最新':'sage-latest', '推荐':'sage-recommended'},
      '黑料': {'最新':'gossip-latest', '推荐':'gossip-recommended'}
    })};

    new Vue({
      el: '#app',
      data: {
        TABS: TABS,
        currentMainCat: '黄豆原创',
        currentCategory: 'original-original',
        list: [], 
        loading: false,
        finished: false,
        page: 1,
        currentSnapshot: '',
        showSearch: false,
        searchKeyword: '',
        isSearching: false,
        hotKeywords: ['同事', '都市', '闺蜜', '女友'],
        showDetail: false, 
        showPlayer: false, 
        currentVideo: {}, 
        episodeList: [], 
        playingTitle: ''
      },
      computed: {
        currentSubCats() {
          return this.TABS[this.currentMainCat] || {};
        }
      },
      mounted() {
        this.loadVideos();
        window.addEventListener('scroll', this.handleScroll);
        document.addEventListener('visibilitychange', this.forceStopPlayer);
        window.addEventListener('pagehide', this.forceStopPlayer);
      },
      beforeDestroy() {
        window.removeEventListener('scroll', this.handleScroll);
        document.removeEventListener('visibilitychange', this.forceStopPlayer);
        window.removeEventListener('pagehide', this.forceStopPlayer);
      },
      methods: {
        selectMainCat(mainCat) {
          if (this.currentMainCat === mainCat && !this.isSearching) return;
          this.isSearching = false;
          this.currentMainCat = mainCat;
          const subCats = this.TABS[mainCat];
          const firstSubKey = Object.keys(subCats)[0];
          this.currentCategory = subCats[firstSubKey];
          this.resetAndLoad();
        },
        selectSubCat(catCode) {
          if (this.currentCategory === catCode && !this.isSearching) return;
          this.isSearching = false;
          this.currentCategory = catCode;
          this.resetAndLoad();
        },
        resetAndLoad() {
          this.list = [];
          this.page = 1;
          this.currentSnapshot = '';
          this.finished = false;
          window.scrollTo(0, 0);
          this.loadVideos();
        },
        clickHotKeyword(kw) {
          this.searchKeyword = kw;
          this.onSearch();
        },
        onSearch() {
          if (!this.searchKeyword.trim()) return;
          this.showSearch = false;
          this.isSearching = true;
          this.list = [];
          this.page = 1;
          this.currentSnapshot = '';
          this.finished = false;
          window.scrollTo(0, 0);
          this.loadVideos();
        },
        exitSearch() {
          this.isSearching = false;
          this.searchKeyword = '';
          this.resetAndLoad();
        },
        async loadVideos() {
          if (this.loading || this.finished) return;
          this.loading = true;
          try {
            let url = \`/hddj/api/getVideos?category=\${this.currentCategory}&page=\${this.page}\`;
            
            if (this.isSearching && this.searchKeyword) {
              url = \`/hddj/api/getVideos?keyword=\${encodeURIComponent(this.searchKeyword)}&page=\${this.page}\`;
            } else if (this.currentSnapshot) {
              url += \`&snapshot=\${encodeURIComponent(this.currentSnapshot)}\`;
            }

            const res = await axios.get(url);
            
            if (res.data && res.data.items) {
              const items = res.data.items;
              if (items.length > 0) {
                this.list.push(...items);
                this.page++;
                if (!this.isSearching && res.data.snapshot) {
                  this.currentSnapshot = res.data.snapshot;
                }
                const pageSize = this.isSearching ? 30 : 20;
                if (items.length < pageSize) {
                  this.finished = true;
                }
              } else {
                this.finished = true;
              }
            } else {
              this.finished = true;
            }
          } catch(e) {
            this.$toast('加载失败');
          } finally {
            this.loading = false;
          }
        },
        handleScroll() {
          const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
          const windowHeight = window.innerHeight;
          const documentHeight = document.documentElement.scrollHeight;
          if (scrollTop + windowHeight >= documentHeight - 150) {
            this.loadVideos();
          }
        },
        forceStopPlayer() {
          this.showPlayer = false;
          const p = document.getElementById('mainPlayer');
          if (p) {
            try {
              p.pause();
              p.removeAttribute('src');
              p.load();
            } catch (err) {}
          }
        },
        async openDetail(item) {
          this.currentVideo = item;
          this.$toast.loading({ message: '加载剧集...', forbidClick: true });
          const res = await axios.get('/hddj/api/getDetail?id=' + item.id);
          this.$toast.clear();
          if (res.data && res.data.episodes && res.data.episodes.length > 0) {
            this.episodeList = res.data.episodes;
            this.showDetail = true;
          } else {
            this.$toast('暂无播放资源');
          }
        },
        async playEpisode(ep) {
          this.playingTitle = \`正在播放 - 第 \${ep.title} 集\`;
          this.$toast.loading({ message: '解析视频...', forbidClick: true });
          const res = await axios.get('/hddj/api/getPlayUrl?episodeId=' + ep.id);
          this.$toast.clear();
          if (res.data && res.data.url) {
            this.showPlayer = true;
            this.$nextTick(() => {
              const p = document.getElementById('mainPlayer');
              if (p) {
                p.src = res.data.url;
                p.play().catch(() => {});
              }
            });
          } else {
            this.$toast('无法解析播放地址');
          }
        },
        onPlayerClosed() {
          this.forceStopPlayer();
        }
      }
    });
  </script>
</body>
</html>
`;
}

main();