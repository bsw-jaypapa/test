{
const $ = id => document.getElementById(id), canvas = $('cat'), sayEl = $('say');
const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'high-performance' });
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ss = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const spring = (v = 0) => ({ v, d: 0 });
const pull = (s, to, w, z, dt) => { s.d += (w * w * (to - s.v) - 2 * z * w * s.d) * dt; s.v += s.d * dt; };
const FW = 128, MESH = 170;

/* ---------- WebGL ---------- */
function program(vs, fs) {
  const p = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace('[0]', ''); u[k] = [gl.getUniformLocation(p, a.name), a.type]; }
  return { p, u };
}
function set(pr, vals) {
  gl.useProgram(pr.p);
  for (const k in vals) { const e = pr.u[k]; if (!e) continue; const [l, t] = e, v = vals[k];
    if (t === gl.SAMPLER_2D) gl.uniform1i(l, v); else if (t === gl.FLOAT) gl.uniform1f(l, v);
    else if (t === gl.FLOAT_VEC2) gl.uniform2fv(l, v); else if (t === gl.FLOAT_VEC3) gl.uniform3fv(l, v); else gl.uniform4fv(l, v); }
}
function vao(pr, defs, index) {
  const v = gl.createVertexArray(); gl.bindVertexArray(v); const bufs = [];
  for (const [name, data, size, div] of defs) {
    const b = gl.createBuffer(), l = gl.getAttribLocation(pr.p, name); bufs.push(b);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(l, div || 0); }
  }
  if (index) { const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); }
  gl.bindVertexArray(null); return { v, free() { gl.deleteVertexArray(v); bufs.forEach(b => gl.deleteBuffer(b)); } };
}
let photoP, furP, meshV, meshN, fieldTex;
function initGL() {
  photoP = program(PHOTO_VS, PHOTO_FS); furP = program(FUR_VS, FUR_FS);
  const n = MESH + 1, P = new Float32Array(n * n * 2), I = new Uint32Array(MESH * MESH * 6);
  for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++) { P[k++] = x / MESH; P[k++] = y / MESH; }
  for (let y = 0, k = 0; y < MESH; y++) for (let x = 0; x < MESH; x++) { const a = y * n + x; I.set([a, a + 1, a + n, a + n, a + 1, a + n + 1], k); k += 6; }
  meshV = vao(photoP, [['aP', P, 2]], I); meshN = I.length;
  fieldTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, fieldTex);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
}

/* ---------- 사진 불러오기 ---------- */
const cache = {};
async function bitmap(url) {
  const r = await fetch(url); if (!r.ok) throw Error(url + ' ' + r.status);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}
