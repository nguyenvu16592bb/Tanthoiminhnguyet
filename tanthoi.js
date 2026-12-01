// 🌙 Tân Thời Minh Nguyệt — Unity Asset Viewer
// Dữ liệu: Assetstanthoiminhnghuyet.rar -> manifest.json + geometry-*.json + anim-*.json
// Unity (trái-tay) -> three.js (phải-tay) đã chuyển ở bước build:
//   pos (x,y,z)->(x,y,-z) | quat (x,y,z,w)->(-x,-y,z,w) | đảo chiều tam giác.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildCharIndex, recognizeItem, getCharProfile, findAutoAnim, manifestHash, countCharsWithTexture } from './char-data.js';
import { profileSectionHTML, bindProfileActions, showToast } from './char-ui.js';

const $ = s => document.querySelector(s);
const statusEl = $('#statusbar'), hudEl = $('#hud');
const setStatus = t => { statusEl.textContent = t; };
const setProgress = (p, t) => {
  $('#progressBar').style.width = Math.round(p * 100) + '%';
  $('#progressText').textContent = t || '';
};

// ---------- state ----------
let manifest = null;
let manifestHashValue = null;          // hash FNV-1a của manifest.json đang dùng
let charIndex = null;                  // buildCharIndex(manifest)
let assembledChar = null;              // tên nhân vật đang ghép hoàn chỉnh (nếu có)
let currentProfileChar = null;         // nhân vật đang hiển thị hồ sơ trong #detail
let currentDetail = null;              // {kind, obj} đang hiển thị trong #detail
let resolveReady = null;
const readyPromise = new Promise(r => { resolveReady = r; });
const geoCache = new Map(), animCache = new Map();
const texURLs = new Map();           // texture name -> objectURL
let current = { kind: null, name: null, mesh: null, meshMeta: null, mat: null, anim: null };
let settings = { wire: false, double: true, grid: true, spin: false, skel: true };
let skel = null;                     // {root, bones:Map, tracks:[], dur, time, playing, speed}

// ---------- three.js scene ----------
const viewport = $('#viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewport.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e14);
const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 500);
camera.position.set(1.6, 1.2, 2.2);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.target.set(0, 0.8, 0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.1));
const dir = new THREE.DirectionalLight(0xffffff, 1.6); dir.position.set(2, 4, 3); scene.add(dir);
const dir2 = new THREE.DirectionalLight(0xffe0b3, 0.5); dir2.position.set(-3, 2, -2); scene.add(dir2);
const grid = new THREE.GridHelper(10, 20, 0x445566, 0x223344); scene.add(grid);
const axes = new THREE.AxesHelper(0.5); axes.position.y = 0.001; scene.add(axes);
const modelGroup = new THREE.Group(); scene.add(modelGroup);
const skelGroup = new THREE.Group(); scene.add(skelGroup);

function resize() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(viewport);
resize();

function fitCamera(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) return;
  const s = box.getBoundingSphere(new THREE.Sphere());
  const d = Math.max(s.radius * 2.4, 0.3);
  camera.position.set(s.center.x + d * 0.6, s.center.y + d * 0.45, s.center.z + d * 0.75);
  controls.target.copy(s.center); controls.update();
}

