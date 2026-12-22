/* v3.6.0 협력업체 보유현황 UI. Load after v3.5 and before boot(). */
(function () {
  'use strict';
  const previousPartnerView = partnerView;
  const state = { category: '', item: '', open: new Set() };
  const num = v => Number(v) || 0;
  const safe = v => esc(String(v ?? ''));
  const encode = v => encodeURIComponent(String(v ?? ''));
  const count = (rows, key) => rows.reduce((a, r) => a + num(r[key]), 0);
  const t = (q, r, l, h) => ({ qty:q, returned:r, lost:l, holding:h });
  const total = rows => t(count(rows,'qty'), count(rows,'returned'), count(rows,'lost'), count(rows,'holding'));
  function getRows() {
    // 협력사 본인 자료만 집계. 지급 확인 전 항목은 별도 서명대기에 표시.
    return S.iss.filter(i => i.companyId === ME.companyId && i.status === 'signed')
      .flatMap(i => (i.lines || []).map(l => ({
        issueId:i.id, no:i.no || '', date:i.date || '', lid:l.lid,
        catId:l.catId || '', catName:cat(l.catId)?.name || l.catName || '기타 장비',
        catIcon:cat(l.catId)?.icon || '📦', catOrder:cat(l.catId)?.order ?? 999,
        itemId:l.itemId || '', itemName:item(l.itemId)?.name || l.itemName || '미분류',
        itemOrder:item(l.itemId)?.order ?? 999,
        serial:l.serial || '', qty:num(l.qty), returned:num(l.returned), lost:num(l.lost),
        holding:Math.max(0, out(l)), line:l
      })));
  }
  function group(rows) {
    const catsMap = new Map();
    rows.forEach(r => {
      const ck = r.catId || 'cat:' + r.catName;
      if (!catsMap.has(ck)) catsMap.set(ck, {id:ck,name:r.catName,icon:r.catIcon,order:r.catOrder,items:new Map(),rows:[]});
      const c = catsMap.get(ck); c.rows.push(r);
      const ik = r.itemId || 'item:' + r.itemName;
      if (!c.items.has(ik)) c.items.set(ik,{id:ik,name:r.itemName,order:r.itemOrder,rows:[]});
      c.items.get(ik).rows.push(r);
    });
    return [...catsMap.values()].sort((a,b)=>a.order-b.order || a.name.localeCompare(b.name,'ko')).map(c => ({
      ...c, items:[...c.items.values()].sort((a,b)=>a.order-b.order || a.name.localeCompare(b.name,'ko'))
    }));
  }
  function numbers(s) { return `<td class="r">${s.qty}</td><td class="r">${s.returned}</td><td class="r">${s.lost}</td><td class="r"><b>${s.holding}</b></td>`; }
  function selected(c,i) { return (!state.category || state.category === c) && (!state.item || state.item === i); }
  function details(rows) {
    const filtered = rows.filter(r => r.holding > 0);
    return filtered.length ? filtered.sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(r => {
      const k = r.issueId + '|' + r.lid;
      const open = S.reqs.some(req => req.lid === r.lid && req.issId === r.issueId && ['접수','확인대기'].includes(req.status));
      return `<label class="hold" style="padding:10px 2px"><input type="checkbox" ${sel.has(k)?'checked':''} onchange="this.checked?sel.add('${safe(k)}'):sel.delete('${safe(k)}');updBar()"><div style="min-width:0;flex:1"><div class="nm">${safe(r.itemName)} ${r.serial ? `<span class="tag t-gray">${safe(r.serial)}</span>` : ''}</div><div class="muted">${safe(r.no)} · ${safe(day(r.date))}${open?' · 신고 확인대기':''}</div></div><div class="q">${r.holding}개</div></label>`;
    }).join('') : '<div class="empty">현재 보유 중인 장비가 없습니다.</div>';
  }
  function content() {
    const rows = getRows(), groups = group(rows), all = total(rows);
    const current = rows.filter(r => selected(r.catId || 'cat:'+r.catName, r.itemId || 'item:'+r.itemName));
    const filtered = total(current);
    const kpis = [['누적 지급',all.qty],['반납',all.returned],['분실',all.lost],['현재 보유',all.holding]]
      .map(([label,v])=>`<div class="v36-kpi"><span>${label}</span><strong>${v}</strong></div>`).join('');
    const groupsHtml = groups.map(c => {
      const ct = total(c.rows);
      const itemRows = c.items.map(it => {
        const n=total(it.rows), active=state.category===c.id && state.item===it.id;
        return `<tr class="${active?'v36-active':''}"><td><button type="button" class="v36-link" onclick="partnerV36.filter('${encode(c.id)}','${encode(it.id)}')">${safe(it.name)}</button></td>${numbers(n)}</tr>`;
      }).join('');
      return `<details class="v36-group" ${state.open.has(c.id)?'open':''} ontoggle="partnerV36.open('${encode(c.id)}',this.open)"><summary><b>${safe(c.icon)} ${safe(c.name)}</b><span>보유 <strong>${ct.holding}</strong>개</span></summary><div class="tw"><table><thead><tr><th>품목</th><th class="r">지급</th><th class="r">반납</th><th class="r">분실</th><th class="r">보유</th></tr></thead><tbody>${itemRows}<tr class="grp"><td><button class="v36-link" onclick="partnerV36.filter('${encode(c.id)}','')">${safe(c.name)} 소계</button></td>${numbers(ct)}</tr></tbody></table></div></details>`;
    }).join('');
    const summary = groups.map(c=>`<tr><td><button class="v36-link" onclick="partnerV36.filter('${encode(c.id)}','')">${safe(c.icon)} ${safe(c.name)}</button></td>${numbers(total(c.rows))}</tr>`).join('');
    return `<div class="card v36-main"><h3>📦 내 보유 장비 <span class="muted">장비·품목별 통합현황</span></h3>
      <div class="v36-kpis">${kpis}</div>
      <div class="muted" style="margin:10px 0">서명 완료된 지급내역 기준 · 현재 보유 = 지급 − 반납 − 분실</div>
      <div class="tw"><table><thead><tr><th>장비</th><th class="r">지급</th><th class="r">반납</th><th class="r">분실</th><th class="r">보유</th></tr></thead><tbody>${summary || '<tr><td colspan="5" class="empty">지급 내역이 없습니다.</td></tr>'}<tr class="v36-total"><td>전체 합계</td>${numbers(all)}</tr></tbody></table></div>
      <div class="v36-heading"><h3>품목별 상세현황</h3><button class="sm" onclick="partnerV36.reset()">전체 보기</button></div>
      ${groupsHtml || '<div class="empty">표시할 품목이 없습니다.</div>'}
      <div class="v36-heading"><h3>보유 장비 상세 <span class="muted">${filtered.holding}개</span></h3></div>
      <div class="muted" style="margin-bottom:8px">품목명을 누르면 해당 품목만 표시됩니다. 문제 신고할 장비는 아래에서 선택하세요.</div>
      ${state.category ? `<div class="guide">선택: ${safe(groups.find(c=>c.id===state.category)?.name || '')}${state.item ? ' / '+safe(groups.find(c=>c.id===state.category)?.items.find(i=>i.id===state.item)?.name || '') : ''} · 보유 ${filtered.holding}개</div>`:''}
      ${details(current)}
    </div>`;
  }
  const css = `<style id="partner-v36-css">
    .v36-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:12px 0}
    .v36-kpi{background:#f5f7fb;border:1px solid #e4e9f2;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:4px}
    .v36-kpi span{font-size:12px;color:#6b7280}.v36-kpi strong{font-size:24px;color:#1c2230}
    .v36-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:18px 0 10px}
    .v36-heading h3{margin:0;font-size:16px}.v36-link{border:0;background:none;padding:4px 0;color:#1d4ed8;font-weight:700;text-align:left}
    .v36-link:hover{text-decoration:underline}.v36-total td{background:#1c2230;color:white;font-weight:700}
    .v36-group{border:1px solid #e4e6eb;border-radius:10px;margin:8px 0;overflow:hidden}
    .v36-group summary{cursor:pointer;padding:13px;display:flex;justify-content:space-between;gap:8px;background:#f7f8fa}
    .v36-group summary span{color:#4b5563;font-size:13px}.v36-group .tw{padding:4px 10px 10px}
    .v36-active{background:#e6edff}.v36-main table{font-size:13px}
    @media(max-width:480px){.v36-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.v36-main th,.v36-main td{padding:8px 5px}.v36-kpi strong{font-size:22px}}
  </style>`;
  window.partnerV36 = {
    filter(catKey,itemKey) {state.category=decodeURIComponent(catKey);state.item=decodeURIComponent(itemKey);this.refresh();},
    reset(){state.category='';state.item='';this.refresh();},
    open(key,yes){key=decodeURIComponent(key);if(yes)state.open.add(key);else state.open.delete(key);},
    refresh(){const el=document.querySelector('.v36-main');if(el){const wrap=document.createElement('div');wrap.innerHTML=content();el.replaceWith(wrap.firstElementChild);updBar();}else render();}
  };
  partnerView = function () {
    const html = previousPartnerView();
    const start = html.indexOf('<div class="card"><h3>🦺');
    const end = html.indexOf('<div class="card"><h3>📨',start);
    if(start<0 || end<0){console.warn('[v3.6] 기존 협력사 화면 구조 확인 필요');return html;}
    return css + html.slice(0,start) + content() + html.slice(end);
  };
  window.SAFETY_GEAR_FEATURE_VERSION = '3.6.0';
  // v3.5의 버전 감시기가 단일 텍스트를 3.5.0으로 복원하는 문제를 회피.
  // 버전 숫자를 별도 자식 요소로 분리하면 기존 감시기의 leaf-text 정규식과 충돌하지 않는다.
  function updateVersionLabel() {
    if (!document.body) return;
    for (const el of document.querySelectorAll('body *')) {
      if (el.children.length) continue;
      const text = el.textContent.trim();
      if (/^Update version 3\.[0-9.]+, made by 윤강호$/.test(text)) {
        el.replaceChildren(document.createTextNode('Update version '));
        const version = document.createElement('span');
        version.textContent = '3.6.0';
        el.append(version, document.createTextNode(', made by 윤강호'));
      }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', updateVersionLabel);
  else updateVersionLabel();
  const versionObserver = new MutationObserver(updateVersionLabel);
  versionObserver.observe(document.documentElement, {childList:true,subtree:true});
})();
