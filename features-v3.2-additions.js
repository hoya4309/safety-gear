"use strict";

console.log("[안전장구 v3.2] 소계·총계 및 장비 삭제 기능 로드 완료", new Date().toISOString());
window.SAFETY_GEAR_FEATURE_VERSION = "v3.2.0";

function v32HoldingRows() {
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

function v32BuildSummary(rows) {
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
    const category = categoryMap.get(categoryKey);
    const itemKey = row.itemId || `deleted-item:${row.itemName}`;
    if (!category.items.has(itemKey)) {
      category.items.set(itemKey, {
        itemId: row.itemId,
        itemName: row.itemName,
        itemOrder: row.itemOrder,
        total: { qty: 0, returned: 0, lost: 0, holding: 0 }
      });
    }
    const itemGroup = category.items.get(itemKey);
    itemGroup.total.qty += row.qty;
    itemGroup.total.returned += row.returned;
    itemGroup.total.lost += row.lost;
    itemGroup.total.holding += row.holding;
    category.total.qty += row.qty;
    category.total.returned += row.returned;
    category.total.lost += row.lost;
    category.total.holding += row.holding;
  });

  const categories = [...categoryMap.values()].sort((a, b) =>
    a.catOrder - b.catOrder || String(a.catName).localeCompare(String(b.catName))
  );
  categories.forEach(category => {
    category.itemGroups = [...category.items.values()].sort((a, b) =>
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

function v32SummaryExportRows(rows) {
  const { categories, grandTotal } = v32BuildSummary(rows);
  const output = [];
  categories.forEach(category => {
    category.itemGroups.forEach(itemGroup => {
      output.push({
        "구분": "품목",
        "장비": category.catName,
        "품목": itemGroup.itemName,
        "지급수량": itemGroup.total.qty,
        "반납수량": itemGroup.total.returned,
        "분실수량": itemGroup.total.lost,
        "현재 보유수량": itemGroup.total.holding
      });
    });
    output.push({
      "구분": "장비 소계",
      "장비": category.catName,
      "품목": "",
      "지급수량": category.total.qty,
      "반납수량": category.total.returned,
      "분실수량": category.total.lost,
      "현재 보유수량": category.total.holding
    });
  });
  output.push({
    "구분": "전체 총계",
    "장비": "",
    "품목": "",
    "지급수량": grandTotal.qty,
    "반납수량": grandTotal.returned,
    "분실수량": grandTotal.lost,
    "현재 보유수량": grandTotal.holding
  });
  return output;
}

function v32DetailExportRows(rows) {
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

let v32CurrentHoldingRows = [];

holdingsTabV3 = function () {
  const keyword = String(view.holdQ || "").trim().toLowerCase();
  const rows = v32HoldingRows().filter(row => {
    if (view.holdComp && row.companyId !== view.holdComp) return false;
    if (view.holdCat && row.catId !== view.holdCat) return false;
    if (view.holdState === "holding" && row.holding <= 0) return false;
    if (view.holdState === "closed" && row.holding > 0) return false;
    if (view.holdState === "lost" && row.lost <= 0) return false;
    if (view.holdSign === "pending" && row.status !== "pending") return false;
    if (view.holdSign === "signed" && row.status !== "signed") return false;
    if (keyword) {
      const search = [row.no, row.companyName, row.catName, row.itemName, row.serial, row.signer]
        .join(" ").toLowerCase();
      if (!search.includes(keyword)) return false;
    }
    return true;
  });

  v32CurrentHoldingRows = rows;
  const { categories, grandTotal } = v32BuildSummary(rows);
  const summaryRows = categories.map(category => {
    const itemRows = category.itemGroups.map(itemGroup => `
      <tr>
        <td>${category.catIcon} ${esc(category.catName)}</td>
        <td>${esc(itemGroup.itemName)}</td>
        <td class="r">${itemGroup.total.qty}</td>
        <td class="r">${itemGroup.total.returned}</td>
        <td class="r">${itemGroup.total.lost}</td>
        <td class="r"><b>${itemGroup.total.holding}</b></td>
      </tr>
    `).join("");
    return itemRows + `
      <tr style="background:var(--blueb);color:var(--blue);border-top:2px solid #bdcaff">
        <td colspan="2"><b>${category.catIcon} ${esc(category.catName)} 소계</b></td>
        <td class="r"><b>${category.total.qty}</b></td>
        <td class="r"><b>${category.total.returned}</b></td>
        <td class="r"><b>${category.total.lost}</b></td>
        <td class="r"><b>${category.total.holding}</b></td>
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
      ].map(([label, value]) => `
        <div class="card kpi"><div class="l">${label}</div><div class="v">${value}</div><div class="h">현재 조회조건 기준</div></div>
      `).join("")}
    </div>

    <div class="card">
      <h3>📊 전체 업체 지급현황
        <span class="r"><button class="sm" onclick="xlsx('전체업체_지급현황',{'장비품목별집계':v32SummaryExportRows(v32CurrentHoldingRows),'상세지급이력':v32DetailExportRows(v32CurrentHoldingRows)})">⬇ 엑셀</button></span>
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

    <div class="card"><h3>📦 장비·품목별 소계</h3>
      ${rows.length ? `
        <div class="tw"><table>
          <tr><th>장비</th><th>품목</th><th class="r">지급</th><th class="r">반납</th><th class="r">분실</th><th class="r">보유</th></tr>
          ${summaryRows}
          <tr style="background:var(--ink);color:#fff;border-top:4px solid var(--acc)">
            <td colspan="2"><b>전체 총계</b></td>
            <td class="r"><b>${grandTotal.qty}</b></td><td class="r"><b>${grandTotal.returned}</b></td>
            <td class="r"><b>${grandTotal.lost}</b></td><td class="r"><b>${grandTotal.holding}</b></td>
          </tr>
        </table></div>
      ` : '<div class="empty">조건에 해당하는 지급현황이 없습니다</div>'}
    </div>

    <div class="card"><h3>📋 상세 지급이력 <span class="muted">${rows.length}개 지급항목</span></h3>
      ${rows.length ? `
        <div class="tw"><table>
          <tr><th>지급번호</th><th>지급일</th><th>협력사</th><th>장비</th><th>품목</th><th>시리얼</th><th class="r">지급</th><th class="r">반납</th><th class="r">분실</th><th class="r">보유</th><th>서명</th><th></th></tr>
          ${rows.map(row => `
            <tr><td>${esc(row.no)}</td><td>${day(row.date)}</td><td>${esc(row.companyName)}</td><td>${esc(row.catName)}</td><td>${esc(row.itemName)}</td><td>${esc(row.serial || "-")}</td>
            <td class="r">${row.qty}</td><td class="r">${row.returned}</td><td class="r">${row.lost}</td><td class="r"><b>${row.holding}</b></td>
            <td>${row.status === "signed" ? tag("완료", "t-ok") : tag("대기", "t-wait")}</td><td class="r"><button class="sm" onclick="issDetail('${row.issueId}')">상세</button></td></tr>
          `).join("")}
        </table></div>
      ` : '<div class="empty">조건에 해당하는 지급현황이 없습니다</div>'}
    </div>
  `;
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
    "장비 종류, 소속 품목, 등록 시리얼 장비가 삭제됩니다.",
    "과거 지급이력과 특이사항은 유지됩니다.",
    "계속할까요?"
  ].join("\n");

  if (!confirm(message)) return;
  if (historyCount > 0) {
    const answer = prompt('지급이력이 존재합니다. 삭제하려면 "장비삭제"를 입력하세요.', "");
    if (answer !== "장비삭제") return toast("장비 종류 삭제가 취소되었습니다");
  }

  const operations = [["delete", "cats", id]];
  relatedItems.forEach(currentItem => operations.push(["delete", "items", currentItem.id]));
  relatedUnits.forEach(currentUnit => operations.push(["delete", "units", currentUnit.id]));

  try {
    await DB.write(operations);
    closeModal();
    toast(`${category.name} 장비 종류가 삭제되었습니다`);
  } catch (error) {
    onErr(error);
  }
};
