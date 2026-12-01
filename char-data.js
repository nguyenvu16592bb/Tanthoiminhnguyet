// char-data.js — logic thuần gom nhân vật / mesh / material / texture / animation
// cho viewer Unity "Tanthoi" (Three.js r160).
// Module ES thuần: KHÔNG import DOM, THREE hay thư viện nào — chạy được cả
// trong trình duyệt lẫn Node (node --check + import trực tiếp để test).
// Mọi hàm đều chịu được manifest thiếu trường (không throw với null/undefined).

// Hậu tố nhóm nhân vật chung (clip dùng chung cho cả nhóm, vd "Atk1_fat").
export const GROUP_SUFFIXES = ['fat', 'nan', 'nv', 'strong'];

// Hậu tố clip hay gặp ở cuối tên, bỏ qua khi xét token cuối để tìm nhóm.
const CLIP_TAIL_SUFFIXES = ['Once', 'Loop'];

// Tách tên clip thành token theo dấu "_" và ký tự không phải chữ/số.
// Vd: "Idle2_fat_Once" -> ["Idle2", "fat", "Once"]; "Take 001" -> ["Take", "001"].
function splitTokens(name) {
  if (typeof name !== 'string' || !name) return [];
  return name.split(/[^A-Za-z0-9]+/).filter(Boolean);
}

// Tìm tên nhân vật khớp đúng 1 token (so khớp chính xác, phân biệt hoa thường).
// Nếu 2 nhân vật cùng khớp thì lấy tên dài nhất.
function findCharByToken(tokens, charNames) {
  let best = null;
  for (const token of tokens) {
    for (const charName of charNames) {
      if (token === charName && (!best || charName.length > best.length)) {
        best = charName;
      }
    }
  }
  return best;
}

// Tìm nhóm chung từ token cuối, sau khi bỏ các hậu tố "_Once", "_Loop".
// Vd: "Idle2_fat_Once" -> token cuối còn lại "fat" -> nhóm "fat".
function findGroupByTailToken(tokens) {
  const rest = [...tokens];
  while (rest.length > 1 && CLIP_TAIL_SUFFIXES.includes(rest[rest.length - 1])) {
    rest.pop();
  }
  const last = rest.length ? rest[rest.length - 1] : null;
  return last && GROUP_SUFFIXES.includes(last) ? last : null;
}

// Tìm nhân vật mà tên mesh bắt đầu bằng (tiền tố dài nhất thắng).
// Vd: "BaiFeng05" -> "BaiFeng"; "GeNieX..." -> "GeNieX" nếu có cả "GeNie".
function findCharByPrefix(name, charNames) {
  if (typeof name !== 'string' || !name) return null;
  let best = null;
  for (const charName of charNames) {
    if (name.startsWith(charName) && (!best || charName.length > best.length)) {
      best = charName;
    }
  }
  return best;
}

