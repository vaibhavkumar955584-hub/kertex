/**
 * Procedural Web Audio synthesizer for a soft kite-bird soaring sound:
 * rushing bandpass-filtered wind, subtle wing-flap pulses, and a gentle touchdown thud.
 * Zero external audio assets required; fails silently if blocked by browser autoplay policy.
 */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx || sharedCtx.state === "closed") {
    sharedCtx = new AudioCtx();
  }
  return sharedCtx;
}

export function playKiteFlightSound(durationSec = 5.0): () => void {
  const ctx = getAudioContext();
  if (!ctx) return () => {};

  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {
      // Browser autoplay policy blocks sound before user gesture — ignore silently
    });
  }

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.18, now + 0.35);
  master.gain.setValueAtTime(0.16, now + durationSec * 0.65);
  master.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  master.connect(ctx.destination);

  // 1. Pink-ish noise buffer for soft wind / kite rushing sound
  const sampleRate = ctx.sampleRate;
  const bufferLen = Math.ceil(sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, bufferLen, sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < bufferLen; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.04 * white) / 1.04;
    data[i] = last * 2.2;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  // Sweeping bandpass filter gives the "swoosh through air" kite feel
  const windFilter = ctx.createBiquadFilter();
  windFilter.type = "bandpass";
  windFilter.Q.setValueAtTime(2.4, now);
  windFilter.frequency.setValueAtTime(260, now);
  windFilter.frequency.exponentialRampToValueAtTime(720, now + durationSec * 0.32);
  windFilter.frequency.exponentialRampToValueAtTime(420, now + durationSec * 0.68);
  windFilter.frequency.exponentialRampToValueAtTime(180, now + durationSec * 0.92);

  // Gentle wing-flap amplitude modulation (LFO)
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  lfo.type = "sine";
  lfo.frequency.setValueAtTime(2.4, now);
  lfo.frequency.linearRampToValueAtTime(1.1, now + durationSec * 0.8);
  lfoGain.gain.setValueAtTime(0.06, now);
  lfo.connect(lfoGain);
  lfoGain.connect(master.gain);

  noise.connect(windFilter);
  windFilter.connect(master);

  // 2. Soft low touchdown thump when the bird lands (~4.1s)
  const landAt = now + durationSec * 0.82;
  const thumpOsc = ctx.createOscillator();
  const thumpGain = ctx.createGain();
  thumpOsc.type = "sine";
  thumpOsc.frequency.setValueAtTime(115, landAt);
  thumpOsc.frequency.exponentialRampToValueAtTime(42, landAt + 0.18);
  thumpGain.gain.setValueAtTime(0.0001, now);
  thumpGain.gain.setValueAtTime(0.16, landAt);
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, landAt + 0.22);
  thumpOsc.connect(thumpGain);
  thumpGain.connect(ctx.destination);

  // 3. Subtle distant kite-bird high whistle / glide harmonic
  const callAt = now + 0.55;
  const callOsc = ctx.createOscillator();
  const callGain = ctx.createGain();
  callOsc.type = "triangle";
  callOsc.frequency.setValueAtTime(1920, callAt);
  callOsc.frequency.exponentialRampToValueAtTime(1280, callAt + 0.65);
  callGain.gain.setValueAtTime(0.0001, now);
  callGain.gain.setValueAtTime(0.0001, callAt);
  callGain.gain.exponentialRampToValueAtTime(0.032, callAt + 0.08);
  callGain.gain.exponentialRampToValueAtTime(0.0001, callAt + 0.7);
  callOsc.connect(callGain);
  callGain.connect(ctx.destination);

  try {
    noise.start(now);
    noise.stop(now + durationSec);
    lfo.start(now);
    lfo.stop(now + durationSec);
    thumpOsc.start(landAt);
    thumpOsc.stop(landAt + 0.25);
    callOsc.start(callAt);
    callOsc.stop(callAt + 0.72);
  } catch {
    // ignore start/stop edge errors
  }

  return () => {
    try {
      noise.stop();
      lfo.stop();
      thumpOsc.stop();
      callOsc.stop();
      master.disconnect();
    } catch {
      // already stopped
    }
  };
}
