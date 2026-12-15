const levels = {
  low:    { pixels: 280000, fireScale: .5, steps: 20, fps: 20, postprocess: false },
  medium: { pixels: 600000, fireScale: .68, steps: 32, fps: 30, postprocess: false },
  high:   { pixels: 1000000, fireScale: 1, steps: 44, fps: 60, postprocess: true }
};

export function createFrameBudget(mode) {
  const auto = mode === 'auto';
  let level = auto ? levels.medium : levels[mode];
  let next = 0;
  let previous;
  let elapsed = 0;
  let frames = 0;
  let spare = 0;
  let healthy = 0;

  function reset() {
    next = elapsed = frames = spare = healthy = 0;
    previous = undefined;
  }

  function shouldRender(now) {
    if (previous !== undefined && now - previous > 1500) reset();
    if (now < next - 1) {
      spare++;
      return false;
    }
    if (auto && previous !== undefined) {
      elapsed += now - previous;
      frames++;
      // Drop quickly under load. Only try higher detail when the display
      // has supplied spare animation callbacks for a sustained interval.
      if (elapsed >= 2000) {
        const fps = frames * 1000 / elapsed;
        if (level !== levels.low && fps < 23) {
          level = level === levels.high ? levels.medium : levels.low;
          healthy = 0;
        } else if (level !== levels.high && spare > frames * .6 && fps > level.fps * .94) {
          healthy += elapsed;
          if (healthy >= 10000) {
            level = level === levels.low ? levels.medium : levels.high;
            healthy = 0;
          }
        } else {
          healthy = 0;
        }
        elapsed = frames = spare = 0;
      }
    }
    previous = now;
    const interval = 1000 / (auto ? Math.min(level.fps, 30) : level.fps);
    next = (next && now - next < interval ? next : now) + interval;
    return true;
  }

  return { shouldRender, reset, get level() { return level; } };
}
