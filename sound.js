// 골골송과 털 스치는 소리를 직접 합성한다(음원 파일 없음).
const Sound = {
  on: true, ctx: null, demo: 0,
  // 아이폰은 무음 모드에서 웹 소리를 끈다. '미디어 재생'으로 알리면 음악 앱처럼 들린다(구형 iOS는 무음 오디오 재생으로 같은 효과).
  loud() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    if (!/iP(hone|ad|od)|Mac/.test(navigator.userAgent) || !navigator.maxTouchPoints) return;
    if (!this.hush) {
      const n = 8000, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), w = (o, s) => [...s].forEach((c, i) => b[o + i] = c.charCodeAt(0));
      w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
      const a = this.hush = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); a.loop = true; a.setAttribute('playsinline', '');
    }
    if (this.hush.paused) this.hush.play().catch(() => {});
  },
  start() {
    if (!this.on) return;
    this.loud();
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC(), sr = c.sampleRate;
    // 들숨 1.1초 + 날숨 1.3초. 초당 약 26번 떨리는 성대 펄스가 몸통에서 울린다.
    const len = 9.6, buf = c.createBuffer(1, sr * len, sr), d = buf.getChannelData(0);
    let next = 0;
    while (next < len) {
      const ph = (next % 2.4), inh = ph < 1.1;
      const env = inh ? Math.sin(Math.PI * ph / 1.1) ** .6 * .62 : Math.sin(Math.PI * (ph - 1.1) / 1.3) ** .5;
      const amp = env * (.75 + Math.random() * .5), f0 = (inh ? 128 : 96) * (.94 + Math.random() * .12), at = Math.floor(next * sr);
      let lp = 0;
      for (let i = 0; i < sr * .06; i++) {
        const t = i / sr, k = (at + i) % d.length; lp += (Math.random() * 2 - 1 - lp) * .22;
        d[k] += amp * Math.min(t / .003, 1) * (Math.sin(6.283 * f0 * t) * Math.exp(-t * 75) * .5 + Math.sin(6.283 * f0 * 2.7 * t) * Math.exp(-t * 90) * .4 + Math.sin(6.283 * f0 * 5.3 * t) * Math.exp(-t * 120) * .34 + // 폰 스피커로도 들리는 중음
          lp * Math.exp(-t * 85) * 1.1);
      }
      next += (inh ? .0365 : .0405) * (.95 + Math.random() * .1);
    }
    let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] / pk * 2.6);
    const loop = (b, ...chain) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; chain.reduce((a, n) => (a.connect(n), n), s).connect(c.destination); s.start(); };
    const flt = (type, f, q = .7) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const gain = () => { const g = c.createGain(); g.gain.value = 0; return g; };
    this.purrG = gain(); loop(buf, flt('highpass', 45), flt('lowpass', 2000), this.purrG);
    const nb = c.createBuffer(1, sr * 3, sr), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.rubF = flt('bandpass', 2600, .5); this.rubG = gain(); loop(nb, this.rubF, flt('lowpass', 5200), this.rubG);
  },
  // 야옹: 성대(톱니파) → 입 모양(움직이는 공명 두 개). mad가 클수록 낮고 길고 거칠다
  meow(mad = .5) {
    const c = this.ctx; if (!c || !this.on) return .8;
    const t = c.currentTime + .03, len = .62 + mad * .38 + Math.random() * .1, p = (1.12 - mad * .3) * (.95 + Math.random() * .1);
    const out = c.createGain(), mouth = c.createBiquadFilter(), o = c.createOscillator(), o2 = c.createOscillator(), vib = c.createOscillator(), vg = c.createGain();
    const curve = (a, pts) => { a.setValueAtTime(pts[0][1], t); for (const [k, v] of pts.slice(1)) a.linearRampToValueAtTime(v, t + k * len); };
    o.type = 'sawtooth'; o2.type = 'triangle'; vib.frequency.value = 7 + mad * 14; vg.gain.value = 9 + mad * 16; vib.connect(vg);
    for (const x of [o, o2]) { vg.connect(x.frequency); curve(x.frequency, [[0, 470 * p], [.22, 690 * p], [.5, 650 * p], [1, 390 * p]]); x.connect(mouth); }
    mouth.type = 'lowpass'; mouth.Q.value = 1; curve(mouth.frequency, [[0, 500], [.2, 3600], [.55, 3200], [1, 700]]);
    for (const [f, g, q] of [[[[0, 420], [.25, 980], [.6, 900], [1, 480]], 1, 3.5], [[[0, 2300], [.25, 1900], [.6, 1450], [1, 900]], .75, 5]]) {
      const b = c.createBiquadFilter(), bg = c.createGain(); b.type = 'bandpass'; b.Q.value = q; curve(b.frequency, f); bg.gain.value = g; mouth.connect(b).connect(bg).connect(out);
    }
    curve(out.gain, [[0, 0], [.12, .4], [.5, .36], [.8, .16], [1, 0]]); out.connect(c.destination);
    for (const x of [o, o2, vib]) { x.start(t); x.stop(t + len + .05); }
    return len;
  },
  update(purr, rub) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = this.on ? 1 : 0;
    this.purrG.gain.setTargetAtTime(Math.max(purr, t < this.demo ? .8 : 0) * .66 * k, t, .35);
    this.rubG.gain.setTargetAtTime(Math.min(rub, 1) * .035 * k, t, .04);
    this.rubF.frequency.setTargetAtTime(1500 + 2200 * Math.min(rub, 1), t, .05);
  },
};