// ---------- helpers ----------
async function fetchJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status);
  return r.json();
}
function b64ToF32(b64) {
  const bin = atob(b64), n = bin.length, u8 = new Uint8Array(n);
  for (let i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
  return new Float32Array(u8.buffer);
}
function b64ToU16(b64) {
  const bin = atob(b64), n = bin.length, u8 = new Uint8Array(n);
  for (let i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
  return new Uint16Array(u8.buffer);
}
// giải lượng tử hoá uint16 -> float32 (theo min/range từng thành phần)
function dequant(b64, mn, rg, ncomp) {
  const u16 = b64ToU16(b64), out = new Float32Array(u16.length);
  for (let i = 0; i < u16.length; i++) { const c = i % ncomp; out[i] = mn[c] + (u16[i] / 65535) * rg[c]; }
  return out;
}
const fmt = n => n.toLocaleString('vi-VN');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- data loading ----------
async function loadGeoChunk(ci) {
  if (!geoCache.has(ci)) geoCache.set(ci, await fetchJSON(`data/geometry-${ci}.json`));
  return geoCache.get(ci);
}
async function loadAnimChunk(ci) {
  if (!animCache.has(ci)) animCache.set(ci, await fetchJSON(`data/anim-${ci}.json`));
  return animCache.get(ci);
}
function matOf(meshMeta) {
  if (!meshMeta || !meshMeta.mat) return null;
  return manifest.materials.find(m => m.name === meshMeta.mat) || null;
}
function buildMaterial(mat, meshName) {
  const color = mat ? new THREE.Color(mat.color[0], mat.color[1], mat.color[2]) : new THREE.Color(0xcccccc);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.0, side: settings.double ? THREE.DoubleSide : THREE.FrontSide, wireframe: settings.wire });
  const texName = mat && mat.tex && mat.tex._MainTex;
  if (texName && texURLs.has(texName)) {
    const t = new THREE.TextureLoader().load(texURLs.get(texName));
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; m.map = t; m.needsUpdate = true;
  }
  return m;
}
async function showMesh(meshMeta) {
  setStatus('Đang tải mesh ' + meshMeta.name + '…');
  const chunk = await loadGeoChunk(meshMeta.chunk);
  const g = chunk[meshMeta.name];
  if (!g) { setStatus('Không tìm thấy geometry của ' + meshMeta.name); return; }
  if (current.mesh) { modelGroup.remove(current.mesh); current.mesh.geometry.dispose(); current.mesh.material.dispose(); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(dequant(g.p, g.pmin, g.prange, 3), 3));
  if (g.uv) geo.setAttribute('uv', new THREE.BufferAttribute(dequant(g.uv, g.umin, g.urange, 2), 2));
  geo.setIndex(new THREE.BufferAttribute(b64ToU16(g.i), 1));
  geo.computeVertexNormals(); // normal mượt tính tại chỗ (mesh gốc không lưu normal)
  geo.computeBoundingSphere();
  const mat = matOf(meshMeta);
  const mesh = new THREE.Mesh(geo, buildMaterial(mat, meshMeta.name));
  mesh.name = meshMeta.name;
  // Mesh Unity lưu với tâm AABB ở gốc — đặt đáy mesh lên mặt đất (y=0) để khớp
  // với bàn chân skeleton Bip01 (đứng trên y≈0), nếu không skeleton sẽ nổi
  // ~nửa chiều cao phía trên mesh.
  geo.computeBoundingBox();
  mesh.position.y = -geo.boundingBox.min.y;
  modelGroup.add(mesh);
  current.mesh = mesh; current.meshMeta = meshMeta; current.mat = mat;
  // Đang xem mesh không thuộc nhân vật đã ghép -> bỏ trạng thái ghép hoàn chỉnh.
  if (assembledChar && charIndex) {
    const recogMesh = recognizeItem(charIndex, 'mesh', meshMeta.name, manifest);
    if (recogMesh.type !== 'char' || recogMesh.char !== assembledChar) assembledChar = null;
  }
  fitCamera(mesh);
  $('#btnExport').disabled = false;
  const h = (meshMeta.aabb[1][1] * 2).toFixed(2);
  // Nhận diện nhân vật của mesh đang xem (khớp tên/tiền tố, không đoán bừa).
  const recog = charIndex ? recognizeItem(charIndex, 'mesh', meshMeta.name, manifest) : { type: 'none' };
  const charLine = recog.type === 'char' ? ` · Nhân vật: ${recog.char} (đã nhận diện)` : ' · Nhân vật: chưa rõ';
  hudEl.textContent = `${meshMeta.name} · ${fmt(meshMeta.verts)} đỉnh · ${fmt(meshMeta.tris)} tam giác · cao ~${h} m` +
    (mat && mat.tex._MainTex ? (texURLs.has(mat.tex._MainTex) ? ' · texture ✓' : ' · texture chưa nạp') : '') + charLine;
  setStatus('Đã mở ' + meshMeta.name + ' (' + fmt(meshMeta.verts) + ' đỉnh, ' + fmt(meshMeta.tris) + ' tam giác).');
}

