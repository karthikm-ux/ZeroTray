// Sound effects for the hero story, synthesized with the Web Audio API (no audio files to download).
// Everything runs through one bus: a compressor for punch and a short synthetic reverb for room.
// Sound is on by default. Browsers hold audio until the visitor first interacts with the page (unless they often
// play sound on this site), so audio is tried at once and started again on the first tap, click or key press.
let ctx = null;
let bus = null; // dry input of the master chain
let wet = null; // reverb send

function buildBus() {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.2;
  const master = ctx.createGain();
  master.gain.value = 0.9;
  comp.connect(master).connect(ctx.destination);

  // A 1.2 s decaying-noise impulse makes a soft room.
  const len = Math.floor(ctx.sampleRate * 1.2);
  const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = impulse.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  }
  const verb = ctx.createConvolver();
  verb.buffer = impulse;
  const verbGain = ctx.createGain();
  verbGain.gain.value = 0.22;
  verb.connect(verbGain).connect(comp);

  bus = ctx.createGain();
  bus.connect(comp);
  wet = ctx.createGain();
  wet.connect(verb);
}

// Listeners told when audio starts or stops being heard (the browser can hold it until the visitor interacts).
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn(soundRunning()));
export function onSoundState(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function enableSound() {
  if (typeof window === 'undefined') return false;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return false;
  if (!ctx) {
    ctx = new Ctx();
    buildBus();
    ctx.addEventListener('statechange', notify);
  }
  if (ctx.state === 'suspended') ctx.resume().then(notify, () => {});
  notify();
  return true;
}

export function soundRunning() {
  return !!ctx && ctx.state === 'running';
}

// Starts audio on the visitor's first interaction anywhere on the page. Returns a function that stops waiting.
export function armSound() {
  if (typeof window === 'undefined' || soundRunning()) return () => {};
  const events = ['pointerdown', 'pointerup', 'mousedown', 'touchend', 'click', 'keydown'];
  const off = () => events.forEach((e) => window.removeEventListener(e, on, true));
  function on() {
    if (enableSound()) off();
  }
  events.forEach((e) => window.addEventListener(e, on, { capture: true, passive: true }));
  return off;
}

function out(node, send = 0.5) {
  node.connect(bus);
  if (send) {
    const g = ctx.createGain();
    g.gain.value = send;
    node.connect(g).connect(wet);
  }
}

function envelope(gain, at, peak, attack, decay) {
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
}

function tone(freq, { at = 0, type = 'sine', peak = 0.2, attack = 0.005, decay = 0.3, to, send = 0.5, detune = 0 } = {}) {
  const start = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.detune.value = detune;
  osc.frequency.setValueAtTime(freq, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, start + attack + decay);
  envelope(gain, start, peak, attack, decay);
  osc.connect(gain);
  out(gain, send);
  osc.start(start);
  osc.stop(start + attack + decay + 0.05);
}

let noiseBuffer = null;
function noise({ at = 0, dur = 0.4, peak = 0.15, from = 400, to = 2000, q = 1.2, type = 'bandpass', send = 0.4, attack } = {}) {
  const start = ctx.currentTime + at;
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + dur);
  const gain = ctx.createGain();
  envelope(gain, start, peak, attack ?? dur * 0.3, dur * 0.7);
  src.connect(filter).connect(gain);
  out(gain, send);
  src.start(start, Math.random());
  src.stop(start + dur + 0.05);
}

