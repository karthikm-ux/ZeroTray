// A short two-note chime made in code, so the app needs no sound file.
let context;

export function chime() {
  try {
    context ??= new AudioContext();
    const start = context.currentTime;
    for (const [i, freq] of [880, 1320].entries()) {
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.3, start + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.18 + 0.35);
      tone.connect(gain).connect(context.destination);
      tone.start(start + i * 0.18);
      tone.stop(start + i * 0.18 + 0.4);
    }
  } catch {
    // No sound device: the notification and the flashing taskbar button still get attention.
  }
}