// ---------- skeleton + animation ----------
function clearSkeleton() {
  skelGroup.clear(); skel = null;
  $('#animbar').hidden = true;
  $('#btnPlay').textContent = '▶ Phát';
}
function boneNodeName(fullPath) {
  // tên node GLB phải chỉ gồm [A-Za-z0-9_.-] (PropertyBinding không parse được '/' và khoảng trắng)
  const leaf = fullPath.split('/').pop();
  return leaf.replace(/[^A-Za-z0-9_.-]/g, '_');
}
function buildSkeleton(tracks) {
  clearSkeleton();
  const paths = [...new Set(tracks.map(t => manifest.paths[t.p]))].sort();
  const bones = new Map();
  const usedNames = new Set();
  const root = new THREE.Group(); root.name = 'Bip01Root';
  // tạo node theo cây đường dẫn
  for (const p of paths) {
    const parts = p.split('/');
    let parent = root, full = '';
    for (const part of parts) {
      full = full ? full + '/' + part : part;
      if (!bones.has(full)) {
        const o = new THREE.Object3D();
        let nm = boneNodeName(full), k = 2;
        while (usedNames.has(nm)) nm = boneNodeName(full) + '_' + (k++);
        usedNames.add(nm); o.name = nm;
        parent.add(o); bones.set(full, o);
      }
      parent = bones.get(full);
    }
  }
  // vị trí nghỉ = key position đầu tiên của từng xương
  for (const t of tracks) {
    if (t.t !== 'p') continue;
    const b = bones.get(manifest.paths[t.p]); if (!b) continue;
    const v = t.vals; b.position.set(v[0], v[1], v[2]);
  }
  skelGroup.add(root);
  // khớp (sphere) + xương (line) cập nhật mỗi frame
  const jointGeo = new THREE.SphereGeometry(0.018, 8, 6);
  const jointMat = new THREE.MeshBasicMaterial({ color: 0xffcc33 });
  const joints = [];
  for (const b of bones.values()) { const s = new THREE.Mesh(jointGeo, jointMat); b.add(s); joints.push(b); }
  const pairs = [];
  for (const [full, b] of bones) {
    const i = full.lastIndexOf('/');
    if (i > 0 && bones.has(full.slice(0, i))) pairs.push([bones.get(full.slice(0, i)), b]);
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pairs.length * 6), 3));
  const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0xffcc33 }));
  skelGroup.add(lines);
  let dur = 0;
  for (const t of tracks) { const tl = t.times[t.times.length - 1]; if (tl > dur) dur = tl; }
  skel = { root, bones, tracks, dur, time: 0, playing: false, speed: 1, pairs, lines, loopIdle: false };
  return skel;
}
function sampleTrack(t, time) {
  const times = t.times, n = times.length;
  if (time <= times[0]) return 0;
  if (time >= times[n - 1]) return n - 1;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= time) lo = mid; else hi = mid; }
  return lo;
}
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
function applySkeleton(time) {
  if (!skel) return;
  for (const t of skel.tracks) {
    const b = skel.bones.get(manifest.paths[t.p]); if (!b) continue;
    const i = sampleTrack(t, time), times = t.times, vals = t.vals;
    const ncomp = t.t === 'r' ? 4 : 3;
    if (i >= times.length - 1 || times[i] === times[i + 1]) {
      const o = i * ncomp;
      if (t.t === 'r') b.quaternion.set(vals[o], vals[o + 1], vals[o + 2], vals[o + 3]);
      else if (t.t === 'p') b.position.set(vals[o], vals[o + 1], vals[o + 2]);
      else b.scale.set(vals[o], vals[o + 1], vals[o + 2]);
      continue;
    }
    const f = (time - times[i]) / (times[i + 1] - times[i]);
    const a = i * ncomp, c = (i + 1) * ncomp;
    if (t.t === 'r') {
      _qa.set(vals[a], vals[a + 1], vals[a + 2], vals[a + 3]);
      _qb.set(vals[c], vals[c + 1], vals[c + 2], vals[c + 3]);
      b.quaternion.slerpQuaternions(_qa, _qb, f);
    } else if (t.t === 'p') {
      b.position.set(vals[a] + (vals[c] - vals[a]) * f, vals[a + 1] + (vals[c + 1] - vals[a + 1]) * f, vals[a + 2] + (vals[c + 2] - vals[a + 2]) * f);
    } else {
      b.scale.set(vals[a] + (vals[c] - vals[a]) * f, vals[a + 1] + (vals[c + 1] - vals[a + 1]) * f, vals[a + 2] + (vals[c + 2] - vals[a + 2]) * f);
    }
  }
  // cập nhật line xương
  const pos = skel.lines.geometry.attributes.position.array;
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  skel.pairs.forEach((pr, k) => {
    pr[0].getWorldPosition(v); pr[1].getWorldPosition(w);
    pos[k * 6] = v.x; pos[k * 6 + 1] = v.y; pos[k * 6 + 2] = v.z;
    pos[k * 6 + 3] = w.x; pos[k * 6 + 4] = w.y; pos[k * 6 + 5] = w.z;
  });
  skel.lines.geometry.attributes.position.needsUpdate = true;
}
async function showAnim(animMeta) {
  setStatus('Đang tải animation ' + animMeta.name + '…');
  const chunk = await loadAnimChunk(animMeta.chunk);
  const curves = (chunk[animMeta.name] || []).map(c => ({
    p: c.p, t: c.t, times: b64ToF32(c.times), vals: b64ToF32(c.vals)
  }));
  if (!curves.length) { setStatus('Clip ' + animMeta.name + ' không có curve xương nào.'); return; }
  buildSkeleton(curves);
  current.anim = animMeta;
  // Đang xem clip không thuộc nhân vật đã ghép -> bỏ trạng thái ghép hoàn chỉnh
  // (nút Xuất GLB sẽ về chế độ 1 clip như cũ).
  if (assembledChar && charIndex) {
    const profile = getCharProfile(manifest, charIndex, assembledChar, new Set(texURLs.keys()));
    if (!profile || !profile.anims.some(a => a.name === animMeta.name)) assembledChar = null;
  }
  $('#animbar').hidden = false;
  $('#animName').textContent = animMeta.name + ` · ${skel.tracks.length} curve · ${skel.bones.size} xương`;
  $('#animSeek').value = 0;
  $('#animTime').textContent = `0.00s / ${skel.dur.toFixed(2)}s`;
  applySkeleton(0);
  fitCamera(skelGroup);
  setStatus(`Đã mở animation ${animMeta.name} — ${skel.bones.size} xương Bip01, dài ${skel.dur.toFixed(2)}s, ${animMeta.fps} fps. Bấm ▶ để phát.`);
}

