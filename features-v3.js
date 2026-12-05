/* 안전장구 관리 v3 추가 기능
 * 원본 index.html의 마지막 boot() 호출 전에 이 파일을 로드합니다.
 * 기존 컬렉션과 데이터를 유지합니다.
 */
const V3_TABS = [
  ['dash','대시보드'], ['issue','지급·반납'], ['holdings','전체 지급현황'],
  ['req','특이사항'], ['stock','장비·재고'], ['comp','협력사'],
  ['users','사용자 승인'], ['export','엑셀 내보내기']
];
const v3ReqWaitingAdmin = r => ['접수','확인대기'].includes(r.status) && r.direction !== 'admin_to_partner';
const v3ReqWaitingPartner = r => r.direction === 'admin_to_partner' && r.status === '서명대기';
const v3ReqUserSigned = r => r.direction === 'admin_to_partner' && r.status === '사용자확인완료';
const v3ReqCompleted = r => ['확인','확인완료'].includes(r.status);
const v3ReqTag = s => tag(s, {
  '접수':'t-wait','확인대기':'t-wait','서명대기':'t-wait','사용자확인완료':'t-blue',
  '확인':'t-blue','확인완료':'t-ok','반려':'t-gray'
}[s] || 't-gray');
const hasItemHistory = id => item(id)?.hasIssueHistory === true || S.iss.some(x => (x.lines || []).some(l => l.itemId === id));

adminView = function() {
  const cnt = {
    issue: S.iss.filter(i => i.status === 'pending').length,
    req: S.reqs.filter(r => v3ReqWaitingAdmin(r) || v3ReqWaitingPartner(r) || v3ReqUserSigned(r)).length,
    users: pendingUsers().filter(canApprove).length
  };
  if (!V3_TABS.some(([k]) => k === view.tab)) view.tab = 'dash';
  const screens = { dash, issue: issueTab, holdings: holdingsTab, req: reqTab, stock: stockTab, comp: compTab, users: usersTab, export: exportTab };
  return topBar() + `<div class="tabs">${V3_TABS.map(([k,n]) => `<button class="${view.tab===k?'on':''}" onclick="setView({tab:'${k}'})">${n}${cnt[k]?`<span class="n">${cnt[k]}</span>`:''}</button>`).join('')}</div><main>${screens[view.tab]()}</main>`;
};