const load = name => cache[name] ||= (async () => {
  const S = SCENES[name], [img, fur] = await Promise.all([bitmap(`assets/${name}.jpg`), bitmap(`assets/${name}-fur.png`)]);
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const c = document.createElement('canvas'); c.width = fur.width; c.height = fur.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(fur, 0, 0);
  const px = x.getImageData(0, 0, c.width, c.height).data, k = 2000 / c.width;
  const at = (X, Y) => { const i = (clamp(Y / k | 0, 0, c.height - 1) * c.width + clamp(X / k | 0, 0, c.width - 1)) * 4; return [px[i] / 127.5 - 1, px[i + 1] / 127.5 - 1, px[i + 2] / 2.55]; };
  // 털 심기: 짧은 털일수록 촘촘하게
  const max = matchMedia('(pointer: coarse) and (max-width: 900px)').matches ? 30000 : 60000, W = c.width, cdf = new Float64Array(W * c.height); let sum = 0;
  for (let i = 0; i < cdf.length; i++) { const L = px[i * 4 + 2] / 2.55; sum += L > 2.5 ? 1 / Math.max(L, 9) : 0; cdf[i] = sum; }
  const hairs = [];
  for (let n = 0; n < max; n++) {
    const r = Math.random() * sum; let a = 0, b = cdf.length - 1; while (a < b) { const m = a + b >> 1; if (cdf[m] < r) a = m + 1; else b = m; }
    const X = (a % W + Math.random()) * k, Y = ((a / W | 0) + Math.random()) * k, [dx, dy, L] = at(X, Y), len = L * (.75 + Math.random() * .5);
    // 가닥 끝이 고양이 밖 배경을 집어 오지 않도록
    if (at(X + dx * len * .7, Y + dy * len * .7)[2] < 2) continue;
    hairs.push([X, Y, Math.atan2(dy, dx) + (Math.random() - .5) * .25, len, Math.random(), Math.random(), Math.random(), 1.1 + L * .018 + Math.random() * .9]);
  }
  // 바깥쪽부터 그려야 안쪽 털이 기와처럼 위를 덮는다
  hairs.sort((p, q) => Math.hypot(q[0] - S.nose[0], q[1] - S.nose[1]) - Math.hypot(p[0] - S.nose[0], p[1] - S.nose[1]));
  const root = new Float32Array(hairs.length * 4), rnd = new Float32Array(hairs.length * 4), strip = [];
  hairs.forEach((h, i) => { root.set(h.slice(0, 4), i * 4); rnd.set(h.slice(4), i * 4); });
  for (let i = 0; i <= 6; i++) strip.push(-1, i / 6, 1, i / 6);
  const fh = Math.round(FW * S.h / 2000), soft = new Float32Array(FW * fh);
  for (let y = 0; y < fh; y++) for (let X = 0; X < FW; X++) soft[y * FW + X] = Math.min(at((X + .5) * 2000 / FW, (y + .5) * S.h / fh)[2] / 45, 1);
  return { ...S, name, tex, at, soft, fh, hairV: vao(furP, [['aP', new Float32Array(strip), 2], ['aRoot', root, 4, 1], ['aRnd', rnd, 4, 1]]), hairN: hairs.length };
})().catch(e => { delete cache[name]; throw e; });

/* ---------- 상태 ---------- */
let S = null, field, vel, close = false, view = { s: 1, x: 0, y: 0 }, hands = new Map(), hover = null;
let cat;
const newCat = () => ({
  joy: 0, cross: 0, purr: 0, breath: 0, stroked: -9, idle: 0, look: [spring(), spring()], nose: [spring(), spring()], head: [spring(), spring()], roll: spring(),
  lid: [spring(.04), spring(.04)], blink: 0, blinkAt: 2.5, slow: false, wink: [0, 0], dil: spring(), ear: [spring(), spring()], earAt: 4, paw: [[spring(), spring()], [spring(), spring()]], pawT: [0, 0], startle: 0, rub: 0, smile: spring(), angry: spring(), open: spring(), meowT: -9, meowLen: .8, meowAt: 0, tail: 0,
});
const LINES = {
  hello: '손으로 살살 쓸어 보세요', head: '머리를 손에 꾹 기대요', chin: '턱 밑, 거기예요', cheek: '볼을 비벼요', body: '가만히 몸을 맡겨요', bliss: '골골골… 기분 최고예요', sorry: '쓰다듬어 주니 화가 풀려요',
  ear: '귀가 간지러워요', nose: '코는 갑자기 누르면 놀라요', paw: '야옹! 발은 만지지 마요', tail: '야옹! 꼬리는 싫어요', against: '결 반대로는 싫대요', fast: '조금만 천천히요', eye: '눈을 꼭 감아 줘요', bye: '더 안 해 주나 기다려요',
};
let sayT = -9, sayK = '';
function say(k, hold = 1.6) { if (k === sayK || (sayK !== 'hello' && now - sayT < hold)) return; sayK = k; sayT = now; sayEl.textContent = LINES[k]; }

