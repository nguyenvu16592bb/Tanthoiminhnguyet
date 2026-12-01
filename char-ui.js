// char-ui.js — Module UI cho viewer Unity "Tanthoi".
// Chỉ lo phần giao diện: toast, hồ sơ nhân vật, kéo-thả texture,
// nút "Kiểm tra bản mới". Mọi logic dữ liệu/texture/manifest nằm ở
// tanthoi.js (TanthoiAPI) và char-data.js — module này chỉ GỌI chúng.
// ES module, không thêm thư viện ngoài. Toàn bộ chuỗi hiển thị tiếng Việt.

import { TanthoiAPI } from './tanthoi.js';
import { buildCharIndex, recognizeItem, getCharProfile, manifestHash, countCharsWithTexture } from './char-data.js';

// buildCharIndex / recognizeItem / countCharsWithTexture được import để
// điều phối viên (hoặc tanthoi.js) có thể dùng chung qua module này;
// char-ui.js hiện dùng trực tiếp getCharProfile (qua profileSectionHTML
// nhận profile đã dựng sẵn) và manifestHash (nút kiểm tra bản mới).
// Giữ lại import đầy đủ theo hợp đồng API để tránh lệch khi gộp.
void buildCharIndex;
void recognizeItem;
void countCharsWithTexture;

// ---------- Tiện ích ----------

/** Escape HTML để tên nhân vật/mesh/anim không phá vỡ markup. */
function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Lấy tên hiển thị từ một mục (chuỗi hoặc object có .name). */
function itemName(item) {
  if (item == null) return '';
  return typeof item === 'string' ? item : (item.name ?? '');
}

/** Gọi TanthoiAPI.setStatus nếu có, không bao giờ throw. */
function safeSetStatus(text) {
  try {
    if (TanthoiAPI && typeof TanthoiAPI.setStatus === 'function') {
      TanthoiAPI.setStatus(text);
    }
  } catch (err) {
    console.warn('[char-ui] setStatus lỗi:', err);
  }
}

/** Lấy manifest qua API nếu có, ngược lại null. */
function safeGetManifest(api) {
  try {
    const a = api || TanthoiAPI;
    if (a && typeof a.getManifest === 'function') return a.getManifest();
  } catch (err) {
    console.warn('[char-ui] getManifest lỗi:', err);
  }
  return null;
}

// ---------- 1. TOAST ----------

let toastEl = null;
let toastTimer = null;

/** Tạo div#toast trong body (chỉ tạo 1 lần). */
function ensureToastEl() {
  if (toastEl) return toastEl;
  toastEl = document.getElementById('toast');
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.id = 'toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }
  return toastEl;
}

/**
 * Hiện thông báo ngắn ở góc dưới-phải, tự ẩn sau ms.
 * Đồng thời đẩy nội dung lên thanh trạng thái qua TanthoiAPI.setStatus.
 */
export function showToast(msg, ms = 4000) {
  const text = String(msg ?? '');
  safeSetStatus(text);
  try {
    const el = ensureToastEl();
    el.textContent = text;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, ms);
  } catch (err) {
    console.warn('[char-ui] showToast lỗi:', err);
  }
}

// ---------- 2. HỒ SƠ NHÂN VẬT (HTML) ----------

/** Một dòng checklist: ok ? ✓ xanh : ✗ đỏ. */
function checklistRow(ok, label, detail) {
  const cls = ok ? 'ok' : 'missing';
  const mark = ok ? '✓' : '✗';
  return `<li class="${cls}">${mark} ${esc(label)}${detail ? ` — ${esc(detail)}` : ''}</li>`;
}

/**
 * Trả về chuỗi HTML hồ sơ nhân vật từ profile của getCharProfile().
 * profile = { char, mainMesh, otherMeshes, material, textureName,
 *   textureLoaded, anims, checklist: { mesh, material, texture,
 *   skeleton, animCount }, hasIdle }.
 * opts = { maxAnims: 30 }.
 * Mọi link dùng data-action + data-name, KHÔNG onclick inline —
 * gắn xử lý bằng bindProfileActions() (event delegation).
 */