// Gom toàn bộ dữ liệu manifest thành chỉ mục tra cứu theo nhân vật.
export function buildCharIndex(manifest) {
  const m = manifest && typeof manifest === 'object' ? manifest : {};
  const characters = Array.isArray(m.characters) ? m.characters : [];
  const meshes = Array.isArray(m.meshes) ? m.meshes : [];
  const materials = Array.isArray(m.materials) ? m.materials : [];
  const animations = Array.isArray(m.animations) ? m.animations : [];

  // charByName + charNames (đã sắp xếp).
  const charByName = new Map();
  for (const c of characters) {
    if (c && typeof c.name === 'string' && c.name && !charByName.has(c.name)) {
      charByName.set(c.name, c);
    }
  }
  const charNames = [...charByName.keys()].sort();

  // meshesByChar: main = mesh có name === tên nhân vật,
  // others = mesh có tên bắt đầu bằng tên nhân vật (tiền tố dài nhất thắng).
  // Mesh không thuộc nhân vật nào thì bỏ qua.
  const meshesByChar = new Map();
  for (const name of charNames) meshesByChar.set(name, { main: null, others: [] });
  for (const mesh of meshes) {
    if (!mesh || typeof mesh.name !== 'string' || !mesh.name) continue;
    if (charByName.has(mesh.name)) {
      meshesByChar.get(mesh.name).main = mesh;
      continue;
    }
    const owner = findCharByPrefix(mesh.name, charNames);
    if (owner) meshesByChar.get(owner).others.push(mesh);
  }

  // matsByChar: material có name === tên nhân vật.
  const matsByChar = new Map();
  for (const name of charNames) matsByChar.set(name, null);
  for (const mat of materials) {
    if (mat && typeof mat.name === 'string' && charByName.has(mat.name)) {
      if (!matsByChar.get(mat.name)) matsByChar.set(mat.name, mat);
    }
  }

  // texByChar: ưu tiên character.tex, nếu null thì material.tex._MainTex.
  const texByChar = new Map();
  for (const name of charNames) {
    const c = charByName.get(name);
    let tex = (c && typeof c.tex === 'string' && c.tex) ? c.tex : null;
    if (!tex) {
      const mat = matsByChar.get(name);
      const mainTex = mat && mat.tex && typeof mat.tex._MainTex === 'string'
        ? mat.tex._MainTex : null;
      tex = mainTex || null;
    }
    texByChar.set(name, tex);
  }

  // animsByChar / groupAnims / unassignedAnims.
  // Quy tắc: token khớp tên nhân vật trước (tên dài nhất thắng),
  // rồi mới xét token cuối thuộc GROUP_SUFFIXES, còn lại -> unassigned.
  const animsByChar = new Map();
  for (const name of charNames) animsByChar.set(name, []);
  const groupAnims = new Map();
  for (const g of GROUP_SUFFIXES) groupAnims.set(g, []);
  const unassignedAnims = [];
  for (const anim of animations) {
    if (!anim || typeof anim.name !== 'string' || !anim.name) continue;
    const tokens = splitTokens(anim.name);
    const charName = findCharByToken(tokens, charNames);
    if (charName) {
      animsByChar.get(charName).push(anim);
      continue;
    }
    const group = findGroupByTailToken(tokens);
    if (group) {
      groupAnims.get(group).push(anim);
      continue;
    }
    unassignedAnims.push(anim);
  }

  return { charByName, charNames, meshesByChar, matsByChar, texByChar,
           animsByChar, groupAnims, unassignedAnims };
}

// Nhận diện 1 item (char/mesh/mat/tex/anim) thuộc về nhân vật nào.
// Không đoán bừa: không khớp thì trả { type: 'none' }.
export function recognizeItem(index, kind, name, manifest) {
  if (!index || typeof name !== 'string' || !name) return { type: 'none' };
  const charNames = Array.isArray(index.charNames) ? index.charNames : [];
  const charByName = index.charByName instanceof Map ? index.charByName : new Map();

  if (kind === 'char') {
    return charByName.has(name) ? { type: 'char', char: name, via: 'exact' } : { type: 'none' };
  }

  if (kind === 'mesh') {
    if (charByName.has(name)) return { type: 'char', char: name, via: 'exact' };
    const owner = findCharByPrefix(name, charNames);
    return owner ? { type: 'char', char: owner, via: 'prefix' } : { type: 'none' };
  }

  if (kind === 'mat') {
    if (charByName.has(name)) return { type: 'char', char: name, via: 'material' };
    // Material có _MainTex trùng tên nhân vật -> thuộc nhân vật đó.
    const materials = manifest && Array.isArray(manifest.materials) ? manifest.materials : [];
    for (const mat of materials) {
      const mainTex = mat && mat.tex && typeof mat.tex._MainTex === 'string'
        ? mat.tex._MainTex : null;
      if (mainTex === name && typeof mat.name === 'string' && charByName.has(mat.name)) {
        return { type: 'char', char: mat.name, via: 'material' };
      }
    }
    return { type: 'none' };
  }

  if (kind === 'tex') {
    if (charByName.has(name)) return { type: 'char', char: name, via: 'exact' };
    // Có material tên nhân vật mà _MainTex chính là texture này.
    const materials = manifest && Array.isArray(manifest.materials) ? manifest.materials : [];
    for (const mat of materials) {
      const mainTex = mat && mat.tex && typeof mat.tex._MainTex === 'string'
        ? mat.tex._MainTex : null;
      if (mainTex === name && typeof mat.name === 'string' && charByName.has(mat.name)) {
        return { type: 'char', char: mat.name, via: 'material' };
      }
    }
    return { type: 'none' };
  }

  if (kind === 'anim') {
    const tokens = splitTokens(name);
    const charName = findCharByToken(tokens, charNames);
    if (charName) return { type: 'char', char: charName, via: 'token' };
    const group = findGroupByTailToken(tokens);
    if (group) return { type: 'group', group };
    return { type: 'none' };
  }

  return { type: 'none' };
}