function layout() {
  const d = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight;
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
  if (!S) return;
  // 화면 비율이 사진과 다르면(세로 폰, 맥북의 16:9 사진) 기본은 사진 전체, 버튼으로 가까이 보기
  const fill = Math.max(w / 2000, h / S.h) * 1.02, fit = Math.min(w / 2000, h / S.h), odd = fit / fill < .91;
  $('zoom').hidden = !odd; const whole = odd && !close, s = whole ? fit : fill;
  if (whole) { view = { s, fade: 1, x: (w - 2000 * s) / 2, y: (h - S.h * s) * (w < h ? .44 : .5) }; return; }
  view = { fade: 0, s, x: clamp(w / 2 - S.focus[0] * s, w - 2000 * s, 0), y: clamp(h * .5 - S.focus[1] * s, h - S.h * s, 0) };
}
const toScene = (x, y) => [(x - view.x) / view.s, (y - view.y) / view.s];
const handR = () => clamp(58 / view.s, 55, 170);

function zone(x, y) {
  const el = (c, rx, ry) => Math.hypot((x - c[0]) / rx, (y - c[1]) / ry);
  if (el(S.nose, S.nose[2], S.nose[2]) < 1) return 'nose';
  for (let i = 0; i < 2; i++) if (el(S.eyes[i], S.eyes[i][2] * 1.15, S.eyes[i][3] * 1.15) < 1) return 'eye' + i;
  for (let i = 0; i < 2; i++) { const [a, b, c, d, w] = S.ears[i], L = Math.hypot(c - a, d - b), t = ((x - a) * (c - a) + (y - b) * (d - b)) / L / L, s = Math.abs((c - a) * (y - b) - (d - b) * (x - a)) / L; if (t > .15 && t < 1.15 && s < w * .8) return 'ear' + i; }
  for (let i = 0; i < 2; i++) if (el(S.paws[i], S.paws[i][2], S.paws[i][2]) < 1) return 'paw' + i;
  if (S.tail && el(S.tail, S.tail[2], S.tail[3]) < 1 && (S.name === 'fluffy' || S.at(x, y)[2] >= 1)) return 'tail';
  if (S.at(x, y)[2] < 1) return null;
  if (el(S.head, S.headR[0] * 1.12, S.headR[1] * 1.12) < 1) return y > S.nose[1] + 45 ? 'chin' : y < S.eyes[0][1] - 20 || Math.abs(x - S.nose[0]) < 60 ? 'head' : 'cheek';
  return 'body';
}

/* ---------- 손 ---------- */
let now = 0;
const touchy = z => !!z && (z === 'tail' || z.startsWith('paw'));
function annoy(z, fresh) { // 민감한 곳: 움찔 + 야옹
  if (now < (fresh ? cat.meowT + cat.meowLen : cat.meowAt)) return; // 새로 누르면 야옹이 끝나자마자 다시 반응
  cat.cross = Math.min(1, cat.cross + .5); cat.joy *= .35; cat.blink = 0;
  cat.meowT = now; cat.meowLen = Sound.meow(cat.cross - .25) || .8; cat.meowAt = now + cat.meowLen + .9;
  if (z === 'tail') cat.tail = 1; else { cat.pawT[z[3]] = now + 1; cat.tail = Math.max(cat.tail, .6); }
  say(z === 'tail' ? 'tail' : 'paw', 0);
}
function touch(id, x, y) {
  const [X, Y] = toScene(x, y), z = zone(X, Y); if (!z) return false;
  hands.set(id, { x: X, y: Y, px: X, py: Y, vx: 0, vy: 0, t: now, z, on: 1, k: 0, moved: 0, dwell: 0 });
  cat.idle = 0;
  if (z === 'nose') { cat.startle = 1; cat.blink = Math.max(cat.blink, .001); cat.slow = false; say('nose', 0); }
  if (z.startsWith('ear')) { cat.ear[z[3]].d += (z[3] === '0' ? -1 : 1) * 9; say('ear', 0); }
  if (touchy(z)) annoy(z, true);
  if (z.startsWith('eye')) say('eye', 0);
  return true;
}
const move = (id, x, y) => { const h = hands.get(id); if (h && h.on) [h.x, h.y] = toScene(x, y); };
const lift = id => { const h = hands.get(id); if (h) h.on = 0; };

