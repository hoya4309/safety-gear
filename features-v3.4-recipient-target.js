"use strict";

window.SAFETY_GEAR_FEATURE_VERSION = "3.4.0";
console.log("[안전장구] Update version 3.4.0 - 지급대상 기능 로드 완료", new Date().toISOString());

if (typeof ensureV33Watermark === "function") {
  ensureV33Watermark();
}

const originalIssueTabV34 = issueTab;
issueTab = function () {
  const html = originalIssueTabV34();
  const marker = '<label class="f">추가 안내사항';
  const insert = `
    <label class="f">지급대상 <span class="muted">(선택)</span></label>
    <input
      id="irecipient"
      data-keep
      maxlength="100"
      placeholder="예: 천공기 2호기 운전원 / 토목팀 / 1게이트 경비실"
    >
  `;

  return html.includes(marker)
    ? html.replace(marker, insert + marker)
    : html;
};

submitIssue = async function (btn) {
  const companyId = document.getElementById("ic")?.value || "";
  if (!companyId) return toast("받는 협력사를 선택하세요");

  const lines = [];
  document.querySelectorAll("input[data-unit]:checked").forEach(input => {
    lines.push({
      catId: input.dataset.cat,
      itemId: input.dataset.item,
      unitId: input.dataset.unit,
      qty: 1
    });
  });

  document.querySelectorAll("input[data-q]").forEach(input => {
    const qty = Math.floor(Number(input.value) || 0);
    if (qty > 0) {
      lines.push({
        catId: input.dataset.cat,
        itemId: input.dataset.item,
        unitId: null,
        qty
      });
    }
  });

  if (!lines.length) return toast("지급할 장비를 선택하세요");

  const recipientTarget = document.getElementById("irecipient")?.value.trim() || "";
  const notes = document.getElementById("inote")?.value.trim() || "";
  btn.disabled = true;

  try {
    const issueNo = await DB.tx(async transaction => {
      const counters = await transaction.get("meta", "counters") || {};
      const itemDocs = {};
      const unitDocs = {};

      for (const line of lines) {
        if (!itemDocs[line.itemId]) {
          itemDocs[line.itemId] = await transaction.get("items", line.itemId);
        }
        if (line.unitId && !unitDocs[line.unitId]) {
          unitDocs[line.unitId] = await transaction.get("units", line.unitId);
        }
      }

      const requiredQty = {};
      lines.forEach(line => {
        if (!line.unitId) {
          requiredQty[line.itemId] = (requiredQty[line.itemId] || 0) + line.qty;
        }
      });

      for (const [itemId, qty] of Object.entries(requiredQty)) {
        const stock = Number(itemDocs[itemId]?.stock) || 0;
        if (stock < qty) {
          throw new Error(`${itemDocs[itemId]?.name || itemId} 재고(${stock})가 부족합니다`);
        }
      }

      for (const [unitId, unitDoc] of Object.entries(unitDocs)) {
        if (!unitDoc || unitDoc.status !== "재고") {
          throw new Error(`${unitDoc?.serial || unitId}은(는) 이미 지급되었거나 사용할 수 없습니다`);
        }
      }

      const numbered = numbering(counters, "지급");
      transaction.set("meta", "counters", { ...counters, ...numbered.patch });

      transaction.set("iss", DB.newId(), {
        no: numbered.nos[0],
        companyId,
        date: now(),
        recipientTarget,
        notes,
        status: "pending",
        returns: [],
        createdBy: ME.name,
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
      Object.entries(requiredQty).forEach(([itemId, qty]) => {
        transaction.update("items", itemId, {
          stock: DB.inc(-qty),
          hasIssueHistory: true
        });
      });

      historyItemIds.forEach(itemId => {
        if (!requiredQty[itemId]) {
          transaction.update("items", itemId, { hasIssueHistory: true });
        }
      });

      Object.keys(unitDocs).forEach(unitId => {
        transaction.update("units", unitId, {
          status: "지급",
          companyId
        });
      });

      return numbered.nos[0];
    });

    document.querySelectorAll("#issueForm [data-keep]").forEach(element => {
      if (element.type === "checkbox") element.checked = false;
      else element.value = "";
    });

    render();
    toast(`${issueNo} 등록 - ${comp(companyId)?.name || "협력사"}의 서명을 기다립니다`);
  } catch (error) {
    onErr(error);
    btn.disabled = false;
  }
};

function recipientTargetHtmlV34(issue, compact) {
  if (!issue?.recipientTarget) return "";
  return compact
    ? `<div class="muted">지급대상: ${esc(issue.recipientTarget)}</div>`
    : `<label class="f">지급대상</label><div class="guide">${esc(issue.recipientTarget)}</div>`;
}

const originalIssDetailV34 = issDetail;
issDetail = function (id) {
  originalIssDetailV34(id);
  const issue = S.iss.find(current => current.id === id);
  if (!issue?.recipientTarget) return;

  const sheet = document.getElementById("sheet");
  if (!sheet || sheet.querySelector("[data-recipient-target-v34]")) return;

  const block = document.createElement("div");
  block.dataset.recipientTargetV34 = "1";
  block.innerHTML = recipientTargetHtmlV34(issue, false);

  const firstLabel = sheet.querySelector("label.f");
  if (firstLabel) sheet.insertBefore(block, firstLabel);
  else sheet.appendChild(block);
};

const originalSignModalV34 = signModal;
signModal = function (id) {
  originalSignModalV34(id);
  const issue = S.iss.find(current => current.id === id);
  if (!issue?.recipientTarget) return;

  const sheet = document.getElementById("sheet");
  if (!sheet || sheet.querySelector("[data-recipient-target-v34]")) return;

  const block = document.createElement("div");
  block.dataset.recipientTargetV34 = "1";
  block.innerHTML = recipientTargetHtmlV34(issue, false);

  const firstLabel = sheet.querySelector("label.f");
  if (firstLabel) sheet.insertBefore(block, firstLabel);
  else sheet.appendChild(block);
};

if (typeof v32HoldingRows === "function") {
  const originalV32HoldingRowsV34 = v32HoldingRows;
  v32HoldingRows = function () {
    return originalV32HoldingRowsV34().map(row => {
      const issue = S.iss.find(current => current.id === row.issueId);
      return {
        ...row,
        recipientTarget: issue?.recipientTarget || ""
      };
    });
  };
}

if (typeof v32DetailExportRows === "function") {
  const originalV32DetailExportRowsV34 = v32DetailExportRows;
  v32DetailExportRows = function (rows) {
    return originalV32DetailExportRowsV34(rows).map((exportRow, index) => ({
      "지급번호": exportRow["지급번호"],
      "지급일": exportRow["지급일"],
      "협력사": exportRow["협력사"],
      "지급대상": rows[index]?.recipientTarget || "",
      "장비": exportRow["장비"],
      "품목": exportRow["품목"],
      "시리얼": exportRow["시리얼"],
      "지급수량": exportRow["지급수량"],
      "반납수량": exportRow["반납수량"],
      "분실수량": exportRow["분실수량"],
      "현재 보유수량": exportRow["현재 보유수량"],
      "서명상태": exportRow["서명상태"],
      "서명자": exportRow["서명자"],
      "서명일시": exportRow["서명일시"]
    }));
  };
}

const originalRowsIssueV34 = rowsIssue;
rowsIssue = function (category) {
  const originalRows = originalRowsIssueV34(category);
  const sourceRows = [];
  [...S.iss].sort(byDate).forEach(issue => {
    (issue.lines || []).forEach(line => {
      if (category && line.catId !== category.id) return;
      sourceRows.push(issue);
    });
  });

  return originalRows.map((row, index) => ({
    "지급번호": row["지급번호"],
    "지급일시": row["지급일시"],
    "협력사": row["협력사"],
    "지급대상": sourceRows[index]?.recipientTarget || "",
    "장비": row["장비"],
    "품목": row["품목"],
    "시리얼": row["시리얼"],
    "지급": row["지급"],
    "반납": row["반납"],
    "분실": row["분실"],
    "보유중": row["보유중"],
    "서명": row["서명"],
    "서명자": row["서명자"],
    "서명일시": row["서명일시"],
    "반납기록": row["반납기록"],
    "안내사항": row["안내사항"],
    "등록자": row["등록자"]
  }));
};