// Hồ sơ đầy đủ của 1 nhân vật để viewer hiển thị + checklist.
// texLoaded: Set tên texture đã nạp (null -> coi như rỗng).
// Không tìm thấy nhân vật -> null.
export function getCharProfile(manifest, index, charName, texLoaded) {
  if (!index || !charName || !(index.charByName instanceof Map)) return null;
  const char = index.charByName.get(charName);
  if (!char) return null;

  const meshEntry = index.meshesByChar instanceof Map
    ? index.meshesByChar.get(charName) : null;
  const mainMesh = meshEntry ? meshEntry.main : null;
  const otherMeshes = meshEntry && Array.isArray(meshEntry.others) ? meshEntry.others : [];
  const material = index.matsByChar instanceof Map ? index.matsByChar.get(charName) : null;
  const textureName = index.texByChar instanceof Map ? index.texByChar.get(charName) : null;
  const anims = index.animsByChar instanceof Map ? index.animsByChar.get(charName) : null;
  const animList = Array.isArray(anims) ? anims : [];

  const loaded = texLoaded instanceof Set ? texLoaded : new Set();
  const textureLoaded = typeof textureName === 'string' && textureName
    ? loaded.has(textureName) : false;

  // Skeleton dựng được khi có ít nhất 1 clip riêng chứa đường "Bip01/...".
  const skeleton = animList.some((a) => Array.isArray(a.paths) &&
    a.paths.some((p) => typeof p === 'string' && p.startsWith('Bip01/')));

  const hasIdle = animList.some((a) => typeof a.name === 'string' &&
    a.name.slice(0, 4).toLowerCase() === 'idle');

  return {
    char,
    mainMesh,
    otherMeshes,
    material: material || null,
    textureName: textureName || null,
    textureLoaded,
    anims: animList,
    checklist: {
      mesh: mainMesh !== null,
      material: material !== null && material !== undefined,
      // Texture ✓ chỉ khi file texture đã được nạp thật (texLoaded),
      // không phải chỉ vì tên texture tồn tại trong manifest — checklist
      // phải tự đổi ✗ -> ✓ khi user nạp texture sau (xem refreshProfile).
      texture: textureLoaded,
      skeleton,
      animCount: animList.length,
    },
    hasIdle,
  };
}

// Chọn clip tự phát cho nhân vật: ưu tiên clip "Idle..." (dur dài nhất),
// không có Idle thì lấy clip đầu tiên, mảng rỗng -> null.
export function findAutoAnim(anims) {
  if (!Array.isArray(anims) || anims.length === 0) return null;
  const idles = anims.filter((a) => typeof a.name === 'string' &&
    a.name.slice(0, 4).toLowerCase() === 'idle');
  if (idles.length > 0) {
    let best = idles[0];
    for (const a of idles) {
      const d = typeof a.dur === 'number' ? a.dur : 0;
      const bd = typeof best.dur === 'number' ? best.dur : 0;
      if (d > bd) best = a;
    }
    return best;
  }
  return anims[0];
}

// Hash FNV-1a 32-bit của chuỗi text (mã hoá UTF-8), trả về hex 8 ký tự.
// Dùng để so sánh bản manifest mới/cũ.
export function manifestHash(text) {
  const s = typeof text === 'string' ? text : '';
  let hash = 0x811c9dc5; // offset basis
  for (let i = 0; i < s.length; i++) {
    let code = s.charCodeAt(i);
    // Mã hoá UTF-8 thủ công (kể cả surrogate pair -> code point đầy đủ).
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < s.length) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    const bytes = code < 0x80 ? [code]
      : code < 0x800 ? [0xc0 | (code >> 6), 0x80 | (code & 0x3f)]
      : code < 0x10000
        ? [0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f)]
        : [0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f),
           0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f)];
    for (const b of bytes) {
      hash ^= b;
      hash = Math.imul(hash, 0x01000193) >>> 0; // prime, giữ 32-bit không dấu
    }
  }
  return hash.toString(16).padStart(8, '0');
}

// Đếm số nhân vật có textureName nằm trong texLoaded (null -> 0).
export function countCharsWithTexture(manifest, index, texLoaded) {
  if (!(texLoaded instanceof Set) || !index || !(index.texByChar instanceof Map)) return 0;
  let count = 0;
  for (const texName of index.texByChar.values()) {
    if (typeof texName === 'string' && texName && texLoaded.has(texName)) count++;
  }
  return count;
}
