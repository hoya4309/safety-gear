"use strict";

console.log("[안전장구 v3.1] features-v3.js 로드 완료", new Date().toISOString());
window.SAFETY_GEAR_FEATURE_VERSION = "v3.1.0";

const V3_TABS = [
  ["dash", "대시보드"],
  ["issue", "지급·반납"],
  ["holdings", "전체 지급현황"],
  ["req", "특이사항"],
  ["stock", "장비·재고"],
  ["comp", "협력사"],
  ["users", "사용자 승인"],
  ["export", "엑셀 내보내기"]
];

const v3ReqWaitingAdmin = r => ["접수", "확인대기"].includes(r.status) && r.direction !== "admin_to_partner";
const v3ReqWaitingPartner = r => r.direction === "admin_to_partner" && r.status === "서명대기";
const v3ReqUserSigned = r => r.direction === "admin_to_partner" && r.status === "사용자확인완료";
const v3ReqCompleted = r => ["확인", "확인완료"].includes(r.status);
const v3ReqTag = s => tag(s, {
  "접수": "t-wait",
  "확인대기": "t-wait",
  "서명대기": "t-wait",
  "사용자확인완료": "t-blue",
  "확인": "t-blue",
  "확인완료": "t-ok",
  "반려": "t-gray"
}[s] || "t-gray");

const hasItemHistoryV3 = id => {
  const current = item(id);
  return current?.hasIssueHistory === true || S.iss.some(issue =>
    (issue.lines || []).some(line => line.itemId === id)
  );
};

adminView = function () {
  const cnt = {
    issue: S.iss.filter(i => i.status === "pending").length,
    req: S.reqs.filter(r => v3ReqWaitingAdmin(r) || v3ReqWaitingPartner(r) || v3ReqUserSigned(r)).length,
    users: pendingUsers().filter(canApprove).length
  };

  if (!V3_TABS.some(([key]) => key === view.tab)) view.tab = "dash";

  const screens = {
    dash,
    issue: issueTab,
    holdings: holdingsTabV3,
    req: reqTabV3,
    stock: stockTab,
    comp: compTab,
    users: usersTab,
    export: exportTab
  };

  return topBar() + `
    <div class="tabs">
      ${V3_TABS.map(([key, name]) => `
        <button class="${view.tab === key ? "on" : ""}" onclick="setView({tab:'${key}'})">
          ${name}${cnt[key] ? `<span class="n">${cnt[key]}</span>` : ""}
        </button>
      `).join("")}
    </div>
    <main>${screens[view.tab]()}</main>
  `;
};

let currentHoldingRowsV3 = [];