function simulate(dt) {
  const R = handR(), H = S.fh, cw = 2000 / FW, soft = S.soft;
  let gain = 0, bad = 0, rub = 0, near = null;
  for (const [id, h] of hands) {
    h.k += ((h.on ? 1 : 0) - h.k) * Math.min(1, dt * 14); if (!h.on && h.k < .02) { hands.delete(id); continue; }
    const dx = h.x - h.px, dy = h.y - h.py, dist = Math.hypot(dx, dy), sp = dist / dt;
    h.vx += (dx / dt - h.vx) * Math.min(1, dt * 18); h.vy += (dy / dt - h.vy) * Math.min(1, dt * 18);
    if (h.on) {
      near = h; h.moved += dist;
      const f = S.at(h.x, h.y), v = Math.hypot(h.vx, h.vy), along = v > 30 ? (h.vx * f[0] + h.vy * f[1]) / v : 0;
      const z = h.z = zone(h.x, h.y) || (h.z && 'off');
      h.dwell = touchy(z) ? h.dwell + dt : 0; if (h.dwell > .14) annoy(z);
      if (v > 60 && z !== 'off') {
        rub = Math.max(rub, v / 1800 * (.4 + f[2] / 90)); cat.stroked = now;
        const head = z === 'head' || z === 'cheek' || z === 'chin';
        if (v > Math.max(4200, 2600 / view.s)) { bad += .5; say('fast', 2); }
        else if (!head && along < -.6 && f[2] > 5) { bad += .16; if (h.moved > 420) say('against', 3); }
        else if (touchy(z)) bad += .2;
        else if (head || z === 'body') { gain += head ? .5 : .34; if (h.moved > 90) say(cat.cross > .12 ? 'sorry' : cat.joy > .6 ? 'bliss' : z, 1.8); }
        else if (z.startsWith('eye')) gain += .1;
      } else if (z === 'chin' || z === 'cheek' || z === 'head') gain += .03;
    }
    // 지나간 자리의 털을 손 방향으로 눕히고, 살을 끌어당긴다
    if (dist > .01) {
      const n = Math.max(1, Math.ceil(dist / (R * .35))), ux = dx / dist, uy = dy / dist, amt = Math.min(dist / n / (R * .5), 1), full = .45 + .55 * ss(0, 700, sp);
      for (let i = 1; i <= n; i++) {
        const cx = h.px + dx * i / n, cy = h.py + dy * i / n, r = R * 1.7;
        for (let gy = Math.max(0, (cy - r) / cw | 0), y1 = Math.min(H - 1, (cy + r) / cw | 0); gy <= y1; gy++) for (let gx = Math.max(0, (cx - r) / cw | 0), x1 = Math.min(FW - 1, (cx + r) / cw | 0); gx <= x1; gx++) {
          const c = gy * FW + gx; if (!soft[c]) continue;
          const qx = ((gx + .5) * cw - cx) / R, qy = ((gy + .5) * cw - cy) / R, w = Math.exp(-(qx * qx + qy * qy) * 1.5) * h.k, k = c * 4, a = Math.min(w * amt * 1.6, 1);
          // 손끝 가장자리의 털은 바깥으로 살짝 갈라진다
          field[k] += ((ux + qx * .3) * full - field[k]) * a; field[k + 1] += ((uy + qy * .3) * full - field[k + 1]) * a;
          const s = w * (.25 + .75 * soft[c]) / n; vel[k] += dx * s * 9; vel[k + 1] += dy * s * 9;
        }
      }
    }
    h.px = h.x; h.py = h.y;
  }
  // 살은 탱글하게 되돌아오고, 털은 천천히 일어난다
  const keep = Math.exp(-dt / 3.2), W2 = 15 * 15, Z = 2 * .32 * 15;
  for (let k = 0; k < field.length; k += 4) {
    const sl = 12 + 16 * soft[k >> 2]; let a = field[k + 2], b = field[k + 3];
    if (a || b || vel[k] || vel[k + 1]) {
      vel[k] += (-W2 * a - Z * vel[k]) * dt; vel[k + 1] += (-W2 * b - Z * vel[k + 1]) * dt; a += vel[k] * dt; b += vel[k + 1] * dt;
      const m = Math.hypot(a, b); if (m > sl) { a *= sl / m; b *= sl / m; vel[k] *= .8; vel[k + 1] *= .8; }
      if (m < .004 && Math.abs(vel[k]) + Math.abs(vel[k + 1]) < .05) a = b = vel[k] = vel[k + 1] = 0;
      field[k + 2] = a; field[k + 3] = b;
    }
    if (field[k] || field[k + 1]) { field[k] *= keep; field[k + 1] *= keep; if (Math.abs(field[k]) + Math.abs(field[k + 1]) < .012) field[k] = field[k + 1] = 0; }
  }
  behave(dt, gain, bad, rub, near);
}

