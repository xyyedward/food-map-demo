/* 吃什么 v3 demo · 纯静态单页（无构建）
   路由：#/home #/onboarding #/record #/stall/:id #/dish/:key #/rank #/map #/mine #/profile
   v3：推荐 + 选项、就吃它即记录、每天多餐、照片/备注、库外菜、模式偏向 */
(() => {
  'use strict';

  const D = window.FOODMAP_DATA;
  const S = window.FOODMAP_SEED;
  const APP = document.getElementById('app');
  const SHEET = document.getElementById('sheet-root');
  const TOAST = document.getElementById('toast');
  const PHOTO_INPUT = document.getElementById('photo-input');

  const PHOTO = window.__PHOTO_BASE || '../../food-map/map-assets/';
  const K = {
    profile: 'chiShenme.v3.profile',
    ratings: 'chiShenme.v3.ratings',
    prefs: 'chiShenme.v3.prefs',
    meals: 'chiShenme.v3.meals',
    events: 'chiShenme.v3.events',
    rec: 'chiShenme.v3.rec',
    contexts: 'chiShenme.v3.contexts',
    feedback: 'chiShenme.v3.feedback',
    area: 'chiShenme.v3.area',
  };

  /* ---------- 存储：localStorage 不可用（file:///配额满）时退回内存 ---------- */
  const mem = new Map();
  const store = {
    get(k, fallback) {
      try {
        const v = localStorage.getItem(k);
        return v ? JSON.parse(v) : fallback;
      } catch { return mem.has(k) ? mem.get(k) : fallback; }
    },
    set(k, v) {
      mem.set(k, v);
      try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
    },
    del(k) { mem.delete(k); try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };

  const DEFAULT_PROFILE = {
    spicy: '微辣', staple: '不限', budget: '不限',
    avoid: [], sd: '不限', mv: '不限', mode: '正常',
  };
  const SPICY_MAX = { 不辣: 0, 微辣: 1, 中辣: 2, 重辣: 4 };
  const BUDGET_MAX = { '≤10': 10, '10-15': 15, '15-25': 25, 不限: Infinity };
  const BUDGETS = ['≤10', '10-15', '15-25', '不限'];
  const STAPLES = ['饭', '面', '粉', '小吃', '不限'];
  const SPICIES = ['不辣', '微辣', '中辣', '重辣'];
  const AVOIDS = ['香菜', '葱蒜', '内脏', '牛肉', '羊肉', '海鲜'];
  const SD = ['汤', '干', '不限'];
  const MV = ['荤', '素', '不限'];
  const MODES = ['正常', '增肌', '减肥', '生理期'];
  const WANTS = ['想暖胃', '想清爽', '想解馋', '随便吃'];
  const REASONS = ['太贵', '太远', '不想吃', '排队太长', '别人拉我', '其他'];
  const TIER = { 1: '难吃', 2: '一般', 3: '还行', 4: '好吃' };
  const SLOTS = ['早餐', '午餐', '晚餐', '夜宵', '加餐'];

  const profile = () => store.get(K.profile, null);
  const prefs = () => store.get(K.prefs, { clock: null });
  const userRatings = () => store.get(K.ratings, {});
  const saveRatings = (r) => store.set(K.ratings, r);
  const meals = () => store.get(K.meals, []);
  const saveMeals = (m) => store.set(K.meals, m);
  const events = () => store.get(K.events, []);
  function logEvent(name, data = {}) {
    const ev = events();
    ev.push({ name, at: new Date().toISOString(), ...data });
    if (ev.length > 600) ev.splice(0, ev.length - 600);
    store.set(K.events, ev);
  }

  /* 迁移 v2 → v3（v2 的档案与评价不丢） */
  (function migrate() {
    if (!store.get(K.profile, null)) {
      const p = store.get('chiShenme.v2.profile', null);
      if (p) store.set(K.profile, { ...DEFAULT_PROFILE, ...p, mode: p.mode || '正常' });
    }
    if (!store.get(K.ratings, null)) {
      const r = store.get('chiShenme.v2.ratings', null);
      if (r) store.set(K.ratings, r);
    }
    if (!store.get(K.prefs, null)) {
      const pf = store.get('chiShenme.v2.prefs', null);
      if (pf) store.set(K.prefs, pf);
    }
  })();

  /* ---------- 数据索引 ---------- */
  const stallsById = new Map();
  (D.areas || []).forEach((a) => (a.stalls || []).forEach((s) => {
    if (s && s.id) stallsById.set(s.id, s);
  }));
  (D.stalls || []).forEach((s) => stallsById.set(s.id, s));
  const dishByKey = new Map();
  stallsById.forEach((s) => (s.dishes || []).forEach((d) => {
    dishByKey.set(`${s.id}|${d.name}`, {
      key: `${s.id}|${d.name}`, stallId: s.id, stall: s,
      name: d.name, rawPrice: d.price, price: numPrice(d.price),
    });
  }));

  /* ---------- 区域（多食堂 / 楼层） ---------- */
  const AREAS = (D.areas || []).map((a) => ({
    ...a,
    stalls: (a.stalls || []).map((x) => (typeof x === 'string' ? stallsById.get(x) : x)).filter(Boolean),
    plan: a.plan || null,
  }));
  function areaFromQuery() {
    const qp = new URLSearchParams(location.search);
    return AREAS.find((a) => a.id === qp.get('area')) || null;
  }
  let areaId = (areaFromQuery() && areaFromQuery().id) || store.get(K.area, null) || (AREAS[0] && AREAS[0].id) || null;
  if (!AREAS.some((a) => a.id === areaId)) areaId = AREAS[0] ? AREAS[0].id : null;
  function curArea() {
    return AREAS.find((a) => a.id === areaId) || AREAS[0] || { id: 'east1f', name: '东区食堂一楼', short: '东区一楼', stalls: D.stalls, plan: D.plan };
  }
  const areaStalls = () => curArea().stalls || [];
  const allStalls = () => (AREAS.length ? AREAS.flatMap((a) => a.stalls) : D.stalls);
  function areaOfStall(id) { return AREAS.find((a) => a.stalls.some((s) => s.id === id)) || curArea(); }
  function setArea(id) {
    if (!AREAS.some((a) => a.id === id)) return;
    areaId = id; store.set(K.area, id);
    selectedKey = null; homeExpanded = false; previewMode = false; previewSlot = null; selectedWant = '';
    mapState = { k: 1, tx: 0, ty: 0 }; activeMapId = null; mineSel = null;
    closeSheet();
    toast(`已切到：${curArea().name}`);
    render();
  }
  /* 模式标签：protein / heavy / temp 从菜名+品类推导（与 PREDICTION-MODEL §3.6 一致） */
  function tagOf(c) {
    const n = c.n;
    const protein = /鸡|牛|肉|鱼|虾|蛋|豆腐|豆浆|奶|排骨|叉烧|烧鸭|卤蛋|火腿|里脊|三鲜|羊/.test(n) || c.mv === '荤' || c.mv === '混合';
    const heavy = /炸|辣|红油|麻辣|烫|油泼|熏|烤|锅|酥|扣肉|红烧/.test(n) || c.sp >= 2;
    let temp = 'hot';
    if (c.sd === '汤') temp = 'hot';
    else if (c.cat === '饮品' || /可乐|汽水|冰|凉|奶黄|甜/.test(n)) temp = 'cold';
    else if (/拌|凉/.test(n)) temp = 'neutral';
    return { protein: protein ? 1 : 0, heavy: heavy ? 1 : 0, temp };
  }
  const candByKey = new Map(S.candidates.map((c) => {
    const key = `${c.s}|${c.n}`;
    return [key, { ...c, key, price: Number(c.p), ...tagOf(c) }];
  }));
  const samples = S.samples || {};

  const REGIONS = [
    { id: 'north', name: '北侧窗口', ids: ['s4', 's5', 's6', 's7', 's8', 's9', 's10', 's11', 's12', 's13', 's14', 's15', 's16'] },
    { id: 'west', name: '西侧品牌区', ids: ['zl', 'wzf', 'kudi', 'cake'] },
    { id: 'east', name: '东侧档口区', ids: ['s18', 's19', 'tea'] },
  ];
  function regionOf(stallId) {
    return REGIONS.find((r) => r.ids.includes(stallId)) || { id: 'other', name: '其他' };
  }

  function numPrice(p) {
    const m = String(p).match(/^(\d+(?:\.\d+)?)$/);
    return m ? Number(m[1]) : null;
  }
  function priceText(p) {
    const t = String(p);
    return /元|时价|称重|另加|加料/.test(t) ? t : '¥' + t;
  }

  /* ---------- 时间 / 营业 / 时段 ---------- */
  function nowDate() {
    const p = prefs();
    if (p.clock) {
      const [h, m] = p.clock.split(':').map(Number);
      const d = new Date();
      d.setHours(h, m, 0, 0);
      return d;
    }
    return new Date();
  }
  function minutesOf(d) { return d.getHours() * 60 + d.getMinutes(); }
  function parseHHMM(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }
  function isOpen(stall, d = nowDate()) {
    const segs = String(stall.hours || '').split('·').map((x) => x.trim()).filter(Boolean);
    if (!segs.length) return true;
    const cur = minutesOf(d);
    return segs.some((seg) => {
      const parts = seg.split('–');
      if (parts.length !== 2) return false;
      const a = parseHHMM(parts[0]); const b = parseHHMM(parts[1]);
      return a !== null && b !== null && cur >= a && cur < b;
    });
  }
  function mealSlot(d = nowDate()) {
    const h = d.getHours();
    if (h >= 5 && h < 10) return '早餐';
    if (h >= 10 && h < 16) return '午餐';
    if (h >= 16 && h < 21) return '晚餐';
    return '夜宵';
  }
  const clockText = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const dateKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const localISO = (d) => `${dateKey(d)}T${clockText(d)}`;

  /* 饭点窗口（与 PREDICTION-MODEL 的餐次窗口一致）；窗口外 = 非饭点 */
  const WINDOWS = [
    { slot: '早餐', a: 390, b: 570 },
    { slot: '午餐', a: 630, b: 810 },
    { slot: '晚餐', a: 990, b: 1170 },
    { slot: '夜宵', a: 1230, b: 1350 },
  ];
  function mealWindow(d = nowDate()) {
    const cur = minutesOf(d);
    return WINDOWS.find((w) => cur >= w.a && cur < w.b) || null;
  }
  function nextWindow(d = nowDate()) {
    const cur = minutesOf(d);
    for (const w of WINDOWS) if (w.a > cur) return { slot: w.slot, mins: w.a - cur };
    return { slot: '早餐', mins: 1440 - cur + WINDOWS[0].a };
  }

  /* ---------- 评分（贝叶斯，沿用 v2） ---------- */
  function ratingsOf(key) {
    const arr = (samples[key] || []).map((x) => ({ r: x.r, t: x.t || '', at: x.at, sample: true }));
    const u = userRatings()[key];
    if (u) arr.push({ r: u.r, t: u.t || '', at: u.at, img: u.img, mine: true });
    return arr.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }
  function scoreOf(key) {
    const arr = ratingsOf(key);
    const n = arr.length;
    const sum = arr.reduce((a, x) => a + x.r, 0);
    const bayes = (sum + 4 * 2.0) / (n + 4);
    return { n, sum, bayes, tier: n ? tierOfScore(bayes) : null };
  }
  function tierOfScore(v) {
    if (v >= 3.4) return 4;
    if (v >= 2.5) return 3;
    if (v >= 1.8) return 2;
    return 1;
  }

  /* ---------- 过滤 / 打分 ---------- */
  function passesTags(c, p) {
    if (!c) return false;
    if (c.sp > SPICY_MAX[p.spicy]) return false;
    if (c.price != null && p.budget !== '不限' && c.price > BUDGET_MAX[p.budget] * 1.2) return false;
    if (p.mv === '素' && c.mv !== '素') return false;
    if (c.al.some((a) => p.avoid.includes(a))) return false;
    return true;
  }
  const W = { F: 0.30, C: 0.25, P: 0.10, Q: 0.15, S: 0.10, N: 0.10 };
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const isCustom = (it) => !!it.custom || String(it.dishKey || '').startsWith('custom:');

  function mealItemCand(it) {
    if (isCustom(it)) return null;
    return candByKey.get(it.dishKey) || null;
  }
  function mealMain(it) { return it; }
  function lastMeal() {
    const ms = meals().slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return ms[0] || null;
  }
  function lastMealMainKey() {
    const m = lastMeal();
    if (!m || !m.items || !m.items.length) return null;
    return m.items[0].dishKey || null;
  }
  function eatenKeys() {
    const set = new Set();
    meals().forEach((m) => (m.items || []).forEach((it) => { if (!isCustom(it)) set.add(it.dishKey); }));
    return set;
  }
  function mealsWithin(d, days, filterSlot) {
    const now = d.getTime();
    return meals().filter((m) => {
      const t = new Date(m.at).getTime();
      if (Number.isNaN(t)) return false;
      const dd = (now - t) / 864e5;
      if (dd < -0.01 || dd > days) return false;
      if (filterSlot && m.slot !== filterSlot) return false;
      return true;
    });
  }
  function wantScore(c, want) {
    if (!want || want === '随便吃') return 0.5;
    if (want === '想暖胃') return c.sd === '汤' ? 1 : (c.cat === '饮品' || c.cat === '甜品' ? 0 : 0.25);
    if (want === '想清爽') return 0.6 * (c.sp === 0 ? 1 : 0) + 0.2 * (c.mv !== '荤' ? 1 : 0) + 0.2 * (c.sd === '汤' ? 1 : 0);
    if (want === '想解馋') return 0.5 * (c.sp >= 2 ? 1 : 0) + 0.3 * (c.mv === '荤' ? 1 : 0) + 0.2 * (c.price >= 10 ? 1 : 0);
    return 0.5;
  }
  function prefScore(c, p) {
    const stapleOK = p.staple === '小吃' ? ['小吃', '饮品', '甜品'].includes(c.cat) : p.staple === c.cat;
    const staple = p.staple === '不限' ? 0.5 : (stapleOK ? 1 : 0);
    const sd = p.sd === '不限' ? 0.5 : (c.sd === p.sd ? 1 : 0);
    const mv = p.mv === '不限' ? 0.5 : (c.mv === p.mv ? 1 : 0);
    return 0.4 * staple + 0.3 * sd + 0.3 * mv;
  }
  function modeFit(c, mode) {
    if (mode === '正常') return 0;
    const staple = ['饭', '面', '粉', '套餐'].includes(c.cat) && c.cat !== '饮品' && c.cat !== '甜品';
    const hot = c.temp === 'hot' ? 1 : 0;
    const notHeavy = 1 - c.heavy;
    const notSpicy = c.sp <= 1 ? 1 : 0;
    if (mode === '增肌') return 0.45 * c.protein + 0.30 * (staple ? 1 : 0) + 0.15 * hot + 0.10 * notHeavy;
    if (mode === '减肥') {
      const light = 0.6 * notSpicy + 0.4 * ((c.sd === '汤' || c.mv !== '荤') ? 1 : 0);
      return 0.40 * notHeavy + 0.35 * light + 0.25 * (c.cat === '饮品' && c.tag === 'sweet' ? 0 : 1);
    }
    if (mode === '生理期') return 0.40 * hot + 0.25 * notHeavy + 0.20 * notSpicy + 0.15 * ((c.protein || c.sd === '汤') ? 1 : 0);
    return 0;
  }

  function featsOf(c, p, d, want, slot, ctx) {
    const mode = p.mode || '正常';
    const hasHistory = meals().length > 0;
    const recent = mealsWithin(d, 14);
    let Rdish = 0; let Rstall = 0; let Rcat = 0;
    recent.forEach((m) => {
      const days = Math.max(0, (d.getTime() - new Date(m.at).getTime()) / 864e5);
      const w = Math.pow(0.7, days);
      (m.items || []).forEach((it) => {
        const ic = mealItemCand(it);
        if (!ic) return;
        if (it.dishKey === c.key) Rdish += w;
        if (c.s === ic.s) Rstall += w;
        if (c.cat === ic.cat) Rcat += w;
      });
    });
    const F = 0.6 * Math.min(1, Rdish / 2) + 0.25 * Math.min(1, Rstall / 3) + 0.15 * Math.min(1, Rcat / 4);
    const C = clamp01(wantScore(c, want));
    const P = clamp01(prefScore(c, p));
    const Q = clamp01((scoreOf(c.key).bayes - 1) / 3);
    let S = 0.5;
    const sameSlot = recent.filter((m) => m.slot === slot);
    const slotItems = [];
    sameSlot.forEach((m) => (m.items || []).forEach((it) => { const ic = mealItemCand(it); if (ic) slotItems.push(ic); }));
    if (slotItems.length) {
      const catShare = slotItems.filter((ic) => ic.cat === c.cat).length / slotItems.length;
      const stallShare = slotItems.filter((ic) => ic.s === c.s).length / slotItems.length;
      const dishShare = slotItems.filter((ic) => ic.key === c.key).length / slotItems.length;
      S = 0.5 * catShare + 0.3 * stallShare + 0.2 * dishShare;
    }
    const eatenAll = ctx.eatenAll;
    const eaten14 = Rdish > 0;
    let N = 0;
    if (eaten14) N = 0;
    else if (eatenAll.has(c.key)) N = 0.6;
    else N = P >= 0.5 ? 1 : 0.3;
    let base;
    if (!hasHistory) base = 0.5 * C + 0.2 * P + 0.3 * Q;
    else base = W.F * F + W.C * C + W.P * P + W.Q * Q + W.S * S + W.N * N;
    const M = modeFit(c, mode);
    const score = mode === '正常' ? base : 0.85 * base + 0.15 * M;
    return { F, C, P, Q, S, N, M, score, base };
  }

  function candidateList() {
    const ids = new Set(areaStalls().map((s) => s.id));
    return [...candByKey.values()]
      .filter((c) => ids.has(c.s))
      .map((c) => ({ ...c, dish: dishByKey.get(c.key) }))
      .filter((c) => c.dish);
  }
  function recContext() {
    const p = profile() || DEFAULT_PROFILE;
    const d = nowDate();
    const win = mealWindow(d);
    const r = store.get(K.rec, null);
    const want = (r && r.want) || '';
    return {
      p, d,
      slot: (previewMode && previewSlot) || (win ? win.slot : mealSlot(d)),
      inWindow: !!win,
      win,
      want,
      mode: p.mode || '正常',
      hasHistory: meals().length > 0,
      eatenAll: eatenKeys(),
    };
  }
  /* 硬门槛 + 渐进放宽 */
  function buildPool(ctx, opts = {}) {
    const { p, d, want, slot } = ctx;
    const lastMain = lastMealMainKey();
    const base = candidateList().filter((c) => isOpen(stallsById.get(c.s), d) && c.dish);
    let note = '';
    let pool = base.filter((c) => passesTags(c, p) && !(opts.onlyValid !== false && lastMain && c.key === lastMain && opts.excludeLast !== false));
    if (!pool.length) {
      pool = base.filter((c) => passesTags(c, p));
      if (pool.length) note = `上一餐的${lastMeal()?.items?.[0]?.name || '主菜'}先不推了；其他按原条件来`;
    }
    if (!pool.length) {
      const p2 = { ...p, budget: '不限' };
      pool = base.filter((c) => passesTags(c, p2));
      if (pool.length) note = '只能先放宽预算条件';
    }
    if (!pool.length) {
      const p3 = { ...p, budget: '不限', spicy: '重辣' };
      pool = base.filter((c) => passesTags(c, p3));
      if (pool.length) note = '只能先放宽条件';
    }
    return { pool, note };
  }

  /* 画面上的 4 张卡：确定性主推 + 3 角色 */
  function computeCards(ctx, pool, opts = {}) {
    const used = new Set(opts.exclude || []);
    const usedStall = new Set(opts.excludeStall || []);
    const usedCat = new Set(opts.excludeCat || []);
    const feat = (c) => featsOf(c, ctx.p, ctx.d, ctx.want, ctx.slot, ctx);
    const adj = (c) => {
      const f = feat(c);
      let s = f.score;
      if (usedStall.has(c.s)) s *= 0.9;
      if (usedCat.has(c.cat)) s *= 0.95;
      return s;
    };
    const avail = pool.filter((c) => !used.has(c.key));
    if (!avail.length) return null;
    const sorted = avail.map((c) => ({ c, f: feat(c), s: adj(c) })).sort((a, b) => b.s - a.s);
    let main = sorted[0];
    if (opts.random && ctx.hasHistory) {
      const weights = avail.map((c) => Math.exp(feat(c).score / 0.10));
      const total = weights.reduce((a, b) => a + b, 0);
      let t = Math.random() * total;
      for (let i = 0; i < avail.length; i++) {
        t -= weights[i];
        if (t <= 0) { main = { c: avail[i], f: feat(avail[i]), s: adj(avail[i]) }; break; }
      }
    }
    used.add(main.c.key); usedStall.add(main.c.s); usedCat.add(main.c.cat);
    const pick = (role) => {
      let arr = avail.filter((c) => !used.has(c.key));
      if (!arr.length) return null;
      const scored = arr.map((c) => ({ c, f: feat(c), s: adj(c) })).sort((a, b) => b.s - a.s);
      let list = scored;
      if (role === '稳妥') {
        let pref = scored.filter((x) => ctx.eatenAll.has(x.c.key));
        if (!pref.length) pref = scored.filter((x) => x.f.F > 0);
        if (pref.length) list = pref;
      } else if (role === '换口味') {
        let pref = scored.filter((x) => !ctx.eatenAll.has(x.c.key) && x.f.P >= 0.5);
        if (!pref.length) pref = scored.filter((x) => !ctx.eatenAll.has(x.c.key));
        if (pref.length) list = pref;
      } else if (role === '清淡点') {
        const pref = scored.filter((x) => x.c.sp <= 1 && (x.c.sd === '汤' || x.c.mv !== '荤' || x.c.price <= 10));
        if (pref.length) list = pref;
      }
      return list[0] || null;
    };
    const roles = ['稳妥', '换口味', '清淡点'];
    const options = [];
    roles.forEach((role) => {
      let x = pick(role);
      if (!x) {
        const rest = avail.filter((c) => !used.has(c.key)).map((c) => ({ c, f: feat(c), s: adj(c) })).sort((a, b) => b.s - a.s);
        x = rest[0] || null;
      }
      if (!x) return;
      used.add(x.c.key); usedStall.add(x.c.s); usedCat.add(x.c.cat);
      options.push({ role, c: x.c, f: x.f });
    });
    return { main: { c: main.c, f: main.f }, options, note: opts.note || '' };
  }

  /* 理由（只用真实数据） */
  function whyFor(x, ctx, role) {
    const { c, f } = x;
    const s = scoreOf(c.key);
    const bits = [];
    const lm = lastMeal();
    const ln = lm ? (lm.items && lm.items[0] ? lm.items[0].name : '') : '';
    if (!ctx.hasHistory) {
      return role === 'main'
        ? `第一次来，先看${curArea().short}的${ctx.slot}高分。`
        : `第一次来，按${ctx.slot}评分和口味先挑一个。`;
    }
    if (role === 'main') {
      if (ctx.want && f.C >= 0.5 && f.C > 0.6) bits.push(`这顿想${ctx.want}，给你挑了${c.sd === '汤' ? '汤的' : '合适的'}${c.cat === '饮品' ? '饮品' : ''}`);
      if (ln && lm && lm.items && lm.items[0] && lm.items[0].dishKey !== c.key) bits.push(`上一顿吃了${ln}，这顿换个${c.cat}`);
      else if (f.F > 0) bits.push(`你常吃${stallLabel(stallsById.get(c.s), c.n)}，这顿再吃一次`);
      if (ctx.mode !== '正常') bits.push(`${ctx.mode}模式：${modeLine(ctx.mode)}`);
      if (!bits.length) bits.push(`${ctx.slot}里评分 ${one(s.bayes)}（${s.n} 人评过）`);
    } else if (role === '稳妥') {
      bits.push(ctx.eatenAll.has(c.key) ? '你吃过，分数稳' : `评分稳，${s.n} 人评过`);
    } else if (role === '换口味') {
      bits.push(ctx.eatenAll.has(c.key) ? '换个口味试试' : '你没吃过，合你的口味');
    } else if (role === '清淡点') {
      bits.push(c.sp === 0 ? '不辣、负担轻' : '清淡一点的选择');
    }
    if (ctx.mode !== '正常' && role !== 'main') bits.push(`${ctx.mode}模式偏向`);
    if (s.n) bits.push(`评分 ${one(s.bayes)}${s.n >= 2 ? '' : '·样本少'}`);
    return bits.join('；') + '。';
  }
  function modeLine(mode) {
    if (mode === '增肌') return '优先高蛋白、主食足';
    if (mode === '减肥') return '优先清淡、不油炸';
    if (mode === '生理期') return '这几天想吃点热的、不折腾的？';
    return '';
  }

  /* ---------- 推荐状态 ---------- */
  let selectedKey = null;
  let previewMode = false;
  let previewSlot = null;
  let homeExpanded = false;
  let selectedWant = ''; // 当前选择（存在 rec 里）

  function recId() { return `r-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`; }
  function recState() {
    const ctx = recContext();
    const r = store.get(K.rec, null);
    const d = ctx.d;
    const clock = clockText(d);
    const lastMain = lastMealMainKey();
    const fresh = r && r.area === areaId && r.want === ctx.want && r.mode === ctx.mode && r.slot === ctx.slot
      && r.clock === clock && r.lastMain === (lastMain || '') && r.date === dateKey(d)
      && !!r.preview === !!previewMode && r.main && candByKey.has(r.main)
      && (r.options || []).length === 3 && r.options.every((o) => candByKey.has(o.key));
    if (fresh) return r;
    return makeRec(ctx, {});
  }
  function makeRec(ctx, opts = {}) {
    const { pool, note } = buildPool(ctx);
    const cards = computeCards(ctx, pool, { exclude: opts.exclude || [], note, random: !!opts.random });
    if (!cards) return null;
    const r = {
      id: recId(),
      at: new Date().toISOString(),
      date: dateKey(ctx.d),
      clock: clockText(ctx.d),
      area: areaId,
      slot: ctx.slot,
      want: ctx.want,
      mode: ctx.mode,
      main: cards.main.c.key,
      options: cards.options.map((o) => ({ role: o.role, key: o.c.key })),
      cooldown: opts.cooldown || [],
      shuffles: opts.shuffles || 0,
      lastMain: lastMealMainKey() || '',
      preview: !!previewMode,
      fallbackNote: cards.note || '',
    };
    store.set(K.rec, r);
    logEvent('rec_shown', { recId: r.id, slot: r.slot, main: r.main, options: r.options.map((o) => o.key), mode: r.mode, want: r.want });
    return r;
  }
  function ensureRec() {
    const ctx = recContext();
    const r = recState();
    if (r && !selectedKey) selectedKey = r.main;
    if (r && selectedKey && ![r.main, ...r.options.map((o) => o.key)].includes(selectedKey)) selectedKey = r.main;
    return { r, ctx };
  }
  function shuffleRec() {
    if (previewMode) return false;
    const ctx = recContext();
    const r = recState();
    if (!r) return false;
    const shown = new Set([r.main, ...r.options.map((o) => o.key)]);
    let cooldown = new Set(r.cooldown || []);
    shown.forEach((k) => cooldown.add(k));
    const gate = buildPool(ctx);
    let pool = gate.pool.filter((c) => !cooldown.has(c.key));
    if (!pool.length) {
      cooldown = new Set([r.main]);
      pool = gate.pool.filter((c) => !cooldown.has(c.key));
    }
    if (!pool.length) return false;
    const cards = computeCards(ctx, pool, { random: ctx.hasHistory, cooldown: [...cooldown] });
    if (!cards) return false;
    const nr = {
      ...r, id: recId(), at: new Date().toISOString(),
      main: cards.main.c.key,
      options: cards.options.map((o) => ({ role: o.role, key: o.c.key })),
      cooldown: [...cooldown], shuffles: (r.shuffles || 0) + 1,
      fallbackNote: cards.note || '',
    };
    store.set(K.rec, nr);
    selectedKey = nr.main;
    logEvent('rec_shuffle', { recId: nr.id, main: nr.main, shuffles: nr.shuffles });
    return true;
  }
  function setWant(want) {
    const cur = recContext();
    const next = cur.want === want ? '' : want;
    previewMode = false;
    previewSlot = null;
    const r = store.get(K.rec, null) || {};
    store.set(K.rec, { ...r, want: next });
    const ctxs = store.get(K.contexts, []);
    ctxs.push({ at: new Date().toISOString(), want: next });
    store.set(K.contexts, ctxs);
    logEvent('context_selected', { want: next });
    selectedKey = null;
    makeRec({ ...recContext(), want: next }, {});
    selectedKey = null;
    render();
  }
  function setMode(mode) {
    const p = profile() || { ...DEFAULT_PROFILE };
    if ((p.mode || '正常') === mode) return;
    const before = p.mode || '正常';
    store.set(K.profile, { ...p, mode });
    logEvent('mode_changed', { from: before, to: mode });
    previewMode = false;
    previewSlot = null;
    selectedKey = null;
    makeRec({ ...recContext(), mode }, {});
    selectedKey = null;
    closeSheet();
    toast(`已切到「${mode}」${modeLine(mode) ? '：' + modeLine(mode) : ''}`);
    render();
  }

  /* ---------- 格式化 ---------- */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const one = (v) => (Math.round(v * 10) / 10).toFixed(1);
  function dateText(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const now = nowDate();
    const sameDay = dateKey(d) === dateKey(now);
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    if (sameDay) return `今天 ${hm}`;
    const yest = new Date(now); yest.setDate(now.getDate() - 1);
    if (dateKey(d) === dateKey(yest)) return `昨天 ${hm}`;
    return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${hm}`;
  }
  function dayLabel(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '更早';
    const now = nowDate();
    if (dateKey(d) === dateKey(now)) return '今天';
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (dateKey(d) === dateKey(y)) return '昨天';
    return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  }
  function photoOf(stall) {
    if (!stall) return null;
    if (stall.photoUrl) return stall.photoUrl;
    return stall.photo ? `${PHOTO}${stall.photo}.jpg` : null;
  }
  const mediaHTML = (stall, cls = '') => {
    const src = photoOf(stall);
    return src
      ? `<img class="${cls}" src="${src}" alt="${esc(stall.name)}门头" loading="lazy">`
      : `<div class="${cls} photo-missing">照片待补</div>`;
  };
  const scorePill = (score) => score.n >= 2
    ? `<span class="pill-score t${score.tier}">${one(score.bayes)} / 4</span>`
    : `<span class="pill-score pill-muted">评价不足</span>`;
  function stallLabel(stall, dishName) {
    if (!stall) return '';
    return stall.short && !String(dishName).includes(stall.short) ? stall.short : stall.name;
  }
  function itemOf(c) {
    const stall = stallsById.get(c.s);
    return { dishKey: c.key, name: c.n, stallId: c.s, stallName: stall ? stall.name : '', price: Number(c.price), cat: c.cat, sd: c.sd, mv: c.mv, sp: c.sp };
  }

  /* ================= 首页 ================= */
  function recordBannerHTML(meal) {
    if (!meal) return '';
    const today = dateKey(nowDate());
    if (dateKey(new Date(meal.at)) !== today) return '';
    const names = (meal.items || []).map((it) => it.name).join(' + ');
    const fromRec = !!(meal.rec && meal.rec.role && meal.rec.role !== '自己选的');
    const fbRow = fromRec
      ? (meal.feedback
          ? `<span class="fb-quick" data-testid="quick-fb">已评：<b>${esc(meal.feedback)}</b></span>`
          : `<span class="fb-quick" data-testid="quick-fb"><span class="fb-ask">这顿推得准吗？</span><button class="link-btn" data-quick-fb="准" data-meal-id="${esc(meal.id)}">准</button><button class="link-btn" data-quick-fb="不准" data-meal-id="${esc(meal.id)}">不准</button></span>`)
      : '';
    return `
      <div class="recorded-banner" data-testid="recorded-banner">
        <span>今天${esc(meal.slot)}已记：<b>${esc(names)}</b></span>
        <button class="link-btn" data-ms-open="${esc(meal.id)}">改一下</button>
        <button class="link-btn" data-act="reopen-rec">换一道</button>
        ${fbRow}
      </div>`;
  }
  function mealCardHTML(meal) {
    const names = (meal.items || []).map((it) => it.name).join(' + ');
    const total = meal.items.reduce((a, it) => a + (Number(it.price) || 0), 0);
    return `
      <li>
        <button class="row meal-row" data-ms-open="${esc(meal.id)}">
          <span class="row-main">
            <span class="title">${esc(names || '未命名这一餐')}${(meal.items || []).some(isCustom) ? ' <span class="pill-custom">待收录</span>' : ''}</span>
            <span class="sub">${esc(meal.slot)} · ${dateText(meal.at)}${total ? ` · ¥${+total.toFixed(1)}` : ''}${meal.note ? ' · ' + esc(meal.note.slice(0, 12)) : ''}</span>
          </span>
          ${(meal.items || []).some(isCustom) ? '<span class="right"><span class="pill-muted pill-score">待收录</span></span>' : ''}
          <svg class="chevron" viewBox="0 0 7 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1 1l5 5-5 5"/></svg>
        </button>
      </li>`;
  }
  function lastMealLine() {
    const lm = lastMeal();
    if (!lm) return '<span class="last-meal" data-testid="last-meal">第一次来，先选三样你大概怎么吃 · <button class="link-btn" data-go="#/profile">去填口味</button></span>';
    const main = lm.items && lm.items[0] ? lm.items[0] : null;
    const stallName = main ? (main.stallName || '') : '';
    const short = stallName ? stallShortByName(stallName) : '';
    const showStall = short && main && short !== main.name;
    return `<span class="last-meal" data-testid="last-meal">上一餐：${dateText(lm.at)}${showStall ? ' · ' + esc(short) : ''}${main ? ' · ' + esc(main.name) : ''}</span>`;
  }
  function stallShortByName(name) {
    const s = allStalls().find((x) => x.name === name);
    return s ? s.short : name;
  }
  function modeChipHTML() {
    const p = profile() || DEFAULT_PROFILE;
    const mode = p.mode || '正常';
    return `
      <button class="mode-chip ${mode !== '正常' ? 'on' : ''}" data-act="open-mode" data-testid="mode-chip" aria-haspopup="dialog">${esc(mode)} ▾</button>`;
  }
  function headTopHTML() {
    const d = nowDate();
    const slot = (previewMode && previewSlot) || (mealWindow(d)?.slot || mealSlot(d));
    return `
      <header class="nav-large v3-head">
        <div class="nav-large-row">
          <div>
            <h1>吃什么</h1>
            <p class="sub"><button class="area-link" data-act="open-area" data-testid="area-btn" aria-haspopup="dialog">${esc(curArea().short)} ▾</button> · ${esc(slot)} · ${areaStalls().filter((s) => isOpen(s, d)).length} 家营业中</p>
          </div>
          <div class="head-right">
            ${modeChipHTML()}
            <button class="avatar" data-go="#/profile" aria-label="匿名">匿名</button>
          </div>
        </div>
        <div class="last-line">${lastMealLine()}</div>
      </header>`;
  }
  function contextBarHTML(want) {
    return `
      <section class="ctx-section">
        <p class="ctx-title">这顿想怎么吃？（可选）</p>
        <div class="chips ctx-chips" role="group" aria-label="这顿想怎么吃">
          ${WANTS.map((w) => `<button class="chip ${want === w ? 'on' : ''}" data-want="${esc(w)}" aria-pressed="${want === w}">${esc(w)}</button>`).join('')}
        </div>
      </section>`;
  }
  function recCardHTML(x, r, ctx, selKey) {
    const { c, f } = x;
    const stall = stallsById.get(c.s);
    const s = scoreOf(c.key);
    const why = whyFor(x, ctx, 'main');
    const selected = selKey === c.key;
    return `
      <article class="rec-card v3-rec ${selected ? 'selected' : ''}" data-select="${esc(c.key)}" tabindex="0" aria-label="主推 ${esc(c.n)}">
        <div class="rec-media">${mediaHTML(stall)}<span class="rec-badge">今日推荐</span><span class="pill-open ${isOpen(stall) ? '' : 'closed'}" style="left:auto;right:10px;top:10px"><i></i>${isOpen(stall) ? '营业中' : '已打烊'}</span></div>
        <div class="rec-body">
          <h3 data-testid="rec-name">${esc(c.n)}</h3>
          <p class="rec-sub">${esc(stallLabel(stall, c.name))} · 窗口 ${esc(stall.no)}</p>
          <div class="meta"><span class="score-part"><b class="big2">${one(s.bayes)}</b> <span class="of">/ 4</span> <span class="pill-score t${s.tier || 2}">${s.tier ? TIER[s.tier] : '新'}</span></span><span class="meta-right">${s.n} 人评过 · ¥${esc(c.price)}${c.price != null ? '' : ''}</span></div>
          <p class="why two-line">${esc(why)}</p>
          <div class="rec-actions">
            <button class="btn primary" data-act="eat-it" data-testid="btn-eat">就吃它</button>
            <button class="btn tinted" data-act="shuffle" data-testid="btn-shuffle">换一批</button>
          </div>
        </div>
      </article>`;
  }
  function optionCardHTML(x, r, ctx, selKey) {
    const { c } = x;
    const s = scoreOf(c.key);
    const selected = selKey === c.key;
    const why = whyFor(x, ctx, x.role || '');
    return `
      <div class="opt-card ${selected ? 'selected' : ''}" data-select="${esc(c.key)}" role="button" tabindex="0" aria-label="${esc(x.role)} ${esc(c.n)}">
        <div class="opt-head"><span class="opt-role">${esc(x.role)}</span><button class="opt-detail" data-go="#/dish/${encodeURIComponent(c.key)}" aria-label="看菜品详情">›</button></div>
        <b class="opt-name">${esc(c.n)}</b>
        <span class="opt-stall">${esc(stallLabel(stallsById.get(c.s), c.name))}</span>
        <span class="opt-meta">${one(s.bayes)} / 4 · ¥${esc(c.price)}</span>
        <span class="opt-why">${esc(why)}</span>
      </div>`;
  }
  function nonMealHTML(ctx) {
    const nx = nextWindow(ctx.d);
    const h = Math.max(0.5, nx.mins / 60);
    const hrs = h >= 1 ? `${Math.round(h * 10) / 10} 小时` : `${Math.round(nx.mins)} 分钟`;
    return `
      <main class="v3-main">
        <section class="card-block nonmeal">
          <p class="nm-line">现在 ${clockText(ctx.d)} · 离${nx.slot}还有 ${hrs}</p>
          <p class="nm-sub">不是饭点，先歇会儿。到点再帮你猜，也可以提前看看。</p>
          <div class="rec-actions" style="margin-top:12px">
            <button class="btn primary" data-go="#/record" data-testid="btn-record-nonmeal">记一餐</button>
            <button class="btn tinted" data-act="preview-next" data-testid="btn-preview-next">提前看看下一餐</button>
          </div>
        </section>
        ${weeklyCardHTML()}
      </main>`;
  }
  function weeklyCardHTML() {
    const ms = meals();
    if (!ms.length) return '';
    const now = nowDate();
    const weekStart = new Date(now); weekStart.setDate(now.getDate() - ((now.getDay() + 6) % 7)); weekStart.setHours(0, 0, 0, 0);
    const wk = ms.filter((m) => new Date(m.at) >= weekStart);
    const total = wk.reduce((a, m) => a + (m.items || []).reduce((b, it) => b + (Number(it.price) || 0), 0), 0);
    return `<p class="week-mini">本周记了 ${wk.length} 顿${total ? ` · 花了 ¥${+total.toFixed(1)}` : ''}</p>`;
  }
  function homeHTML() {
    const ctx = recContext();
    const d = ctx.d;
    const win = mealWindow(d);
    const lm = lastMeal();
    const today = dateKey(d);
    const todayMeal = meals().filter((m) => dateKey(new Date(m.at)) === today && m.slot !== '加餐').sort((a, b) => String(b.at).localeCompare(String(a.at)))[0] || null;
    const sameSlotMeal = todayMeal && todayMeal.slot === ctx.slot ? todayMeal : null;
    const head = headTopHTML();
    if (!win && !previewMode) {
      return `${head}${nonMealHTML(ctx)}${tabbarHTML('home')}`;
    }
    const { r } = ensureRec();
    if (!r) {
      return `${head}${contextBarHTML(ctx.want)}<main class="v3-main"><div class="empty">${esc(curArea().short)}这会儿没有可推荐的菜（这个区域的菜品还没打标，推荐只覆盖东区一楼）。去「地图」看看全部档口吧。</div></main>${tabbarHTML('home')}`;
    }
    if (!selectedKey) selectedKey = r.main;
    const cMain = candByKey.get(r.main);
    const featMain = featsOf(cMain, ctx.p, d, ctx.want, ctx.slot, ctx);
    const mainX = { c: cMain, f: featMain };
    const optX = r.options.map((o) => {
      const c = candByKey.get(o.key);
      return { role: o.role, c, f: featsOf(c, ctx.p, d, ctx.want, ctx.slot, ctx) };
    });
    const selName = candByKey.get(selectedKey)?.n || '';
    const collapsed = sameSlotMeal && !homeExpanded;
    let recArea;
    if (collapsed) {
      recArea = `${recordBannerHTML(sameSlotMeal)}<p class="v3-note">这顿记下了，去吃饭吧。想换成别的就点「换一道」。</p>`;
    } else {
      recArea = `
        ${sameSlotMeal ? recordBannerHTML(sameSlotMeal) : ''}
        ${previewMode ? `<div class="preview-banner"><b>提前猜的${esc(ctx.slot)}</b> · 到点可能还会变 <button class="link-btn" data-act="exit-preview">退出预览</button></div>` : ''}
        ${sameSlotMeal ? '' : contextBarHTML(ctx.want)}
        <section class="home-recs" data-testid="rec-options">
          <p class="group-label" style="margin-top:12px">今天的推荐${r.fallbackNote ? `<span class="count">${esc(r.fallbackNote)}</span>` : ''}</p>
          ${recCardHTML(mainX, r, ctx, selectedKey)}
          <p class="v3-or">或者，从这 3 个里挑一个</p>
          <div class="opt-row">
            ${optX.map((x) => optionCardHTML(x, r, ctx, selectedKey)).join('')}
          </div>
          <p class="v3-note">点卡片先选中，再点 [就吃它] 记下 · 当前选中：<b>${esc(selName)}</b></p>
          ${(r.shuffles || 0) >= 3 ? '<p class="v3-note">要不直接帮你定一个？</p>' : ''}
          ${!previewMode ? '<p class="v3-more"><button class="link-btn" data-go="#/record">都不想吃，直接记一餐 ›</button></p>' : ''}
        </section>
        ${weeklyCardHTML()}`;
    }
    return `${head}<main class="v3-main">${recArea}</main>${tabbarHTML('home')}`;
  }

  /* ---------- 就吃它 / 记录 ---------- */
  function makeMealFromItems(items, opts = {}) {
    const d = nowDate();
    const p = profile() || DEFAULT_PROFILE;
    const slot = opts.slot || (mealWindow(d)?.slot || mealSlot(d));
    const total = items.reduce((a, it) => a + (Number(it.price) || 0), 0);
    return {
      id: `meal-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}-${Math.floor(Math.random() * 900 + 100)}`,
      at: localISO(d),
      slot,
      place: opts.place || curArea().name,
      with: opts.with || '',
      items,
      context: { want: opts.want || '' },
      rec: opts.rec || { recId: '', role: '', accepted: false, shuffles: 0 },
      mode: p.mode || '正常',
      total,
      note: opts.note || '',
      imageUrl: opts.imageUrl || '',
      imageNote: '',
      customItems: items.filter(isCustom).map((it) => it.dishKey),
      source: opts.source || 'eat-it',
      edited: !!opts.edited,
      createdAt: new Date().toISOString(),
    };
  }
  function saveMealReplace(meal) {
    let ms = meals().filter((m) => m.id !== meal.id);
    const day = dateKey(new Date(meal.at));
    if (meal.slot !== '加餐') {
      const dupIdx = ms.findIndex((m) => dateKey(new Date(m.at)) === day && m.slot === meal.slot);
      if (dupIdx >= 0) {
        const old = ms[dupIdx];
        if (old.imageUrl && !meal.imageUrl) meal.imageUrl = old.imageUrl;
        logEvent('meal_replaced', { oldId: old.id, newId: meal.id, slot: meal.slot });
        ms = ms.filter((m, i) => i !== dupIdx);
      }
    }
    ms.push(meal);
    saveMeals(ms);
    return meal;
  }
  function updateMeal(id, patch) {
    const ms = meals();
    const i = ms.findIndex((m) => m.id === id);
    if (i < 0) return null;
    ms[i] = { ...ms[i], ...patch, edited: true };
    const ok = saveMeals(ms);
    if (!ok && patch.imageUrl) {
      ms[i] = { ...ms[i], imageUrl: '' };
      saveMeals(ms);
      toast('照片太大没存下，其他记下了');
    }
    return ms[i];
  }
  function currentSlot() {
    const d = nowDate();
    return mealWindow(d)?.slot || mealSlot(d);
  }
  function eatIt(key) {
    const r = recState();
    const k = key || selectedKey || (r && r.main);
    const c = candByKey.get(k);
    if (!c) return;
    const ctx = recContext();
    if (!mealWindow(ctx.d) && !previewMode) { toast('不是饭点，先「看看下一餐」或「记一餐」'); return; }
    if (previewMode) return;
    const role = r ? (k === r.main ? '主推' : (r.options.find((o) => o.key === k)?.role || '自己选')) : '自己选';
    const meal = makeMealFromItems([itemOf(c)], {
      want: ctx.want,
      source: 'eat-it',
      rec: { recId: r ? r.id : '', role, accepted: true, shuffles: r ? r.shuffles || 0 : 0 },
    });
    saveMealReplace(meal);
    logEvent('meal_recorded', { id: meal.id, slot: meal.slot, main: c.key, role, mode: meal.mode, want: ctx.want });
    homeExpanded = false;
    selectedKey = null;
    showPhotoPrompt = meal.id;
    toast(`记上了：${meal.slot}吃 ${c.n}`, [
      { act: 'toast-photo', label: '拍一张？' },
      { act: 'toast-edit', label: '改一下', arg: meal.id },
    ], 4200);
    render();
  }
  function recordDishFromPage(key) {
    const c = candByKey.get(key);
    const dish = dishByKey.get(key);
    if (!c && !dish) return;
    const ctx = recContext();
    const stall = dish ? stallsById.get(dish.stallId) : null;
    const item = c ? itemOf(c) : {
      dishKey: key, name: dish.name, stallId: dish.stallId,
      stallName: stall ? stall.name : '', price: dish.price, cat: '', sd: '', mv: '', sp: '',
    };
    const meal = makeMealFromItems([item], { source: 'eat-it', want: ctx.want || '', rec: { recId: '', role: '自己选的', accepted: false, shuffles: 0 } });
    saveMealReplace(meal);
    logEvent('meal_recorded', { id: meal.id, slot: meal.slot, main: key, role: 'dish-page', mode: meal.mode });
    toast(`记上了：${meal.slot}吃 ${item.name}`, [
      { act: 'toast-photo', label: '拍一张？' },
      { act: 'toast-edit', label: '改一下', arg: meal.id },
    ], 4200);
    render();
  }
  let showPhotoPrompt = null;
  let pendingPhotoMealId = null;

  /* ---------- 照片压缩（沿用 v2） ---------- */
  async function compressImage(file) {
    const url = URL.createObjectURL(file);
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    URL.revokeObjectURL(url);
    const maxEdge = 1280;
    const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    let q = 0.72;
    let data = canvas.toDataURL('image/jpeg', q);
    while (data.length > 200 * 1024 && q > 0.4) {
      q -= 0.06;
      data = canvas.toDataURL('image/jpeg', q);
    }
    if (data.length > 200 * 1024) {
      const small = document.createElement('canvas');
      small.width = Math.round(canvas.width * 0.75);
      small.height = Math.round(canvas.height * 0.75);
      small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
      data = small.toDataURL('image/jpeg', 0.6);
    }
    if (data.length > 200 * 1024) throw new Error('too-large');
    return data;
  }

  /* ================= 页面：我的 ================= */
  function eatenDishes() {
    const map = new Map();
    const ratings = userRatings();
    meals().forEach((m) => (m.items || []).forEach((it) => {
      if (isCustom(it)) return;
      if (!map.has(it.dishKey)) map.set(it.dishKey, { key: it.dishKey, at: m.at, r: ratings[it.dishKey]?.r || null, meal: m });
      else if (String(m.at) > String(map.get(it.dishKey).at)) map.set(it.dishKey, { ...map.get(it.dishKey), at: m.at, meal: m });
    }));
    Object.keys(ratings).forEach((k) => {
      if (!map.has(k)) map.set(k, { key: k, at: ratings[k].at, r: ratings[k].r, meal: null });
    });
    return [...map.values()].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }
  function mineRowHTML(x) {
    const dish = dishByKey.get(x.key);
    if (!dish) return '';
    const stall = stallsById.get(dish.stallId);
    const pill = x.r ? `<span class="pill-score t${x.r}">${TIER[x.r]}</span>` : '<span class="pill-score pill-muted">吃过</span>';
    return `
      <li><button class="row has-thumb" data-go="#/dish/${encodeURIComponent(x.key)}">
        ${mediaHTML(stall, 'thumb')}
        <span class="row-main"><span class="title">${esc(dish.name)}</span><span class="sub">${esc(stall.short)} · ${dateText(x.at)}</span></span>
        <span class="right">${pill}</span>
        <svg class="chevron" viewBox="0 0 7 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1 1l5 5-5 5"/></svg>
      </button></li>`;
  }
  function mineMapHTML(list) {
    if (!curArea().plan) return `<p class="page-sub">这个区域还没有平面图，先按列表看。</p><ul class="list">${list.map(mineRowHTML).join('')}</ul>`;
    const only = new Set(list.map((x) => x.key.split('|')[0]));
    const mine = {};
    list.forEach((x) => { mine[x.key] = { r: x.r || 3, at: x.at }; });
    const sel = mineSel && only.has(mineSel) ? mineSel : null;
    const selStall = sel ? stallsById.get(sel) : null;
    const rows = list.filter((x) => !sel || x.key.split('|')[0] === sel);
    return `
      <div class="mine-map">
        <svg viewBox="0 0 1000 680" preserveAspectRatio="xMidYMid meet" role="img" aria-label="我的地图标注">
          ${floorplanSVG({ only, mine, sel })}
        </svg>
      </div>
      <p class="page-sub">点亮的是你吃过的档口 · 点档口看对应菜品</p>
      ${selStall ? `<h2 class="group-label">${esc(selStall.short)}<span class="count">${rows.length} 道</span></h2>` : ''}
      <ul class="list">${rows.map(mineRowHTML).join('')}</ul>`;
  }
  function mineHTML() {
    const ms = meals().slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const eaten = eatenDishes();
    const d = nowDate();
    const weekStart = new Date(d); weekStart.setDate(d.getDate() - ((d.getDay() + 6) % 7)); weekStart.setHours(0, 0, 0, 0);
    const wk = ms.filter((m) => new Date(m.at) >= weekStart);
    const wkTotal = wk.reduce((a, m) => a + (m.items || []).reduce((b, it) => b + (Number(it.price) || 0), 0), 0);
    const yest = new Date(d); yest.setDate(d.getDate() - 1);
    const groups = [['今天', dateKey(d)], ['昨天', dateKey(yest)], ['更早', null]];
    const top = topFoods(ms);
    const seg = (act, value, options) => `
      <div class="segmented" role="tablist">
        ${options.map(([v, label]) => `<button class="seg-btn" data-act="${act}" data-${act === 'mine-sort' ? 'sort' : 'view'}="${v}" aria-pressed="${value === v}">${label}</button>`).join('')}
      </div>`;
    let timeline = '';
    const todayList = ms.filter((m) => dateKey(new Date(m.at)) === dateKey(d));
    const yList = ms.filter((m) => dateKey(new Date(m.at)) === dateKey(yest));
    const oldList = ms.filter((m) => dateKey(new Date(m.at)) !== dateKey(d) && dateKey(new Date(m.at)) !== dateKey(yest));
    const group = (label, arr) => arr.length ? `<h2 class="group-label">${label}<span class="count">${arr.length} 餐</span></h2>
      <div class="meal-timeline">${arr.map((m) => mealCardHTML(m)).join('')}</div>` : '';
    timeline = group('今天', todayList) + group('昨天', yList) + group('更早', oldList);
    return `
      <header class="nav-large">
        <div class="nav-large-row">
          <div>
            <h1>我的地图</h1>
            <p class="sub" data-testid="mine-count">记了 ${ms.length} 餐 · 吃过 ${eaten.length} 道 · 覆盖 ${new Set(eaten.map((x) => x.key.split('|')[0])).size} 个档口</p>
          </div>
          ${seg('mine-view', mineView, [['list', '列表'], ['map', '地图']])}
        </div>
      </header>
      <main>
        <section class="card-block week-card">
          <p class="wk-title">本周小结</p>
          <p class="wk-line">记了 ${wk.length} 顿${wkTotal ? ` · 花了 ¥${+wkTotal.toFixed(1)}` : ''}</p>
          ${top.length ? `<p class="wk-line">常吃：${top.map((t) => `${esc(t.name)} ×${t.n}`).join('、')}</p>` : ''}
        </section>
        ${!ms.length ? `<div class="empty">还没有餐记录。点首页的「就吃它」，这顿就记下了。</div>` : timeline}
        <h2 class="group-label">常吃 Top3</h2>
        ${top.length ? `<div class="top-foods">${top.map((t, i) => `<div class="top-food"><span class="tf-rank">${i + 1}</span><b>${esc(t.name)}</b><span class="tf-n">×${t.n}</span></div>`).join('')}</div>` : '<p class="page-sub">还没有，记几顿就出来了。</p>'}
        <h2 class="group-label">我的地图</h2>
        ${eaten.length ? (mineView === 'map' ? mineMapHTML(eaten) : `<div class="mine-toolbar">${seg('mine-sort', mineSort, [['time', '按时间'], ['region', '按地区']])}</div>${mineListGrouped(eaten)}`) : `<div class="empty">吃过的菜会自动进这里（评价即收藏也照旧）。</div>`}
        <h2 class="group-label">设置</h2>
        <ul class="list">
          <li><button class="row" data-go="#/feedback" data-testid="feedback-entry"><span class="row-main"><span class="title">试用反馈与导出</span><span class="sub">已评 ${meals().filter((m) => m.feedback).length} 条 · 复制 / 下载试用数据</span></span>
            <svg class="chevron" viewBox="0 0 7 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1 1l5 5-5 5"/></svg></button></li>
          <li><button class="row" data-go="#/profile"><span class="row-main"><span class="title">口味设置</span><span class="sub">${esc(profileSummary())}</span></span>
            <svg class="chevron" viewBox="0 0 7 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1 1l5 5-5 5"/></svg></button></li>
        </ul>
        <div class="mode-row"><span>当前模式</span><div class="chips">${MODES.map((m) => `<button class="chip ${(profile()?.mode || '正常') === m ? 'on' : ''}" data-mode="${esc(m)}" aria-pressed="${(profile()?.mode || '正常') === m}">${esc(m)}</button>`).join('')}</div></div>
        <p class="v3-note" style="padding:0 16px">模式只做口味偏向，不算热量、不做医疗/营养建议；只存本机。</p>
        ${showDevClock() ? `<h2 class="group-label">演示时段（开发项）</h2>
        <div class="chips" style="padding:0 16px">
          ${[['跟随系统', ''], ['早餐 07:30', '07:30'], ['午餐 12:10', '12:10'], ['晚餐 18:00', '18:00'], ['夜宵 22:40', '22:40'], ['非饭点 15:00', '15:00']]
            .map(([label, v]) => `<button class="chip" data-clock="${v}" aria-pressed="${(prefs().clock || '') === v}">${label}</button>`).join('')}
        </div>
        <p class="v3-note" style="padding:0 16px">只影响「营业中」与推荐时段，方便非饭点试用；正式版跟随系统时间。</p>` : ''}
        <ul class="list" style="margin-top:12px"><li><div class="row" style="cursor:default"><span class="row-main"><span class="title">回忆册</span><span class="sub">下个版本（M2）：把每天多餐 + 照片 + 备注按周/月排成一页</span></span></div></li></ul>
      </main>
      ${tabbarHTML('mine')}`;
  }
  function topFoods(ms) {
    const count = new Map();
    ms.forEach((m) => (m.items || []).forEach((it) => { if (it.name) count.set(it.name, (count.get(it.name) || 0) + 1); }));
    return [...count.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n).slice(0, 3);
  }
  function mineListGrouped(list) {
    if (mineSort === 'region') {
      const groups = REGIONS.map((r) => ({ ...r, rows: list.filter((x) => r.ids.includes(x.key.split('|')[0])) })).filter((g) => g.rows.length);
      const known = new Set(REGIONS.flatMap((r) => r.ids));
      const rest = list.filter((x) => !known.has(x.key.split('|')[0]));
      if (rest.length) groups.push({ id: 'other', name: '其他', rows: rest });
      return groups.map((g) => `<h2 class="group-label">${esc(g.name)}<span class="count">${g.rows.length} 道</span></h2><ul class="list">${g.rows.map(mineRowHTML).join('')}</ul>`).join('');
    }
    return `<ul class="list">${list.map(mineRowHTML).join('')}</ul>`;
  }
  function profileSummary() {
    const p = profile() || DEFAULT_PROFILE;
    const parts = [p.spicy, p.staple === '不限' ? '' : p.staple, p.budget === '不限' ? '' : `预算 ${p.budget}`].filter(Boolean);
    return parts.join(' · ');
  }

  /* ================= 页面：菜品 / 档口 / 榜单 / 地图 ================= */
  function navDetailHTML(title, back = '#/home') {
    return `
      <header class="nav-detail">
        <button class="nav-btn" data-go="${back}" aria-label="返回">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <h1>${esc(title)}</h1>
        <span></span>
      </header>`;
  }
  function tabbarHTML(active) {
    const item = (id, href, label, icon) => `
      <button class="tab" data-go="${href}" ${active === id ? 'aria-current="page"' : ''}>${icon}<span>${label}</span></button>`;
    return `
      <nav class="tabbar" aria-label="主导航">
        ${item('home', '#/home', '吃什么', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 12h16M6 12v7m12-7v7"/><path d="M7 12c0-2.2 1.5-3.4 3-2.5l2 1.2 2-1.2c1.5-.9 3 .3 3 2.5"/></svg>')}
        ${item('map', '#/map', '地图', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 21s-7-5.4-7-11a7 7 0 1 1 14 0c0 5.6-7 11-7 11z"/><circle cx="12" cy="10" r="2.4"/></svg>')}
        ${item('mine', '#/mine', '我的', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="8" r="3.4"/><path d="M5 20c1.4-3.4 4-5 7-5s5.6 1.6 7 5"/></svg>')}
      </nav>`;
  }
  function emptyPage(msg) { return `${navDetailHTML('')}<div class="empty">${esc(msg)}</div>`; }

  function stallHTML(stall) {
    const open = isOpen(stall);
    const rows = stall.dishes.map((d) => {
      const key = `${stall.id}|${d.name}`;
      const s = scoreOf(key);
      const isCand = candByKey.has(key);
      const sub = `${esc(d.price)} · ${isCand ? '可推荐' : '仅浏览'}`;
      return `
        <li><button class="row" data-go="#/dish/${encodeURIComponent(key)}">
          <span class="row-main"><span class="title">${esc(d.name)}</span><span class="sub">${sub}</span></span>
          <span class="right">${s.n ? scorePill(s) : '<span class="pill-score pill-muted">评价不足</span>'}</span>
          <svg class="chevron" viewBox="0 0 7 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1 1l5 5-5 5"/></svg>
        </button></li>`;
    }).join('');
    return `
      ${navDetailHTML(stall.name)}
      <main>
        <div class="stall-hero">${mediaHTML(stall)}<span class="pill-open ${open ? '' : 'closed'}" style="left:10px;top:10px"><i></i>${open ? '营业中' : '已打烊'}</span></div>
        <div class="page-head"><h1 data-testid="stall-name">${esc(stall.name)}</h1><p class="sub">${esc(stall.tag)} · ${stall.hours ? esc(stall.hours) : '营业时间待确认'}</p></div>
        <ul class="list" style="margin-top:14px">
          <li><div class="row" style="cursor:default"><span class="row-main"><span class="title">位置</span><span class="sub">${esc(areaOfStall(stall.id).name)} · ${esc(stall.no)} 号${esc(stall.unitLabel || '窗口')}</span></span></div></li>
        </ul>
        <h2 class="group-label">菜单（${stall.dishes.length}）</h2>
        <ul class="list">${rows || '<li class="empty">这家还没人录菜单。</li>'}</ul>
      </main>`;
  }
  function lastAteText(key) {
    const ms = meals().filter((m) => (m.items || []).some((it) => it.dishKey === key)).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    if (!ms.length) return '';
    const m = ms[0];
    return `你上次吃它：${dateText(m.at)} · ${m.slot}${m.edited ? '（改过）' : ''}`;
  }
  function dishHTML(key) {
    const dish = dishByKey.get(key);
    if (!dish) return emptyPage('找不到这道菜');
    const stall = stallsById.get(dish.stallId);
    const s = scoreOf(key);
    const isCand = candByKey.has(key);
    const mine = userRatings()[key];
    const reviews = ratingsOf(key);
    const last = lastAteText(key);
    const counts = [1, 2, 3, 4].map((r) => reviews.filter((x) => x.r === r).length);
    const dist = reviews.length
      ? `<div class="dist" aria-label="四档占比">${counts.map((n, i) => `<span class="t${i + 1}" style="width:${(n / reviews.length) * 100}%"></span>`).join('')}</div>`
      : `<p class="dist-empty">还没有评分。第一条评价直接影响推荐。</p>`;
    const myBanner = mine ? `
      <ul class="list" style="margin-top:14px"><li><button class="row" data-act="rate">
        <span class="row-main"><span class="title">你打了：${TIER[mine.r]}</span><span class="sub">${dateText(mine.at)} · 点这里改</span></span>
        <span class="right"><span class="pill-score t${mine.r}">${TIER[mine.r]}</span></span>
        <svg class="chevron" viewBox="0 0 7 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1 1l5 5-5 5"/></svg>
      </button></li></ul>` : '';
    const reviewHTML = reviews.length
      ? reviews.map((r) => `<div class="review"><div class="review-head"><b>${r.mine ? '我' : '匿名'}</b><span class="pill-score t${r.r}">${TIER[r.r]}</span><time>${dateText(r.at)}</time></div>${r.t ? `<p>${esc(r.t)}</p>` : ''}${r.img ? `<img src="${r.img}" alt="评价配图">` : ''}</div>`).join('')
      : '<div class="empty" style="padding:20px 0">还没有人评价，来当第一个。</div>';
    return `
      ${navDetailHTML(stall.short)}
      <div class="dish-hero">${mediaHTML(stall)}</div>
      <main style="padding-bottom:140px">
        <div class="page-head">
          <h1 data-testid="dish-name">${esc(dish.name)}</h1>
          <p class="sub">${esc(stall.name)} · 窗口 ${esc(stall.no)} · ${esc(priceText(dish.rawPrice))}</p>
          <div class="score-line">
            ${s.n >= 2 ? `<span class="big">${one(s.bayes)}</span><span class="of">/ 4</span><span class="pill-score t${s.tier} tier">${TIER[s.tier]}</span>` : `<span class="big" style="color:var(--label-3)">—</span><span class="of">评价不足，快来打分</span>`}
            <span class="n">${s.n} 人评过</span>
          </div>
          ${dist}
          ${last ? `<p class="last-ate">${esc(last)}</p>` : ''}
          ${!isCand ? '<p class="dist-empty" style="font-size:12px">未打标，暂不进推荐池，但可以记录/评价。</p>' : ''}
        </div>
        ${myBanner}
        <h2 class="group-label">评价（${reviews.length}）</h2>
        <div class="list review-list" style="padding:0 16px">${reviewHTML}</div>
      </main>
      <div class="sticky-cta dual">
        <button class="btn tinted" data-act="rate" data-testid="btn-rate">${mine ? '更新评价' : '打分'}</button>
        <button class="btn primary" data-act="eat-dish" data-key="${esc(key)}" data-testid="dish-eat">就吃它</button>
      </div>`;
  }
  function rankHTML() {
    const all = candidateList().map((c) => ({ c, s: scoreOf(c.key) }));
    if (!all.length) return `${navDetailHTML('菜品榜')}<div class="empty">${esc(curArea().short)}的菜品还没打标，排行榜目前只覆盖东区一楼。</div>`;
    const shown = all.filter((x) => x.s.n >= 2).sort((a, b) => b.s.bayes - a.s.bayes);
    const low = all.filter((x) => x.s.n < 2).sort((a, b) => b.s.n - a.s.n).slice(0, 6);
    const d = nowDate();
    const rows = shown.map((x, i) => `
      <li><button class="row rank-row" data-go="#/dish/${encodeURIComponent(x.c.key)}">
        <span class="rank-num">${i + 1}</span>
        <span class="row-main"><span class="title">${esc(x.c.n)}</span>
          <span class="sub">${esc(stallLabel(stallsById.get(x.c.s), x.c.n))} · ${x.s.n} 人评过 · ¥${esc(dishByKey.get(x.c.key)?.rawPrice ?? '')}</span>
          ${rankBarHTML(x.c.key, x.s.n)}</span>
        <span class="right">${scorePill(x.s)}</span>
        <svg class="chevron" viewBox="0 0 7 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1 1l5 5-5 5"/></svg>
      </button></li>`).join('');
    const lowRows = low.map((x) => `
      <li><button class="row muted-row" data-go="#/dish/${encodeURIComponent(x.c.key)}">
        <span class="rank-num">—</span>
        <span class="row-main"><span class="title">${esc(x.c.n)}</span><span class="sub">${esc(stallLabel(stallsById.get(x.c.s), x.c.n))} · ${x.s.n} 人评过</span></span>
        <span class="right"><span class="pill-score pill-muted">评价不足</span></span>
      </button></li>`).join('');
    return `${navDetailHTML('菜品榜')}<p class="page-sub">按菜品排 · ${mealSlot(d)} · 只有 ≥2 条评价才上榜</p>
      <h2 class="group-label">上榜 ${shown.length} 道</h2><ul class="list">${rows || '<li class="empty">还没有够 2 条评价的菜，先去打几个分。</li>'}</ul>
      ${low.length ? `<h2 class="group-label">评价不足，快来打分</h2><ul class="list">${lowRows}</ul>` : ''}`;
  }
  function rankBarHTML(key, n) {
    const arr = ratingsOf(key);
    const counts = [1, 2, 3, 4].map((r) => arr.filter((x) => x.r === r).length);
    return `<span class="rank-bar" aria-hidden="true">${counts.map((c, i) => `<span class="t${i + 1}" style="width:${(c / Math.max(1, n)) * 100}%"></span>`).join('')}</span>`;
  }
  function mapHTML() {
    const d = nowDate();
    const area = curArea();
    const openCount = areaStalls().filter((s) => isOpen(s, d)).length;
    const areaBtn = `<button class="area-link" data-act="open-area" data-testid="area-btn" aria-haspopup="dialog">${esc(area.short)} ▾</button>`;
    if (!area.plan) {
      return `
        <header class="nav-large map-head"><div class="nav-large-row"><div><h1>地图</h1><p class="sub">${areaBtn} · ${openCount} 家营业中</p></div></div></header>
        <div class="map-page">
          <div class="map-stage no-plan"><p>这个区域还没有平面图<br><span>先看下面的档口列表，点进去看菜单和打分</span></p></div>
          <section class="map-sheet" id="mapSheet"><div class="map-list">${mapListHTML()}</div></section>
        </div>${tabbarHTML('map')}`;
    }
    return `
      <header class="nav-large map-head"><div class="nav-large-row"><div><h1>地图</h1><p class="sub">${areaBtn} · ${openCount} 家营业中</p></div></div></header>
      <div class="map-page">
        <div class="map-stage">
          <svg viewBox="0 0 1000 680" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(area.name)}平面图"><g id="zoomG">${floorplanSVG()}</g></svg>
          <div class="map-status"><span class="pill-open glass"><i></i>${openCount} 家营业中</span><span class="map-hint glass">点位颜色 = 加权分</span></div>
          <div class="map-controls"><button data-act="zoom" data-dir="1" aria-label="放大">+</button><button data-act="zoom" data-dir="-1" aria-label="缩小">−</button></div>
          <div class="map-tip" id="mapTip" hidden></div>
        </div>
        <section class="map-sheet" id="mapSheet">
          <div class="map-legend"><span>评分色阶</span><i style="background:#c9d4dd"></i><i style="background:#9db0c0"></i><i style="background:#3f7fae"></i><i style="background:#025394"></i><span>由低到高 · 点卡片高亮</span></div>
          <div class="map-cards">${mapCardsHTML()}</div>
          <div class="map-list">${mapListHTML()}</div>
        </section>
      </div>${tabbarHTML('map')}`;
  }
  function mapListHTML() {
    const d = nowDate();
    const rows = areaStalls().map((s) => {
      const best = bestScoreOfStall(s.id);
      const open = isOpen(s, d);
      return `<li><button class="row" data-go="#/stall/${s.id}"><span class="row-main"><span class="title">${esc(s.short)}</span><span class="sub">${s.no} 号${esc(s.unitLabel || '窗口')} · ${esc(s.tag)} · ${open ? '营业中' : '已打烊'}</span></span><span class="right">${best ? scorePill(best) : '<span class="pill-score pill-muted">评价不足</span>'}</span><svg class="chevron" viewBox="0 0 7 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1 1l5 5-5 5"/></svg></button></li>`;
    }).join('');
    return `<h2 class="group-label">全部档口（${areaStalls().length}）</h2><ul class="list">${rows}</ul>`;
  }
  function floorplanSVG(opts = null) {
    const P = curArea().plan || D.plan;
    if (!P) return '';
    const only = opts && opts.only;
    const mine = (opts && opts.mine) || {};
    const sel = opts && opts.sel;
    const topIds = ['s4', 's5', 's6', 's7', 's8', 's9', 's10', 's11', 's12', 's13', 's14', 's15', 's16'];
    const blocks = [['zl', P.blocks.zl], ['wzf', P.blocks.wzf], ['kudi', P.blocks.kudi], ['cake', P.blocks.cake], ['s19', P.blocks.s19], ['s18', P.blocks.s18], ['tea', P.blocks.tea]];
    const dots = [];
    const pushDot = (id, x, y, no) => {
      if (only) {
        if (only.has(id)) {
          const ks = Object.keys(mine).filter((k) => k.split('|')[0] === id);
          const avg = ks.reduce((a, k) => a + mine[k].r, 0) / Math.max(1, ks.length);
          const tier = Math.max(1, Math.min(4, Math.round(avg)));
          const stall = stallsById.get(id);
          dots.push(`<g class="map-dot my-dot${sel === id ? ' active' : ''}" data-mine-dot="${id}"><circle cx="${x}" cy="${y}" r="42" fill="transparent"></circle><circle cx="${x}" cy="${y}" r="24" fill="var(--t${tier}-fg)" stroke="#fff" stroke-width="4"></circle><text x="${x}" y="${y + 9}" text-anchor="middle" font-size="26" font-weight="700" fill="#fff">${ks.length}</text><text x="${x}" y="${y + 54}" text-anchor="middle" font-size="22" fill="var(--map-label)">${esc(stall.short || '')}</text></g>`);
        } else dots.push(`<circle cx="${x}" cy="${y}" r="9" fill="#dfe4df"></circle>`);
        return;
      }
      dots.push(dotSVG(id, x, y, no));
    };
    topIds.forEach((id, i) => {
      const s = stallsById.get(id); if (!s) return;
      pushDot(id, P.top.x + (i + 0.5) * (P.top.w / P.top.slots), P.top.y + P.top.h * 0.62, s.no);
    });
    blocks.forEach(([id, b]) => { const s = stallsById.get(id); if (s && b) pushDot(id, b.x + b.w / 2, b.y + b.h / 2, s.no); });
    const tables = (P.tables || []).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="28" fill="var(--map-table)" stroke="#d5dfd6"/>`).join('');
    return `
      <rect x="${P.hall.x}" y="${P.hall.y}" width="${P.hall.w}" height="${P.hall.h}" rx="14" fill="none" stroke="var(--map-wall)" stroke-width="3"/>
      <rect x="${P.top.x}" y="${P.top.y}" width="${P.top.w}" height="${P.top.h}" rx="6" fill="var(--map-counter)" stroke="var(--map-counter-line)"/>
      <rect x="${P.tlRecycle.x}" y="${P.tlRecycle.y}" width="${P.tlRecycle.w}" height="${P.tlRecycle.h}" rx="6" fill="none" stroke="var(--map-wall)" stroke-dasharray="5 4"/>
      <text x="${P.tlRecycle.x + 8}" y="${P.tlRecycle.y + 20}" font-size="26" fill="var(--map-label)">餐具回收</text>
      <rect x="${P.rRecycle.x}" y="${P.rRecycle.y}" width="${P.rRecycle.w}" height="${P.rRecycle.h}" rx="6" fill="none" stroke="var(--map-wall)" stroke-dasharray="5 4"/>
      <text x="${P.rRecycle.x + 10}" y="${P.rRecycle.y + 16}" font-size="26" fill="var(--map-label)" writing-mode="tb">回收</text>
      ${Object.entries(P.blocks).filter(([id]) => id !== 'staff').map(([, b]) => `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="7" fill="var(--map-counter)" stroke="var(--map-counter-line)"/>`).join('')}
      <rect x="${P.blocks.staff.x}" y="${P.blocks.staff.y}" width="${P.blocks.staff.w}" height="${P.blocks.staff.h}" rx="4" fill="none" stroke="var(--map-wall)" stroke-dasharray="5 4"/>
      <text x="${P.blocks.staff.x + 12}" y="${P.blocks.staff.y + 19}" font-size="24" fill="var(--map-label)">教职工就餐区</text>
      <line x1="18" y1="${P.leftDoor.y1}" x2="18" y2="${P.leftDoor.y2}" stroke="var(--map-door)" stroke-width="6" stroke-linecap="round"/>
      <line x1="982" y1="${P.rightDoor.y1}" x2="982" y2="${P.rightDoor.y2}" stroke="var(--map-door)" stroke-width="6" stroke-linecap="round"/>
      <line x1="${P.mainDoor.x1}" y1="668" x2="${P.mainDoor.x2}" y2="668" stroke="var(--map-door)" stroke-width="8" stroke-linecap="round"/>
      <text x="26" y="${P.leftDoor.y2 + 18}" font-size="26" fill="var(--map-label)">左门</text>
      <text x="952" y="${P.rightDoor.y2 + 18}" font-size="26" fill="var(--map-label)">右门</text>
      <text x="470" y="656" font-size="26" fill="var(--map-label)">大门 · 主入口</text>
      <text x="${P.top.x + 12}" y="${P.top.y - 8}" font-size="26" fill="var(--map-label)">北侧窗口</text>
      ${tables}
      <text x="470" y="300" font-size="28" fill="var(--map-label)">就餐区</text>
      ${dots.join('')}`;
  }
  function dotSVG(id, x, y, no) {
    const s = bestScoreOfStall(id);
    return `<g class="map-dot" data-dot="${id}"><circle cx="${x}" cy="${y}" r="36" fill="transparent"></circle><circle cx="${x}" cy="${y}" r="20" fill="${stallColor(s)}" stroke="#fff" stroke-width="3"></circle><text x="${x}" y="${y - 40}" text-anchor="middle" font-size="${String(no).length > 3 ? 22 : 28}" fill="var(--map-label)">${esc(no)}</text></g>`;
  }
  function bestScoreOfStall(id) {
    let best = null;
    candidateList().filter((c) => c.s === id).forEach((c) => { const s = scoreOf(c.key); if (s.n >= 2 && (!best || s.bayes > best.bayes)) best = s; });
    return best;
  }
  function stallColor(s) {
    if (!s) return '#c9d4dd';
    if (s.bayes >= 3.0) return '#025394';
    if (s.bayes >= 2.7) return '#3f7fae';
    if (s.bayes >= 2.4) return '#9db0c0';
    return '#c9d4dd';
  }
  function mapCardsHTML() {
    return areaStalls().map((s) => {
      const best = bestScoreOfStall(s.id);
      const open = isOpen(s);
      return `<button class="stall-card" data-highlight="${s.id}">${mediaHTML(s, 'thumb')}<span style="min-width:0;flex:1"><b>${esc(s.short)}</b><small>${open ? '营业中' : '已打烊'}${best ? ` · ${one(best.bayes)} / 4` : ' · 评价不足'}</small></span></button>`;
    }).join('');
  }

  /* ================= 页面：引导 / 口味设置 ================= */
  function profileHTML(isOnboard = false) {
    const p = getDraft();
    const group = (label, opts, value, field, required, multi = false) => `
      <h2 class="group-label">${label}${required ? '<span class="req">必填</span>' : ''}</h2>
      <div class="chips" data-field="${field}">
        ${opts.map((o) => { const on = multi ? value.includes(o) : value === o; return `<button class="chip ${on ? 'on' : ''}" data-pick="${field}" data-value="${esc(o)}" aria-pressed="${on}">${o}</button>`; }).join('')}
      </div>`;
    return `
      ${isOnboard ? '' : navDetailHTML('口味设置', '#/mine')}
      <header class="nav-large" style="padding-top:${isOnboard ? 20 : 6}px">
        <h1 style="font-size:${isOnboard ? 30 : 26}px">${isOnboard ? '先认识一下' : '口味设置'}</h1>
        <p class="sub">${isOnboard ? '三个必填项，填完推荐立刻按你的口味来。点「就吃它」就记下这顿，下次更准。' : '改完保存，推荐立刻重算。'}</p>
      </header>
      <div class="${isOnboard ? 'onboard' : ''}">
        <main>
          ${group('辣度承受', SPICIES, p.spicy, 'spicy', true)}
          ${group('主食偏好', STAPLES, p.staple, 'staple', true)}
          ${group('单餐预算', BUDGETS, p.budget, 'budget', true)}
          ${group('忌口（可多选）', AVOIDS, p.avoid, 'avoid', false, true)}
          ${group('汤 / 干', SD, p.sd, 'sd', false)}
          ${group('荤 / 素', MV, p.mv, 'mv', false)}
        </main>
      </div>
      <div class="${isOnboard ? 'cta' : ''}" style="${isOnboard ? '' : 'padding:18px 16px 8px'}">
        <button class="btn primary" data-act="save-profile" data-testid="btn-start">${isOnboard ? '开始' : '保存'}</button>
        ${isOnboard ? '<button class="btn ghost" data-act="default-profile">先用默认设置看看</button>' : ''}
      </div>`;
  }
  let draft = null;
  function getDraft() {
    if (!draft) draft = { ...(profile() || DEFAULT_PROFILE) };
    return draft;
  }

  /* ================= 打分 sheet ================= */
  let sheetState = null;
  function openSheet(key) {
    const dish = dishByKey.get(key);
    if (!dish) return;
    const mine = userRatings()[key];
    const stall = stallsById.get(dish.stallId);
    sheetState = { key, tier: mine ? mine.r : 0, text: mine ? mine.t || '' : '', img: mine ? mine.img || '' : '' };
    SHEET.innerHTML = `
      <div class="mask" data-close></div>
      <section class="sheet" role="dialog" aria-modal="true" aria-label="给这道菜打分">
        <div class="handle"></div>
        <h2>${esc(dish.name)}</h2>
        <p class="sheet-sub">${esc(stall.short)} · 四档单选${mine ? ' · 可改分' : ''}</p>
        <div class="tier-grid">${[1, 2, 3, 4].map((r) => `<button class="tier-opt t${r}" data-tier="${r}" aria-pressed="${sheetState.tier === r}">${TIER[r]}</button>`).join('')}</div>
        <label class="field-label" for="rate-text">一句话（可选，最多 60 字）</label>
        <textarea id="rate-text" maxlength="60" placeholder="比如：皮薄，现包现蒸。">${esc(sheetState.text)}</textarea>
        <span class="counter" data-counter>${sheetState.text.length} / 60</span>
        <div class="img-row">
          ${sheetState.img ? `<span class="img-preview"><img src="${sheetState.img}" alt="预览"><button data-act="rm-img" aria-label="移除图片">✕</button></span>` : ''}
          <label class="img-add">加一张图（可选）<input type="file" accept="image/*" data-img-input hidden></label>
        </div>
        <button class="btn primary" data-act="submit-rating" disabled>${mine ? '更新评分' : '提交评分'}</button>
        <button class="btn ghost" data-close>取消</button>
      </section>`;
    SHEET.querySelector('.mask').classList.add('open');
    requestAnimationFrame(() => SHEET.querySelector('.sheet')?.classList.add('open'));
    syncSheet();
  }
  function syncSheet() {
    if (!sheetState) return;
    const s = SHEET.querySelector('.sheet'); if (!s) return;
    s.querySelectorAll('[data-tier]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.tier) === sheetState.tier)));
    s.querySelector('[data-counter]').textContent = `${sheetState.text.length} / 60`;
    s.querySelector('[data-act="submit-rating"]').disabled = !sheetState.tier;
  }
  function closeSheet() {
    const s = SHEET.querySelector('.sheet'); if (!s) return;
    s.classList.remove('open'); SHEET.querySelector('.mask')?.classList.remove('open');
    setTimeout(() => { SHEET.innerHTML = ''; sheetState = null; mealSheet = null; }, 260);
  }

  /* ================= 改一下 sheet（餐记录编辑） ================= */
  let mealSheet = null; // {id, query, addMode:'add'|'other', custom:false, err}
  function openMealSheet(id) {
    const m = meals().find((x) => x.id === id);
    if (!m) { toast('这条记录已经不在了'); return; }
    mealSheet = { id, query: '', mode: 'add', custom: false };
    renderMealSheet();
  }
  function msMeal() { return mealSheet ? meals().find((m) => m.id === mealSheet.id) : null; }
  function itemFromAny(key) {
    const c = candByKey.get(key);
    if (c) return itemOf(c);
    const d = dishByKey.get(key);
    if (!d) return null;
    const st = stallsById.get(d.stallId);
    return { dishKey: key, name: d.name, stallId: d.stallId, stallName: st ? st.name : '', price: d.rawPrice, cat: '', sd: '', mv: '', sp: '' };
  }
  function searchDishes(q) {
    const qq = String(q || '').trim();
    if (!qq) return [];
    const candKeys = new Set(candidateList().map((c) => c.key));
    const out = [];
    areaStalls().forEach((st) => (st.dishes || []).forEach((d) => {
      if (!d.name.includes(qq)) return;
      const key = `${st.id}|${d.name}`;
      out.push({ key, n: d.name, s: st.id, price: d.price, priceLabel: priceText(d.price), cand: candKeys.has(key) });
    }));
    return out.sort((a, b) => (b.cand ? 1 : 0) - (a.cand ? 1 : 0)).slice(0, 6);
  }
  function renderMealSheet() {
    const m = msMeal();
    if (!m) { closeSheet(); return; }
    const ms = mealSheet;
    const items = m.items || [];
    const dishRows = items.map((it, i) => `
      <li class="ms-item">
        <span class="ms-item-main"><b>${esc(it.name || '未命名')}</b>${it.custom ? ' <span class="pill-custom">库外菜 · 待收录</span>' : ''}
          <span class="sub">${esc(it.stallName || '')}${it.price ? ` · ${priceText(it.price)}` : ''}</span></span>
        ${items.length > 1 ? `<button class="mini-btn" data-ms-rm="${i}" aria-label="删除这一样">✕</button>` : ''}
      </li>`).join('');
    const results = searchDishes(ms.query).map((c) => `<button class="ms-result" data-ms-pick="${esc(c.key)}" data-ms-mode="${ms.mode}">${esc(c.n)} <small>${esc(stallLabel(stallsById.get(c.s), c.n))} · ${esc(c.priceLabel)}</small></button>`).join('');
    const noResult = ms.query && !results.length;
    const customForm = ms.custom ? `
      <div class="ms-custom">
        <p class="ms-sub">拍照记下来（库外菜，待收录）</p>
        <input class="input" id="ms-c-name" maxlength="30" placeholder="菜名（可留空 → 未命名这一餐）" value="${esc(ms.query || '')}">
        <input class="input" id="ms-c-price" inputmode="decimal" placeholder="价格（可选）">
        <textarea class="input" id="ms-c-note" maxlength="100" placeholder="备注（≤100 字，可选）"></textarea>
        <div class="ms-photo-row">
          <label class="btn ghost small">${ms.customPhoto ? '换一张照片' : '拍照（建议）'}<input type="file" accept="image/*" id="ms-c-photo" hidden></label>
          ${ms.customPhoto ? '<span class="img-check">已选照片</span>' : ''}
        </div>
        <div class="rec-actions"><button class="btn primary" data-ms-csave>保存这条库外菜</button><button class="btn ghost" data-ms-ccancel>取消</button></div>
      </div>` : '';
    const reasonChips = REASONS.map((r) => `<button class="chip ${(m.reason || '') === r ? 'on' : ''}" data-ms-reason="${esc(r)}" aria-pressed="${(m.reason || '') === r}">${esc(r)}</button>`).join('');
    const rating = userRatings()[items[0]?.dishKey] || null;
    const mainKey = items[0] && !items[0].custom ? items[0].dishKey : null;
    const rateRow = mainKey ? `
      <p class="ms-sub">给主菜打分（可选）：${esc(items[0].name)}</p>
      <div class="tier-grid mini">${[1, 2, 3, 4].map((r) => `<button class="tier-opt t${r}" data-ms-tier="${r}" aria-pressed="${rating && rating.r === r}">${TIER[r]}</button>`).join('')}</div>` : '';
    SHEET.innerHTML = `
      <div class="mask" data-close></div>
      <section class="sheet ms-sheet" role="dialog" aria-modal="true" aria-label="改一下这顿饭" data-testid="meal-sheet">
        <div class="handle"></div>
        <h2>改一下</h2>
        <p class="sheet-sub">${esc(m.slot)} · ${dateText(m.at)} · ${esc(m.mode || '正常')}模式${m.edited ? ' · 已改过' : ''}</p>
        <ul class="ms-items">${dishRows}</ul>
        ${items.length < 3 ? `
          <div class="ms-search">
            <p class="ms-sub">加一样 / 换成别的（最多 3 样）</p>
            <input class="input" id="ms-q" placeholder="搜菜名，比如 豆浆、热干面" value="${esc(ms.query || '')}">
            <div class="ms-results">${results}${noResult ? `<p class="ms-none">没找到「${esc(ms.query)}」</p><button class="btn ghost small" data-ms-custom-open>拍照记下来（库外菜）</button>` : ''}</div>
          </div>` : '<p class="ms-sub">这一餐已经记了 3 样（上限）。</p>'}
        ${customForm}
        <div class="ms-other">
          <p class="ms-sub">我吃了别的 / 换主菜：</p>
          <div class="ms-inline">
            <input class="input" id="ms-other-name" maxlength="30" placeholder="手填菜名（如 宿舍楼下煎饼）">
            <button class="btn ghost small" data-ms-other-save>记下</button>
          </div>
          <div class="chips ms-reasons">${reasonChips}</div>
        </div>
        <div class="ms-photo-block">
          <p class="ms-sub">这餐的照片（建议，可不拍）与备注</p>
          ${m.imageUrl ? `<div class="ms-photo-preview"><img src="${m.imageUrl}" alt="这餐的照片"><button class="mini-btn" data-ms-photo-rm>✕</button></div>` : ''}
          <label class="btn ghost small">${m.imageUrl ? '换一张照片' : '拍一张（可选）'}<input type="file" accept="image/*" id="ms-photo" hidden></label>
          <textarea class="input" id="ms-note" maxlength="100" placeholder="备注（≤100 字，可选）：味道、和谁吃、为什么拍">${esc(m.note || '')}</textarea>
          <span class="ms-counter" id="ms-note-count">${(m.note || '').length} / 100</span>
        </div>
        ${rateRow}
        <label class="field-label" for="ms-rate-text">一句话评价（可选，最多 60 字）</label>
        <textarea class="input" id="ms-rate-text" maxlength="60" placeholder="比如：皮薄，现包现蒸。">${esc(rating?.t || '')}</textarea>
        <p class="ms-sub">这次推荐准不准？（可选）</p>
        <div class="chips">
          <button class="chip ${m.feedback === '准' ? 'on' : ''}" data-ms-feedback="准" aria-pressed="${m.feedback === '准'}">准</button>
          <button class="chip ${m.feedback === '不准' ? 'on' : ''}" data-ms-feedback="不准" aria-pressed="${m.feedback === '不准'}">不准</button>
        </div>
        <div class="rec-actions" style="margin-top:12px">
          <button class="btn primary" data-ms-save>保存</button>
          <button class="btn ghost" data-ms-close>关闭</button>
        </div>
        <button class="btn ghost danger" data-ms-delete>这顿不记（撤销这条记录）</button>
      </section>`;
    SHEET.querySelector('.mask').classList.add('open');
    requestAnimationFrame(() => SHEET.querySelector('.sheet')?.classList.add('open'));
  }
  function saveMealEdits(m) {
    const ms = mealSheet ? msMeal() : null;
    if (!m) return;
    const noteEl = SHEET.querySelector('#ms-note');
    const rateTextEl = SHEET.querySelector('#ms-rate-text');
    const patch = {};
    if (noteEl && noteEl.value !== (m.note || '')) patch.note = noteEl.value.slice(0, 100);
    if (rateTextEl) {
      const main = (m.items || [])[0];
      if (main && !main.custom) {
        const ratings = userRatings();
        const cur = ratings[main.dishKey];
        if (cur || rateTextEl.value.trim()) {
          if (!cur || cur.t !== rateTextEl.value.trim()) {
            ratings[main.dishKey] = { ...(cur || { r: 0 }), t: rateTextEl.value.trim(), at: new Date().toISOString() };
            if (ratings[main.dishKey].r === 0) delete ratings[main.dishKey];
            else saveRatings(ratings);
          }
        }
      }
    }
    if (Object.keys(patch).length) { updateMeal(m.id, patch); if (patch.note !== undefined) logEvent('meal_edited', { id: m.id, field: 'note' }); }
  }

  /* ================= 页面：记一餐 ================= */
  let recordState = null;
  function newRecordState() {
    return { slot: currentSlot(), items: [], query: '', note: '', place: curArea().name, who: '', custom: false, customPhoto: null, photo: null, tier: 0 };
  }
  function recordHTML() {
    if (!recordState) recordState = newRecordState();
    const rs = recordState;
    const results = searchDishes(rs.query).slice(0, 5).map((c) => `<button class="ms-result" data-rec-add="${esc(c.key)}">${esc(c.n)} <small>${esc(stallLabel(stallsById.get(c.s), c.n))} · ${esc(c.priceLabel)}</small></button>`).join('');
    const noRes = rs.query && !results.length;
    const items = rs.items.map((it, i) => `<li class="ms-item"><span class="ms-item-main"><b>${esc(it.name)}</b>${it.custom ? ' <span class="pill-custom">待收录</span>' : ''}<span class="sub">${esc(it.stallName || '')}${it.price ? ` · ${priceText(it.price)}` : ''}</span></span><button class="mini-btn" data-rec-rm="${i}" aria-label="删除">✕</button></li>`).join('');
    return `
      ${navDetailHTML('记一餐', '#/home')}
      <main data-testid="record-page">
        <p class="page-sub">没按推荐也没关系，记下就好。</p>
        <h2 class="group-label">哪一餐</h2>
        <div class="chips" style="padding:0 16px">${SLOTS.map((s) => `<button class="chip ${rs.slot === s ? 'on' : ''}" data-rec-slot="${s}" aria-pressed="${rs.slot === s}">${s}</button>`).join('')}</div>
        <h2 class="group-label">吃了什么（1~3 样）</h2>
        <ul class="ms-items list" style="padding:0 16px">${items || '<li class="empty">还没选菜</li>'}</ul>
        <div class="ms-search" style="padding:0 16px">
          <input class="input" id="rec-q" placeholder="搜菜名，比如 热干面、豆浆" value="${esc(rs.query)}">
          <div class="ms-results">${results}${noRes ? `<p class="ms-none">没找到「${esc(rs.query)}」</p><button class="btn ghost small" data-rec-custom-open>拍照记下来（库外菜）</button>` : ''}</div>
        </div>
        ${rs.custom ? `
          <div class="ms-custom" style="padding:0 16px">
            <p class="ms-sub">拍照记下来（库外菜，待收录）</p>
            <input class="input" id="rec-c-name" maxlength="30" placeholder="菜名（可留空 → 未命名这一餐）" value="${esc(rs.query || '')}">
            <input class="input" id="rec-c-price" inputmode="decimal" placeholder="价格（可选）">
            <textarea class="input" id="rec-c-note" maxlength="100" placeholder="备注（≤100 字，可选）"></textarea>
            <div class="ms-photo-row"><label class="btn ghost small">${rs.customPhoto ? '换一张照片' : '拍照（建议）'}<input type="file" accept="image/*" id="rec-c-photo" hidden></label>${rs.customPhoto ? '<span class="img-check">已选照片</span>' : ''}</div>
            <div class="rec-actions"><button class="btn primary" data-rec-csave>加入这一餐</button><button class="btn ghost" data-rec-ccancel>取消</button></div>
          </div>` : ''}
        <h2 class="group-label">可选补充</h2>
        <div style="padding:0 16px">
          ${rs.photo ? `<div class="ms-photo-preview" style="margin-bottom:8px"><img src="${rs.photo}" alt="这餐的照片"><button class="mini-btn" data-rec-photo-rm>✕</button></div>` : ''}
          <div class="ms-photo-row" style="margin-bottom:8px"><label class="btn ghost small">${rs.photo ? '换一张照片' : '拍一张（建议，可不拍）'}<input type="file" accept="image/*" id="rec-photo" hidden></label></div>
          <textarea class="input" id="rec-note" maxlength="100" placeholder="备注（≤100 字）：味道、和谁吃、为什么拍">${esc(rs.note)}</textarea>
          <div class="chips" style="margin-top:10px">${['一个人', '和同学', '和家人', '其他'].map((w) => `<button class="chip ${rs.who === w ? 'on' : ''}" data-rec-who="${w}" aria-pressed="${rs.who === w}">${esc(w)}</button>`).join('')}</div>
          <div class="tier-grid mini" style="margin-top:10px">${[1, 2, 3, 4].map((r) => `<button class="tier-opt t${r}" data-rec-tier="${r}" aria-pressed="${rs.tier === r}">${TIER[r]}</button>`).join('')}</div>
          <p class="v3-note">评分可选，不选也能记。</p>
        </div>
        <div class="record-footer">
          <button class="btn primary" data-rec-save data-testid="btn-record-save">记下这一餐</button>
        </div>
      </main>`;
  }
  function addRecordItem(it) {
    if (!recordState) return;
    if (recordState.items.length >= 3) { toast('一餐最多记 3 样'); return; }
    if (recordState.items.some((x) => x.dishKey === it.dishKey)) { toast('这一样已经在了'); return; }
    recordState.items.push(it);
  }
  function saveRecordPage() {
    const rs = recordState;
    if (!rs || !rs.items.length) { toast('先选一样吃的'); return; }
    const d = nowDate();
    const meal = makeMealFromItems(rs.items, { slot: rs.slot, note: (document.getElementById('rec-note')?.value || rs.note || '').slice(0, 100), with: rs.who, place: rs.place, imageUrl: rs.photo || '', source: rs.items.every(isCustom) ? 'custom-photo' : 'manual' });
    meal.at = localISO(d);
    saveMealReplace(meal);
    const main = rs.items[0];
    if (rs.tier && main && !main.custom) {
      const ratings = userRatings();
      ratings[main.dishKey] = { ...(ratings[main.dishKey] || {}), r: rs.tier, t: ratings[main.dishKey]?.t || '', at: new Date().toISOString() };
      saveRatings(ratings);
      logEvent('rating_added', { key: main.dishKey, r: rs.tier });
    }
    logEvent('meal_recorded', { id: meal.id, slot: meal.slot, main: main.dishKey, role: 'manual', source: meal.source });
    if (rs.items.some(isCustom)) logEvent('custom_dish_pending', { id: meal.id, count: rs.items.filter(isCustom).length });
    toast(`已记下：${meal.slot} ${rs.items.map((x) => x.name || '未命名').join(' + ')} · 下次更准`);
    recordState = null;
    location.hash = '#/home';
  }

  /* ================= 事件 ================= */
  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go) { location.hash = go.dataset.go; return; }

    const pick = e.target.closest('[data-pick]');
    if (pick) {
      const field = pick.dataset.pick; const value = pick.dataset.value;
      const d = getDraft();
      if (field === 'avoid') d.avoid = d.avoid.includes(value) ? d.avoid.filter((x) => x !== value) : [...d.avoid, value];
      else d[field] = value;
      render(); return;
    }
    const modeBtn = e.target.closest('[data-mode]');
    if (modeBtn) {
      if (location.hash.startsWith('#/profile')) {
        const d = getDraft(); d.mode = modeBtn.dataset.mode;
        render(); return;
      }
      setMode(modeBtn.dataset.mode); return;
    }
    const wantBtn = e.target.closest('[data-want]');
    if (wantBtn) { setWant(wantBtn.dataset.want); return; }

    const sel = e.target.closest('[data-select]');
    if (sel && !e.target.closest('[data-go]') && !e.target.closest('[data-act]')) {
      selectedKey = sel.dataset.select;
      render(); return;
    }
    const clock = e.target.closest('[data-clock]');
    if (clock) {
      draft = null;
      store.set(K.prefs, { ...prefs(), clock: clock.dataset.clock || null });
      previewMode = false; previewSlot = null; selectedKey = null; homeExpanded = false;
      makeRec(recContext(), {});
      render(); return;
    }
    const hl = e.target.closest('[data-highlight]');
    if (hl) { highlightStall(hl.dataset.highlight); return; }
    const mineDot = e.target.closest('[data-mine-dot]');
    if (mineDot) { const id = mineDot.dataset.mineDot; mineSel = mineSel === id ? null : id; render(); return; }
    const dot = e.target.closest('[data-dot]');
    if (dot) { if (Date.now() - mapMovedAt < 300) return; location.hash = `#/stall/${dot.dataset.dot}`; return; }

    const msOpen = e.target.closest('[data-ms-open]');
    if (msOpen) { openMealSheet(msOpen.dataset.msOpen); return; }

    const qfb = e.target.closest('[data-quick-fb]');
    if (qfb) {
      updateMeal(qfb.dataset.mealId, { feedback: qfb.dataset.quickFb });
      logEvent('rec_feedback', { id: qfb.dataset.mealId, value: qfb.dataset.quickFb, quick: true });
      toast('记下了，谢谢你'); render(); return;
    }
    if (e.target.closest('[data-fb-save]')) {
      const v = (document.getElementById('fb-text')?.value || '').trim().slice(0, 500);
      store.set(K.feedback, v);
      logEvent('trial_feedback', { chars: v.length });
      toast(v ? '几句写下了，谢谢' : '已清空');
      render(); return;
    }
    if (e.target.closest('[data-fb-copy]')) {
      const json = trialExportJSON();
      const ta = document.getElementById('fb-export-text');
      if (ta) { ta.hidden = false; ta.value = json; }
      copyText(json).then((ok) => toast(ok ? '已复制，发给开发者就行' : '已生成在页面里，长按全选复制'));
      return;
    }
    if (e.target.closest('[data-fb-download]')) {
      downloadJSON(trialExportJSON()); toast('已生成 JSON 文件'); return;
    }

    const act = e.target.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'eat-it') { eatIt(); return; }
      if (a === 'shuffle') { if (shuffleRec()) { render(); } else toast('暂时没有可换的菜了'); return; }
      if (a === 'reopen-rec') { homeExpanded = true; selectedKey = null; makeRec({ ...recContext(), want: '' }, {}); render(); return; }
      if (a === 'open-mode') { openModeSheet(); return; }
      if (a === 'open-area') { openAreaSheet(); return; }
      if (a === 'pick-area') { setArea(act.dataset.area); return; }
      if (a === 'preview-next') { previewMode = true; previewSlot = nextWindow(nowDate()).slot; selectedKey = null; makeRec(recContext(), {}); render(); return; }
      if (a === 'exit-preview') { previewMode = false; previewSlot = null; selectedKey = null; makeRec(recContext(), {}); render(); return; }
      if (a === 'save-profile') {
        const d = getDraft(); store.set(K.profile, { ...DEFAULT_PROFILE, ...d });
        draft = null; selectedKey = null; makeRec(recContext(), {});
        toast('已保存，推荐按新口味重算');
        if (location.hash.startsWith('#/onboarding')) location.hash = '#/home'; else render();
        return;
      }
      if (a === 'default-profile') {
        store.set(K.profile, { ...DEFAULT_PROFILE }); draft = null; selectedKey = null; makeRec(recContext(), {});
        location.hash = '#/home'; return;
      }
      if (a === 'rate') {
        const parts = parse();
        const key = parts[0] === 'dish' ? decodeURIComponent(parts.slice(1).join('/')) : null;
        if (key) openSheet(key); return;
      }
      if (a === 'eat-dish') { recordDishFromPage(act.dataset.key); return; }
      if (a === 'zoom') { zoomBy(Number(act.dataset.dir)); return; }
      if (a === 'mine-sort') { mineSort = act.dataset.sort; render(); return; }
      if (a === 'mine-view') { mineView = act.dataset.view; mineSel = null; render(); return; }
      if (a === 'submit-rating' && sheetState) {
        if (!sheetState.tier) return;
        const ratings = userRatings(); const prev = ratings[sheetState.key];
        ratings[sheetState.key] = { r: sheetState.tier, t: sheetState.text.trim(), img: sheetState.img || '', at: new Date().toISOString(), prev: prev ? prev.r : null };
        saveRatings(ratings);
        logEvent('rating_added', { key: sheetState.key, r: sheetState.tier });
        const key = sheetState.key;
        closeSheet(); toast(prev ? '已更新' : '已记录');
        if (parse()[0] === 'rate') location.hash = `#/dish/${encodeURIComponent(key)}`; else render();
        return;
      }
      if (a === 'rm-img' && sheetState) {
        sheetState.img = '';
        SHEET.querySelector('.img-row .img-preview')?.remove();
        return;
      }
    }

    /* 餐记录 sheet 内的动作 */
    if (mealSheet) {
      const m = msMeal(); if (!m) return;
      const rm = e.target.closest('[data-ms-rm]');
      if (rm) {
        const i = Number(rm.dataset.msRm);
        const items = (m.items || []).slice(); items.splice(i, 1);
        if (!items.length) { toast('至少留一样；整顿不要就点「这顿不记」'); return; }
        updateMeal(m.id, { items }); logEvent('meal_edited', { id: m.id, field: 'items' });
        renderMealSheet(); render(); return;
      }
      const pickDish = e.target.closest('[data-ms-pick]');
      if (pickDish) {
        const pk = pickDish.dataset.msPick;
        const c = candByKey.get(pk);
        const item = c ? itemOf(c) : itemFromAny(pk);
        if (!item) return;
        const items = (m.items || []).slice();
        if (pickDish.dataset.msMode === 'other') items[0] = item;
        else { if (items.length >= 3) { toast('最多 3 样'); return; } if (items.some((x) => x.dishKey === pk)) { toast('已经有这一样了'); return; } items.push(item); }
        updateMeal(m.id, { items }); logEvent('meal_edited', { id: m.id, field: 'items' });
        mealSheet.query = ''; renderMealSheet(); render(); return;
      }
      const otherSave = e.target.closest('[data-ms-other-save]');
      if (otherSave) {
        const v = (SHEET.querySelector('#ms-other-name')?.value || '').trim();
        if (!v) { toast('先写个菜名'); return; }
        const items = (m.items || []).slice();
        items[0] = { dishKey: `custom:${Date.now().toString(36)}`, name: v, custom: true, stallName: '', price: 0, status: 'pending-merge', note: '' };
        updateMeal(m.id, { items, edited: true });
        logEvent('meal_edited', { id: m.id, field: 'other' });
        logEvent('custom_dish_pending', { id: m.id, name: v });
        renderMealSheet(); render(); return;
      }
      const customOpen = e.target.closest('[data-ms-custom-open]');
      if (customOpen) { mealSheet.custom = true; mealSheet.customPhoto = null; renderMealSheet(); return; }
      if (e.target.closest('[data-ms-ccancel]')) { mealSheet.custom = false; renderMealSheet(); return; }
      const csave = e.target.closest('[data-ms-csave]');
      if (csave) {
        const name = (SHEET.querySelector('#ms-c-name')?.value || '').trim() || '未命名这一餐';
        const price = Number(SHEET.querySelector('#ms-c-price')?.value || 0) || 0;
        const note = (SHEET.querySelector('#ms-c-note')?.value || '').trim();
        const items = (m.items || []).slice();
        const item = { dishKey: `custom:${Date.now().toString(36)}`, name, custom: true, stallName: '库外', price, status: 'pending-merge', note, photoUrl: mealSheet.customPhoto || '' };
        if (items.length >= 3 && items.length) items[0] = item; else items.push(item);
        updateMeal(m.id, { items });
        logEvent('meal_edited', { id: m.id, field: 'custom' });
        logEvent('custom_dish_pending', { id: m.id, name });
        mealSheet.custom = false; renderMealSheet(); render(); return;
      }
      const photoRm = e.target.closest('[data-ms-photo-rm]');
      if (photoRm) { updateMeal(m.id, { imageUrl: '' }); logEvent('meal_edited', { id: m.id, field: 'photo' }); renderMealSheet(); render(); return; }
      const reason = e.target.closest('[data-ms-reason]');
      if (reason) { updateMeal(m.id, { reason: m.reason === reason.dataset.msReason ? '' : reason.dataset.msReason }); renderMealSheet(); return; }
      const tier = e.target.closest('[data-ms-tier]');
      if (tier) {
        const main = (m.items || [])[0];
        if (main && !main.custom) {
          const ratings = userRatings();
          ratings[main.dishKey] = { r: Number(tier.dataset.msTier), t: ratings[main.dishKey]?.t || '', at: new Date().toISOString(), prev: ratings[main.dishKey]?.r || null };
          saveRatings(ratings);
          logEvent('rating_added', { key: main.dishKey, r: Number(tier.dataset.msTier) });
        }
        renderMealSheet(); render(); return;
      }
      const fb = e.target.closest('[data-ms-feedback]');
      if (fb) { updateMeal(m.id, { feedback: m.feedback === fb.dataset.msFeedback ? '' : fb.dataset.msFeedback }); logEvent('rec_feedback', { id: m.id, value: fb.dataset.msFeedback }); renderMealSheet(); return; }
      if (e.target.closest('[data-ms-save]')) { saveMealEdits(m); renderMealSheet(); render(); toast('已保存'); return; }
      if (e.target.closest('[data-ms-close]')) { saveMealEdits(m); closeSheet(); render(); return; }
      const del = e.target.closest('[data-ms-delete]');
      if (del) {
        saveMeals(meals().filter((x) => x.id !== m.id));
        logEvent('meal_deleted', { id: m.id });
        closeSheet(); render(); toast('这顿不记了'); return;
      }
    }

    /* 记一餐页 */
    if (recordState) {
      const rs = recordState;
      const slotBtn = e.target.closest('[data-rec-slot]');
      if (slotBtn) { rs.slot = slotBtn.dataset.recSlot; render(); return; }
      const rm = e.target.closest('[data-rec-rm]');
      if (rm) { rs.items.splice(Number(rm.dataset.recRm), 1); render(); return; }
      const add = e.target.closest('[data-rec-add]');
      if (add) { const pk = add.dataset.recAdd; const c = candByKey.get(pk); const it = c ? itemOf(c) : itemFromAny(pk); if (it) { addRecordItem(it); rs.query = ''; render(); } return; }
      const who = e.target.closest('[data-rec-who]');
      if (who) { rs.who = rs.who === who.dataset.recWho ? '' : who.dataset.recWho; render(); return; }
      const cTier = e.target.closest('[data-rec-tier]');
      if (cTier) { const r = Number(cTier.dataset.recTier); rs.tier = rs.tier === r ? 0 : r; render(); return; }
      const customOpen = e.target.closest('[data-rec-custom-open]');
      if (customOpen) { rs.custom = true; rs.customPhoto = null; render(); return; }
      if (e.target.closest('[data-rec-ccancel]')) { rs.custom = false; render(); return; }
      const csave = e.target.closest('[data-rec-csave]');
      if (csave) {
        const name = (document.getElementById('rec-c-name')?.value || '').trim() || '未命名这一餐';
        const price = Number(document.getElementById('rec-c-price')?.value || 0) || 0;
        const note = (document.getElementById('rec-c-note')?.value || '').trim();
        const item = { dishKey: `custom:${Date.now().toString(36)}`, name, custom: true, stallName: '库外', price, status: 'pending-merge', note, photoUrl: rs.customPhoto || '' };
        addRecordItem(item); rs.custom = false; rs.query = ''; render(); return;
      }
      if (e.target.closest('[data-rec-save]')) { saveRecordPage(); return; }
      if (e.target.closest('[data-rec-photo-rm]')) { rs.photo = null; render(); return; }
    }

    if (e.target.closest('[data-close]')) { closeSheet(); return; }

    const toastAct = e.target.closest('[data-toast-act]');
    if (toastAct) {
      const a = toastAct.dataset.toastAct;
      if (a === 'toast-photo' && showPhotoPrompt) {
        pendingPhotoMealId = showPhotoPrompt;
        PHOTO_INPUT.value = '';
        PHOTO_INPUT.click();
      } else if (a === 'toast-edit') {
        const id = toastAct.dataset.arg; hideToast(); if (id) openMealSheet(id);
      }
      return;
    }
  });

  /* 输入事件（搜索 / 备注 / 评分文字） */
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'ms-q') { if (mealSheet) { mealSheet.query = t.value; const st = t.selectionStart; renderMealSheet(); const n = SHEET.querySelector('#ms-q'); if (n) { n.focus(); n.setSelectionRange(st, st); } } return; }
    if (t.id === 'ms-note') { const c = document.getElementById('ms-note-count'); if (c) c.textContent = `${t.value.length} / 100`; return; }
    if (t.id === 'ms-c-name' || t.id === 'ms-c-price' || t.id === 'ms-c-note') return;
    if (t.id === 'rec-q') { recordState.query = t.value; const st = t.selectionStart; render(); const n = document.getElementById('rec-q'); if (n) { n.focus(); n.setSelectionRange(st, st); } return; }
    if (t.id === 'rec-note') { recordState.note = t.value; return; }
    if (t.id === 'rec-c-name' || t.id === 'rec-c-price' || t.id === 'rec-c-note') return;
  });
  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'ms-photo' || t.id === 'rec-c-photo' || t.id === 'ms-c-photo' || t.id === 'rec-photo' || t === PHOTO_INPUT) {
      const file = t.files && t.files[0];
      if (!file) return;
      try {
        const data = await compressImage(file);
        if (t === PHOTO_INPUT) {
          if (pendingPhotoMealId) {
            updateMeal(pendingPhotoMealId, { imageUrl: data });
            logEvent('meal_photo_added', { id: pendingPhotoMealId });
            pendingPhotoMealId = null; showPhotoPrompt = null;
            toast('照片存下了，以后可以在回忆册里翻');
            render();
          }
        } else if (t.id === 'ms-photo') {
          const m = msMeal(); if (m) { updateMeal(m.id, { imageUrl: data }); logEvent('meal_photo_added', { id: m.id }); renderMealSheet(); render(); }
        } else if (t.id === 'rec-c-photo') { recordState.customPhoto = data; render(); }
        else if (t.id === 'rec-photo') { recordState.photo = data; render(); }
        else if (t.id === 'ms-c-photo') { mealSheet.customPhoto = data; renderMealSheet(); }
      } catch { toast('图太大，换一张'); }
      t.value = '';
    }
  });

  SHEET.addEventListener('click', (e) => {
    const tier = e.target.closest('[data-tier]');
    if (tier && sheetState) { sheetState.tier = Number(tier.dataset.tier); syncSheet(); return; }
  });
  SHEET.addEventListener('input', (e) => {
    if (!sheetState) return;
    if (e.target.id === 'rate-text') {
      sheetState.text = e.target.value;
      const c = SHEET.querySelector('[data-counter]');
      if (c) c.textContent = `${sheetState.text.length} / 60`;
    }
  });
  SHEET.addEventListener('change', async (e) => {
    if (!sheetState || e.target.dataset.imgInput === undefined) return;
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const data = await compressImage(file);
      sheetState.img = data;
      const row = SHEET.querySelector('.img-row');
      row.querySelector('.img-preview')?.remove();
      const box = document.createElement('span'); box.className = 'img-preview';
      box.innerHTML = `<img src="${data}" alt="预览"><button data-act="rm-img" aria-label="移除图片">✕</button>`;
      row.prepend(box);
    } catch { toast('图太大，换一张'); }
    e.target.value = '';
  });

  /* 区域切换 sheet */
  function openAreaSheet() {
    const rows = AREAS.map((a) => {
      const stalls = a.stalls || [];
      const openCount = stalls.filter((s) => isOpen(s)).length;
      const on = a.id === areaId;
      return `
        <button class="row area-row${on ? ' on' : ''}" data-act="pick-area" data-area="${esc(a.id)}" data-testid="area-opt-${esc(a.id)}">
          <span class="row-main"><span class="title">${esc(a.name)}${on ? ' · 当前' : ''}</span><span class="sub">${stalls.length} 家档口 · ${openCount} 家营业中</span></span>
          ${on ? '<span class="right"><span class="check">✓</span></span>' : '<svg class="chevron" viewBox="0 0 7 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1 1l5 5-5 5"/></svg>'}
        </button>`;
    }).join('');
    SHEET.innerHTML = `
      <div class="mask" data-close></div>
      <section class="sheet" role="dialog" aria-modal="true" aria-label="选择区域" data-testid="area-sheet">
        <div class="handle"></div>
        <h2>选区域</h2>
        <p class="sheet-sub">菜单、地图、档口按当前区域显示；推荐算法目前只覆盖东区一楼。</p>
        <ul class="list area-list">${rows}</ul>
        <button class="btn ghost" data-close>关闭</button>
      </section>`;
    SHEET.querySelector('.mask').classList.add('open');
    requestAnimationFrame(() => SHEET.querySelector('.sheet')?.classList.add('open'));
  }

  /* 模式切换 sheet */
  function openModeSheet() {
    const cur = profile()?.mode || '正常';
    SHEET.innerHTML = `
      <div class="mask" data-close></div>
      <section class="sheet" role="dialog" aria-modal="true" aria-label="切换模式">
        <div class="handle"></div>
        <h2>这阵子想怎么吃？</h2>
        <p class="sheet-sub">只是口味偏向，不算热量、不做营养建议；随时可切回正常。</p>
        <div class="mode-list">
          ${MODES.map((m) => `<button class="mode-opt ${cur === m ? 'on' : ''}" data-mode="${esc(m)}" aria-pressed="${cur === m}"><b>${esc(m)}</b><small>${m === '正常' ? '不额外偏向' : modeLine(m)}</small></button>`).join('')}
        </div>
        <button class="btn ghost" data-close>关闭</button>
      </section>`;
    SHEET.querySelector('.mask').classList.add('open');
    requestAnimationFrame(() => SHEET.querySelector('.sheet')?.classList.add('open'));
  }

  /* 地图：平移 / 缩放 / 高亮（沿用 v2） */
  let mineSort = 'time';
  let mineView = 'list';
  let mineSel = null;
  let mapState = { k: 1, tx: 0, ty: 0 };
  let activeMapId = null;
  let mapMovedAt = 0;
  function applyZoom() {
    const g = document.getElementById('zoomG'); if (!g) return;
    g.setAttribute('transform', `translate(${mapState.tx} ${mapState.ty}) scale(${mapState.k})`);
    if (activeMapId) positionTip(activeMapId);
  }
  function clampMap() {
    const k = mapState.k;
    if (k <= 1.001) { mapState.k = 1; mapState.tx = 0; mapState.ty = 0; return; }
    mapState.tx = Math.min(0, Math.max(1000 * (1 - k), mapState.tx));
    mapState.ty = Math.min(0, Math.max(680 * (1 - k), mapState.ty));
  }
  function svgPoint(svg, clientX, clientY) {
    const p = svg.createSVGPoint(); p.x = clientX; p.y = clientY;
    return p.matrixTransform(svg.getScreenCTM().inverse());
  }
  function setZoom(k, pt) {
    const k2 = Math.max(1, Math.min(3, k));
    if (Math.abs(k2 - mapState.k) < 0.001) return;
    const ux = (pt.x - mapState.tx) / mapState.k; const uy = (pt.y - mapState.ty) / mapState.k;
    mapState.k = k2; mapState.tx = pt.x - k2 * ux; mapState.ty = pt.y - k2 * uy;
    clampMap(); applyZoom();
  }
  function zoomBy(dir) {
    const svg = document.querySelector('.map-stage svg'); if (!svg) return;
    const r = svg.getBoundingClientRect();
    setZoom(mapState.k * (dir > 0 ? 1.35 : 1 / 1.35), svgPoint(svg, r.left + r.width / 2, r.top + r.height / 2));
  }
  function positionTip(id) {
    const tip = document.getElementById('mapTip');
    const g = id ? document.querySelector(`[data-dot="${id}"]`) : null;
    const stage = document.querySelector('.map-stage');
    if (!tip || !g || !stage) return;
    const c = g.querySelectorAll('circle')[1]; if (!c) return;
    const r = c.getBoundingClientRect(); const sr = stage.getBoundingClientRect();
    tip.style.left = `${r.left - sr.left + r.width / 2}px`;
    tip.style.top = `${r.top - sr.top + r.height / 2}px`;
    tip.hidden = false;
  }
  function highlightStall(id) {
    activeMapId = id || null;
    const tip = document.getElementById('mapTip');
    document.querySelectorAll('.map-dot.active').forEach((n) => n.classList.remove('active'));
    document.querySelectorAll('.stall-card.active').forEach((n) => n.classList.remove('active'));
    const g = id ? document.querySelector(`[data-dot="${id}"]`) : null;
    if (g) g.classList.add('active');
    if (id) document.querySelector(`[data-highlight="${id}"]`)?.classList.add('active');
    const stall = id ? stallsById.get(id) : null;
    if (!tip) return;
    if (!g || !stall) { tip.hidden = true; return; }
    tip.textContent = `${stall.short} · ${stall.no} 号窗口`;
    positionTip(id);
  }
  const mapPointers = new Map();
  let mapGesture = null;
  document.addEventListener('pointerdown', (e) => {
    const svg = e.target.closest && e.target.closest('.map-stage svg'); if (!svg) return;
    mapPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { svg.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (mapPointers.size === 1) mapGesture = { type: 'pan', svg, sx: e.clientX, sy: e.clientY, tx: mapState.tx, ty: mapState.ty };
    else if (mapPointers.size === 2) {
      const [a, b] = [...mapPointers.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const pt = svgPoint(svg, mid.x, mid.y);
      mapGesture = { type: 'pinch', svg, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), k: mapState.k, ux: (pt.x - mapState.tx) / mapState.k, uy: (pt.y - mapState.ty) / mapState.k };
    }
  });
  document.addEventListener('pointermove', (e) => {
    if (!mapPointers.has(e.pointerId)) return;
    mapPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = mapGesture; if (!g) return;
    if (g.type === 'pan' && mapPointers.size === 1) {
      const dx = e.clientX - g.sx; const dy = e.clientY - g.sy;
      if (Math.abs(dx) + Math.abs(dy) > 6) mapMovedAt = Date.now();
      const a = svgPoint(g.svg, g.sx, g.sy); const b = svgPoint(g.svg, e.clientX, e.clientY);
      mapState.tx = g.tx + (b.x - a.x); mapState.ty = g.ty + (b.y - a.y);
      clampMap(); applyZoom();
    } else if (g.type === 'pinch' && mapPointers.size >= 2) {
      const [p1, p2] = [...mapPointers.values()];
      const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const pt = svgPoint(g.svg, mid.x, mid.y);
      const k2 = Math.max(1, Math.min(3, g.k * d / g.d));
      mapState.k = k2; mapState.tx = pt.x - k2 * g.ux; mapState.ty = pt.y - k2 * g.uy;
      clampMap(); mapMovedAt = Date.now(); applyZoom();
    }
  });
  const endMapPointer = (e) => {
    if (!mapPointers.has(e.pointerId)) return;
    mapPointers.delete(e.pointerId);
    if (mapPointers.size === 0) { mapGesture = null; return; }
    if (mapGesture && mapGesture.type === 'pinch' && mapPointers.size === 1) {
      const [p] = [...mapPointers.values()];
      mapGesture = { type: 'pan', svg: mapGesture.svg, sx: p.x, sy: p.y, tx: mapState.tx, ty: mapState.ty };
    }
  };
  document.addEventListener('pointerup', endMapPointer);
  document.addEventListener('pointercancel', endMapPointer);
  document.addEventListener('wheel', (e) => {
    const svg = e.target.closest && e.target.closest('.map-stage svg'); if (!svg) return;
    e.preventDefault();
    setZoom(mapState.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15), svgPoint(svg, e.clientX, e.clientY));
  }, { passive: false });

  /* ---------- toast ---------- */
  let toastTimer = null;
  function toast(msg, actions = null, ms = 2000) {
    if (actions && actions.length) {
      TOAST.innerHTML = `<span>${esc(msg)}</span><span class="toast-actions">${actions.map((a) => `<button data-toast-act="${a.act}"${a.arg ? ` data-arg="${esc(a.arg)}"` : ''}>${esc(a.label)}</button>`).join('')}</span>`;
    } else TOAST.textContent = msg;
    TOAST.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => hideToast(), ms);
  }
  function hideToast() { TOAST.classList.remove('show'); }

  /* ---------- 试用反馈与导出 ---------- */
  function showDevClock() {
    return qp.get('demo') === '1' || qp.get('dev') === '1' || !!prefs().clock;
  }
  function trialStats() {
    const ms = meals(); const ev = events();
    const cnt = (n) => ev.filter((x) => x.name === n).length;
    const fb = { 准: 0, 不准: 0, 未评: 0 };
    const reasons = {};
    let custom = 0;
    ms.forEach((m) => {
      if (m.feedback === '准' || m.feedback === '不准') fb[m.feedback] += 1; else fb['未评'] += 1;
      if (m.reason) reasons[m.reason] = (reasons[m.reason] || 0) + 1;
      custom += (m.items || []).filter(isCustom).length;
    });
    return {
      meals: ms.length,
      fromRec: ms.filter((m) => m.rec && m.rec.accepted).length,
      shuffles: cnt('rec_shuffle'),
      fb, reasons, custom,
      edited: ms.filter((m) => m.edited).length,
      withPhoto: ms.filter((m) => m.imageUrl).length,
    };
  }
  function buildTrialExport() {
    const ratings = userRatings();
    return {
      app: '吃什么 · v3 试用数据',
      exportedAt: new Date().toISOString(),
      feedback: store.get(K.feedback, ''),
      profile: profile(),
      prefs: prefs(),
      meals: meals().map((m) => {
        const { imageUrl, ...rest } = m;
        return {
          ...rest,
          hasImage: !!imageUrl,
          items: (m.items || []).map((it) => { const { photoUrl, ...r } = it; return { ...r, hasPhoto: !!photoUrl }; }),
        };
      }),
      ratings: Object.fromEntries(Object.entries(ratings).map(([k, v]) => {
        const { img, ...r } = v; return [k, { ...r, hasImg: !!img }];
      })),
      events: events(),
    };
  }
  function trialExportJSON() { return JSON.stringify(buildTrialExport(), null, 2); }
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch { /* fall through */ }
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* ignore */ }
    ta.remove();
    return ok;
  }
  function downloadJSON(text) {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `chi-shenme-trial-${dateKey(new Date())}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function feedbackHTML() {
    const s = trialStats();
    const fbText = store.get(K.feedback, '');
    const reasonLine = Object.entries(s.reasons).map(([k, v]) => `${k}×${v}`).join('、') || '还没有填过';
    const recent = meals().filter((m) => m.feedback || m.reason)
      .sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 4);
    return `
      ${navDetailHTML('试用反馈', '#/mine')}
      <main data-testid="feedback-page">
        <p class="fb-intro">这一版只有你在用，数据都只存在这台手机/浏览器里。把下面这份数据发回给我，我才知道它猜得准不准、哪里该改。</p>
        <section class="card-block week-card fb-stats" data-testid="fb-stats">
          <p class="wk-title">到现在的试用小结</p>
          <p class="wk-line">记了 <b>${s.meals}</b> 餐 · 从推荐里点「就吃它」<b>${s.fromRec}</b> 次 · 换一批 <b>${s.shuffles}</b> 次</p>
          <p class="wk-line">推得准 <b>${s.fb['准']}</b> · 不准 <b>${s.fb['不准']}</b> · 还没评 <b>${s.fb['未评']}</b></p>
          <p class="wk-line">不想吃的原因：${esc(reasonLine)}</p>
          <p class="wk-line">带照片 ${s.withPhoto} 餐 · 库外菜 ${s.custom} 道 · 改过 ${s.edited} 次</p>
        </section>
        <h2 class="group-label">写几句</h2>
        <div class="fb-write">
          <textarea class="input" id="fb-text" maxlength="500" placeholder="哪顿它猜错了？最想它多懂你什么？（比如：我其实不爱吃太油的 / 15 号窗口太远）">${esc(fbText)}</textarea>
          <button class="btn primary" data-fb-save data-testid="fb-save">保存这几句</button>
        </div>
        <h2 class="group-label">带走数据</h2>
        <p class="v3-note" style="padding:0 16px">不含照片，只带文字和数字，一份通常几 KB。复制或下载后发给我（微信 / QQ / 邮件等任意方式都行）。</p>
        <div class="fb-actions">
          <button class="btn primary" data-fb-copy data-testid="fb-copy">复制试用数据</button>
          <button class="btn tinted" data-fb-download data-testid="fb-download">下载 JSON</button>
        </div>
        <textarea class="input fb-export" id="fb-export-text" data-testid="fb-export-text" readonly hidden></textarea>
        ${recent.length ? `<h2 class="group-label">最近的准 / 不准</h2><ul class="list">${recent.map((m) => `<li><div class="row" style="cursor:default"><span class="row-main"><span class="title">${esc((m.items[0] || {}).name || '这一餐')} · ${esc(m.feedback || '未评')}${m.reason ? ' · ' + esc(m.reason) : ''}</span><span class="sub">${esc(m.slot)} · ${dateText(m.at)}</span></span></div></li>`).join('')}</ul>` : ''}
        <p class="v3-note" style="padding:16px">返回 <button class="link-btn" data-go="#/mine">我的地图</button></p>
      </main>`;
  }

  /* ---------- 路由 ---------- */
  function parse() {
    const raw = location.hash.replace(/^#/, '') || '/home';
    const [path] = raw.split('?');
    return path.split('/').filter(Boolean);
  }
  function render() {
    const parts = parse();
    const page = parts[0] || 'home';
    let html = '';
    if (page !== 'profile' && page !== 'onboarding') draft = null;
    if (page !== 'record') recordState = null;

    if (page === 'onboarding') {
      if (profile()) { location.hash = '#/home'; return; }
      html = profileHTML(true);
    } else if (!profile()) {
      location.hash = '#/onboarding'; return;
    } else if (page === 'stall') {
      const stall = stallsById.get(parts[1]);
      html = stall ? stallHTML(stall) : emptyPage('找不到这家档口');
    } else if (page === 'dish') {
      html = dishHTML(decodeURIComponent(parts.slice(1).join('/')));
    } else if (page === 'rank') html = rankHTML();
    else if (page === 'map') html = mapHTML();
    else if (page === 'mine') html = mineHTML();
    else if (page === 'profile') html = profileHTML(false);
    else if (page === 'record') html = recordHTML();
    else if (page === 'feedback') html = feedbackHTML();
    else html = homeHTML();

    const y = window.scrollY;
    APP.innerHTML = html;
    if (!page || page === 'home' || page === 'mine') window.scrollTo(0, y || 0); else window.scrollTo(0, 0);
    if (page === 'map') {
      mapState = { k: 1, tx: 0, ty: 0 }; activeMapId = null;
      requestAnimationFrame(() => applyZoom());
    }
  }

  /* ---------- 启动 ---------- */
  const qp = new URLSearchParams(location.search);
  if (qp.get('demo') === '1') {
    if (!profile()) store.set(K.profile, { ...DEFAULT_PROFILE });
    if (!prefs().clock) store.set(K.prefs, { ...prefs(), clock: qp.get('clock') || '12:10' });
    if (!meals().length) {
      const d = nowDate();
      const mkAt = (dayOffset, h, m) => { const x = new Date(d); x.setDate(x.getDate() + dayOffset); x.setHours(h, m, 0, 0); return x; };
      const seed = [
        makeMealFromItems([itemOf(candByKey.get('s11|热干面'))], { slot: '晚餐', source: 'demo-seed', place: '东区食堂一楼' }),
        makeMealFromItems([itemOf(candByKey.get('s16|招牌鲜肉小笼包'))], { slot: '午餐', source: 'demo-seed', place: '东区食堂一楼' }),
        makeMealFromItems([itemOf(candByKey.get('s9|鸡蛋灌饼+生菜+土豆丝'))], { slot: '早餐', source: 'demo-seed', place: '东区食堂一楼' }),
      ];
      seed[0].at = localISO(mkAt(-1, 18, 20));
      seed[1].at = localISO(mkAt(-2, 12, 10));
      seed[2].at = localISO(mkAt(-3, 7, 40));
      seed.forEach((m) => { m.createdAt = new Date(m.at).toISOString(); });
      seed[0].rec = { recId: '', role: '稳妥', accepted: true, shuffles: 0 };
      seed[1].rec = { recId: '', role: '主推', accepted: true, shuffles: 1 };
      seed[2].rec = { recId: '', role: '自己选的', accepted: false, shuffles: 0 };
      saveMeals(seed);
    }
    if (qp.get('rated') === '1' && !Object.keys(userRatings()).length) {
      const iso = (days) => { const x = new Date(nowDate()); x.setDate(x.getDate() - days); return x.toISOString(); };
      store.set(K.ratings, {
        's11|热干面': { r: 4, t: '芝麻酱给得足，拌开很香。', at: iso(2), mine: true },
        'wzf|子夫鸡柳（份）': { r: 3, t: '外酥，撒料偏咸。', at: iso(1), mine: true },
        's19|手工牛肉拉面': { r: 4, t: '汤头清，牛肉给得多。', at: iso(3), mine: true },
      });
    }
  } else if (qp.get('clock')) {
    store.set(K.prefs, { ...prefs(), clock: qp.get('clock') });
  }
  if (qp.get('clean') === '1') {
    Object.values(K).forEach((k) => store.del(k));
    location.replace(location.pathname + (qp.get('clock') ? `?clock=${qp.get('clock')}` : '') + '#/home');
    return;
  }
  window.addEventListener('hashchange', render);
  render();
  window.__foodmap = { route: () => location.hash, scoreOf, userRatings, candidates: () => [...candByKey.values()], meals: () => meals(), lastMeal: () => lastMeal(), area: () => curArea().id, setArea };
})();
