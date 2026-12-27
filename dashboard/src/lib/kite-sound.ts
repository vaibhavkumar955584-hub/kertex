/**
 * Kite-bird flight audio: tries optional royalty-free /audio/kite.mp3 first if present,
 * otherwise synthesizes a crisp 3-call kite "chi-chi / kii-eer" sequence over rushing wind
 * and a soft touchdown thump via Web Audio API. Fails silently if blocked by autoplay policy.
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

function scheduleKiteCall(
  ctx: AudioContext,
  startAt: number,
  duration: number,
  startFreq: number,
  endFreq: number,
  peakGain: number,
) {
  const osc = ctx.createOscillator();
  const vibrato = ctx.createOscillator();
  const vibGain = ctx.createGain();
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(startFreq, startAt);
  osc.frequency.exponentialRampToValueAtTime(endFreq, startAt + duration);

  // Subtle bird trill / flutter on the call
  vibrato.type = "sine";
  vibrato.frequency.setValueAtTime(24, startAt);
  vibGain.gain.setValueAtTime(42, startAt);
  vibrato.connect(vibGain);
  vibGain.connect(osc.frequency);

  filter.type = "bandpass";
  filter.Q.setValueAtTime(5.2, startAt);
  filter.frequency.setValueAtTime((startFreq + endFreq) * 0.55, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peakGain, startAt + 0.045);
  gain.gain.exponentialRampToValueAtTime(peakGain * 0.72, startAt + duration * 0.55);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startAt);
  osc.stop(startAt + duration + 0.02);
  vibrato.start(startAt);
  vibrato.stop(startAt + duration + 0.02);
}

export function playKiteFlightSound(durationSec = 5.0, customAudioUrl?: string): () => void {
  // Play custom royalty-free MP3 synchronously when provided (e.g. /audio/kite.mp3 once added).
  if (customAudioUrl && typeof window !== "undefined" && typeof Audio !== "undefined") {
    let stopped = false;
    let fallbackStop: (() => void) | null = null;
    const audio = new Audio(customAudioUrl);
    audio.volume = 0.6;
    const stopAtEnd = window.setTimeout(() => {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // ignore
      }
    }, durationSec * 1000);
    audio.play().catch(() => {
      window.clearTimeout(stopAtEnd);
      if (!stopped) fallbackStop = playProceduralKiteSound(durationSec);
    });
    return () => {
      stopped = true;
      window.clearTimeout(stopAtEnd);
      try {
        audio.pause();
      } catch {
        // ignore
      }
      fallbackStop?.();
    };
  }
  // Default: start Web Audio synchronously so user-gesture unlock succeeds instantly without a 404 delay.
  return playProceduralKiteSound(durationSec);
}

function playProceduralKiteSound(durationSec = 5.0): () => void {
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
  master.gain.exponentialRampToValueAtTime(0.14, now + 0.35);
  master.gain.setValueAtTime(0.12, now + durationSec * 0.65);
  master.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  master.connect(ctx.destination);

  // Soft pink-noise wind bed across the 5s flight
  const sampleRate = ctx.sampleRate;
  const bufferLen = Math.ceil(sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, bufferLen, sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < bufferLen; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.04 * white) / 1.04;
    data[i] = last * 2.0;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const windFilter = ctx.createBiquadFilter();
  windFilter.type = "bandpass";
  windFilter.Q.setValueAtTime(2.2, now);
  windFilter.frequency.setValueAtTime(240, now);
  windFilter.frequency.exponentialRampToValueAtTime(680, now + durationSec * 0.35);
  windFilter.frequency.exponentialRampToValueAtTime(360, now + durationSec * 0.72);
  windFilter.frequency.exponentialRampToValueAtTime(160, now + durationSec * 0.94);

  noise.connect(windFilter);
  windFilter.connect(master);

  // 3-call realistic kite "chi-chi / kii-eer" vocal sequence
  scheduleKiteCall(ctx, now + 0.35, 0.38, 2850, 1980, 0.085);
  scheduleKiteCall(ctx, now + 0.92, 0.44, 2720, 1840, 0.075);
  scheduleKiteCall(ctx, now + 2.05, 0.62, 2480, 1460, 0.062);

  // Gentle low touchdown thump at landing (~4.05s)
  const landAt = now + durationSec * 0.81;
  const thumpOsc = ctx.createOscillator();
  const thumpGain = ctx.createGain();
  thumpOsc.type = "sine";
  thumpOsc.frequency.setValueAtTime(112, landAt);
  thumpOsc.frequency.exponentialRampToValueAtTime(40, landAt + 0.18);
  thumpGain.gain.setValueAtTime(0.0001, now);
  thumpGain.gain.setValueAtTime(0.14, landAt);
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, landAt + 0.22);
  thumpOsc.connect(thumpGain);
  thumpGain.connect(ctx.destination);

  try {
    noise.start(now);
    noise.stop(now + durationSec);
    thumpOsc.start(landAt);
    thumpOsc.stop(landAt + 0.25);
  } catch {
    // ignore start/stop edge errors
  }

  return () => {
    try {
      noise.stop();
      thumpOsc.stop();
      master.disconnect();
    } catch {
      // already stopped
    }
  };
}