let currentHoldingRows = [];
function holdingRowsV3() {
  const rows=[];
  S.iss.forEach(is => (is.lines||[]).forEach(l => rows.push({
    issueId:is.id,no:is.no,date:is.date,companyId:is.companyId,companyName:comp(is.companyId)?.name||'',
    catId:l.catId,catName:cat(l.catId)?.name||'',itemName:item(l.itemId)?.name||l.itemName||'',
    serial:l.serial||unit(l.unitId)?.serial||'',qty:+l.qty||0,returned:+l.returned||0,lost:+l.lost||0,
    holding:out(l),status:is.status,signer:is.signer||'',signedAt:is.signedAt||''
  })));
  return rows.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
}
function holdingExportRowsV3(rows){return rows.map(r=>({'지급번호':r.no,'지급일':day(r.date),'협력사':r.companyName,'장비':r.catName,'품목':r.itemName,'시리얼':r.serial,'지급수량':r.qty,'반납수량':r.returned,'분실수량':r.lost,'현재 보유수량':r.holding,'서명상태':r.status==='signed'?'완료':'대기','서명자':r.signer,'서명일시':r.signedAt}));}
function holdingsTab(){
  const q=String(view.holdQ||'').trim().toLowerCase();
  const list=holdingRowsV3().filter(r=>{
    if(view.holdComp&&r.companyId!==view.holdComp)return false;
    if(view.holdCat&&r.catId!==view.holdCat)return false;
    if(view.holdState==='holding'&&r.holding<=0)return false;
    if(view.holdState==='closed'&&r.holding>0)return false;
    if(view.holdState==='lost'&&r.lost<=0)return false;
    if(view.holdSign==='pending'&&r.status!=='pending')return false;
    if(view.holdSign==='signed'&&r.status!=='signed')return false;
    return !q||[r.no,r.companyName,r.catName,r.itemName,r.serial,r.signer].join(' ').toLowerCase().includes(q);
  });
  currentHoldingRows=list;
  const s=list.reduce((a,r)=>(a.qty+=r.qty,a.returned+=r.returned,a.lost+=r.lost,a.holding+=r.holding,a),{qty:0,returned:0,lost:0,holding:0});
  return `<div class="grid kpis" style="margin-bottom:16px">${[['조회 지급수량',s.qty],['현재 보유수량',s.holding],['반납수량',s.returned],['분실수량',s.lost]].map(([l,v])=>`<div class="card kpi"><div class="l">${l}</div><div class="v">${v}</div></div>`).join('')}</div>
  <div class="card"><h3>📊 전체 업체 지급현황<span class="r"><button class="sm" onclick="xlsx('전체업체_지급현황',{'지급현황':holdingExportRowsV3(currentHoldingRows)})">⬇ 엑셀</button></span></h3>
  <div class="row" style="margin-bottom:12px"><select style="width:auto" onchange="view.holdComp=this.value;render()"><option value="">전체 협력사</option>${comps().map(c=>`<option value="${c.id}" ${view.holdComp===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
  <select style="width:auto" onchange="view.holdCat=this.value;render()"><option value="">전체 장비</option>${cats().map(c=>`<option value="${c.id}" ${view.holdCat===c.id?'selected':''}>${c.icon} ${esc(c.name)}</option>`).join('')}</select>
  <select style="width:auto" onchange="view.holdState=this.value;render()"><option value="">전체 보유상태</option><option value="holding" ${view.holdState==='holding'?'selected':''}>보유중</option><option value="closed" ${view.holdState==='closed'?'selected':''}>반납·종결</option><option value="lost" ${view.holdState==='lost'?'selected':''}>분실 포함</option></select>
  <select style="width:auto" onchange="view.holdSign=this.value;render()"><option value="">전체 서명상태</option><option value="pending" ${view.holdSign==='pending'?'selected':''}>서명대기</option><option value="signed" ${view.holdSign==='signed'?'selected':''}>서명완료</option></select>
  <input style="flex:1;min-width:200px" placeholder="업체·품목·시리얼·지급번호 검색" value="${esc(view.holdQ||'')}" onchange="view.holdQ=this.value;render()"></div>
  ${list.length?`<div class="tw"><table><tr><th>지급번호</th><th>지급일</th><th>협력사</th><th>장비</th><th>품목</th><th>시리얼</th><th class="r">지급</th><th class="r">반납</th><th class="r">분실</th><th class="r">보유</th><th>서명</th><th></th></tr>${list.map(r=>`<tr><td>${esc(r.no)}</td><td>${day(r.date)}</td><td>${esc(r.companyName)}</td><td>${esc(r.catName)}</td><td>${esc(r.itemName)}</td><td>${esc(r.serial||'-')}</td><td class="r">${r.qty}</td><td class="r">${r.returned}</td><td class="r">${r.lost}</td><td class="r"><b>${r.holding}</b></td><td>${r.status==='signed'?tag('완료','t-ok'):tag('대기','t-wait')}</td><td><button class="sm" onclick="issDetail('${r.issueId}')">상세</button></td></tr>`).join('')}</table></div>`:'<div class="empty">조건에 해당하는 지급현황이 없습니다</div>'}</div>`;
}

const originalSubmitIssueV3 = submitIssue;
submitIssue = async function(btn) {
  const companyId=$('#ic').value;if(!companyId)return toast('받는 협력사를 선택하세요');
  const lines=[];
  $$('input[data-unit]:checked').forEach(i=>lines.push({catId:i.dataset.cat,itemId:i.dataset.item,unitId:i.dataset.unit,qty:1}));
  $$('input[data-q]').forEach(i=>{const q=Math.floor(+i.value||0);if(q>0)lines.push({catId:i.dataset.cat,itemId:i.dataset.item,unitId:null,qty:q});});
  if(!lines.length)return toast('지급할 장비를 선택하세요');
  const notes=$('#inote').value.trim();btn.disabled=true;
  try{
    const no=await DB.tx(async t=>{
      const cnt=await t.get('meta','counters')||{},its={},us={};
      for(const l of lines){if(!its[l.itemId])its[l.itemId]=await t.get('items',l.itemId);if(l.unitId&&!us[l.unitId])us[l.unitId]=await t.get('units',l.unitId);}
      const need={};lines.forEach(l=>{if(!l.unitId)need[l.itemId]=(need[l.itemId]||0)+l.qty;});
      for(const[id,q]of Object.entries(need))if((its[id]?.stock||0)<q)throw new Error(`${its[id]?.name} 재고가 부족합니다`);
      for(const[id,u]of Object.entries(us))if(!u||u.status!=='재고')throw new Error(`${u?.serial||id}은(는) 사용할 수 없습니다`);
      const {nos,patch}=numbering(cnt,'지급');t.set('meta','counters',{...cnt,...patch});
      t.set('iss',DB.newId(),{no:nos[0],companyId,date:now(),notes,status:'pending',returns:[],createdBy:ME.name,lines:lines.map(l=>({lid:uid('l'),catId:l.catId,itemId:l.itemId,itemName:item(l.itemId)?.name||'',unitId:l.unitId,serial:l.unitId?us[l.unitId].serial:null,qty:l.qty,returned:0,lost:0}))});
      const historyIds=new Set(lines.map(l=>l.itemId));
      Object.entries(need).forEach(([id,q])=>t.update('items',id,{stock:DB.inc(-q),hasIssueHistory:true}));
      historyIds.forEach(id=>{if(!need[id])t.update('items',id,{hasIssueHistory:true});});
      Object.keys(us).forEach(id=>t.update('units',id,{status:'지급',companyId}));
      return nos[0];
    });
    $$('#issueForm [data-keep]').forEach(el=>el.type==='checkbox'?el.checked=false:el.value='');render();toast(`${no} 등록 — ${comp(companyId)?.name}의 서명을 기다립니다`);
  }catch(e){onErr(e);btn.disabled=false;}
};

async function migrateExistingIssueHistory(){
  if(!isSuper())return toast('최종 관리자만 실행할 수 있습니다');
  const ids=new Set();S.iss.forEach(x=>(x.lines||[]).forEach(l=>l.itemId&&ids.add(l.itemId)));
  const targets=[...ids].filter(id=>item(id)&&item(id).hasIssueHistory!==true);
  if(!targets.length)return toast('보완할 기존 지급이력 품목이 없습니다');
  if(!confirm(`기존 지급이력 ${targets.length}개 품목에 잠금을 반영할까요?`))return;
  try{await DB.write(targets.map(id=>['update','items',id,{hasIssueHistory:true,historyLockedAt:now(),historyLockedBy:AUTH.uid,historyLockedByName:ME.name}]));toast(`${targets.length}개 품목 잠금 반영 완료`);}catch(e){onErr(e);}
}

updItem = async function(id,patch){
  if(hasItemHistory(id)&&!isSuper()&&!Object.keys(patch).every(k=>k==='stock')){render();return toast('지급이력 품목의 기준정보는 최종 관리자만 수정할 수 있습니다');}
  try{await DB.write([['update','items',id,patch]]);}catch(e){onErr(e);}
};
delItem = async function(id){
  const history=hasItemHistory(id),registered=S.units.some(u=>u.itemId===id);
  if((history||registered)&&!isSuper())return toast('지급이력 또는 등록 장비가 있어 최종 관리자만 삭제할 수 있습니다');
  if(!confirm(history?'지급이력이 있습니다. 최종 관리자 권한으로 삭제할까요?':'삭제할까요?'))return;
  const ops=[['delete','items',id]];if(isSuper())S.units.filter(u=>u.itemId===id).forEach(u=>ops.push(['delete','units',u.id]));
  try{await DB.write(ops);toast('삭제되었습니다');}catch(e){onErr(e);}
};

const originalStockTabV3=stockTab;
stockTab=function(){
  const html=originalStockTabV3();
  const extra=isSuper()?`<button class="sm" onclick="migrateExistingIssueHistory()">기존 지급이력 잠금 반영</button>`:'';
  return html.replace('<button class="dark" onclick="catModal()">',extra+'<button class="dark" onclick="catModal()">')
    .replace(/<input value="([^"]*)" style="max-width:180px" onchange="updItem\('([^']+)',\{name:this\.value\}\)">/g,(m,n,id)=>`<input value="${n}" style="max-width:180px" ${hasItemHistory(id)&&!isSuper()?'disabled':''} onchange="updItem('${id}',{name:this.value})">`)
    .replace(/<input class="num" style="width:110px" type="number" value="([^"]*)" onchange="updItem\('([^']+)',\{price:\+this\.value\}\)">/g,(m,v,id)=>`<input class="num" style="width:110px" type="number" value="${v}" ${hasItemHistory(id)&&!isSuper()?'disabled':''} onchange="updItem('${id}',{price:+this.value})">`);
};

addUnits = async function(cid){
  const itemId=$('#ui_'+cid).value;const vals=$('#us_'+cid).value.split(/[\n,]+/).map(s=>s.trim()).filter(Boolean);const map=new Map();vals.forEach(s=>map.set(s.toUpperCase(),s));const serials=[...map.values()];
  if(!itemId)return toast('먼저 품목을 추가하세요');if(!serials.length)return toast('시리얼 번호를 입력하세요');
  const dup=serials.filter(s=>S.units.some(u=>String(u.serial).trim().toUpperCase()===s.toUpperCase()));if(dup.length)return toast(`이미 등록된 시리얼: ${dup.join(', ')}`);
  try{await DB.write(serials.map(serial=>['set','units',DB.newId(),{catId:cid,itemId,serial,serialNormalized:serial.toUpperCase(),status:'재고',companyId:null,createdAt:now(),createdBy:AUTH.uid,createdByName:ME.name}]));$('#us_'+cid).value='';view.uOpen=cid;render();toast(`${serials.length}대 등록`);}catch(e){onErr(e);}
};

function adminReportModal(){
  openModal(`<h2>사용자 확인 요청</h2><p class="muted">관리자 상신 후 지정 사용자가 확인 서명합니다.</p><label class="f">협력사</label><select id="ar_company" onchange="adminReportCompanyChanged()"><option value="">선택</option>${comps().map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select><label class="f">확인 대상 사용자</label><select id="ar_user"><option value="">협력사를 먼저 선택</option></select><label class="f">대상 지급 장비</label><select id="ar_line" onchange="adminReportLineChanged()"><option value="">협력사를 먼저 선택</option></select><label class="f">유형</label><select id="ar_type"><option value="">장비를 먼저 선택</option></select><label class="f">수량</label><input id="ar_qty" type="number" min="1" value="1"><label class="f">내용</label><textarea id="ar_desc"></textarea><div class="foot"><button onclick="closeModal()">취소</button><button class="pri" onclick="submitAdminReport(this)">상신</button></div>`);
}
function adminReportCompanyChanged(){
  const cid=$('#ar_company').value;const us=S.users.filter(u=>u.status==='approved'&&u.role==='partner'&&u.companyId===cid);$('#ar_user').innerHTML='<option value="">선택</option>'+us.map(u=>`<option value="${u.id}">${esc(u.name)} · ${esc(u.email)}</option>`).join('');
  const hs=holdings(cid);$('#ar_line').innerHTML='<option value="">선택</option>'+hs.map(h=>`<option value="${h.is.id}|${h.l.lid}">${esc(h.is.no)} · ${esc(lineText(h.l))} · 보유 ${h.n}</option>`).join('');
}
function adminReportLineChanged(){const [iid,lid]=($('#ar_line').value||'|').split('|');const l=S.iss.find(x=>x.id===iid)?.lines.find(x=>x.lid===lid);const ts=cat(l?.catId)?.issueTypes||[];$('#ar_type').innerHTML=ts.map(x=>`<option>${esc(x)}</option>`).join('');$('#ar_qty').max=l?out(l):0;}
async function submitAdminReport(btn){
  const companyId=$('#ar_company').value,targetUserId=$('#ar_user').value,[issId,lid]=($('#ar_line').value||'|').split('|'),type=$('#ar_type').value,desc=$('#ar_desc').value.trim();
  if(!companyId||!targetUserId||!issId||!type||!desc)return toast('모든 항목을 입력하세요');const is=S.iss.find(x=>x.id===issId),l=is?.lines.find(x=>x.lid===lid),available=l?out(l):0;if(available<=0)return toast('보유 수량이 없습니다');const qty=Math.min(available,Math.max(1,Math.floor(+$('#ar_qty').value||1))),target=user(targetUserId);btn.disabled=true;
  try{await DB.tx(async t=>{const cnt=await t.get('meta','counters')||{},x=numbering(cnt,'신고',1),dt=now();t.set('meta','counters',{...cnt,...x.patch});t.set('reqs',DB.newId(),{no:x.nos[0],companyId,issId,lid,catId:l.catId,itemId:l.itemId,itemName:l.itemName||item(l.itemId)?.name||'',unitId:l.unitId||null,serial:l.serial||null,type,qty,desc,direction:'admin_to_partner',status:'서명대기',submittedBy:AUTH.uid,submittedByName:ME.name,submittedAt:dt,targetUserId,targetUserName:target?.name||'',by:ME.name,byUid:AUTH.uid,date:dt,updatedAt:dt});});closeModal();toast('사용자 확인 요청을 상신했습니다');}catch(e){onErr(e);btn.disabled=false;}
}

const originalSubmitReportV3=submitReport;
submitReport=async function(btn,keys){
  const blocks=$$('.rt'),desc=$('#rdesc').value.trim();if(blocks.some(b=>!b.querySelector('input[type=radio]:checked')))return toast('모든 장비의 신고 유형을 선택하세요');
  const entries=blocks.map((b,i)=>{const[issId,lid]=keys[i],l=S.iss.find(x=>x.id===issId).lines.find(x=>x.lid===lid),q=b.querySelector('[data-rq]');return{companyId:ME.companyId,issId,lid,catId:l.catId,itemId:l.itemId,itemName:l.itemName||item(l.itemId)?.name||'',unitId:l.unitId,serial:l.serial||null,type:b.querySelector('input[type=radio]:checked').value,qty:q?Math.max(1,Math.min(out(l),Math.floor(+q.value||1))):1,desc,direction:'partner_to_admin',status:'확인대기',submittedBy:AUTH.uid,submittedByName:ME.name,by:ME.name,byUid:AUTH.uid};});btn.disabled=true;
  try{await DB.tx(async t=>{const cnt=await t.get('meta','counters')||{},x=numbering(cnt,'신고',entries.length),dt=now();t.set('meta','counters',{...cnt,...x.patch});entries.forEach((e,i)=>t.set('reqs',DB.newId(),{...e,no:x.nos[i],date:dt,submittedAt:dt,updatedAt:dt}));});sel=new Set();closeModal();render();toast(`${entries.length}건 상신되었습니다`);}catch(e){onErr(e);btn.disabled=false;}
};

async function bulkConfirmV3(ids){
  if(!ids.length)return toast('확인할 건을 선택하세요');
  try{const [n,d]=await DB.tx(async t=>{const rs=[],docs={};for(const id of ids){const r=await t.get('reqs',id);if(r&&v3ReqWaitingAdmin(r))rs.push(r);}for(const r of rs)if(r.type==='분실'&&!(r.issId in docs))docs[r.issId]=await t.get('iss',r.issId);let dc=0;for(const r of rs){let q=r.qty;const c=cat(r.catId);if(r.type==='분실'){const l=docs[r.issId]?.lines.find(x=>x.lid===r.lid);if(l){q=Math.min(q,out(l));l.lost+=q;if(l.unitId)t.update('units',l.unitId,{status:'분실'});}}const deduct=!!c?.deductTypes?.includes(r.type);if(deduct)dc++;const dt=now();t.update('reqs',r.id,{status:'확인완료',doneAt:dt,doneBy:ME.name,confirmedBy:AUTH.uid,confirmedByName:ME.name,confirmedAt:dt,qty:q,deduct,amount:deduct?(item(r.itemId)?.price||0)*q:0,updatedAt:dt});}Object.values(docs).forEach(x=>x&&t.update('iss',x.id,{lines:x.lines}));return[rs.length,dc];});sel=new Set();render();toast(`${n}건 확인 완료${d?` · 공제 ${d}건`:''}`);}catch(e){onErr(e);}
}
bulkConfirm=bulkConfirmV3;

async function finalizeAdminRequest(id){
  try{await DB.tx(async t=>{const r=await t.get('reqs',id);if(!r||!v3ReqUserSigned(r))throw new Error('사용자 서명 완료 건이 아닙니다');let q=r.qty;if(r.type==='분실'){const is=await t.get('iss',r.issId),l=is?.lines.find(x=>x.lid===r.lid);if(is&&l){q=Math.min(q,out(l));l.lost+=q;t.update('iss',is.id,{lines:is.lines});if(l.unitId)t.update('units',l.unitId,{status:'분실'});}}const deduct=!!cat(r.catId)?.deductTypes?.includes(r.type),dt=now();t.update('reqs',id,{status:'확인완료',qty:q,deduct,amount:deduct?(item(r.itemId)?.price||0)*q:0,doneAt:dt,doneBy:ME.name,finalizedBy:AUTH.uid,finalizedByName:ME.name,finalizedAt:dt,updatedAt:dt});});toast('최종 반영되었습니다');}catch(e){onErr(e);}
}

reqTab=function(){
  const filters=['관리자 확인대기','사용자 서명대기','사용자 확인완료','확인완료','반려','공제 대상','전체'];if(!filters.includes(view.reqF))view.reqF='관리자 확인대기';
  const match=r=>view.reqF==='전체'||(view.reqF==='관리자 확인대기'&&v3ReqWaitingAdmin(r))||(view.reqF==='사용자 서명대기'&&v3ReqWaitingPartner(r))||(view.reqF==='사용자 확인완료'&&v3ReqUserSigned(r))||(view.reqF==='확인완료'&&v3ReqCompleted(r))||(view.reqF==='공제 대상'&&v3ReqCompleted(r)&&r.deduct)||r.status===view.reqF;
  const list=S.reqs.filter(r=>match(r)&&(!view.reqCat||r.catId===view.reqCat)&&(!view.reqComp||r.companyId===view.reqComp)).sort(byDate);
  return `<div class="card"><h3>⚠️ 특이사항<span class="r"><button class="sm pri" onclick="adminReportModal()">＋ 사용자 확인 요청</button></span></h3><div class="row" style="margin-bottom:12px">${filters.map(f=>`<button class="sm ${view.reqF===f?'dark':''}" onclick="view.reqF='${f}';render()">${f}</button>`).join('')}</div>${list.length?`<div class="tw"><table><tr><th>일자</th><th>방향</th><th>협력사</th><th>장비</th><th>유형/수량</th><th>내용</th><th>상태</th><th></th></tr>${list.map(r=>`<tr><td>${day(r.date)}</td><td>${r.direction==='admin_to_partner'?'관리자→사용자':'사용자→관리자'}</td><td>${esc(comp(r.companyId)?.name||'')}</td><td>${lineName(r,1)}</td><td>${typeTag(r.type)} ×${r.qty}</td><td>${esc(r.desc||'')}</td><td>${v3ReqTag(r.status)}</td><td class="r">${v3ReqWaitingAdmin(r)?`<button class="sm dark" onclick="bulkConfirmV3(['${r.id}'])">승인</button><button class="sm" onclick="bulkReject(['${r.id}'])">반려</button>`:v3ReqUserSigned(r)?`<button class="sm pri" onclick="finalizeAdminRequest('${r.id}')">최종 반영</button>`:''}</td></tr>`).join('')}</table></div>`:'<div class="empty">해당 내역이 없습니다</div>'}</div>`;
};

function partnerReqSignModal(id){
  const r=S.reqs.find(x=>x.id===id);if(!r||!v3ReqWaitingPartner(r)||r.targetUserId!==AUTH.uid)return toast('확인 권한이 없습니다');
  openModal(`<h2>특이사항 확인 및 서명</h2><div class="guide">${lineName(r,1)} · ${esc(r.type)} ×${r.qty}\n${esc(r.desc||'')}</div><label class="f"><input type="checkbox" id="rs_ok" onchange="chkReqSign()"> 위 내용을 확인했습니다.</label><label class="f">확인자</label><input id="rs_name" value="${esc(ME.name)}" oninput="chkReqSign()"><label class="f">서명</label><canvas class="sig" id="rs_sig"></canvas><div class="foot"><button onclick="closeModal()">나중에</button><button class="pri" id="rs_btn" disabled onclick="submitPartnerReqSign('${id}')">확인 서명</button></div>`);setupSig($('#rs_sig'));$('#rs_sig').onpointermove=((old)=>function(e){old.call(this,e);chkReqSign();})($('#rs_sig').onpointermove);
}
function chkReqSign(){const b=$('#rs_btn');if(b)b.disabled=!($('#rs_ok')?.checked&&$('#rs_name')?.value.trim()&&$('#rs_sig')?.dataset.drawn);}
async function submitPartnerReqSign(id){const cv=$('#rs_sig'),t=document.createElement('canvas');t.width=400;t.height=Math.round(400*cv.height/cv.width);t.getContext('2d').drawImage(cv,0,0,t.width,t.height);try{const dt=now();await DB.write([['update','reqs',id,{status:'사용자확인완료',confirmedBy:AUTH.uid,confirmedByName:$('#rs_name').value.trim(),confirmedAt:dt,confirmSig:t.toDataURL('image/png'),updatedAt:dt}]]);closeModal();toast('확인 서명이 완료되었습니다');}catch(e){onErr(e);}}

const originalPartnerViewV3=partnerView;
partnerView=function(){
  const html=originalPartnerViewV3();const rs=S.reqs.filter(r=>v3ReqWaitingPartner(r)&&r.targetUserId===AUTH.uid).sort(byDate);if(!rs.length)return html;
  const block=`<div class="notice"><h3>⚠️ 확인 서명이 필요한 특이사항 ${rs.length}건</h3>${rs.map(r=>`<div class="pend"><div><b>${esc(r.no)}</b><div>${lineName(r,1)} · ${esc(r.type)} ×${r.qty}</div><div class="muted">${esc(r.desc||'')}</div></div><span class="sp"></span><button class="pri" onclick="partnerReqSignModal('${r.id}')">확인하고 서명</button></div>`).join('')}</div>`;
  return html.replace('<main class="narrow">','<main class="narrow">'+block);
};
