/* 主页（车库）：概览 + 跨场次进步趋势 + 按赛道分组的场次列表
   —— 原来这里只是一张场次清单，现在补上「我到底在进步吗」这条主线。 */
(function () {
  const FLAG_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h12l-2.2 4L17 12H5"/></svg>';
  const PENCIL_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z"/><path d="M14.5 6.5 17.5 9.5"/></svg>';

  /* 趋势图可选的指标。key 对应 trendSeries 里的字段。
     group：整圈指标（~38s）和分段指标（~13s）量级差 3 倍，混在一个 Y 轴上会把线压平，
     所以两组互斥 —— 选整圈就不能同时叠分段，反之亦然；分段内部可以多选叠加。 */
  const METRICS = [
    { key: 'best', name: '最快圈', group: 'lap', color: '#3b9eff', fill: 'rgba(59,158,255,.26)' },
    { key: 'avg', name: '核心均速', group: 'lap', color: '#a78bfa', fill: 'rgba(167,139,250,.22)' },
    { key: 's1', name: 'S1', group: 'sec', color: '#22d3ee', fill: 'rgba(34,211,238,.22)' },
    { key: 's2', name: 'S2', group: 'sec', color: '#e3a008', fill: 'rgba(227,160,8,.22)' },
    { key: 's3', name: 'S3', group: 'sec', color: '#3fb950', fill: 'rgba(63,185,80,.22)' }
  ];
  const metricOf = k => METRICS.find(m => m.key === k);
  const curGroup = () => metricOf(tMetrics[0]).group;

  const $ = id => document.getElementById(id);

  /* 趋势图状态。tCfg 必须是【同一个对象】—— bindTraceChart 会直接改写它的 view / hoverIdx，
     所以 draw() 只读不重建，换赛道或换指标时才整体重置。 */
  let tTrack = null;                 // 当前赛道（describeTracks 的 key）
  let tMetrics = ['best'];           // 当前指标
  let tPts = [];                     // 当前赛道的趋势点
  const tCfg = { series: [], view: { i0: 0, i1: 1 }, hoverIdx: null };

  /* 让 tCfg.series / view 与 tPts 保持同步。
     ⚠ 坑：uploadFiles 是【逐个文件】触发重绘的（第 1 场、第 2 场…第 5 场各一次）。
     如果只在「换赛道」时重建序列，序列和视窗就会永远停在第 2 场那一刻的 2 个点，
     后面新导入的场次全都不显示 —— 而且旧视窗 {0,1} 在新数据下"仍然合法"，
     光重建序列不够，必须在点数变化时把视窗一起复位。 */
  let tPrevN = 0;
  function syncTrendCfg(resetView) {
    const N = Math.max(1, tPts.length - 1);
    tCfg.series = METRICS.filter(m => tMetrics.includes(m.key))
      .map(m => ({ name: m.name, color: m.color, fill: m.fill, width: 2, data: tPts.map(p => p[m.key]) }));
    const grew = tPts.length !== tPrevN;      // 数据变多/变少 → 旧视窗不再有意义
    tPrevN = tPts.length;
    if (resetView || grew || tCfg.view.i1 > N || tCfg.view.i0 >= N) tCfg.view = { i0: 0, i1: N };
    if (tCfg.hoverIdx != null && tCfg.hoverIdx > N) tCfg.hoverIdx = null;
  }
  /* 调试/自动化测试用的只读句柄：能在不依赖像素的情况下确认「画出来的视窗是否覆盖全部数据」 */
  window.__kartTrend = () => ({ n: tPts.length, view: { i0: tCfg.view.i0, i1: tCfg.view.i1 }, metrics: tMetrics.slice(), track: tTrack });

  /* ============ 概览区 ============ */
  function renderHero(desc) {
    const hero = $('hero');
    if (!hero) return;
    let bestS = null;
    for (const s of SESSIONS) {
      if (s.analysis.best_time != null && (!bestS || s.analysis.best_time < bestS.analysis.best_time)) bestS = s;
    }
    /* 进步幅度：取场次最多的那条赛道，首场 vs 末场 */
    let prog = null;
    for (const g of desc) {
      const sm = g.sm;
      if (sm && (!prog || sm.n > prog.sm.n)) prog = { g, sm };
    }
    const d = prog ? prog.sm.delta : null;
    const dCls = d == null ? '' : (d < -0.005 ? 'd-neg' : (d > 0.005 ? 'd-pos' : 'd-zero'));
    const dTxt = d == null ? '—' : (d < 0 ? '↓ ' : (d > 0 ? '↑ ' : '')) + Math.abs(d).toFixed(2) + 's';
    hero.innerHTML = `
      <div class="statbox"><div class="v">${SESSIONS.length}</div><div class="k">场数据</div></div>
      <div class="statbox"><div class="v">${desc.length}</div><div class="k">条赛道</div></div>
      <div class="statbox"><div class="v gold">${bestS ? fmtTime(bestS.analysis.best_time, 2) : '—'}</div>
        <div class="k">个人最快圈</div><div class="sub">${bestS ? esc(trackZh(sessionTrack(bestS)) || bestS.name) : ''}</div></div>
      <div class="statbox"><div class="v ${dCls}">${dTxt}</div>
        <div class="k">${prog ? '近期进步 · ' + esc(prog.g.label) : '近期进步'}</div>
        <div class="sub">${prog ? '近 ' + prog.sm.n + ' 场，首场 → 末场' : '同赛道满 2 场后显示'}</div></div>`;
    hero.hidden = false;
  }

  /* ============ 进步趋势 ============ */
  function renderTrend(desc) {
    const card = $('trendCard'), ctl = $('trendCtl');
    if (!card || !ctl) return;
    /* 只有满 2 场的赛道才画得出趋势 */
    const ok = desc.filter(g => g.pts.length >= 2).sort((a, b) => b.pts.length - a.pts.length);
    if (!ok.length) { card.hidden = true; tTrack = null; return; }
    card.hidden = false;
    if (!ok.some(g => g.key === tTrack)) { tTrack = ok[0].key; tPts = ok[0].pts; syncTrendCfg(true); }
    else { tPts = ok.find(g => g.key === tTrack).pts; syncTrendCfg(false); }

    const goal = goalGet(tTrack);
    ctl.innerHTML =
      `<select id="trkSel" class="sbsel">${ok.map(g =>
        `<option value="${esc(g.key)}" ${g.key === tTrack ? 'selected' : ''}>${esc(g.label)} · ${g.pts.length} 场</option>`).join('')}</select>`
      + `<span class="pcgroup">${METRICS.map(m =>
        `<button class="pbtn ${tMetrics.includes(m.key) ? 'on' : ''}" data-m="${m.key}" style="--c:${m.color}">${m.name}</button>`).join('')}</span>`
      + `<span class="grow"></span>`
      + `<button class="gbtn ${goal ? 'primary' : ''}" id="goalBtn">${goal ? '目标 ' + fmtTime(goal, 2) : '设定目标'}</button>`;

    const sel = $('trkSel');
    if (sel) sel.onchange = () => {
      tTrack = sel.value;
      tPts = ok.find(g => g.key === tTrack).pts;
      syncTrendCfg(true);
      renderTrend(desc); drawTrend();
    };
    ctl.querySelectorAll('[data-m]').forEach(b => {
      b.onclick = () => {
        const k = b.dataset.m, grp = metricOf(k).group;
        if (grp !== curGroup()) {
          tMetrics = [k];                      // 跨组：整圈 ↔ 分段互斥
        } else if (tMetrics.includes(k)) {
          if (tMetrics.length > 1) tMetrics = tMetrics.filter(x => x !== k);   // 组内可取消，但至少留一个
        } else {
          tMetrics = tMetrics.concat(k);       // 组内可叠加
        }
        syncTrendCfg(true);
        renderTrend(desc); drawTrend();
      };
    });
    const gb = $('goalBtn');
    if (gb) gb.onclick = () => {
      const cur = tPts[tPts.length - 1];
      const hint = cur ? '当前最快 ' + fmtTime(cur.best, 2) : '';
      const v = prompt('给这条赛道设一个目标圈速（秒，例如 55.5）。留空 = 取消目标。\n' + hint, goal ? String(goal) : '');
      if (v == null) return;
      const num = parseFloat(String(v).trim());
      goalSet(tTrack, isFinite(num) && num > 0 ? num : null);
      renderTrend(desc); drawTrend();
    };
    drawTrend();
  }

  function drawTrend() {
    const cv = $('trendCv'), note = $('trendNote');
    if (!cv || !tPts.length) return;
    const pts = tPts, N = pts.length - 1;
    const labels = pts.map(p => p.label);
    const goal = goalGet(tTrack);
    const bestIdx = pts.reduce((bi, p, i) => (p.best < pts[bi].best ? i : bi), 0);
    drawTraces(cv, {
      height: 300,
      view: tCfg.view, series: tCfg.series, markers: true, markerR: 4.2,
      xLabels: pts.map((_, i) => i), xIntTicks: true,
      xFmt: v => labels[Math.max(0, Math.min(N, Math.round(v)))] || '',
      yFmt: v => fmtTime(v, 2),
      hlines: goal ? [{ y: goal, color: 'rgba(255,210,63,.9)', label: '目标 ' + fmtTime(goal, 2) }] : [],
      marks: tMetrics.includes('best') ? [{ i: bestIdx, color: '#ffd23f', r: 7 }] : [],
      hoverIdx: tCfg.hoverIdx,
      tipW: 196,
      tip: i => {
        const p = pts[i]; if (!p) return null;
        const rows = [[p.label + (p.src === 'iracing' ? ' · iRacing' : (p.src === 'rcz' ? ' · RaceChrono' : ' · VBOX')), '']];
        for (const m of METRICS) {
          if (!tMetrics.includes(m.key) || p[m.key] == null) continue;
          rows.push([m.name, fmtTime(p[m.key], 2), m.color]);
        }
        if (goal) {
          const d = p.best - goal;
          rows.push(['距目标', (d > 0 ? '+' : '') + d.toFixed(2) + 's', d > 0 ? '#ff6b6b' : '#3fb950']);
        }
        return rows;
      },
      emptyText: '这条赛道还没有可比的两场数据'
    });
    /* 结论句 */
    const sm = trendSummary(pts);
    if (note && sm) {
      const parts = [];
      const d = sm.delta;
      parts.push(d < -0.005
        ? `<b class="good">快了 ${Math.abs(d).toFixed(2)}s</b>（${esc(sm.first.label)} → ${esc(sm.last.label)}，共 ${sm.n} 场）`
        : (d > 0.005
          ? `<b class="bad">慢了 ${d.toFixed(2)}s</b>（${esc(sm.first.label)} → ${esc(sm.last.label)}）`
          : `基本持平（${sm.n} 场）`));
      parts.push(`历史最快 <b class="gold">${fmtTime(sm.best.best, 2)}</b>（${esc(sm.best.label)}）`);
      /* 看分段时补一句「哪个分段变化最大」—— 这才是切到分段视图真正想知道的事 */
      if (curGroup() === 'sec' && pts.length >= 2) {
        const a = pts[0], z = pts[pts.length - 1];
        let worst = null;
        for (const k of ['s1', 's2', 's3']) {
          if (a[k] == null || z[k] == null) continue;
          const dd = z[k] - a[k];
          if (!worst || Math.abs(dd) > Math.abs(worst.dd)) worst = { k, dd };
        }
        if (worst && Math.abs(worst.dd) >= 0.005) {
          parts.push(`${metricOf(worst.k).name} 变化最大：<b class="${worst.dd < 0 ? 'good' : 'bad'}">${worst.dd < 0 ? '快' : '慢'} ${Math.abs(worst.dd).toFixed(2)}s</b>`);
        }
      }
      if (goal) {
        const gap = sm.best.best - goal;
        parts.push(gap > 0 ? `距目标还差 <b class="bad">${gap.toFixed(2)}s</b>` : `<b class="good">已达成目标</b>（超出 ${Math.abs(gap).toFixed(2)}s）`);
      }
      note.innerHTML = parts.join(' · ');
    }
  }

  /* ============ 赛道分组列表 ============ */
  function renderTracks(desc) {
    const list = $('list');
    const hasFp = desc.some(g => g.key.indexOf('fp:') === 0);
    list.innerHTML = (hasFp ? `<div class="chint">无名场次已按轨迹形状自动分成 场地 A/B/…（同一场地不同日期会自动归在一起）。点每场的「改名」填上真实赛道名后，就会并入对应命名分组。</div>` : '')
      + desc.map(g => {
        const sessions = g.sessions, pts = g.pts, sm = g.sm;
        const best = sessions.map(s => s.analysis.best_time).filter(t => t != null);
        const bestT = best.length ? fmtTime(Math.min(...best), 2) : '—';
        const recent = (sessions.map(x => x.date || '').sort().pop() || '').replace(/^iRacing /, '');
        const open = sessions.some(s => s.id === curId) || sessions.length <= 3;
        const items = sessions.map(s => gitem(s, g.label, g.key.indexOf('fp:') === 0, sessions.length > 1)).join('');
        let badge = '';
        if (sm && Math.abs(sm.delta) >= 0.005) {
          badge = sm.delta < 0
            ? `<span class="tbadge good">↓ ${Math.abs(sm.delta).toFixed(2)}s</span>`
            : `<span class="tbadge bad">↑ ${sm.delta.toFixed(2)}s</span>`;
        }
        const spark = pts.length >= 2 ? `<canvas class="spark" data-key="${esc(g.key)}"></canvas>` : '';
        /* 只有一场时，分组头和卡片显示的是同一份信息，直接省掉分组头 */
        const head = sessions.length === 1 ? '' : `<button class="trkhead" type="button">
          <span class="trkflag">${FLAG_SVG}</span>
          <span class="trkname">${esc(g.label)}</span>
          <span class="trkmeta">${sessions.length} 场 · 最快 <b>${bestT}</b> · 最近 ${esc(String(recent).replace(/^iRacing /, ''))}</span>
          ${badge}${spark}
          <span class="trkarrow">▾</span>
        </button>`;
        return `<div class="trkgroup ${open ? 'open' : ''} ${sessions.length === 1 ? 'single' : ''}">
        ${head}
        <div class="trkbody">${items}</div>
      </div>`;
      }).join('');

    list.querySelectorAll('.trkhead').forEach(h => {
      h.onclick = () => h.closest('.trkgroup').classList.toggle('open');
    });
    /* 迷你趋势线：DOM 布局完成后再画，否则 clientWidth 还是 0 */
    list.querySelectorAll('canvas.spark').forEach(cv => {
      const g = desc.find(x => x.key === cv.dataset.key);
      if (!g || g.pts.length < 2) return;
      const good = g.sm && g.sm.delta < 0;
      drawSparkline(cv, g.pts.map(p => p.best), {
        height: 38,
        color: good ? '#3fb950' : '#ff6b6b',
        fill: good ? 'rgba(63,185,80,.30)' : 'rgba(255,107,107,.28)',
        dot: good ? '#3fb950' : '#ff6b6b'
      });
    });
    bindActions();
  }

  /* 单个会话卡片。
     zhOverride: 该会话所在分组的显示名；fp: 是否指纹自动分组；
     hideName: 上面已有分组头写着同一个赛道名，卡片里就只显示日期，不重复。 */
  function gitem(s, zhOverride, fp, hideName) {
    const a = s.analysis;
    const ir = s.source === 'iracing';
    const track = sessionTrack(s);
    const unnamed = !track;
    const zh = zhOverride != null ? zhOverride : trackZh(track || '未分类赛道');
    const tip = unnamed ? (fp ? '按轨迹形状自动归组的场地。点「改名」填上真实赛道名后会并入命名分组' : '未分类赛道，点「改名」') : '';
    const dateStr = esc(String(s.date).replace(/^iRacing /, ''));
    const title = hideName
      ? `<span class="gname gname-date" title="${tip}">${dateStr}</span>`
      : `<span class="gname ${unnamed ? 'gname-unnamed' : ''}" title="${tip}">${esc(zh)} <span class="gdate2">${dateStr}</span></span>`;
    return `<div class="gitem ${s.id === curId ? 'on' : ''}" data-id="${s.id}">
      <div class="gmain">
        <div class="gtop">
          ${title}
          <i class="src ${ir ? 'iracing' : 'vbo'}">${ir ? 'iRacing' : (s.source === 'rcz' ? 'RaceChrono' : 'VBOX')}</i>
          ${s.staleRcz ? '<i class="src" style="color:#ffb020;border-color:rgba(255,176,32,.55)" title="这是旧版本解析的 .rcz（坐标错误），删除本场后重新拖入文件即可">⚠ 需重导</i>' : ''}
          <button class="gedit" data-rename="${s.id}" title="修改赛道名（用于卡丁车 VBOX 改名：英文或中文都行，留空=未分类）">${PENCIL_SVG}改名</button>
        </div>
        <div class="gmeta">
          <span>最快 <b>${a.best_time != null ? fmtTime(a.best_time, 2) : '-'}</b></span>
          <span>有效圈 <b>${a.validCount != null ? a.validCount : a.full.length}/${a.full.length}</b></span>
          <span>极速 <b>${a.vmax.toFixed(0)}</b> km/h</span>
          <span>最高G <b>${a.corners.length ? Math.max(...a.corners.map(c => c.max_g)).toFixed(2) : '-'}</b></span>
        </div>
        <div class="gactions">
          <a class="gbtn primary" href="summary.html">总结</a>
          <a class="gbtn" href="laps.html">圈速</a>
          <a class="gbtn" href="telemetry.html">遥测通道</a>
          <a class="gbtn" href="compare.html">多圈对比</a>
          <a class="gbtn" href="ideal.html">极限圈速</a>
          <a class="gbtn" href="track.html">赛道图</a>
          <button class="gbtn danger" data-del="${s.id}">删除</button>
        </div>
      </div>
    </div>`;
  }

  function bindActions() {
    const list = $('list');
    list.querySelectorAll('[data-del]').forEach(b => {
      b.onclick = e => {
        e.stopPropagation();
        const id = b.dataset.del;
        const s = SESSIONS.find(x => x.id === id);
        if (!confirm('删除「' + trackZh(sessionTrack(s)) + ' · ' + s.date + '」？此操作不可撤销。')) return;
        dbDelete(id);
        const i = SESSIONS.findIndex(x => x.id === id);
        if (i >= 0) SESSIONS.splice(i, 1);
        if (curId === id) { curId = SESSIONS.length ? SESSIONS[SESSIONS.length - 1].id : null; saveCurId(curId); }
        render();
      };
    });
    /* 改名：用于卡丁车 VBOX / iRacing 自定义赛道名。留空=归「未分类赛道」 */
    list.querySelectorAll('[data-rename]').forEach(b => {
      b.onclick = e => {
        e.stopPropagation();
        const id = b.dataset.rename;
        const s = SESSIONS.find(x => x.id === id);
        const nv = prompt('给这节设置赛道名（英文或中文都行；常见 iRacing 赛道会自动翻译；留空=归「未分类赛道」）：', s.track || '');
        if (nv == null) return;                                  // 取消
        s.track = nv.trim();
        dbSave(s);
        render();
      };
    });
  }

  /* ============ 总渲染 ============ */
  function render() {
    const list = $('list'), intro = $('introCard'), hero = $('hero'), tcard = $('trendCard');
    if (!SESSIONS.length) {
      list.innerHTML = '';
      if (intro) intro.hidden = false;
      if (hero) hero.hidden = true;
      if (tcard) tcard.hidden = true;
      document.body.classList.remove('has-data');
      return;
    }
    if (intro) intro.hidden = true;   // 有数据后上传引导不占地方（拖拽到页面任意位置仍然有效）
    document.body.classList.add('has-data');

    /* 趋势点每组只算一次，概览/趋势/赛道卡共用 */
    const desc = describeTracks(SESSIONS).sort((a, b) => {
      const la = a.sessions.map(x => x.date || '').sort().pop() || '';
      const lb = b.sessions.map(x => x.date || '').sort().pop() || '';
      return String(lb).localeCompare(String(la));
    });
    for (const g of desc) { g.pts = trendSeries(g.sessions); g.sm = trendSummary(g.pts); }
    renderHero(desc);
    renderTrend(desc);
    renderTracks(desc);
  }

  /* 卡片点击（非按钮区域）= 选中该会话 */
  document.addEventListener('click', e => {
    const item = e.target.closest ? e.target.closest('.gitem') : null;
    if (!item || e.target.closest('.gbtn') || e.target.closest('.trkhead')) return;
    setCurSession(item.dataset.id);
    render();
  });

  document.addEventListener('DOMContentLoaded', () => {
    bootPage('index.html', render);
    setupUpload('fileInput', render);
    /* 趋势图交互：Ctrl/⌘+滚轮缩放、拖拽平移、双击复位、悬停读数。
       getCfg 必须返回同一个 tCfg 对象 —— bindTraceChart 直接改写它的 view / hoverIdx。 */
    bindTraceChart($('trendCv'), () => tCfg, () => drawTrend());
    /* 窗口尺寸变化后重画（canvas 分辨率按 CSS 宽度定） */
    let rz = null;
    window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(render, 160); });
  });
})();