export function profileSectionHTML(profile, opts = {}) {
  if (!profile) {
    return '<p class="note">Chưa có hồ sơ nhân vật.</p>';
  }
  const maxAnims = Number.isFinite(opts.maxAnims) ? opts.maxAnims : 30;
  const charName = itemName(profile.char);
  const mainMeshName = itemName(profile.mainMesh);
  const materialName = itemName(profile.material);
  const textureName = profile.textureName || '';
  const checklist = profile.checklist || {};
  const animCount = checklist.animCount ?? (Array.isArray(profile.anims) ? profile.anims.length : 0);
  const otherMeshes = Array.isArray(profile.otherMeshes) ? profile.otherMeshes : [];
  const anims = Array.isArray(profile.anims) ? profile.anims : [];

  const shownAnims = anims.slice(0, maxAnims);
  const extraAnims = anims.length - shownAnims.length;

  const rows = [
    checklistRow(!!checklist.mesh, 'Mesh', mainMeshName || 'chưa có mesh chính'),
    checklistRow(!!checklist.material, 'Material', materialName || 'chưa có material'),
    checklistRow(
      !!checklist.texture,
      'Texture',
      checklist.texture
        ? `đã nạp${textureName ? ` (${textureName})` : ''}`
        : 'chưa nạp — bấm 📁 Nạp texture để đủ bộ'
    ),
    checklistRow(!!checklist.skeleton, 'Skeleton', checklist.skeleton ? 'khung xương Bip01' : 'chưa có skeleton'),
    checklistRow(
      animCount > 0,
      'Animation',
      `${animCount} clip${profile.hasIdle ? ' · có Idle ✓' : ' · chưa có Idle'}`
    ),
  ].join('');

  const otherHtml = otherMeshes.length
    ? `<ul>${otherMeshes.map((m) => {
        const n = itemName(m);
        return `<li><a class="plink" href="#" data-action="open-mesh" data-name="${esc(n)}">${esc(n)}</a></li>`;
      }).join('')}</ul>`
    : '<p class="note">Không có mesh phụ.</p>';

  const animHtml = shownAnims.length
    ? `<ul>${shownAnims.map((a) => {
        const n = itemName(a);
        return `<li><a class="plink" href="#" data-action="open-anim" data-name="${esc(n)}">${esc(n)}</a></li>`;
      }).join('')}</ul>${extraAnims > 0 ? `<p class="note">+${extraAnims} clip nữa</p>` : ''}`
    : '<p class="note">Nhân vật này chưa có animation.</p>';

  return `
<h3>🧍 Hồ sơ nhân vật: ${esc(charName)}</h3>
<ul class="checklist">${rows}</ul>
<p><a class="plink" href="#" data-action="select-char" data-name="${esc(charName)}">🧩 Ghép hoàn chỉnh nhân vật</a></p>
<h3>Mesh phụ (bấm để đổi):</h3>
${otherHtml}
<h3>Animation của nhân vật (bấm để phát):</h3>
${animHtml}`;
}

// ---------- 3. BIND HÀNH ĐỘNG TRONG HỒ SƠ ----------

/**
 * Gắn 1 listener click duy nhất (event delegation) lên container chứa
 * HTML hồ sơ. Bấm link open-mesh / open-anim / select-char sẽ tìm mục
 * trong manifest rồi gọi API tương ứng.
 */
export function bindProfileActions(container, api) {
  if (!container || typeof container.addEventListener !== 'function') return;
  const a = api || TanthoiAPI;
  container.addEventListener('click', (event) => {
    const link = event.target && event.target.closest
      ? event.target.closest('[data-action]')
      : null;
    if (!link || !container.contains(link)) return;
    event.preventDefault();
    const action = link.getAttribute('data-action');
    const name = link.getAttribute('data-name') || '';

    const manifest = safeGetManifest(a);
    if (!manifest) {
      showToast('Dữ liệu chưa tải xong, thử lại sau.');
      return;
    }
    try {
      if (action === 'open-mesh') {
        const meshMeta = (manifest.meshes || []).find((m) => m.name === name)
          || (manifest.characters || []).find((c) => c.name === name);
        if (!meshMeta) {
          showToast(`Không tìm thấy ${name} trong dữ liệu.`);
          return;
        }
        if (typeof a.showMesh !== 'function') {
          showToast('Chức năng xem mesh chưa sẵn sàng, thử lại sau.');
          return;
        }
        Promise.resolve(a.showMesh(meshMeta)).catch((err) => {
          showToast(`Không mở được mesh ${name}: ${err && err.message ? err.message : 'lỗi không rõ'}.`);
        });
      } else if (action === 'open-anim') {
        const animMeta = (manifest.animations || []).find((x) => x.name === name);
        if (!animMeta) {
          showToast(`Không tìm thấy ${name} trong dữ liệu.`);
          return;
        }
        if (typeof a.showAnim !== 'function') {
          showToast('Chức năng phát animation chưa sẵn sàng, thử lại sau.');
          return;
        }
        Promise.resolve(a.showAnim(animMeta)).catch((err) => {
          showToast(`Không phát được animation ${name}: ${err && err.message ? err.message : 'lỗi không rõ'}.`);
        });
      } else if (action === 'select-char') {
        if (typeof a.assembleCharacter !== 'function') {
          showToast('Chức năng ghép nhân vật chưa sẵn sàng, thử lại sau.');
          return;
        }
        Promise.resolve(a.assembleCharacter(name)).catch((err) => {
          showToast(`Không ghép được nhân vật ${name}: ${err && err.message ? err.message : 'lỗi không rõ'}.`);
        });
      }
    } catch (err) {
      showToast(`Không thực hiện được: ${err && err.message ? err.message : 'lỗi không rõ'}.`);
    }
  });
}