// ---------- lists ----------
let tab = 'chars';
function groupOf(name) {
  const i = name.indexOf('_');
  return i > 0 ? name.slice(0, i) : (name.replace(/[0-9]+$/, '') || name);
}
function renderList() {
  const q = ($('#search').value || '').toLowerCase();
  const list = $('#list'); list.innerHTML = '';
  const addItem = (title, sub, fn) => {
    if (q && !title.toLowerCase().includes(q)) return;
    const b = document.createElement('button');
    b.className = 'item'; b.innerHTML = `<b>${esc(title)}</b><small>${sub}</small>`;
    b.onclick = () => { [...list.children].forEach(x => x.classList.remove('active')); b.classList.add('active'); fn(); };
    list.appendChild(b);
  };
  const addGroup = t => { const d = document.createElement('div'); d.className = 'group'; d.textContent = t; list.appendChild(d); };
  if (tab === 'chars') {
    for (const c of manifest.characters) addItem(c.name, `${fmt(c.verts)} đỉnh · ${fmt(c.tris)} tam giác · cao ~${(c.aabb[1][1] * 2).toFixed(2)} m`, () => { selectChar(c); });
  } else if (tab === 'meshes') {
    const groups = {};
    for (const m of manifest.meshes) (groups[groupOf(m.name)] = groups[groupOf(m.name)] || []).push(m);
    for (const g of Object.keys(groups).sort()) {
      addGroup(g + ' (' + groups[g].length + ')');
      for (const m of groups[g]) addItem(m.name, `${fmt(m.verts)} đỉnh · ${fmt(m.tris)} tam giác${m.mat ? ' · ' + m.mat : ''}`, () => { showMesh(m); showDetail('mesh', m); });
    }
  } else if (tab === 'mats') {
    for (const m of manifest.materials) {
      const tex = m.tex._MainTex || Object.values(m.tex)[0] || '—';
      addItem(m.name, `shader ${shaderLabel(m.shader)} · ${tex} · màu rgb(${m.color.slice(0, 3).map(x => x.toFixed(2)).join(', ')})`, () => showDetail('mat', m));
    }
  } else if (tab === 'texs') {
    for (const t of manifest.textures) addItem(t.name, `${t.w}×${t.h} · ${(t.bytes / 1024).toFixed(0)} KB${texURLs.has(t.name) ? ' · đã nạp ✓' : ''}`, () => showDetail('tex', t));
  } else {
    const groups = {};
    for (const a of manifest.animations) (groups[a.name.replace(/[0-9_]+$/, '') || a.name] = groups[a.name.replace(/[0-9_]+$/, '') || a.name] || []).push(a);
    for (const a of manifest.animations) addItem(a.name, `${a.dur.toFixed(2)}s · ${a.fps} fps · ${fmt(a.keys)} key · ${a.loop ? 'loop' : '1 lần'}`, () => { showAnim(a); showDetail('anim', a); });
  }
  if (!list.children.length) list.innerHTML = '<p class="note" style="padding:10px">Không tìm thấy.</p>';
}
function shaderLabel(guid) {
  const s = manifest.shaders.find(x => x.guid === guid);
  return s ? s.label + ` (${s.count})` : guid.slice(0, 8);
}

// ---------- detail panel ----------
function kv(k, v) { return `<div class="kv"><span>${k}</span><b>${v}</b></div>`; }
function selectChar(c) { assembleCharacter(c.name); }
function showDetail(kind, o) {
  const T = $('#dTitle'), B = $('#dBody');
  if (kind === 'char' || kind === 'mesh') {
    const mat = matOf(o);
    T.textContent = (kind === 'char' ? '🧍 ' : '🧊 ') + o.name;
    B.innerHTML = `
      ${kv('File Unity', `<code>Mesh/${esc(o.name)}.asset</code>`)}
      ${kv('Đỉnh / tam giác', fmt(o.verts) + ' / ' + fmt(o.tris))}
      ${kv('SubMesh', o.subs)}
      ${kv('Cao / rộng / sâu', o.aabb[1].map(x => (x * 2).toFixed(2) + ' m').join(' × '))}
      ${kv('Tâm AABB', o.aabb[0].map(x => x.toFixed(3)).join(', '))}
      ${kv('Material', mat ? esc(mat.name) : '— (không có material cùng tên)')}
      ${kv('Texture', mat && mat.tex._MainTex ? esc(mat.tex._MainTex) + '.png' : '—')}
      ${mat ? kv('Shader', esc(shaderLabel(mat.shader)) + `<br><code>${esc(mat.shader)}</code>`) : ''}
      ${mat ? kv('Màu _Color', `rgb(${mat.color.slice(0, 3).map(x => x.toFixed(2)).join(', ')})`) : ''}
      <h3>ℹ️ Ghi chú</h3>
      <p class="note">Mesh tĩnh Unity (không skin/bone). Muốn xem chuyển động: chọn 1 animation ở tab Animation — khung xương Bip01 sẽ hiện lên cùng model.</p>`;
  } else if (kind === 'mat') {
    T.textContent = '🎨 ' + o.name;
    const texRows = Object.entries(o.tex).map(([k, v]) => kv(k, esc(v) + '.png' + (texURLs.has(v) ? ' ✓ đã nạp' : ''))).join('');
    B.innerHTML = `
      ${kv('File Unity', `<code>Material/${esc(o.name)}.mat</code>`)}
      ${kv('Shader', esc(shaderLabel(o.shader)) + `<br><code>${esc(o.shader)}</code>`)}
      ${kv('Màu _Color', `rgb(${o.color.slice(0, 3).map(x => x.toFixed(2)).join(', ')}) a=${o.color[3]}`)}
      <h3>Texture slots</h3>${texRows || '<p class="note">Không có texture.</p>'}
      <h3>Mesh dùng material này</h3>
      <p>${manifest.meshes.filter(m => m.mat === o.name).map(m => `<code>${esc(m.name)}</code>`).join(', ') || '<span class="note">Không có mesh nào cùng tên.</span>'}</p>`;
  } else if (kind === 'tex') {
    T.textContent = '🖼️ ' + o.name;
    B.innerHTML = `
      ${kv('File Unity', `<code>Texture2D/${esc(o.name)}.png</code>`)}
      ${kv('Kích thước', o.w + ' × ' + o.h)}
      ${kv('Dung lượng', (o.bytes / 1024).toFixed(1) + ' KB')}
      ${kv('Trạng thái', texURLs.has(o.name) ? 'Đã nạp từ thư mục của bạn ✓' : 'Chưa nạp — bấm 📁 Nạp texture rồi chọn thư mục Texture2D')}
      ${texURLs.has(o.name) ? `<img class="texthumb" src="${texURLs.get(o.name)}" alt="${esc(o.name)}">` : ''}
      <h3>Dùng ở material</h3>
      <p>${manifest.materials.filter(m => Object.values(m.tex).includes(o.name)).slice(0, 20).map(m => `<code>${esc(m.name)}</code>`).join(', ') || '<span class="note">—</span>'}</p>`;
  } else if (kind === 'anim') {
    T.textContent = '🎬 ' + o.name;
    B.innerHTML = `
      ${kv('File Unity', `<code>AnimationClip/${esc(o.name)}.anim</code>`)}
      ${kv('Kiểu', 'Legacy (Bip01)')}
      ${kv('Dài / fps', o.dur.toFixed(2) + 's · ' + o.fps + ' fps')}
      ${kv('Số key / curve', fmt(o.keys) + ' / ' + (current.anim === o && skel ? skel.tracks.length : '—'))}
      ${kv('Lặp', o.loop ? 'Có' : 'Không')}
      <h3>Xương trong clip (${o.paths.length})</h3>
      <p style="font-size:12px;line-height:1.6">${o.paths.map(p => `<code>${esc(p.split('/').pop())}</code>`).join(' · ')}</p>
      <p class="note">Bấm ▶ ở thanh animation để phát. Clip chạy trên khung xương Bip01 dựng từ curve — mesh tĩnh sẽ đứng yên bên cạnh (mesh gốc không có skin).</p>`;
  }
  // --- hồ sơ nhân vật: tự nhận diện từ mục đang xem (tên/GUID, không đoán bừa) ---
  currentDetail = { kind, obj: o };
  currentProfileChar = null;
  if (charIndex && o && typeof o.name === 'string') {
    const recogKind = kind === 'char' ? 'char' : kind;
    const recog = recognizeItem(charIndex, recogKind, o.name, manifest);
    if (recog.type === 'char') {
      currentProfileChar = recog.char;
      const profile = getCharProfile(manifest, charIndex, recog.char, new Set(texURLs.keys()));
      if (profile) B.innerHTML += profileSectionHTML(profile);
    } else if (recog.type === 'group') {
      B.innerHTML += `<h3>🎬 Clip nhóm chung</h3><p class="note">Clip này dùng chung cho nhóm <b>${esc(recog.group)}</b> — không gán cho 1 nhân vật cụ thể.</p>`;
    } else {
      B.innerHTML += `<p class="note">Chưa nhận diện được nhân vật cho mục này.</p>`;
    }
  }
}

