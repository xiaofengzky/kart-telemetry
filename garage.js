/* 车库页：按赛道分组展示会话（iRacing 自动按赛道分；VBOX 无名会话按轨迹形状
   自动归「场地 A/B/…」，同一场地不同日期会归在一起）。点赛道大类展开 →
   显示这一赛道每一场什么时候跑的 → 点卡片进分析 */
(function () {
  /* 会话列表渲染（赛道分组视图） */
  const FLAG_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h12l-2.2 4L17 12H5"/></svg>';
  const PENCIL_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z"/><path d="M14.5 6.5 17.5 9.5"/></svg>';
  function render() {
    const list = document.getElementById('list');
    const cnt = document.getElementById('cnt');
    const dz = document.getElementById('dropZone');
    const intro = document.getElementById('introCard');
    if (!SESSIONS.length) {
      cnt.textContent = '';
      list.innerHTML = `<div class="blank">还没有数据。<br>拖入一个 .vbo / .ibt / .rcz 文件就能开始分析。</div>`;
      if (dz) dz.style.display = 'block';
      if (intro) intro.style.display = '';
      document.body.classList.remove('has-data');
      return;
    }
    if (dz) dz.style.display = 'none';
    /* 有数据后「我的数据」卡片只剩一个标题和一段上传说明，纯占位 —— 整张收掉，
       上传入口由顶栏「+ 上传」承担（拖拽到页面任意位置仍然有效）。 */
    if (intro) intro.style.display = 'none';
    document.body.classList.add('has-data');

    // 已带名的按赛道名分组；无名的按轨迹指纹聚簇成 场地 A/B/…
    const desc = describeTracks(SESSIONS).sort((a, b) => {
      const la = a.sessions.map(x => x.date || '').sort().pop() || '';
      const lb = b.sessions.map(x => x.date || '').sort().pop() || '';
      return String(lb).localeCompare(String(la));
    });
    const hasFp = desc.some(g => g.key.indexOf('fp:') === 0);

    cnt.textContent = SESSIONS.length + ' 场 · ' + desc.length + ' 条赛道';
    list.innerHTML = (hasFp ? `<div class="chint">无名场次已按轨迹形状自动分成 场地 A/B/…（同一场地不同日期会自动归在一起）。点每场的「改名」填上真实赛道名后，就会并入对应命名分组。</div>` : '')
      + desc.map(g => {
        const zh = g.label;
        const sessions = g.sessions;
        const best = sessions.map(s => s.analysis.best_time).filter(t => t != null);
        const bestT = best.length ? fmtTime(Math.min(...best), 2) : '—';
        const recent = (sessions.map(x => x.date || '').sort().pop() || '').replace(/^iRacing /, '');
        const open = sessions.some(s => s.id === curId) || sessions.length <= 3;
        const items = sessions.map(s => gitem(s, zh, g.key.indexOf('fp:') === 0)).join('');
        /* 只有一场时，分组头和卡片里显示的是同一个赛道名 + 同样的最快/日期，纯重复 ——
           直接省掉分组头，卡片自己就是这一场的全部信息。 */
        const head = sessions.length === 1 ? '' : `<button class="trkhead" type="button">
          <span class="trkflag">${FLAG_SVG}</span>
          <span class="trkname">${esc(zh)}</span>
          <span class="trkmeta">${sessions.length} 场 · 最快 <b>${bestT}</b> · 最近 ${esc(String(recent).replace(/^iRacing /, ''))}</span>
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
    bindActions();
  }

  /* 单个会话卡片。zhOverride:该会话所在分组的显示名;fp:是否指纹自动分组 */
  function gitem(s, zhOverride, fp) {
    const a = s.analysis;
    const ir = s.source === 'iracing';
    const track = sessionTrack(s);
    const unnamed = !track;
    const zh = zhOverride != null ? zhOverride : trackZh(track || '未分类赛道');
    const tip = unnamed ? (fp ? '按轨迹形状自动归组的场地。点「改名」填上真实赛道名后会并入命名分组' : '未分类赛道，点「改名」') : '';
    return `<div class="gitem ${s.id === curId ? 'on' : ''}" data-id="${s.id}">
      <div class="gmain">
        <div class="gtop">
          <span class="gname ${unnamed ? 'gname-unnamed' : ''}" title="${tip}">${esc(zh)} <span class="gdate2">${esc(String(s.date).replace(/^iRacing /, ''))}</span></span>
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
          <a class="gbtn primary" href="laps.html">圈速</a>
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
    const list = document.getElementById('list');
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
        renderSessionBar(render);
        render();
      };
    });
    /* ✏️ 改名：用于卡丁车 VBOX / iRacing 自定义赛道名。留空=归「未分类赛道」 */
    list.querySelectorAll('[data-rename]').forEach(b => {
      b.onclick = e => {
        e.stopPropagation();
        const id = b.dataset.rename;
        const s = SESSIONS.find(x => x.id === id);
        const cur = s.track || '';
        const nv = prompt('给这节设置赛道名（英文或中文都行；常见 iRacing 赛道会自动翻译；留空=归「未分类赛道」）：', cur);
        if (nv == null) return;                                  // 取消
        const v = nv.trim();
        s.track = v;
        dbSave(s);
        render();
      };
    });
  }

  // 卡片点击（非按钮区域）= 选中该会话
  document.addEventListener('click', e => {
    const item = e.target.closest ? e.target.closest('.gitem') : null;
    if (!item || e.target.closest('.gbtn') || e.target.closest('.trkhead')) return;
    setCurSession(item.dataset.id);
    renderSessionBar(render);
    render();
  });

  document.addEventListener('DOMContentLoaded', () => {
    bootPage('index.html', render);
    setupUpload('fileInput', render);
  });
})();