/* ---------- 고양이의 마음 ---------- */
function behave(dt, gain, bad, rub, h) {
  const c = cat, quiet = calm.matches, petting = now - c.stroked < .5, since = now - c.stroked;
  c.rub += (rub - c.rub) * Math.min(1, dt * 12);
  c.cross = clamp(c.cross + (bad - .17 - (gain > .1 ? .3 : 0)) * dt, 0, 1);
  c.joy = clamp(c.joy + (gain * (1 - c.cross) - bad * .9 - (since > 2.5 ? .06 : 0)) * dt, 0, 1);
  c.purr += (ss(.04, .38, c.joy) * (1 - ss(.3, .7, c.cross)) - c.purr) * Math.min(1, dt * 1.5);
  c.startle = Math.max(0, c.startle - dt * 1.1); c.idle += dt;
  if (!h && since > 6 && since < 9 && c.joy > .1) say('bye', 3); if (!h && since > 16 && c.stroked > 0) say('hello', 4);

  // 머리: 손 쪽으로 기대고, 놀라면 뒤로 뺀다
  let tx = 0, ty = 0, tr = 0, nx = 0, ny = 0; const u = S.headR[0] / 300, z = h && h.z || '';
  const onHead = h && /head|cheek|chin|ear|eye/.test(z), dx = h ? (h.x - S.head[0]) / S.headR[0] : 0, dy = h ? (h.y - S.head[1]) / S.headR[1] : 0;
  if (onHead) { const like = 1 - 1.6 * c.cross; tx = clamp(dx, -1, 1) * 24 * like; ty = clamp(dy, -1, 1) * 15 * like - (z === 'chin' ? 26 : 0); tr = clamp(dx, -1, 1) * .07 * like + clamp(h.vx / 2500, -1, 1) * .025; tx += clamp(h.vx * .010, -14, 14); ty += clamp(h.vy * .008, -10, 10); }
  else if (h && z === 'body') { tx = clamp(h.vx * .005, -7, 7); ty = c.joy * 6; }
  if (c.startle) { const s = ss(0, .8, c.startle); ty -= 13 * s; ny -= 9 * s; }
  const mt = (now - c.meowT) / c.meowLen, mouth = mt < 1 ? ss(0, .22, mt) * (1 - ss(.55, 1, mt)) : 0; ty -= mouth * 12; tr += mouth * .02;
  const mad = ss(.1, .5, c.cross), glad = petting && gain > .1 ? .75 : 0;
  pull(c.smile, mad > .15 ? -mad : Math.max(ss(.02, .24, c.joy), glad), 8, .8, dt); pull(c.angry, mad, 12, .85, dt); pull(c.open, mouth, 26, .8, dt);
  c.tail = Math.max(c.cross > .2 ? .35 : 0, c.tail - dt * .4);
  const eyeAt = h || (hover && c.joy < .5 ? hover : null);
  let lx = 0, ly = 0; if (eyeAt) { const ex = eyeAt.x - S.nose[0], ey = eyeAt.y - S.eyes[0][1], d = Math.hypot(ex, ey) + 260 * u; lx = ex / d; ly = ey / d; }
  nx += lx * 9; ny += ly * 7;
  if (!quiet) { tx += Math.sin(now * .43) * 1.6; ty += Math.sin(now * .61 + 1) * 1.3; tr += Math.sin(now * .37) * .004; }
  pull(c.head[0], tx * u, 6, .75, dt); pull(c.head[1], ty * u, 6, .75, dt); pull(c.roll, tr, 5.5, .7, dt);
  pull(c.nose[0], nx * u, 7, .8, dt); pull(c.nose[1], ny * u, 7, .8, dt); pull(c.look[0], lx * .3, 13, 1, dt); pull(c.look[1], ly * .26, 13, 1, dt);

  // 눈: 좋을수록 가늘어진다. 가끔 천천히 깜빡이는 건 고양이식 인사
  if (now > c.blinkAt && !c.blink) { c.blink = .001; c.slow = c.joy > .12 || Math.random() < .3; c.blinkAt = now + 3 + Math.random() * 5; }
  let bl = 0; if (c.blink) { c.blink += dt / (c.slow ? 1.5 : .28); bl = c.blink < .4 ? ss(0, .4, c.blink) : 1 - ss(.55, 1, c.blink); if (c.blink >= 1) c.blink = 0; }
  const base = mad > .15 ? .12 * mad + .22 * mouth : .05 + .42 * ss(.05, .5, c.joy) + (petting || h ? .55 : .12) * ss(.45, .8, c.joy);
  for (let i = 0; i < 2; i++) {
    let e = base; if (h) { const [ex, ey, rx] = S.eyes[i], d = Math.hypot(h.x - ex, h.y - ey) / rx; e = Math.max(e, ss(3.2, 1.3, d) || 1 - ss(1.2, 3.1, d)); }
    e *= 1 - .7 * ss(.2, .9, c.startle) * (c.blink ? 0 : 1); pull(c.lid[i], Math.max(e, bl), c.blink && !c.slow ? 42 : 13, 1, dt);
  }
  pull(c.dil, clamp(.32 * c.cross + .34 * c.startle + (hover && !h ? .08 : 0) - .06 * c.joy, -.1, .4), 6, 1, dt);

  // 귀
  if (now > c.earAt && !quiet) { const i = Math.random() * 2 | 0; c.ear[i].d += (i ? 1 : -1) * (3 + Math.random() * 3); c.earAt = now + 3 + Math.random() * 7; }
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1; let t = s * (.30 * c.cross + .10 * c.joy + .16 * c.startle);
    if (h && z === 'ear' + i) { t += s * .13; if (Math.hypot(h.vx, h.vy) > 250 && Math.random() < dt * 5) c.ear[i].d += s * 7; }
    else if (h && onHead && dy < -.35) t += s * .15 * (Math.sign(dx) === s ? 1 : .5);
    pull(c.ear[i], t, 21, .38, dt); c.ear[i].v = clamp(c.ear[i].v, -.5, .5);
  }
  // 앞발: 만지면 슬쩍 뺀다
  for (let i = 0; i < 2; i++) { const p = S.paws[i], a = now < c.pawT[i] ? 1 : 0, d = Math.hypot(S.body[0] - p[0], S.body[1] - p[1]), kn = a ? 0 : c.purr * Math.max(0, Math.sin(now * 2.4 + i * Math.PI)) * .35 * (quiet ? 0 : 1);
    pull(c.paw[i][0], (S.body[0] - p[0]) / d * 24 * (a + kn), 11, .6, dt); pull(c.paw[i][1], (S.body[1] - p[1]) / d * 24 * (a + kn), 11, .6, dt); }
  c.breath += dt * (1.55 + .7 * c.cross - .25 * c.joy);
  Sound.update(c.purr, c.rub);
  if (c.purr > .3 && h && navigator.vibrate && matchMedia('(pointer: coarse)').matches && now - (c.vib || 0) > .4) { c.vib = now; try { navigator.vibrate([9, 31, 9, 31, 9, 31, 9, 31, 9, 31]); } catch {} }
}