// Vẽ lại hồ sơ nhân vật đang hiển thị (vd sau khi nạp texture, checklist ✗ → ✓).
function refreshProfile(charName) {
  if (!charName || currentProfileChar !== charName || !currentDetail) return;
  showDetail(currentDetail.kind, currentDetail.obj);
}

// Dựng cây xương xuất GLB từ hợp các đường xương (full path -> node).
// Tên node vẫn dùng boneNodeName (sanitized) như buildSkeleton.
// Vị trí nghỉ lấy từ key position đầu tiên có được của từng xương.
function buildExportSkeleton(paths, allCurves) {
  const bones = new Map();
  const usedNames = new Set();
  const root = new THREE.Group(); root.name = 'Bip01Root';
  for (const p of paths) {
    const parts = p.split('/');
    let parent = root, full = '';
    for (const part of parts) {
      full = full ? full + '/' + part : part;
      if (!bones.has(full)) {
        const o = new THREE.Object3D();
        let nm = boneNodeName(full), k = 2;
        while (usedNames.has(nm)) nm = boneNodeName(full) + '_' + (k++);
        usedNames.add(nm); o.name = nm;
        parent.add(o); bones.set(full, o);
      }
      parent = bones.get(full);
    }
  }
  for (const curves of allCurves) {
    for (const t of curves) {
      if (t.t !== 'p') continue;
      const b = bones.get(manifest.paths[t.p]); if (!b) continue;
      if (b.position.lengthSq() === 0 && t.vals.length >= 3) {
        b.position.set(t.vals[0], t.vals[1], t.vals[2]);
      }
    }
  }
  return { root, bones };
}

// Dựng THREE tracks cho 1 clip từ map fullPath -> node.
function tracksForClip(bones, curves) {
  const tracks = [];
  let dur = 0;
  for (const t of curves) {
    const node = bones.get(manifest.paths[t.p]);
    if (!node) continue;
    const Track = t.t === 'r' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
    tracks.push(new Track(node.name + (t.t === 'r' ? '.quaternion' : t.t === 'p' ? '.position' : '.scale'), t.times, t.vals));
    const tl = t.times[t.times.length - 1];
    if (tl > dur) dur = tl;
  }
  return { tracks, dur };
}