const SOUNDS = {
  // Camera move between scenes: an airy swoosh.
  cam: () => noise({ dur: 0.6, peak: 0.07, from: 300, to: 2200, q: 0.8, send: 0.6 }),
  // The phone locking onto the QR.
  chirp: () => {
    tone(1700, { peak: 0.12, decay: 0.07, to: 2600 });
    tone(2600, { at: 0.09, peak: 0.1, decay: 0.12, to: 3200 });
  },
  // A sheet or dialog popping in.
  pop: () => tone(620, { type: 'triangle', peak: 0.1, attack: 0.004, decay: 0.12, to: 980, send: 0.3 }),
  // A bottom sheet sliding up.
  sheet: () => noise({ dur: 0.3, peak: 0.06, from: 900, to: 3000, q: 1.4, send: 0.2 }),
  // A finger tap on the phone.
  tap: () => tone(900, { type: 'triangle', peak: 0.09, attack: 0.002, decay: 0.05, to: 500, send: 0.15 }),
  // The page being checked for ID numbers: a soft rising sweep.
  scan: () => {
    tone(300, { type: 'sawtooth', peak: 0.025, attack: 0.05, decay: 0.8, to: 1200, send: 0.3 });
    noise({ dur: 0.85, peak: 0.03, from: 2000, to: 6000, q: 3 });
  },
  // Sensitive fields found: two bright blips.
  found: () => {
    tone(1318.5, { peak: 0.1, decay: 0.12 });
    tone(1760, { at: 0.1, peak: 0.1, decay: 0.2 });
  },
  // A blackout bar stamping down.
  thud: () => {
    tone(140, { peak: 0.45, attack: 0.003, decay: 0.22, to: 45, send: 0.25 });
    noise({ dur: 0.08, peak: 0.14, from: 300, to: 120, q: 0.7 });
  },
  // A keystroke while the purpose is typed.
  key: () => noise({ dur: 0.025, peak: 0.07, from: 2600 + Math.random() * 1500, to: 2000, q: 3, send: 0.1, attack: 0.002 }),
  // Encryption: quick rising data blips.
  encrypt: () => {
    for (let i = 0; i < 10; i++)
      tone(500 + i * 120 + Math.random() * 60, { at: i * 0.07, type: 'square', peak: 0.025, attack: 0.002, decay: 0.04, send: 0.2 });
  },
  // The packet leaving the phone.
  zap: () => {
    tone(300, { type: 'sawtooth', peak: 0.06, attack: 0.01, decay: 0.45, to: 2400, send: 0.6 });
    noise({ dur: 0.5, peak: 0.08, from: 600, to: 6000, q: 2 });
  },
  // A bell when the job reaches the shop's PC.
  ding: () => {
    tone(1318.5, { peak: 0.22, decay: 1.4, send: 0.8 });
    tone(2637, { peak: 0.06, decay: 0.9 });
    tone(1975.5, { at: 0.004, peak: 0.05, decay: 1.1 });
  },
  // A mouse click.
  click: () => {
    noise({ dur: 0.03, peak: 0.2, from: 3000, to: 2500, q: 2, send: 0.1, attack: 0.002 });
    tone(2200, { type: 'square', peak: 0.03, attack: 0.001, decay: 0.02, send: 0 });
  },
  // Downloading and decrypting: a rising hum.
  load: () => tone(180, { type: 'triangle', peak: 0.05, attack: 0.2, decay: 0.9, to: 520, send: 0.4 }),
  // The blacked-out page coming into focus: a shimmer.
  reveal: () => [1046.5, 1568, 2093].forEach((f, i) => tone(f, { at: i * 0.05, peak: 0.05, decay: 0.6, send: 0.9 })),
  // The printer: motor hum with the rhythm of the rollers.
  motor: () => {
    tone(95, { type: 'sawtooth', peak: 0.05, attack: 0.15, decay: 2.1, send: 0.2 });
    tone(190, { type: 'triangle', peak: 0.03, attack: 0.15, decay: 2.1, send: 0.2, detune: 8 });
    for (let i = 0; i < 12; i++) noise({ at: 0.15 + i * 0.17, dur: 0.05, peak: 0.08, from: 1200, to: 700, q: 2, send: 0.15, attack: 0.004 });
  },
  // Paper sliding out.
  whoosh: () => noise({ dur: 0.9, peak: 0.12, from: 350, to: 2400, send: 0.3 }),
  // The page shredding on screen.
  shred: () => {
    for (let i = 0; i < 9; i++) noise({ at: i * 0.05, dur: 0.07, peak: 0.13, from: 2200, to: 800, q: 1.2, send: 0.3, attack: 0.003 });
    tone(80, { type: 'sawtooth', peak: 0.06, attack: 0.01, decay: 0.5, to: 50, send: 0.2 });
  },
  // A checklist line ticking.
  tick: () => tone(1567, { peak: 0.08, attack: 0.002, decay: 0.12, send: 0.4 }),
  // The phone's status update arriving.
  notify: () => {
    tone(987.8, { peak: 0.12, decay: 0.25 });
    tone(1480, { at: 0.12, peak: 0.12, decay: 0.5 });
  },
  // All safe: a warm major chord with a shimmer on top.
  safe: () => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, { at: i * 0.06, peak: 0.09, attack: 0.02, decay: 1.6, send: 0.9 }));
    [2093, 2637, 3136].forEach((f, i) => tone(f, { at: 0.3 + i * 0.08, peak: 0.03, decay: 0.8, send: 1 }));
  },
};

export function play(name) {
  if (!ctx || ctx.state !== 'running') return;
  SOUNDS[name]?.();
}