// ---------- 4. KÉO-THẢ TEXTURE ----------

function isImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  return /\.(png|jpe?g)$/i.test(file.name || '');
}

/** Tóm tắt kết quả applyTextureFiles thành 1 câu tiếng Việt. */
function summarizeTextureResult(result, files) {
  const added = result && Number.isFinite(result.added) ? result.added : files.length;
  const total = result && Number.isFinite(result.total) ? result.total : files.length;
  const matched = result && Number.isFinite(result.matched) ? result.matched : 0;
  if (matched === 0) {
    return `Không nhận ra texture này thuộc nhân vật nào trong dữ liệu.${added > 0 ? ` Đã giữ ${added} file đã nạp.` : ''}`;
  }
  const manifest = safeGetManifest(TanthoiAPI);
  const totalTex = (manifest && manifest.counts && manifest.counts.textures) || '?';
  const charsWithTex = result && Number.isFinite(result.charsWithTex) ? result.charsWithTex : '?';
  const totalChars = result && Number.isFinite(result.totalChars) ? result.totalChars : '?';
  let msg;
  if (added === 0) {
    msg = `Texture đã có sẵn — khớp ${matched}/${totalTex} texture — ${charsWithTex}/${totalChars} nhân vật đã đủ texture.`;
  } else {
    const already = result && Number.isFinite(result.already) && result.already > 0 ? ` (${result.already} ảnh đã có sẵn)` : '';
    msg = `Đã nạp ${added}/${total} ảnh mới${already}, khớp ${matched}/${totalTex} texture — ${charsWithTex}/${totalChars} nhân vật đã đủ texture.`;
  }
  try {
    if (TanthoiAPI && typeof TanthoiAPI.getAssembledChar === 'function') {
      const assembled = TanthoiAPI.getAssembledChar();
      if (assembled) msg += ` Nhân vật ${assembled} đã đủ texture.`;
    }
  } catch (err) {
    console.warn('[char-ui] getAssembledChar lỗi:', err);
  }
  return msg;
}

function setupDragDrop() {
  const viewport = document.getElementById('viewport');
  if (!viewport) return;
  if (viewport.dataset.charUiDropBound === '1') return;
  viewport.dataset.charUiDropBound = '1';

  let dragDepth = 0;
  viewport.addEventListener('dragenter', (event) => {
    event.preventDefault();
    dragDepth += 1;
    viewport.classList.add('drop-hover');
  });
  viewport.addEventListener('dragover', (event) => {
    event.preventDefault();
    viewport.classList.add('drop-hover');
  });
  viewport.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) viewport.classList.remove('drop-hover');
  });
  viewport.addEventListener('drop', (event) => {
    event.preventDefault();
    dragDepth = 0;
    viewport.classList.remove('drop-hover');
    const files = Array.from((event.dataTransfer && event.dataTransfer.files) || []);
    const images = files.filter(isImageFile);
    if (images.length === 0) {
      showToast('Chỉ kéo-thả file ảnh PNG/JPG.');
      return;
    }
    if (!TanthoiAPI || typeof TanthoiAPI.applyTextureFiles !== 'function') {
      showToast('Chức năng nạp texture chưa sẵn sàng, thử lại sau.');
      return;
    }
    try {
      const result = TanthoiAPI.applyTextureFiles(images);
      if (result && typeof result.then === 'function') {
        result
          .then((r) => showToast(summarizeTextureResult(r, images)))
          .catch((err) => showToast(`Không nạp được texture: ${err && err.message ? err.message : 'lỗi không rõ'}.`));
      } else {
        showToast(summarizeTextureResult(result, images));
      }
    } catch (err) {
      showToast(`Không nạp được texture: ${err && err.message ? err.message : 'lỗi không rõ'}.`);
    }
  });
}