// ---------- export GLB ----------
async function exportGLB() {
  if (!current.mesh) return;
  setStatus('Đang xuất GLB…');
  try {
    const scene2 = new THREE.Scene();
    const mesh = current.mesh.clone();
    mesh.material = current.mesh.material;
    mesh.geometry = current.mesh.geometry;
    scene2.add(mesh);
    let clips = [];
    // Nhân vật đã ghép hoàn chỉnh -> xuất TOÀN BỘ animation của nhân vật.
    if (assembledChar && charIndex) {
      const profile = getCharProfile(manifest, charIndex, assembledChar, new Set(texURLs.keys()));
      const anims = profile ? profile.anims : [];
      if (anims.length) {
        const allCurves = [];
        for (const a of anims) {
          const chunk = await loadAnimChunk(a.chunk);
          const curves = (chunk[a.name] || []).map(c => ({
            p: c.p, t: c.t, times: b64ToF32(c.times), vals: b64ToF32(c.vals)
          }));
          if (curves.length) allCurves.push({ anim: a, curves });
        }
        if (allCurves.length) {
          const unionPaths = [...new Set(allCurves.flatMap(x => x.curves.map(c => manifest.paths[c.p])))].sort();
          const exp = buildExportSkeleton(unionPaths, allCurves.map(x => x.curves));
          scene2.add(exp.root);
          for (const { anim, curves } of allCurves) {
            const { tracks, dur } = tracksForClip(exp.bones, curves);
            if (tracks.length) clips.push(new THREE.AnimationClip(anim.name, dur, tracks));
          }
        }
      }
    }
    // Xem 1 animation lẻ (không ghép nhân vật) -> xuất đúng 1 clip như cũ.
    if (!clips.length && skel && current.anim) {
      const skelRoot = skel.root.clone(true);
      scene2.add(skelRoot);
      // Map đúng node đã clone: tìm node gốc theo full path trong skel.bones,
      // rồi tìm node clone theo tên sanitized (getObjectByName không hiểu
      // full path "Bip01/Bip01 Pelvis" — chỉ khớp tên node đã sanitize).
      const tracks = [];
      for (const t of skel.tracks) {
        const boneName = manifest.paths[t.p];
        const origNode = skel.bones.get(boneName);
        if (!origNode) continue;
        const node = skelRoot.getObjectByName(origNode.name);
        if (!node) continue;
        const Track = t.t === 'r' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
        tracks.push(new Track(node.name + (t.t === 'r' ? '.quaternion' : t.t === 'p' ? '.position' : '.scale'), t.times, t.vals));
      }
      if (tracks.length) clips.push(new THREE.AnimationClip(current.anim.name, skel.dur, tracks));
    }
    const name = current.meshMeta.name + (clips.length === 1 && current.anim ? '_' + current.anim.name : '') + '.glb';
    new GLTFExporter().parse(scene2, glb => {
      const blob = new Blob([glb], { type: 'model/gltf-binary' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      if (clips.length > 1) setStatus(`Đã xuất ${name} (${(blob.size / 1024).toFixed(0)} KB) kèm skeleton + ${clips.length} animation của ${assembledChar}.`);
      else if (clips.length === 1) setStatus(`Đã xuất ${name} (${(blob.size / 1024).toFixed(0)} KB) kèm skeleton + animation ${clips[0].name}.`);
      else setStatus(`Đã xuất ${name} (${(blob.size / 1024).toFixed(0)} KB).`);
    }, err => setStatus('Xuất GLB lỗi: ' + err), { binary: true, animations: clips });
  } catch (err) {
    setStatus('Xuất GLB lỗi: ' + err.message);
  }
}

// ---------- nhận diện + auto update + ghép nhân vật ----------

// Câu tóm tắt sau khi nạp texture (dùng chung cho nạp thư mục và kéo-thả).
function textureSummaryText(result) {
  const totalTex = manifest && manifest.counts ? manifest.counts.textures : '?';
  if (result.matched === 0) {
    return `Không nhận ra texture này thuộc nhân vật nào trong dữ liệu.${result.added > 0 ? ` Đã giữ ${result.added} file đã nạp.` : ''}`;
  }
  if (result.added === 0) {
    return `Texture đã có sẵn — khớp ${result.matched}/${totalTex} texture — ${result.charsWithTex}/${result.totalChars} nhân vật đã đủ texture.`;
  }
  const already = result.already > 0 ? ` (${result.already} ảnh đã có sẵn)` : '';
  return `Đã nạp ${result.added}/${result.total} ảnh mới${already}, khớp ${result.matched}/${totalTex} texture — ${result.charsWithTex}/${result.totalChars} nhân vật đã đủ texture.`;
}

// Nạp 1 loạt file ảnh texture: thêm vào texURLs, tự áp cho mesh đang xem
// nếu khớp, cập nhật checklist hồ sơ đang hiển thị + danh sách.
// Trả về { added, total, matched, charsWithTex, totalChars }.
function applyTextureFiles(files) {
  const list = Array.from(files || []);
  let added = 0, already = 0, matched = 0;
  const texNames = new Set((manifest && manifest.textures ? manifest.textures : []).map(t => t.name));
  for (const f of list) {
    const name = (f.name || '').replace(/\.(png|jpg|jpeg)$/i, '');
    if (!name) continue;
    if (texNames.has(name)) matched++;
    if (!texURLs.has(name)) { texURLs.set(name, URL.createObjectURL(f)); added++; }
    else already++;
  }
  const charsWithTex = charIndex ? countCharsWithTexture(manifest, charIndex, new Set(texURLs.keys())) : 0;
  const totalChars = manifest && manifest.counts ? manifest.counts.characters : 0;
  // Tự áp texture cho model đang xem (không cần bấm lại).
  if (current.meshMeta) {
    const mat = matOf(current.meshMeta);
    const texName = mat && mat.tex && mat.tex._MainTex;
    if (texName && texURLs.has(texName)) showMesh(current.meshMeta);
  }
  // Checklist hồ sơ tự đổi ✗ -> ✓, không cần bấm lại.
  if (currentProfileChar) refreshProfile(currentProfileChar);
  renderList();
  return { added, already, total: list.length, matched, charsWithTex, totalChars };
}

// Ghép hoàn chỉnh 1 nhân vật trong 1 lần: mesh chính -> material + texture
// (nếu đã nạp) -> skeleton Bip01 -> tự phát clip Idle riêng (hoặc clip đầu
// của nhân vật; KHÔNG tự phát clip nhóm chung fat/nan/nv/strong).
async function assembleCharacter(charName) {
  if (!charIndex) { setStatus('Dữ liệu chưa tải xong, thử lại sau.'); return; }
  const profile = getCharProfile(manifest, charIndex, charName, new Set(texURLs.keys()));
  if (!profile) { setStatus(`Không tìm thấy nhân vật ${charName} trong dữ liệu.`); return; }
  assembledChar = charName;
  setStatus(`Đang ghép nhân vật ${charName}…`);
  if (profile.mainMesh) {
    await showMesh(profile.mainMesh);
  } else {
    setStatus(`Nhân vật ${charName} chưa có mesh chính.`);
    assembledChar = null;
    showDetail('char', profile.char);
    return;
  }
  const texState = !profile.textureName ? 'không có texture trong dữ liệu'
    : profile.textureLoaded ? 'texture ✓' : 'texture ✗ chưa nạp — bấm 📁 Nạp texture để đủ bộ';
  let animNote = 'chưa có animation riêng';
  const autoAnim = findAutoAnim(profile.anims);
  if (autoAnim) {
    await showAnim(autoAnim);
    if (skel) {
      // Clip Idle chạy 1 lần thì đứng yên sau 1,67 s — ghép xong phải thấy
      // nhân vật "thở" liên tục nên cho Idle tự lặp (chỉ áp dụng cho lần
      // phát tự động này; mở clip khác sẽ dựng lại skel mới).
      if (/idle/i.test(autoAnim.name)) skel.loopIdle = true;
      skel.playing = true;
      $('#btnPlay').textContent = '⏸ Tạm dừng';
    }
    animNote = `đang phát ${autoAnim.name} (${profile.anims.length} clip)`;
  }
  showDetail('char', profile.char);
  setStatus(`Đã ghép ${charName}: mesh ✓, material ${profile.material ? '✓' : '✗'}, ${texState}, skeleton ${profile.checklist.skeleton ? '✓' : '✗'}, ${animNote}.`);
}

// Nạp lại manifest mới từ GitHub (chỉ khi hash khác), cập nhật danh sách,
// giữ nguyên mục đang xem nếu còn tồn tại. Không tự tải lại trang.
async function reloadManifest() {
  const r = await fetch('data/manifest.json?v=' + Date.now());
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const text = await r.text();
  const data = JSON.parse(text);
  manifest = data;
  manifestHashValue = manifestHash(text);
  charIndex = buildCharIndex(manifest);
  geoCache.clear(); animCache.clear();
  updateHeaderCounts();
  renderList();
  // Giữ mục đang xem nếu còn tồn tại trong dữ liệu mới (lấy lại object mới).
  if (current.meshMeta) {
    const fresh = manifest.meshes.find(m => m.name === current.meshMeta.name);
    if (fresh) await showMesh(fresh);
  }
  if (currentProfileChar && charIndex.charByName.has(currentProfileChar)) {
    refreshProfile(currentProfileChar);
  }
  if (assembledChar && !charIndex.charByName.has(assembledChar)) assembledChar = null;
  return { changed: true, message: 'Đã có bản dữ liệu mới, đã cập nhật.' };
}

// Cập nhật số đếm trên tab + dòng mô tả (dùng chung cho boot và reloadManifest).
function updateHeaderCounts() {
  if (!manifest) return;
  $('#cChars').textContent = manifest.counts.characters;
  $('#cMeshes').textContent = manifest.counts.meshes;
  $('#cMats').textContent = manifest.counts.materials;
  $('#cTexs').textContent = manifest.counts.textures;
  $('#cAnims').textContent = manifest.counts.animations;
  $('#subtitle').textContent = `${manifest.counts.characters} nhân vật · ${manifest.counts.meshes} mesh (${fmt(manifest.counts.totalVerts)} đỉnh) · ${manifest.counts.materials} material · ${manifest.counts.textures} texture · ${manifest.counts.animations} animation — từ Assetstanthoiminhnghuyet.rar`;
}

// API cho module char-ui.js (toast, kéo-thả, nút kiểm tra bản mới).
export const TanthoiAPI = {
  ready: readyPromise,
  getManifest: () => manifest,
  getManifestHash: () => manifestHashValue,
  getTexURLs: () => texURLs,
  getCurrent: () => current,
  getAssembledChar: () => assembledChar,
  setStatus,
  showMesh,
  showAnim,
  selectChar,
  showDetail,
  renderList,
  assembleCharacter,
  applyTextureFiles,
  reloadManifest,
  refreshProfile,
};
bindProfileActions($('#dBody'), TanthoiAPI);

// ---------- UI wiring ----------
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.remove('active'));
  b.classList.add('active'); tab = b.dataset.tab; renderList();
});
$('#search').addEventListener('input', renderList);
$('#btnHelp').onclick = () => { $('#helpModal').hidden = false; };
$('#btnCloseHelp').onclick = () => { $('#helpModal').hidden = true; };
$('#helpModal').addEventListener('click', e => { if (e.target.id === 'helpModal') $('#helpModal').hidden = true; });
$('#btnExport').onclick = exportGLB;
$('#tglWire').onclick = e => { settings.wire = !settings.wire; e.target.classList.toggle('on', settings.wire); if (current.mesh) current.mesh.material.wireframe = settings.wire; };
$('#tglDouble').onclick = e => { settings.double = !settings.double; e.target.classList.toggle('on', settings.double); if (current.mesh) { current.mesh.material.side = settings.double ? THREE.DoubleSide : THREE.FrontSide; current.mesh.material.needsUpdate = true; } };
$('#tglGrid').onclick = e => { settings.grid = !settings.grid; e.target.classList.toggle('on', settings.grid); grid.visible = settings.grid; };
$('#tglSpin').onclick = e => { settings.spin = !settings.spin; e.target.classList.toggle('on', settings.spin); controls.autoRotate = settings.spin; controls.autoRotateSpeed = 1.2; };
$('#tglSkel').onclick = e => { settings.skel = !settings.skel; e.target.classList.toggle('on', settings.skel); skelGroup.visible = settings.skel; };
$('#btnFit').onclick = () => { if (current.mesh) fitCamera(current.mesh); else if (skel) fitCamera(skelGroup); };
$('#texDir').addEventListener('change', e => {
  const result = applyTextureFiles(e.target.files);
  showToast(textureSummaryText(result));
  e.target.value = '';
});
$('#btnPlay').onclick = () => {
  if (!skel) return;
  skel.playing = !skel.playing;
  $('#btnPlay').textContent = skel.playing ? '⏸ Tạm dừng' : '▶ Phát';
};
$('#animSeek').addEventListener('input', e => {
  if (!skel) return;
  skel.time = (e.target.value / 1000) * skel.dur;
  applySkeleton(skel.time);
  $('#animTime').textContent = `${skel.time.toFixed(2)}s / ${skel.dur.toFixed(2)}s`;
});
$('#animSpeed').addEventListener('change', e => { if (skel) skel.speed = parseFloat(e.target.value); });