/* ---------- 그리기 ---------- */
function draw() {
  const c = cat, W = innerWidth, H = innerHeight, quiet = calm.matches, ha = [...hands.values()].slice(-4), hand = new Float32Array(12); ha.forEach((h, i) => hand.set([h.x, h.y, h.k], i * 3));
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fieldTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, FW, S.fh, 0, gl.RGBA, gl.FLOAT, field);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.tex);
  const u = {
    uPhoto: 0, uField: 1, uSize: [2000, S.h], uView: [view.s * 2 / W, view.s * 2 / H, view.x * 2 / W - 1, view.y * 2 / H - 1],
    uHead: [...S.head, ...S.headR], uHeadMove: [c.head[0].v, c.head[1].v, c.nose[0].v, c.nose[1].v], uNeck: S.neck, uNose: S.nose.slice(0, 2), uRoll: c.roll.v,
    uEar: S.ears.flatMap(e => e.slice(0, 4)), uEarMove: [S.ears[0][4], c.ear[0].v, S.ears[1][4], c.ear[1].v],
    uPaw: S.paws.flat(), uTail: S.tail, uTailMove: quiet ? [0, 0] : [Math.sin(now * 5.2) * 14 * c.tail, Math.sin(now * 7.5) * 34 * c.tail * S.tail[3] / 180],
    uMouth: S.mouth, uSmile: clamp(c.smile.v, -1, 1), uOpen: clamp(c.open.v, 0, 1), uAngry: clamp(c.angry.v, 0, 1), uBumpR: S.eyes[1][2] * 1.5,
    uBump: S.eyes.flatMap(([x, y, rx, ry], i) => { const s = i ? 1 : -1, j = clamp(c.smile.v, 0, 1), k = clamp(c.angry.v, 0, 1); // 볼 올리기, 미간 모으기
      return [x + s * rx * .5, y + ry * 2.7, s * rx * .10 * j, -ry * .42 * j, x - s * rx * .75, y - ry * 1.7, -s * rx * .16 * k, ry * .42 * k]; }), uPawMove: c.paw.flatMap(p => [p[0].v, p[1].v]), uBody: S.body, uBreath: (.5 + .5 * Math.sin(c.breath)) * .013,
    uPurr: quiet ? 0 : c.purr * Math.sin(now * 6.283 * 25) * .75 * (.65 + .35 * Math.sin(now * 2.6)),
    uEye: S.eyes.flatMap(e => e.slice(0, 4)), uEyeB: S.eyes.flatMap((e, i) => [e[4], clamp(c.lid[i].v, 0, 1), e[5], e[6]]),
    uGaze: [c.look[0].v, c.look[1].v], uDilate: c.dil.v, uHand: hand, uFade: view.fade, uHandR: handR() * 1.1, uPx: 1 / view.s / Math.min(devicePixelRatio || 1, 2),
  };
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.BLEND); set(photoP, u); gl.bindVertexArray(meshV.v); gl.drawElements(gl.TRIANGLES, meshN, gl.UNSIGNED_INT, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); set(furP, u); gl.bindVertexArray(S.hairV.v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 14, S.hairN);
  gl.bindVertexArray(null);
}
let last = 0;
function frame(t) {
  requestAnimationFrame(frame); const dt = Math.min((t - last) / 1000, .05); last = t; if (!S || dt <= 0) return;
  now += dt; if (auto) autoStroke();
  const n = Math.ceil(dt / .017), xs = [...hands.values()].map(h => [h, h.px, h.py, h.x, h.y]);
  for (let i = 1; i <= n; i++) { for (const [h, a, b, x, y] of xs) { h.x = a + (x - a) * i / n; h.y = b + (y - b) * i / n; } simulate(dt / n); }
  draw();
}