function holdingRowsV3() {
  const rows = [];

  S.iss.forEach(issue => {
    (issue.lines || []).forEach(line => {
      const currentCategory = cat(line.catId);
      const currentItem = item(line.itemId);

      rows.push({
        issueId: issue.id,
        no: issue.no || "",
        date: issue.date || "",
        companyId: issue.companyId || "",
        companyName: comp(issue.companyId)?.name || "(삭제된 협력사)",
        catId: line.catId || "",
        catName: currentCategory?.name || line.catName || "(삭제된 장비)",
        catIcon: currentCategory?.icon || "📦",
        catOrder: currentCategory?.order ?? 9999,
        itemId: line.itemId || "",
        itemName: currentItem?.name || line.itemName || "(삭제된 품목)",
        itemOrder: currentItem?.order ?? 9999,
        serial: line.serial || unit(line.unitId)?.serial || "",
        qty: Number(line.qty) || 0,
        returned: Number(line.returned) || 0,
        lost: Number(line.lost) || 0,
        holding: out(line),
        status: issue.status || "",
        signer: issue.signer || "",
        signedAt: issue.signedAt || ""
      });
    });
  });

  return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function buildHoldingSummaryV3(rows) {
  const categoryMap = new Map();

  rows.forEach(row => {
    const categoryKey = row.catId || `deleted-category:${row.catName}`;
    if (!categoryMap.has(categoryKey)) {
      categoryMap.set(categoryKey, {
        catId: row.catId,
        catName: row.catName,
        catIcon: row.catIcon,
        catOrder: row.catOrder,
        items: new Map(),
        total: { qty: 0, returned: 0, lost: 0, holding: 0 }
      });
    }

    const categoryGroup = categoryMap.get(categoryKey);
    const itemKey = row.itemId || `deleted-item:${row.itemName}`;

    if (!categoryGroup.items.has(itemKey)) {
      categoryGroup.items.set(itemKey, {
        itemId: row.itemId,
        itemName: row.itemName,
        itemOrder: row.itemOrder,
        rows: [],
        total: { qty: 0, returned: 0, lost: 0, holding: 0 }
      });
    }

    const itemGroup = categoryGroup.items.get(itemKey);
    itemGroup.rows.push(row);
    itemGroup.total.qty += row.qty;
    itemGroup.total.returned += row.returned;
    itemGroup.total.lost += row.lost;
    itemGroup.total.holding += row.holding;

    categoryGroup.total.qty += row.qty;
    categoryGroup.total.returned += row.returned;
    categoryGroup.total.lost += row.lost;
    categoryGroup.total.holding += row.holding;
  });

  const categories = [...categoryMap.values()].sort((a, b) =>
    a.catOrder - b.catOrder || String(a.catName).localeCompare(String(b.catName))
  );

  categories.forEach(group => {
    group.itemGroups = [...group.items.values()].sort((a, b) =>
      a.itemOrder - b.itemOrder || String(a.itemName).localeCompare(String(b.itemName))
    );
  });

  const grandTotal = rows.reduce((total, row) => {
    total.qty += row.qty;
    total.returned += row.returned;
    total.lost += row.lost;
    total.holding += row.holding;
    return total;
  }, { qty: 0, returned: 0, lost: 0, holding: 0 });

  return { categories, grandTotal };
}

function holdingExportRowsV3(rows) {
  return rows.map(row => ({
    "지급번호": row.no,
    "지급일": day(row.date),
    "협력사": row.companyName,
    "장비": row.catName,
    "품목": row.itemName,
    "시리얼": row.serial,
    "지급수량": row.qty,
    "반납수량": row.returned,
    "분실수량": row.lost,
    "현재 보유수량": row.holding,
    "서명상태": row.status === "signed" ? "완료" : "대기",
    "서명자": row.signer,
    "서명일시": row.signedAt
  }));
}

function holdingSummaryExportRowsV3(rows) {
  const { categories, grandTotal } = buildHoldingSummaryV3(rows);
  const result = [];

  categories.forEach(categoryGroup => {
    categoryGroup.itemGroups.forEach(itemGroup => {
      result.push({
        "구분": "품목",
        "장비": categoryGroup.catName,
        "품목": itemGroup.itemName,
        "지급수량": itemGroup.total.qty,
        "반납수량": itemGroup.total.returned,
        "분실수량": itemGroup.total.lost,
        "현재 보유수량": itemGroup.total.holding
      });
    });

    result.push({
      "구분": "장비 소계",
      "장비": categoryGroup.catName,
      "품목": "",
      "지급수량": categoryGroup.total.qty,
      "반납수량": categoryGroup.total.returned,
      "분실수량": categoryGroup.total.lost,
      "현재 보유수량": categoryGroup.total.holding
    });
  });

  result.push({
    "구분": "전체 총계",
    "장비": "",
    "품목": "",
    "지급수량": grandTotal.qty,
    "반납수량": grandTotal.returned,
    "분실수량": grandTotal.lost,
    "현재 보유수량": grandTotal.holding
  });

  return result;
}

function holdingsTabV3() {
  const keyword = String(view.holdQ || "").trim().toLowerCase();

  const filteredRows = holdingRowsV3().filter(row => {
    if (view.holdComp && row.companyId !== view.holdComp) return false;
    if (view.holdCat && row.catId !== view.holdCat) return false;
    if (view.holdState === "holding" && row.holding <= 0) return false;
    if (view.holdState === "closed" && row.holding > 0) return false;
    if (view.holdState === "lost" && row.lost <= 0) return false;
    if (view.holdSign === "pending" && row.status !== "pending") return false;
    if (view.holdSign === "signed" && row.status !== "signed") return false;

    if (keyword) {
      const text = [row.no, row.companyName, row.catName, row.itemName, row.serial, row.signer]
        .join(" ").toLowerCase();
      if (!text.includes(keyword)) return false;
    }
    return true;
  });

  currentHoldingRowsV3 = filteredRows;
  const { categories, grandTotal } = buildHoldingSummaryV3(filteredRows);

  const summaryRows = categories.map(categoryGroup => {
    const itemRows = categoryGroup.itemGroups.map(itemGroup => `
      <tr>
        <td>${categoryGroup.catIcon} ${esc(categoryGroup.catName)}</td>
        <td>${esc(itemGroup.itemName)}</td>
        <td class="r">${itemGroup.total.qty}</td>
        <td class="r">${itemGroup.total.returned}</td>
        <td class="r">${itemGroup.total.lost}</td>
        <td class="r"><b>${itemGroup.total.holding}</b></td>
      </tr>
    `).join("");

    return itemRows + `
      <tr style="background:var(--blueb);color:var(--blue);border-top:2px solid #bdcaff">
        <td colspan="2"><b>${categoryGroup.catIcon} ${esc(categoryGroup.catName)} 소계</b></td>
        <td class="r"><b>${categoryGroup.total.qty}</b></td>
        <td class="r"><b>${categoryGroup.total.returned}</b></td>
        <td class="r"><b>${categoryGroup.total.lost}</b></td>
        <td class="r"><b>${categoryGroup.total.holding}</b></td>
      </tr>
    `;
  }).join("");

  const detailRows = categories.map(categoryGroup => {
    const sections = categoryGroup.itemGroups.map(itemGroup => {
      const rows = [...itemGroup.rows]
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        .map(row => `
          <tr>
            <td>${esc(row.no)}</td><td>${esc(day(row.date))}</td><td>${esc(row.companyName)}</td>
            <td>${esc(row.catName)}</td><td>${esc(row.itemName)}</td><td>${esc(row.serial || "-")}</td>
            <td class="r">${row.qty}</td><td class="r">${row.returned}</td><td class="r">${row.lost}</td>
            <td class="r"><b>${row.holding}</b></td>
            <td>${row.status === "signed" ? tag("완료", "t-ok") : tag("대기", "t-wait")}</td>
            <td class="r"><button class="sm" onclick="issDetail('${row.issueId}')">상세</button></td>
          </tr>
        `).join("");

      return rows + `
        <tr class="grp">
          <td colspan="6">└ ${esc(itemGroup.itemName)} 품목 소계</td>
          <td class="r"><b>${itemGroup.total.qty}</b></td>
          <td class="r"><b>${itemGroup.total.returned}</b></td>
          <td class="r"><b>${itemGroup.total.lost}</b></td>
          <td class="r"><b>${itemGroup.total.holding}</b></td><td colspan="2"></td>
        </tr>
      `;
    }).join("");

    return sections + `
      <tr style="background:var(--blueb);color:var(--blue);border-top:3px solid #9db1ff">
        <td colspan="6"><b>${categoryGroup.catIcon} ${esc(categoryGroup.catName)} 장비 소계</b></td>
        <td class="r"><b>${categoryGroup.total.qty}</b></td>
        <td class="r"><b>${categoryGroup.total.returned}</b></td>
        <td class="r"><b>${categoryGroup.total.lost}</b></td>
        <td class="r"><b>${categoryGroup.total.holding}</b></td><td colspan="2"></td>
      </tr>
    `;
  }).join("");

  return `
    <div class="grid kpis" style="margin-bottom:16px">
      ${[
        ["전체 지급수량", grandTotal.qty],
        ["전체 반납수량", grandTotal.returned],
        ["전체 분실수량", grandTotal.lost],
        ["전체 보유수량", grandTotal.holding]
      ].map(([label, value]) => `<div class="card kpi"><div class="l">${label}</div><div class="v">${value}</div><div class="h">현재 조회조건 기준</div></div>`).join("")}
    </div>

    <div class="card">
      <h3>📊 전체 업체 지급현황
        <span class="r"><button class="sm" onclick="xlsx('전체업체_지급현황',{'장비품목별집계':holdingSummaryExportRowsV3(currentHoldingRowsV3),'상세지급이력':holdingExportRowsV3(currentHoldingRowsV3)})">⬇ 엑셀</button></span>
      </h3>
      <div class="row" style="margin-bottom:12px">
        <select style="width:auto" onchange="view.holdComp=this.value;render()"><option value="">전체 협력사</option>${comps().map(c => `<option value="${c.id}" ${view.holdComp === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
        <select style="width:auto" onchange="view.holdCat=this.value;render()"><option value="">전체 장비</option>${cats().map(c => `<option value="${c.id}" ${view.holdCat === c.id ? "selected" : ""}>${c.icon} ${esc(c.name)}</option>`).join("")}</select>
        <select style="width:auto" onchange="view.holdState=this.value;render()"><option value="">전체 보유상태</option><option value="holding" ${view.holdState === "holding" ? "selected" : ""}>보유중</option><option value="closed" ${view.holdState === "closed" ? "selected" : ""}>반납·종결</option><option value="lost" ${view.holdState === "lost" ? "selected" : ""}>분실 포함</option></select>
        <select style="width:auto" onchange="view.holdSign=this.value;render()"><option value="">전체 서명상태</option><option value="pending" ${view.holdSign === "pending" ? "selected" : ""}>서명대기</option><option value="signed" ${view.holdSign === "signed" ? "selected" : ""}>서명완료</option></select>
        <input style="flex:1;min-width:200px" placeholder="업체·품목·시리얼·지급번호 검색" value="${esc(view.holdQ || "")}" onchange="view.holdQ=this.value;render()">
        <button class="sm" onclick="view.holdComp='';view.holdCat='';view.holdState='';view.holdSign='';view.holdQ='';render()">초기화</button>
      </div>
    </div>

    <div class="card"><h3>📦 장비·품목별 집계</h3>
      ${filteredRows.length ? `<div class="tw"><table><tr><th>장비</th><th>품목</th><th class="r">지급</th><th class="r">반납</th><th class="r">분실</th><th class="r">보유</th></tr>${summaryRows}<tr style="background:var(--ink);color:#fff"><td colspan="2"><b>전체 총계</b></td><td class="r"><b>${grandTotal.qty}</b></td><td class="r"><b>${grandTotal.returned}</b></td><td class="r"><b>${grandTotal.lost}</b></td><td class="r"><b>${grandTotal.holding}</b></td></tr></table></div>` : `<div class="empty">조건에 해당하는 지급현황이 없습니다</div>`}
    </div>

    <div class="card"><h3>📋 상세 지급이력 <span class="muted">${filteredRows.length}개 지급항목</span></h3>
      ${filteredRows.length ? `<div class="tw"><table><tr><th>지급번호</th><th>지급일</th><th>협력사</th><th>장비</th><th>품목</th><th>시리얼</th><th class="r">지급</th><th class="r">반납</th><th class="r">분실</th><th class="r">보유</th><th>서명</th><th></th></tr>${detailRows}<tr style="background:var(--ink);color:#fff"><td colspan="6"><b>전체 총계</b></td><td class="r"><b>${grandTotal.qty}</b></td><td class="r"><b>${grandTotal.returned}</b></td><td class="r"><b>${grandTotal.lost}</b></td><td class="r"><b>${grandTotal.holding}</b></td><td colspan="2"></td></tr></table></div>` : `<div class="empty">조건에 해당하는 지급현황이 없습니다</div>`}
    </div>
  `;
}

const originalSubmitIssueV3 = submitIssue;
submitIssue = async function (btn) {
  const companyId = $("#ic").value;
  if (!companyId) return toast("받는 협력사를 선택하세요");

  const lines = [];
  $$("input[data-unit]:checked").forEach(i => lines.push({ catId: i.dataset.cat, itemId: i.dataset.item, unitId: i.dataset.unit, qty: 1 }));
  $$("input[data-q]").forEach(i => {
    const q = Math.floor(Number(i.value) || 0);
    if (q > 0) lines.push({ catId: i.dataset.cat, itemId: i.dataset.item, unitId: null, qty: q });
  });
  if (!lines.length) return toast("지급할 장비를 선택하세요");

  const notes = $("#inote").value.trim();
  btn.disabled = true;

  try {
    const no = await DB.tx(async t => {
      const counters = await t.get("meta", "counters") || {};
      const itemDocs = {};
      const unitDocs = {};

      for (const line of lines) {
        if (!itemDocs[line.itemId]) itemDocs[line.itemId] = await t.get("items", line.itemId);
        if (line.unitId && !unitDocs[line.unitId]) unitDocs[line.unitId] = await t.get("units", line.unitId);
      }

      const need = {};
      lines.forEach(line => {
        if (!line.unitId) need[line.itemId] = (need[line.itemId] || 0) + line.qty;
      });

      for (const [id, qty] of Object.entries(need)) {
        if ((itemDocs[id]?.stock || 0) < qty) throw new Error(`${itemDocs[id]?.name || id} 재고가 부족합니다`);
      }
      for (const [id, u] of Object.entries(unitDocs)) {
        if (!u || u.status !== "재고") throw new Error(`${u?.serial || id}은(는) 사용할 수 없습니다`);
      }

      const { nos, patch } = numbering(counters, "지급");
      t.set("meta", "counters", { ...counters, ...patch });
      t.set("iss", DB.newId(), {
        no: nos[0], companyId, date: now(), notes, status: "pending", returns: [], createdBy: ME.name,
        lines: lines.map(line => ({
          lid: uid("l"),
          catId: line.catId,
          catName: cat(line.catId)?.name || "",
          itemId: line.itemId,
          itemName: item(line.itemId)?.name || "",
          unitId: line.unitId,
          serial: line.unitId ? unitDocs[line.unitId].serial : null,
          qty: line.qty,
          returned: 0,
          lost: 0
        }))
      });

      const historyItemIds = new Set(lines.map(line => line.itemId));
      Object.entries(need).forEach(([id, qty]) => t.update("items", id, { stock: DB.inc(-qty), hasIssueHistory: true }));
      historyItemIds.forEach(id => {
        if (!need[id]) t.update("items", id, { hasIssueHistory: true });
      });
      Object.keys(unitDocs).forEach(id => t.update("units", id, { status: "지급", companyId }));
      return nos[0];
    });

    $$("#issueForm [data-keep]").forEach(el => { if (el.type === "checkbox") el.checked = false; else el.value = ""; });
    render();
    toast(`${no} 등록 — ${comp(companyId)?.name || "협력사"}의 서명을 기다립니다`);
  } catch (error) {
    onErr(error);
    btn.disabled = false;
  }
};

async function migrateExistingIssueHistory() {
  if (!isSuper()) return toast("최종 관리자만 실행할 수 있습니다");
  const ids = new Set();
  S.iss.forEach(issue => (issue.lines || []).forEach(line => line.itemId && ids.add(line.itemId)));
  const targets = [...ids].filter(id => item(id) && item(id).hasIssueHistory !== true);
  if (!targets.length) return toast("보완할 기존 지급이력 품목이 없습니다");
  if (!confirm(`기존 지급이력 ${targets.length}개 품목에 잠금을 반영할까요?`)) return;

  try {
    await DB.write(targets.map(id => ["update", "items", id, {
      hasIssueHistory: true,
      historyLockedAt: now(),
      historyLockedBy: AUTH.uid,
      historyLockedByName: ME.name
    }]));
    toast(`${targets.length}개 품목 잠금 반영 완료`);
  } catch (error) { onErr(error); }
}

async function migrateIssueNamesV3() {
  if (!isSuper()) return toast("최종 관리자만 실행할 수 있습니다");
  const targets = [];

  S.iss.forEach(issue => {
    const lines = clone(issue.lines || []);
    let changed = false;

    lines.forEach(line => {
      if (!line.catName && line.catId && cat(line.catId)?.name) { line.catName = cat(line.catId).name; changed = true; }
      if (!line.itemName && line.itemId && item(line.itemId)?.name) { line.itemName = item(line.itemId).name; changed = true; }
      if (!line.serial && line.unitId && unit(line.unitId)?.serial) { line.serial = unit(line.unitId).serial; changed = true; }
    });

    if (changed) targets.push({ id: issue.id, lines });
  });

  if (!targets.length) return toast("보완할 기존 지급이력 명칭이 없습니다");
  if (!confirm(`기존 지급문서 ${targets.length}건에 장비명·품목명·시리얼을 복사할까요?`)) return;

  try {
    await DB.write(targets.map(target => ["update", "iss", target.id, {
      lines: target.lines,
      historyNamesMigratedAt: now(),
      historyNamesMigratedBy: AUTH.uid,
      historyNamesMigratedByName: ME.name
    }]));
    toast(`${targets.length}건의 지급이력 명칭을 보완했습니다`);
  } catch (error) { onErr(error); }
}

updItem = async function (id, patch) {
  if (hasItemHistoryV3(id) && !isSuper() && !Object.keys(patch).every(key => key === "stock")) {
    render();
    return toast("지급이력 품목의 기준정보는 최종 관리자만 수정할 수 있습니다");
  }
  try { await DB.write([["update", "items", id, patch]]); } catch (error) { onErr(error); }
};

delItem = async function (id) {
  const history = hasItemHistoryV3(id);
  const registered = S.units.some(u => u.itemId === id);
  if ((history || registered) && !isSuper()) return toast("지급이력 또는 등록 장비가 있어 최종 관리자만 삭제할 수 있습니다");
  if (!confirm(history ? "지급이력이 있습니다. 최종 관리자 권한으로 삭제할까요?" : "삭제할까요?")) return;

  const ops = [["delete", "items", id]];
  if (isSuper()) S.units.filter(u => u.itemId === id).forEach(u => ops.push(["delete", "units", u.id]));
  try { await DB.write(ops); toast("삭제되었습니다"); } catch (error) { onErr(error); }
};

const originalStockTabV3 = stockTab;
stockTab = function () {
  let html = originalStockTabV3();
  const extra = isSuper() ? `
    <button class="sm" onclick="migrateExistingIssueHistory()">기존 지급이력 잠금 반영</button>
    <button class="sm" onclick="migrateIssueNamesV3()">기존 지급이력 명칭 보완</button>
  ` : "";

  html = html.replace('<button class="dark" onclick="catModal()">', extra + '<button class="dark" onclick="catModal()">');
  html = html.replace(/<input value="([^"]*)" style="max-width:180px" onchange="updItem\('([^']+)',\{name:this\.value\}\)">/g,
    (match, value, id) => `<input value="${value}" style="max-width:180px" ${hasItemHistoryV3(id) && !isSuper() ? "disabled" : ""} onchange="updItem('${id}',{name:this.value})">`);
  html = html.replace(/<input class="num" style="width:110px" type="number" value="([^"]*)" onchange="updItem\('([^']+)',\{price:\+this\.value\}\)">/g,
    (match, value, id) => `<input class="num" style="width:110px" type="number" value="${value}" ${hasItemHistoryV3(id) && !isSuper() ? "disabled" : ""} onchange="updItem('${id}',{price:+this.value})">`);
  return html;
};

delCat = async function (id) {
  if (!isSuper()) return toast("장비 종류 삭제는 최종 관리자만 가능합니다");

  const category = cat(id);
  if (!category) return toast("장비 종류를 찾을 수 없습니다");

  const relatedItems = itemsOf(id);
  const relatedUnits = S.units.filter(currentUnit => currentUnit.catId === id);
  const historyCount = S.iss.reduce((count, issue) =>
    count + (issue.lines || []).filter(line => line.catId === id).length, 0
  );

  const message = [
    `장비 종류: ${category.name}`,
    `소속 품목: ${relatedItems.length}개`,
    `등록 시리얼 장비: ${relatedUnits.length}대`,
    `과거 지급 항목: ${historyCount}건`,
    "",
    "cats, items, units 문서는 삭제되고 과거 iss 및 reqs 이력은 유지됩니다.",
    "계속할까요?"
  ].join("\n");

  if (!confirm(message)) return;
  if (historyCount > 0) {
    const text = prompt('지급이력이 있는 장비입니다. 삭제하려면 "장비삭제"를 입력하세요.', "");
    if (text !== "장비삭제") return toast("장비 종류 삭제가 취소되었습니다");
  }

  const operations = [["delete", "cats", id]];
  relatedItems.forEach(currentItem => operations.push(["delete", "items", currentItem.id]));
  relatedUnits.forEach(currentUnit => operations.push(["delete", "units", currentUnit.id]));

  try {
    await DB.write(operations);
    closeModal();
    toast(`${category.name} 장비 종류가 삭제되었습니다`);
  } catch (error) { onErr(error); }
};

addUnits = async function (cid) {
  const itemId = $("#ui_" + cid).value;
  const values = $("#us_" + cid).value.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
  const unique = new Map();
  values.forEach(serial => unique.set(serial.toUpperCase(), serial));
  const serials = [...unique.values()];

  if (!itemId) return toast("먼저 품목을 추가하세요");
  if (!serials.length) return toast("시리얼 번호를 입력하세요");

  const duplicates = serials.filter(serial => S.units.some(u =>
    String(u.serial).trim().toUpperCase() === serial.toUpperCase()
  ));
  if (duplicates.length) return toast(`이미 등록된 시리얼: ${duplicates.join(", ")}`);

  try {
    await DB.write(serials.map(serial => ["set", "units", DB.newId(), {
      catId: cid, itemId, serial, serialNormalized: serial.toUpperCase(), status: "재고", companyId: null,
      createdAt: now(), createdBy: AUTH.uid, createdByName: ME.name
    }]));
    $("#us_" + cid).value = "";
    view.uOpen = cid;
    render();
    toast(`${serials.length}대 등록`);
  } catch (error) { onErr(error); }
};

function adminReportModal() {
  openModal(`
    <h2>사용자 확인 요청</h2><p class="muted">관리자 상신 후 지정 사용자가 확인 서명합니다.</p>
    <label class="f">협력사</label><select id="ar_company" onchange="adminReportCompanyChanged()"><option value="">선택</option>${comps().map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
    <label class="f">확인 대상 사용자</label><select id="ar_user"><option value="">협력사를 먼저 선택</option></select>
    <label class="f">대상 지급 장비</label><select id="ar_line" onchange="adminReportLineChanged()"><option value="">협력사를 먼저 선택</option></select>
    <label class="f">유형</label><select id="ar_type"><option value="">장비를 먼저 선택</option></select>
    <label class="f">수량</label><input id="ar_qty" type="number" min="1" value="1">
    <label class="f">내용</label><textarea id="ar_desc"></textarea>
    <div class="foot"><button onclick="closeModal()">취소</button><button class="pri" onclick="submitAdminReport(this)">상신</button></div>
  `);
}

function adminReportCompanyChanged() {
  const companyId = $("#ar_company").value;
  const companyUsers = S.users.filter(u => u.status === "approved" && u.role === "partner" && u.companyId === companyId);
  $("#ar_user").innerHTML = '<option value="">선택</option>' + companyUsers.map(u => `<option value="${u.id}">${esc(u.name)} · ${esc(u.email)}</option>`).join("");
  const rows = holdings(companyId);
  $("#ar_line").innerHTML = '<option value="">선택</option>' + rows.map(h => `<option value="${h.is.id}|${h.l.lid}">${esc(h.is.no)} · ${esc(lineText(h.l))} · 보유 ${h.n}</option>`).join("");
}

function adminReportLineChanged() {
  const [issueId, lineId] = ($("#ar_line").value || "|").split("|");
  const line = S.iss.find(x => x.id === issueId)?.lines.find(x => x.lid === lineId);
  const types = cat(line?.catId)?.issueTypes || [];
  $("#ar_type").innerHTML = types.map(type => `<option value="${esc(type)}">${esc(type)}</option>`).join("");
  $("#ar_qty").max = line ? out(line) : 0;
}

async function submitAdminReport(btn) {
  const companyId = $("#ar_company").value;
  const targetUserId = $("#ar_user").value;
  const [issueId, lineId] = ($("#ar_line").value || "|").split("|");
  const type = $("#ar_type").value;
  const desc = $("#ar_desc").value.trim();
  if (!companyId || !targetUserId || !issueId || !type || !desc) return toast("모든 항목을 입력하세요");

  const issue = S.iss.find(x => x.id === issueId);
  const line = issue?.lines.find(x => x.lid === lineId);
  const available = line ? out(line) : 0;
  if (available <= 0) return toast("보유 수량이 없습니다");
  const qty = Math.min(available, Math.max(1, Math.floor(Number($("#ar_qty").value) || 1)));
  const target = user(targetUserId);
  btn.disabled = true;

  try {
    await DB.tx(async t => {
      const counters = await t.get("meta", "counters") || {};
      const numbered = numbering(counters, "신고", 1);
      const createdAt = now();
      t.set("meta", "counters", { ...counters, ...numbered.patch });
      t.set("reqs", DB.newId(), {
        no: numbered.nos[0], companyId, issId: issueId, lid: lineId, catId: line.catId,
        itemId: line.itemId, itemName: line.itemName || item(line.itemId)?.name || "",
        unitId: line.unitId || null, serial: line.serial || null, type, qty, desc,
        direction: "admin_to_partner", status: "서명대기", submittedBy: AUTH.uid,
        submittedByName: ME.name, submittedAt: createdAt, targetUserId,
        targetUserName: target?.name || "", by: ME.name, byUid: AUTH.uid,
        date: createdAt, updatedAt: createdAt
      });
    });
    closeModal();
    toast("사용자 확인 요청을 상신했습니다");
  } catch (error) { onErr(error); btn.disabled = false; }
}

submitReport = async function (btn, keys) {
  const blocks = $$(".rt");
  const desc = $("#rdesc").value.trim();
  if (blocks.some(b => !b.querySelector('input[type="radio"]:checked'))) return toast("모든 장비의 신고 유형을 선택하세요");

  const entries = blocks.map((block, index) => {
    const [issueId, lineId] = keys[index];
    const line = S.iss.find(x => x.id === issueId).lines.find(x => x.lid === lineId);
    const qtyInput = block.querySelector("[data-rq]");
    return {
      companyId: ME.companyId, issId: issueId, lid: lineId, catId: line.catId,
      itemId: line.itemId, itemName: line.itemName || item(line.itemId)?.name || "",
      unitId: line.unitId, serial: line.serial || null,
      type: block.querySelector('input[type="radio"]:checked').value,
      qty: qtyInput ? Math.max(1, Math.min(out(line), Math.floor(Number(qtyInput.value) || 1))) : 1,
      desc, direction: "partner_to_admin", status: "확인대기",
      submittedBy: AUTH.uid, submittedByName: ME.name, by: ME.name, byUid: AUTH.uid
    };
  });

  btn.disabled = true;
  try {
    await DB.tx(async t => {
      const counters = await t.get("meta", "counters") || {};
      const numbered = numbering(counters, "신고", entries.length);
      const createdAt = now();
      t.set("meta", "counters", { ...counters, ...numbered.patch });
      entries.forEach((entry, index) => t.set("reqs", DB.newId(), {
        ...entry, no: numbered.nos[index], date: createdAt, submittedAt: createdAt, updatedAt: createdAt
      }));
    });
    sel = new Set(); closeModal(); render(); toast(`${entries.length}건 상신되었습니다`);
  } catch (error) { onErr(error); btn.disabled = false; }
};

async function bulkConfirmV3(ids) {
  if (!ids.length) return toast("확인할 건을 선택하세요");
  try {
    const [count, deductCount] = await DB.tx(async t => {
      const requests = [];
      const issueDocs = {};
      for (const id of ids) {
        const requestDoc = await t.get("reqs", id);
        if (requestDoc && v3ReqWaitingAdmin(requestDoc)) requests.push(requestDoc);
      }
      for (const requestDoc of requests) {
        if (requestDoc.type === "분실" && !(requestDoc.issId in issueDocs)) issueDocs[requestDoc.issId] = await t.get("iss", requestDoc.issId);
      }

      let deductions = 0;
      for (const requestDoc of requests) {
        let appliedQty = requestDoc.qty;
        if (requestDoc.type === "분실") {
          const line = issueDocs[requestDoc.issId]?.lines.find(x => x.lid === requestDoc.lid);
          if (line) {
            appliedQty = Math.min(appliedQty, out(line));
            line.lost += appliedQty;
            if (line.unitId) t.update("units", line.unitId, { status: "분실" });
          }
        }
        const deduct = Boolean(cat(requestDoc.catId)?.deductTypes?.includes(requestDoc.type));
        if (deduct) deductions++;
        const completedAt = now();
        t.update("reqs", requestDoc.id, {
          status: "확인완료", doneAt: completedAt, doneBy: ME.name,
          confirmedBy: AUTH.uid, confirmedByName: ME.name, confirmedAt: completedAt,
          qty: appliedQty, deduct, amount: deduct ? (item(requestDoc.itemId)?.price || 0) * appliedQty : 0,
          updatedAt: completedAt
        });
      }
      Object.values(issueDocs).forEach(issue => { if (issue) t.update("iss", issue.id, { lines: issue.lines }); });
      return [requests.length, deductions];
    });
    sel = new Set(); render(); toast(`${count}건 확인 완료${deductCount ? ` · 공제 ${deductCount}건` : ""}`);
  } catch (error) { onErr(error); }
}

bulkConfirm = bulkConfirmV3;

async function bulkRejectV3(ids) {
  const targets = ids.map(id => S.reqs.find(r => r.id === id)).filter(r => r && v3ReqWaitingAdmin(r));
  if (!targets.length) return toast("반려할 상신 건이 없습니다");
  const reason = prompt("반려 사유", "");
  if (reason === null) return;
  const completedAt = now();
  try {
    await DB.write(targets.map(r => ["update", "reqs", r.id, {
      status: "반려", doneAt: completedAt, doneBy: ME.name, adminNote: reason,
      confirmedBy: AUTH.uid, confirmedByName: ME.name, confirmedAt: completedAt,
      updatedAt: completedAt
    }]));
    sel = new Set(); render(); toast(`${targets.length}건 반려`);
  } catch (error) { onErr(error); }
}

async function finalizeAdminRequest(id) {
  try {
    await DB.tx(async t => {
      const requestDoc = await t.get("reqs", id);
      if (!requestDoc || !v3ReqUserSigned(requestDoc)) throw new Error("사용자 서명 완료 건이 아닙니다");
      let appliedQty = requestDoc.qty;
      if (requestDoc.type === "분실") {
        const issue = await t.get("iss", requestDoc.issId);
        const line = issue?.lines.find(x => x.lid === requestDoc.lid);
        if (issue && line) {
          appliedQty = Math.min(appliedQty, out(line));
          line.lost += appliedQty;
          t.update("iss", issue.id, { lines: issue.lines });
          if (line.unitId) t.update("units", line.unitId, { status: "분실" });
        }
      }
      const deduct = Boolean(cat(requestDoc.catId)?.deductTypes?.includes(requestDoc.type));
      const completedAt = now();
      t.update("reqs", id, {
        status: "확인완료", qty: appliedQty, deduct,
        amount: deduct ? (item(requestDoc.itemId)?.price || 0) * appliedQty : 0,
        doneAt: completedAt, doneBy: ME.name, finalizedBy: AUTH.uid,
        finalizedByName: ME.name, finalizedAt: completedAt, updatedAt: completedAt
      });
    });
    toast("최종 반영되었습니다");
  } catch (error) { onErr(error); }
}

function reqTabV3() {
  const filters = ["관리자 확인대기", "사용자 서명대기", "사용자 확인완료", "확인완료", "반려", "공제 대상", "전체"];
  if (!filters.includes(view.reqF)) view.reqF = "관리자 확인대기";

  const matches = r => view.reqF === "전체"
    || (view.reqF === "관리자 확인대기" && v3ReqWaitingAdmin(r))
    || (view.reqF === "사용자 서명대기" && v3ReqWaitingPartner(r))
    || (view.reqF === "사용자 확인완료" && v3ReqUserSigned(r))
    || (view.reqF === "확인완료" && v3ReqCompleted(r))
    || (view.reqF === "공제 대상" && v3ReqCompleted(r) && r.deduct)
    || r.status === view.reqF;

  const list = S.reqs.filter(r => matches(r) && (!view.reqCat || r.catId === view.reqCat) && (!view.reqComp || r.companyId === view.reqComp)).sort(byDate);

  return `<div class="card"><h3>⚠️ 특이사항<span class="r"><button class="sm pri" onclick="adminReportModal()">＋ 사용자 확인 요청</button></span></h3>
    <div class="row" style="margin-bottom:12px">${filters.map(f => `<button class="sm ${view.reqF === f ? "dark" : ""}" onclick="view.reqF='${f}';render()">${f}</button>`).join("")}</div>
    ${list.length ? `<div class="tw"><table><tr><th>일자</th><th>방향</th><th>협력사</th><th>장비</th><th>유형/수량</th><th>내용</th><th>상태</th><th></th></tr>${list.map(r => `<tr><td>${day(r.date)}</td><td>${r.direction === "admin_to_partner" ? "관리자→사용자" : "사용자→관리자"}</td><td>${esc(comp(r.companyId)?.name || "")}</td><td>${lineName(r, 1)}</td><td>${typeTag(r.type)} ×${r.qty}</td><td>${esc(r.desc || "")}</td><td>${v3ReqTag(r.status)}</td><td class="r">${v3ReqWaitingAdmin(r) ? `<button class="sm dark" onclick="bulkConfirmV3(['${r.id}'])">승인</button><button class="sm" onclick="bulkRejectV3(['${r.id}'])">반려</button>` : v3ReqUserSigned(r) ? `<button class="sm pri" onclick="finalizeAdminRequest('${r.id}')">최종 반영</button>` : ""}</td></tr>`).join("")}</table></div>` : '<div class="empty">해당 내역이 없습니다</div>'}
  </div>`;
}

function setupReqSigV3(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const context = canvas.getContext("2d");
  context.scale(dpr, dpr);
  context.lineWidth = 2.6;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = "#111";
  let drawing = false;
  canvas.dataset.drawn = "";

  canvas.onpointerdown = event => {
    drawing = true;
    canvas.setPointerCapture(event.pointerId);
    context.beginPath();
    context.moveTo(event.offsetX, event.offsetY);
  };
  canvas.onpointermove = event => {
    if (!drawing) return;
    context.lineTo(event.offsetX, event.offsetY);
    context.stroke();
    if (!canvas.dataset.drawn) canvas.dataset.drawn = "1";
    chkReqSignV3();
  };
  canvas.onpointerup = canvas.onpointercancel = () => { drawing = false; };
}

function partnerReqSignModal(id) {
  const requestDoc = S.reqs.find(x => x.id === id);
  if (!requestDoc || !v3ReqWaitingPartner(requestDoc) || requestDoc.targetUserId !== AUTH.uid) return toast("확인 권한이 없습니다");

  openModal(`<h2>특이사항 확인 및 서명</h2>
    <div class="guide">${lineName(requestDoc, 1)} · ${esc(requestDoc.type)} ×${requestDoc.qty}\n${esc(requestDoc.desc || "")}</div>
    <label class="f"><input type="checkbox" id="rs_ok" onchange="chkReqSignV3()"> 위 내용을 확인했습니다.</label>
    <label class="f">확인자</label><input id="rs_name" value="${esc(ME.name)}" oninput="chkReqSignV3()">
    <label class="f">서명</label><canvas class="sig" id="rs_sig"></canvas>
    <div class="foot"><button onclick="closeModal()">나중에</button><button class="pri" id="rs_btn" disabled onclick="submitPartnerReqSign('${id}')">확인 서명</button></div>`);
  setupReqSigV3($("#rs_sig"));
}

function chkReqSignV3() {
  const button = $("#rs_btn");
  if (button) button.disabled = !($("#rs_ok")?.checked && $("#rs_name")?.value.trim() && $("#rs_sig")?.dataset.drawn);
}

async function submitPartnerReqSign(id) {
  const canvas = $("#rs_sig");
  const output = document.createElement("canvas");
  output.width = 400;
  output.height = Math.round(400 * canvas.height / canvas.width);
  output.getContext("2d").drawImage(canvas, 0, 0, output.width, output.height);
  const completedAt = now();

  try {
    await DB.write([["update", "reqs", id, {
      status: "사용자확인완료",
      confirmedBy: AUTH.uid,
      confirmedByName: $("#rs_name").value.trim(),
      confirmedAt: completedAt,
      confirmSig: output.toDataURL("image/png"),
      updatedAt: completedAt
    }]]);
    closeModal();
    toast("확인 서명이 완료되었습니다");
  } catch (error) { onErr(error); }
}

const originalPartnerViewV3 = partnerView;
partnerView = function () {
  const html = originalPartnerViewV3();
  const requests = S.reqs.filter(r => v3ReqWaitingPartner(r) && r.targetUserId === AUTH.uid).sort(byDate);
  if (!requests.length) return html;

  const block = `<div class="notice"><h3>⚠️ 확인 서명이 필요한 특이사항 ${requests.length}건</h3>${requests.map(r => `<div class="pend"><div><b>${esc(r.no)}</b><div>${lineName(r, 1)} · ${esc(r.type)} ×${r.qty}</div><div class="muted">${esc(r.desc || "")}</div></div><span class="sp"></span><button class="pri" onclick="partnerReqSignModal('${r.id}')">확인하고 서명</button></div>`).join("")}</div>`;
  return html.replace('<main class="narrow">', '<main class="narrow">' + block);
};