// ---------- 5. NÚT "KIỂM TRA BẢN MỚI" ----------

function setupCheckUpdateButton() {
  const actions = document.querySelector('.top-actions');
  if (!actions) return;
  if (actions.querySelector('[data-char-ui-check-update]')) return;

  const btn = document.createElement('button');
  btn.className = 'btn';
  btn.type = 'button';
  btn.setAttribute('data-char-ui-check-update', '1');
  btn.textContent = '🔄 Kiểm tra bản mới';

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    safeSetStatus('Đang kiểm tra bản mới…');
    try {
      let response;
      try {
        response = await fetch(`data/manifest.json?v=${Date.now()}`);
      } catch (err) {
        showToast(`Không kiểm tra được: ${err && err.message ? err.message : 'lỗi mạng'}.`);
        return;
      }
      if (!response.ok) {
        showToast(`Không kiểm tra được: HTTP ${response.status}.`);
        return;
      }
      let newHash;
      try {
        newHash = manifestHash(await response.text());
      } catch (err) {
        showToast(`Không kiểm tra được: ${err && err.message ? err.message : 'không tính được hash'}.`);
        return;
      }
      let currentHash = null;
      try {
        currentHash = TanthoiAPI && typeof TanthoiAPI.getManifestHash === 'function'
          ? TanthoiAPI.getManifestHash()
          : null;
      } catch (err) {
        console.warn('[char-ui] getManifestHash lỗi:', err);
      }
      if (currentHash != null && newHash === currentHash) {
        showToast('Đã là bản mới nhất.');
        return;
      }
      if (!TanthoiAPI || typeof TanthoiAPI.reloadManifest !== 'function') {
        showToast('Đã có bản dữ liệu mới nhưng chưa tải lại được (chức năng reload chưa sẵn sàng).');
        return;
      }
      try {
        const result = await TanthoiAPI.reloadManifest();
        showToast(result && result.message ? result.message : 'Đã có bản dữ liệu mới, đã cập nhật.');
      } catch (err) {
        showToast(`Không tải lại được dữ liệu mới: ${err && err.message ? err.message : 'lỗi không rõ'}.`);
      }
    } finally {
      btn.disabled = false;
    }
  });

  actions.appendChild(btn);
}

// ---------- 6. INIT ----------

function setupAfterReady() {
  setupDragDrop();
  setupCheckUpdateButton();
}

/**
 * Chờ TanthoiAPI.ready resolve rồi mới gắn kéo-thả + tạo nút kiểm tra.
 * Nếu ready chưa tồn tại (tanthoi.js chưa kịp export / đang gộp),
 * thử lại sau 500ms, tối đa 20 lần rồi thôi — không throw.
 */
function waitReady(attempt) {
  const n = attempt || 0;
  try {
    if (TanthoiAPI && TanthoiAPI.ready && typeof TanthoiAPI.ready.then === 'function') {
      TanthoiAPI.ready.then(setupAfterReady, setupAfterReady);
      return;
    }
  } catch (err) {
    console.warn('[char-ui] ready lỗi:', err);
  }
  if (n >= 20) return;
  setTimeout(() => waitReady(n + 1), 500);
}

// Toast cần tồn tại ngay từ lúc module load để showToast dùng được sớm.
// KHÔNG gọi waitReady() ngay ở top-level: tanthoi.js import module này nên
// char-ui.js chạy TRƯỚC khi tanthoi.js khai báo xong `export const TanthoiAPI`
// (lỗi TDZ "Cannot access 'TanthoiAPI' before initialization"). Hoãn sang
// macrotask đầu tiên — lúc đó cả 2 module đã đánh giá xong.
ensureToastEl();
setTimeout(() => waitReady(0), 0);
