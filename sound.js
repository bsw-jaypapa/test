// 골골송과 털 스치는 소리를 직접 합성한다(음원 파일 없음).
const Sound = {
  on: true, ctx: null,
  start() {
    if (!this.on) return;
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
        const t = i / sr, k = (at + i) % d.length; lp += (Math.random() * 2 - 1 - lp) * .12;
        d[k] += amp * Math.min(t / .003, 1) * (Math.sin(6.283 * f0 * t) * Math.exp(-t * 75) * .5 + Math.sin(6.283 * f0 * 2.7 * t) * Math.exp(-t * 110) * .28 + lp * Math.exp(-t * 85) * 1.1);
      }
      next += (inh ? .0365 : .0405) * (.95 + Math.random() * .1);
    }
    const loop = (b, ...chain) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; chain.reduce((a, n) => (a.connect(n), n), s).connect(c.destination); s.start(); };
    const flt = (type, f, q = .7) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const gain = () => { const g = c.createGain(); g.gain.value = 0; return g; };
    this.purrG = gain(); loop(buf, flt('highpass', 45), flt('lowpass', 1100), this.purrG);
    const nb = c.createBuffer(1, sr * 3, sr), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.rubF = flt('bandpass', 2600, .5); this.rubG = gain(); loop(nb, this.rubF, flt('lowpass', 5200), this.rubG);
  },
  update(purr, rub) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = this.on ? 1 : 0;
    this.purrG.gain.setTargetAtTime(purr * .85 * k, t, .35);
    this.rubG.gain.setTargetAtTime(Math.min(rub, 1) * .035 * k, t, .04);
    this.rubF.frequency.setTargetAtTime(1500 + 2200 * Math.min(rub, 1), t, .05);
  },
};