// ---------- render loop ----------
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (skel && skel.playing) {
    skel.time += dt * skel.speed;
    if (skel.time >= skel.dur) {
      if (current.anim && (current.anim.loop || skel.loopIdle)) skel.time %= skel.dur;
      else { skel.time = skel.dur; skel.playing = false; $('#btnPlay').textContent = '▶ Phát'; }
    }
    applySkeleton(skel.time);
    $('#animSeek').value = Math.round((skel.time / skel.dur) * 1000);
    $('#animTime').textContent = `${skel.time.toFixed(2)}s / ${skel.dur.toFixed(2)}s`;
  }
  controls.update();
  renderer.render(scene, camera);
});

// ---------- boot ----------
(async () => {
  try {
    if (location.protocol === 'file:') setStatus('⚠️ Mở bằng file:// sẽ chặn tải dữ liệu — hãy mở qua GitHub Pages hoặc máy chủ local.');
    setProgress(0.05, 'Đang tải manifest…');
    // Tải dạng text để tính hash (phục vụ nút "Kiểm tra bản mới").
    const mr = await fetch('data/manifest.json');
    if (!mr.ok) throw new Error('data/manifest.json -> HTTP ' + mr.status);
    const mtext = await mr.text();
    manifestHashValue = manifestHash(mtext);
    manifest = JSON.parse(mtext);
    charIndex = buildCharIndex(manifest);
    if (resolveReady) resolveReady();
    setProgress(0.3, 'Đã tải manifest.');
    updateHeaderCounts();
    renderList();
    setProgress(1, 'Xong.');
    setTimeout(() => setProgress(0, ''), 600);
    setStatus('Sẵn sàng — chọn một nhân vật ở cột trái để xem 3D.');
    // mở sẵn nhân vật đầu tiên
    if (manifest.characters.length) {
      const c = manifest.characters.find(x => x.name === 'BaiFeng') || manifest.characters[0];
      selectChar(c);
    }
  } catch (err) {
    if (resolveReady) resolveReady(); // để char-ui.js vẫn gắn nút/kéo-thả (nó tự guard khi chưa có manifest)
    setProgress(0, '');
    setStatus('❌ Không tải được dữ liệu: ' + err.message);
    $('#dBody').innerHTML = '<p>Không tải được <code>data/manifest.json</code>. Hãy mở trang qua GitHub Pages (sau khi đẩy lên repo) hoặc chạy máy chủ local trong thư mục chứa tanthoi.html.</p><p>' + esc(err.message) + '</p>';
  }
})();
