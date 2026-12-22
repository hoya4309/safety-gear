/* Safety Gear v3.5: serial inventory overview. Load after v3.4 and before boot(). */
(function () {
  'use strict';
  const STATUS = ['재고', '지급', '수리', '분실', '폐기'];
  const CHANGEABLE = ['재고', '수리', '분실', '폐기'];
  const categoryMap = new Map();
  const states = new Map();
  function saveState() {
    if (state.category) states.set(String(state.category), {item:state.item,status:state.status,sort:state.sort,selected:new Set(state.selected)});
  }
  function activate(id) {
    id = String(id);
    if (String(state.category) === id) return;
    saveState();
    const prev = states.get(id) || {item:'',status:'',sort:'item',selected:new Set()};
    state.category=id; state.item=prev.item; state.status=prev.status; state.sort=prev.sort; state.selected=new Set(prev.selected);
  }
  document.addEventListener('click', e => {
    const panel = e.target.closest?.('[data-serial-category]');
    if (panel) activate(panel.dataset.serialCategory);
  }, true);
  document.addEventListener('change', e => {
    const panel = e.target.closest?.('[data-serial-category]');
    if (panel) activate(panel.dataset.serialCategory);
  }, true);
  const state = { category: '', item: '', status: '', sort: 'item', selected: new Set(), busy: false };
  const original = window.unitBlock;
  if (typeof original !== 'function') {
    console.warn('[v3.5] unitBlock() not found. Check script load order.');
    return;
  }
  const html = value => typeof window.esc === 'function' ? window.esc(String(value ?? '')) : String(value ?? '').replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const list = category => ((typeof S !== 'undefined' && Array.isArray(S.units)) ? S.units : []).filter(u => u.catId === category.id);
  const nameItem = u => { const found = typeof item === 'function' ? item(u.itemId) : null; return found?.name || '미분류'; };
  const nameCompany = u => { const found = typeof comp === 'function' ? comp(u.companyId) : null; return found?.name || (u.companyId || '-'); };
  const options = (values, selected, placeholder) => `<option value="">${html(placeholder)}</option>` + values.map(x => `<option value="${html(x)}" ${selected === x ? 'selected' : ''}>${html(x)}</option>`).join('');
  const idKey = u => String(u.id);
  function rows(category) {
    let data = list(category);
    if (state.item) data = data.filter(u => nameItem(u) === state.item);
    if (state.status) data = data.filter(u => (u.status || '재고') === state.status);
    const compare = (a, b) => String(a).localeCompare(String(b), 'ko', {numeric:true});
    data.sort((a,b) => {
      if (state.sort === 'serial') return compare(a.serial,b.serial);
      if (state.sort === 'status') return compare(a.status,b.status) || compare(nameItem(a),nameItem(b));
      if (state.sort === 'company') return compare(nameCompany(a),nameCompany(b)) || compare(nameItem(a),nameItem(b));
      return compare(nameItem(a),nameItem(b)) || compare(a.serial,b.serial);
    });
    return data;
  }
  function panel(category) {
    categoryMap.set(String(category.id),category);
    activate(category.id);
    const all = list(category);
    const items = [...new Set(all.map(nameItem))].sort((a,b) => a.localeCompare(b,'ko'));
    const summary = items.map(label => {
      const group = all.filter(u => nameItem(u) === label);
      const counts = STATUS.map(s => `<td><button type="button" class="btn ghost" onclick="serialV35.filterSummary(decodeURIComponent('${encodeURIComponent(label)}'),'${s}')">${group.filter(u => (u.status || '재고') === s).length}</button></td>`).join('');
      return `<tr><td><button type="button" class="btn ghost" onclick="serialV35.filterItem(decodeURIComponent('${encodeURIComponent(label)}'))">${html(label)}</button></td><td><button type="button" class="btn ghost" onclick="serialV35.filterSummary(decodeURIComponent('${encodeURIComponent(label)}'),'')">${group.length}</button></td>${counts}</tr>`;
    }).join('');
    const visible = rows(category);
    const allowed = visible.filter(u => (u.status || '재고') !== '지급');
    const table = visible.map(u => {
      const issued = u.status === '지급';
      return `<tr><td><input type="checkbox" aria-label="${html(u.serial)} 선택" ${issued ? 'disabled title="지급 중 장비는 반납 처리 필요"' : ''} ${state.selected.has(idKey(u)) ? 'checked' : ''} onchange="serialV35.toggle(decodeURIComponent('${encodeURIComponent(idKey(u))}'),this.checked)"></td><td>${html(nameItem(u))}</td><td>${html(u.serial || '-')}</td><td>${html(u.status || '재고')}</td><td>${html(nameCompany(u))}</td></tr>`;
    }).join('');
    return `<section data-serial-category="${html(category.id)}" class="card" style="margin:12px 0;padding:12px"><h3>시리얼 장비 품목별 현황</h3>
      <div style="overflow-x:auto"><table class="tbl" style="width:100%;text-align:left"><thead><tr><th>품목</th><th>합계</th>${STATUS.map(s=>`<th>${s}</th>`).join('')}</tr></thead><tbody>${summary || '<tr><td colspan="7">등록된 시리얼 장비가 없습니다.</td></tr>'}</tbody><tfoot><tr><th>전체</th><th><button type="button" class="btn ghost" onclick="serialV35.filterSummary('','')">${all.length}</button></th>${STATUS.map(s=>`<th><button type="button" class="btn ghost" onclick="serialV35.filterSummary('','${s}')">${all.filter(u=>(u.status||'재고')===s).length}</button></th>`).join('')}</tr></tfoot></table></div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0;align-items:center">
        <label>품목 <select onchange="serialV35.setFilter('item',this.value)">${options(items,state.item,'전체 품목')}</select></label>
        <label>상태 <select onchange="serialV35.setFilter('status',this.value)">${options(STATUS,state.status,'전체 상태')}</select></label>
        <label>정렬 <select onchange="serialV35.setFilter('sort',this.value)">${[['item','품목순'],['serial','시리얼번호순'],['status','상태순'],['company','업체순']].map(([k,v])=>`<option value="${k}" ${state.sort===k?'selected':''}>${v}</option>`).join('')}</select></label>
        <span class="muted">조회 ${visible.length}대 / 선택 <b>${[...state.selected].filter(id=>allowed.some(u=>idKey(u)===id)).length}</b>대</span>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px">
        <button type="button" class="btn" onclick="serialV35.selectVisible(true)">조회목록 전체 선택(지급 제외)</button>
        <button type="button" class="btn" onclick="serialV35.selectVisible(false)">선택 해제</button>
        <label>변경 상태 <select class="serial-v35-target">${CHANGEABLE.map(s=>`<option value="${s}">${s}</option>`).join('')}</select></label>
        <button type="button" class="btn" ${state.busy?'disabled':''} onclick="serialV35.apply()">선택 장비 상태변경</button>
      </div>
      <p class="muted" style="font-size:.9em">지급 중인 장비는 직접 변경할 수 없습니다. 기존 반납 절차를 이용하세요. 분실 처리는 지급·공제 이력과 별개이므로 확인 후 진행하세요.</p>
      <div style="max-height:440px;overflow:auto"><table class="tbl" style="width:100%;text-align:left"><thead><tr><th>선택</th><th>품목</th><th>시리얼번호</th><th>상태</th><th>지급업체</th></tr></thead><tbody>${table || '<tr><td colspan="5">조건에 맞는 장비가 없습니다.</td></tr>'}</tbody></table></div>
    </section>`;
  }
  function refreshPanel() {
    saveState();
    const el = [...document.querySelectorAll('[data-serial-category]')].find(x => x.dataset.serialCategory === String(state.category));
    if (el && categoryMap.has(String(state.category))) el.outerHTML = panel(categoryMap.get(String(state.category)));
    else if (typeof render === 'function') render();
  }
  window.serialV35 = {
    filterItem(label) { state.item = label; state.status = ''; state.selected.clear(); refreshPanel(); },
    filterSummary(label, status) { state.item = label; state.status = status; state.selected.clear(); refreshPanel(); },
    setFilter(key,value) { state[key] = value; state.selected.clear(); refreshPanel(); },
    toggle(id,checked) { if(checked) state.selected.add(id); else state.selected.delete(id); refreshPanel(); },
    selectVisible(checked) { for(const u of rows({id:state.category})) if(u.status !== '지급') { if(checked) state.selected.add(idKey(u)); else state.selected.delete(idKey(u)); } refreshPanel(); },
    async apply() {
      if(state.busy) return;
      const target = [...document.querySelectorAll('[data-serial-category]')].find(x => x.dataset.serialCategory === String(state.category))?.querySelector('.serial-v35-target')?.value;
      if(!CHANGEABLE.includes(target)) return;
      const current = list({id:state.category}).filter(u => state.selected.has(idKey(u)));
      if(current.some(u=>u.status==='지급')) return window.toast('지급 중 장비는 반납 절차를 이용하세요.');
      const changed = current.filter(u => u.status !== target);
      if(!changed.length) return window.toast('변경할 장비가 없습니다.');
      if(!window.confirm(`${changed.length}대의 상태를 '${target}'(으)로 변경하시겠습니까?\n지급·반납 이력은 변경되지 않습니다.`)) return;
      state.busy = true;
      try {
        const ops = changed.map(u => ['update','units',u.id, {status:target, companyId:null}]);
        // Firestore batches are limited; keep each write under 500 operations.
        for(let i=0;i<ops.length;i+=400) await DB.write(ops.slice(i,i+400));
        state.selected.clear();
        window.toast(`${changed.length}대 상태변경 완료`);
      } catch(err) { console.error(err); window.toast('상태변경 실패: 권한 및 네트워크를 확인하세요.'); }
      finally { state.busy=false; refreshPanel(); }
    }
  };
  window.unitBlock = function(category) {
    const base = original.apply(this,arguments);
    if(!category || category.tracking !== 'unit') return base;
    return panel(category) + base;
  };
  window.SAFETY_GEAR_FEATURE_VERSION = '3.5.0';
  const watermark = 'Update version 3.5.0, made by 윤강호';
  function updateWatermark() {
    document.querySelectorAll('body *').forEach(el => {
      if (el.children.length === 0 && /^Update version 3\.[0-9.]+, made by 윤강호$/.test(el.textContent.trim())) el.textContent = watermark;
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', updateWatermark);
  else updateWatermark();
  new MutationObserver(() => {
    if (document.body) {
      const nodes = document.querySelectorAll('body *');
      for (const el of nodes) {
        if (el.children.length === 0 && /^Update version 3\.[0-9.]+, made by 윤강호$/.test(el.textContent.trim()) && el.textContent !== watermark) el.textContent = watermark;
      }
    }
  }).observe(document.documentElement, {childList:true,subtree:true});
})();
