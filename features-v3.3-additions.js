"use strict";

window.SAFETY_GEAR_FEATURE_VERSION = "3.3.0";
window.SAFETY_GEAR_MAKER = "윤강호";
console.log("[안전장구] Update version 3.3.0, made by 윤강호", new Date().toISOString());

function ensureV33Watermark() {
  let mark = document.getElementById("app-version-watermark");
  if (!mark) {
    mark = document.createElement("div");
    mark.id = "app-version-watermark";
    mark.setAttribute("aria-label", "애플리케이션 버전 및 제작자");
    mark.style.cssText = [
      "position:fixed",
      "right:8px",
      "bottom:max(5px,env(safe-area-inset-bottom))",
      "z-index:3",
      "font-size:10px",
      "line-height:1.2",
      "letter-spacing:.1px",
      "color:#6b7280",
      "background:rgba(255,255,255,.82)",
      "border:1px solid rgba(228,230,235,.9)",
      "border-radius:999px",
      "padding:3px 7px",
      "box-shadow:0 1px 4px rgba(0,0,0,.06)",
      "pointer-events:none",
      "user-select:none",
      "white-space:nowrap"
    ].join(";");
    document.body.appendChild(mark);
  }
  mark.textContent = `Update version ${window.SAFETY_GEAR_FEATURE_VERSION}, made by ${window.SAFETY_GEAR_MAKER}`;
  mark.title = `Update version ${window.SAFETY_GEAR_FEATURE_VERSION}\nmade by ${window.SAFETY_GEAR_MAKER}`;
}

ensureV33Watermark();
window.addEventListener("load", ensureV33Watermark);

function getSetCompositionV33(category) {
  const availableItems = itemsOf(category.id);
  const saved = category.setItems && typeof category.setItems === "object"
    ? category.setItems
    : null;

  const composition = {};
  availableItems.forEach(currentItem => {
    const savedQty = saved ? Number(saved[currentItem.id]) || 0 : 1;
    if (savedQty > 0) composition[currentItem.id] = Math.floor(savedQty);
  });
  return composition;
}

addSet = function (categoryId) {
  const category = cat(categoryId);
  if (!category) return toast("장비 종류를 찾을 수 없습니다");

  const composition = getSetCompositionV33(category);
  const entries = Object.entries(composition).filter(([, qty]) => qty > 0);
  if (!entries.length) return toast("세트 구성 품목이 없습니다. 장비 설정에서 세트 구성을 지정하세요");

  let applied = 0;
  entries.forEach(([itemId, qty]) => {
    const input = document.getElementById("iq_" + itemId);
    if (!input) return;
    const max = Number(input.max);
    const current = Number(input.value) || 0;
    const next = current + qty;
    input.value = Number.isFinite(max) && max >= 0 ? Math.min(next, max) : next;
    applied++;
  });

  if (!applied) return toast("현재 지급 화면에서 세트 구성 품목을 찾을 수 없습니다");
  toast(`${category.name} 세트 구성을 추가했습니다`);
};

const originalCatModalV33 = catModal;
catModal = function (id) {
  originalCatModalV33(id);

  const category = id
    ? cat(id)
    : { id: "", isSet: false, setItems: {} };
  const guide = document.getElementById("cm_guide");
  const setCheckbox = document.getElementById("cm_set");
  if (!guide || !setCheckbox) return;

  const box = document.createElement("div");
  box.id = "cm_set_config";
  box.style.cssText = "margin-top:10px;padding:12px;border:1px solid var(--line);border-radius:10px;background:#fafbfc";

  const availableItems = id ? itemsOf(id) : [];
  const composition = id ? getSetCompositionV33(category) : {};

  box.innerHTML = `
    <div style="font-size:13px;font-weight:800;margin-bottom:4px">세트 구성</div>
    <div class="muted" style="margin-bottom:8px">
      세트 +1 버튼을 누를 때 품목별로 추가할 수량을 지정합니다. 0은 세트에서 제외됩니다.
    </div>
    ${availableItems.length ? `
      <div class="tw">
        <table>
          <tr><th>품목</th><th class="r">세트당 수량</th></tr>
          ${availableItems.map(currentItem => `
            <tr>
              <td>${esc(currentItem.name)}</td>
              <td class="r">
                <input
                  class="num"
                  type="number"
                  min="0"
                  step="1"
                  id="cm_setqty_${currentItem.id}"
                  data-set-item="${currentItem.id}"
                  value="${composition[currentItem.id] || 0}"
                >
              </td>
            </tr>
          `).join("")}
        </table>
      </div>
    ` : `
      <div class="muted">
        새 장비 종류는 먼저 저장한 뒤 품목을 추가하고, 설정을 다시 열어 세트 구성을 지정하세요.
      </div>
    `}
  `;

  const guideLabel = guide.previousElementSibling;
  guide.parentNode.insertBefore(box, guideLabel || guide);

  const toggle = () => {
    box.classList.toggle("hidden", !setCheckbox.checked);
  };
  setCheckbox.addEventListener("change", toggle);
  toggle();
};

saveCat = async function (id) {
  const name = document.getElementById("cm_name").value.trim();
  if (!name) return toast("이름을 입력하세요");

  const issueTypes = document.getElementById("cm_types").value
    .split(",")
    .map(value => value.trim())
    .filter(Boolean);

  const isSet = document.getElementById("cm_set").checked;
  const setItems = {};
  document.querySelectorAll("[data-set-item]").forEach(input => {
    const qty = Math.max(0, Math.floor(Number(input.value) || 0));
    if (qty > 0) setItems[input.dataset.setItem] = qty;
  });

  const value = {
    name,
    icon: document.getElementById("cm_icon").value.trim() || "🦺",
    isSet,
    setItems: isSet ? setItems : {},
    issueTypes,
    deductTypes: [...document.querySelectorAll('[name="cm_dd"]:checked')]
      .map(input => input.value)
      .filter(type => issueTypes.includes(type)),
    guide: document.getElementById("cm_guide").value.trim()
  };

  try {
    if (id) {
      await DB.write([["update", "cats", id, value]]);
    } else {
      await DB.write([["set", "cats", DB.newId(), {
        ...value,
        tracking: document.querySelector('[name="cm_tr"]:checked')?.value || "qty",
        order: Math.max(0, ...S.cats.map(category => category.order || 0)) + 1
      }]]);
    }
    closeModal();
    toast("저장되었습니다");
  } catch (error) {
    onErr(error);
  }
};
