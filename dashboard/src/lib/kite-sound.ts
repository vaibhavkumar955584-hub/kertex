/**
 * Plays the real uploaded kite audio (/audio/kite.mp3) synced to the 5-second infinity trajectory,
 * fading out smoothly as the 3D K lands at (0, 0). Fails silently if blocked by browser autoplay policy.
 */

export function playKiteFlightSound(durationSec = 5.0): () => void {
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    return () => {};
  }

  const audio = new Audio("/audio/kite.mp3");
  audio.preload = "auto";
  audio.volume = 0.72;

  let fadeInterval: number | null = null;
  let stopTimer: number | null = null;
  let stopped = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (fadeInterval !== null) {
      window.clearInterval(fadeInterval);
      fadeInterval = null;
    }
    if (stopTimer !== null) {
      window.clearTimeout(stopTimer);
      stopTimer = null;
    }
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch {
      // ignore
    }
  };

  // Smooth fade-out during the final 0.8s touchdown settle
  const fadeStartMs = Math.max(0, (durationSec - 0.8) * 1000);
  const fadeTimer = window.setTimeout(() => {
    if (stopped) return;
    const startVol = audio.volume;
    const steps = 16;
    let step = 0;
    fadeInterval = window.setInterval(() => {
      step += 1;
      audio.volume = Math.max(0, startVol * (1 - step / steps));
      if (step >= steps) {
        stop();
      }
    }, 50);
  }, fadeStartMs);

  stopTimer = window.setTimeout(stop, durationSec * 1000 + 80);

  audio.play().catch(() => {
    // Browser autoplay policy blocked unmuted playback before first user gesture
    window.clearTimeout(fadeTimer);
    stop();
  });

  return () => {
    window.clearTimeout(fadeTimer);
    stop();
  };
}