/* ---------- 입력 ---------- */
canvas.addEventListener('pointerdown', e => {
  if (!S || e.button) return; Sound.start();
  if (touch(e.pointerId, e.clientX, e.clientY)) { canvas.classList.add('petting'); try { canvas.setPointerCapture(e.pointerId); } catch {} }
});
canvas.addEventListener('pointermove', e => {
  if (!S) return; move(e.pointerId, e.clientX, e.clientY);
  if (e.pointerType === 'mouse') { const [x, y] = toScene(e.clientX, e.clientY); hover = { x, y }; canvas.classList.toggle('cat', !!zone(x, y)); }
});
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, e => { lift(e.pointerId); if (![...hands.values()].some(h => h.on)) canvas.classList.remove('petting'); });
canvas.addEventListener('pointerleave', () => hover = null);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
// 아이폰은 손을 '뗄 때'만 소리 재생을 허락한다
for (const n of ['pointerup', 'touchend', 'click']) addEventListener(n, () => Sound.start(), true);

let auto = 0; // 키보드: 스페이스를 누르고 있으면 이마에서 볼로 쓰다듬는다
function autoStroke() {
  const t = (now - auto) % 1.5, a = clamp(t / 1.05, 0, 1), side = Math.floor((now - auto) / 1.5) % 2 ? -1 : 1;
  const x = S.head[0] + side * S.headR[0] * (.1 + .6 * a), y = S.head[1] - S.headR[1] * .5 + S.headR[1] * 1.1 * a * a, X = x * view.s + view.x, Y = y * view.s + view.y;
  if (t > 1.05) lift('key'); else if (!hands.get('key')?.on) touch('key', X, Y); else move('key', X, Y);
}
canvas.addEventListener('keydown', e => { if (e.code === 'Space' && S) { e.preventDefault(); if (!auto) { Sound.start(); auto = now || .001; } } });
const stop = () => { auto = 0; lift('key'); };
canvas.addEventListener('keyup', e => e.code === 'Space' && stop());
addEventListener('blur', () => { stop(); hands.forEach(h => h.on = 0); });
document.addEventListener('visibilitychange', () => { if (document.hidden) Sound.hush?.pause(); if (Sound.ctx) document.hidden ? Sound.ctx.suspend() : Sound.ctx.resume().catch(() => {}); });

