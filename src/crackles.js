// Compare short-window treble energy with the preceding noise floor. A snap
// often rings across several windows; keep a single event for each cluster.
export function detectCrackles(buffer) {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const step = Math.round(buffer.sampleRate * .01);
  const events = [];
  let floor = .005;
  for (let start = 1; start + step <= buffer.length; start += step) {
    const powers = channels.map(samples => {
      let sum = 0;
      for (let i = start; i < start + step; i++) sum += (samples[i] - samples[i - 1]) ** 2;
      return sum / step;
    });
    const power = powers.reduce((sum, p) => sum + p, 0);
    const energy = Math.sqrt(power / channels.length) * buffer.sampleRate / 44100;
    const time = start / buffer.sampleRate;
    if (energy > Math.max(.022, floor * 3.4) && time - (events.at(-1)?.time ?? -1) > .23) {
      const pan = (powers.at(-1) - powers[0]) / power;
      events.push({ time, pan, strength: Math.min(1, energy / .065) });
    }
    floor += (energy - floor) * .085;
  }
  return events;
}

export function createSparkClock(events, duration) {
  let previous = -1;
  return elapsed => {
    if (elapsed < 0) return;
    const position = elapsed % duration;
    const latest = events.findLast(event => event.time <= position) ?? events.at(-1);
    if (!latest) return;
    const age = (position - latest.time + duration) % duration;
    const onset = elapsed - age;
    if (age > .12 || onset < 0 || onset <= previous + .001) return;
    previous = onset;
    return latest;
  };
}