const buttons = [...document.querySelectorAll('[data-s]')];
let want = '';
async function show(name) {
  if (want === name) return; want = name; buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.s === name));
  canvas.classList.remove('on'); $('back').style.backgroundImage = `url(assets/${name}-thumb.jpg)`;
  try {
    const [s] = await Promise.all([load(name), new Promise(r => setTimeout(r, S ? 420 : 0))]); if (want !== name) return;
    S = s; field = new Float32Array(FW * S.fh * 4); vel = new Float32Array(field.length); hands.clear(); hover = null; cat = newCat(); cat.blinkAt = now + 2; cat.earAt = now + 3.5; cat.stroked = -99;
    layout(); sayK = ''; sayT = -9; say('hello', 0); canvas.classList.add('on');
  } catch (e) { console.error(e); if (want === name) { want = ''; sayEl.textContent = '사진을 불러오지 못했어요. 새로고침해 주세요'; } }
}
buttons.forEach(b => b.onclick = () => show(b.dataset.s));
$('sound').onclick = () => { Sound.on = !Sound.on; $('sound').setAttribute('aria-pressed', Sound.on); if (Sound.on) { Sound.start(); if (Sound.ctx) Sound.demo = Sound.ctx.currentTime + 2.5; } else Sound.hush?.pause(); };
$('zoom').onclick = () => { close = !close; $('zoom').setAttribute('aria-pressed', close); hands.clear(); layout(); };
addEventListener('resize', layout);
canvas.addEventListener('webglcontextlost', () => { S = null; sayEl.textContent = '화면이 초기화됐어요. 새로고침해 주세요'; });

if (!gl) sayEl.textContent = '이 브라우저에서는 고양이를 그릴 수 없어요. WebGL 2를 켜 주세요';
else { initGL(); layout(); requestAnimationFrame(frame); show('fluffy'); }
}
