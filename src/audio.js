import { random, clamp } from './shared.js';
import recording from '../assets/fire.mp3';
import { createSparkClock, detectCrackles } from './crackles.js';

export function createAudio(burning) {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) throw new Error('Web Audio unavailable');
  let muted = true;
  const context = new Context();
  const master = context.createGain();
  master.gain.value = 0;
  const analyser = context.createAnalyser();
  analyser.fftSize = 256;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 6;
  limiter.attack.value = .002;
  limiter.release.value = .15;
  master.connect(limiter).connect(analyser).connect(context.destination);
  const samples = new Float32Array(analyser.fftSize);

  const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
  const noise = buffer.getChannelData(0);
  for (let i = 0; i < noise.length; i++) noise[i] = random(-1, 1);

  function layer(frequency, q, pan, speed) {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    const stereo = context.createStereoPanner();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = speed;
    stereo.pan.value = pan;
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = q;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(stereo).connect(master);
    return { source, filter, gain: gain.gain };
  }

  const bed = layer(130, .72, 0, .81);
  const hiss = layer(2100, .55, -.32, .97);
  const air = layer(720, .65, .38, 1.13);
  for (const voice of [bed, hiss, air]) voice.source.start(0, random(0, 4));

  let lastFlare = -Infinity;
  let nextPop = 0;
  let track;
  let sparkClock;
  let startTime;
  function burst(now, pan, frequency, energy, duration, q) {
    const { source, filter, gain } = layer(frequency, q, pan, 1);
    filter.frequency.exponentialRampToValueAtTime(frequency * .48, now + duration);
    gain.setValueAtTime(0, now);
    gain.linearRampToValueAtTime(energy, now + .001);
    gain.exponentialRampToValueAtTime(.0001, now + duration);
    source.start(now, random(0, 4));
    source.stop(now + duration);
  }

  function crackle(x, paper = false) {
    if (muted || context.state !== 'running') return;
    const now = context.currentTime;
    const pan = clamp(x * .44, -.8, .8);
    if (!paper) burst(now, pan, random(420, 950), .92, random(.09, .18), 2.3);
    else burst(now, pan, 3200, .15, .38, .65);
    const count = Math.floor(random(3, 8));
    for (let i = 0; i < count; i++) {
      const delay = i * random(.009, paper ? .085 : .035);
      burst(now + delay, pan, random(1800, 6100), random(.22, .67) / (1 + i), random(.014, .065), 1.4);
    }
  }

  return {
    async resume() {
      await context.resume();
      if (track) return;
      const bytes = Uint8Array.from(atob(recording), c => c.charCodeAt(0));
      let decoded;
      try {
        decoded = await context.decodeAudioData(bytes.buffer);
      } catch (error) {
        if (error.name !== 'EncodingError') throw error;
        console.warn('Cannot decode the fireplace recording; using synthetic fire audio.', error);
        return;
      }
      sparkClock = createSparkClock(detectCrackles(decoded), decoded.duration);
      const source = context.createBufferSource();
      source.buffer = decoded;
      source.loop = true;
      track = context.createGain();
      source.connect(track).connect(master);
      startTime = context.currentTime;
      source.start(startTime);
    },
    get playing() { return !!track && !muted && context.state === 'running'; },
    spark() {
      return sparkClock(context.currentTime - startTime - (context.outputLatency || 0));
    },
    volume(value) { muted = value === 0; master.gain.setTargetAtTime(value * .9, context.currentTime, .045); },
    crackle,
    flare(x) {
      if (muted || context.currentTime - lastFlare < .08) return;
      lastFlare = context.currentTime;
      crackle(x, true);
    },
    update(flicker) {
      if (muted || context.state !== 'running') return 0;
      const now = context.currentTime;
      const heat = Math.exp((lastFlare - now) * 1.4);
      const activity = clamp(flicker * .6 + Math.min(burning.size, 4) * .09 + heat, 0, 1);
      const mix = track ? .18 : 1;
      if (track) track.gain.setTargetAtTime(.94 + activity * .36, now, .16);
      bed.gain.setTargetAtTime((.48 + activity * .34) * mix, now, .16);
      bed.filter.frequency.setTargetAtTime(105 + activity * 115, now, .18);
      air.gain.setTargetAtTime((.04 + activity * .065) * mix, now, .24);
      hiss.gain.setTargetAtTime((.012 + activity * .016) * mix + heat * .062, now, .07);
      if (!track && now >= nextPop) {
        burst(now, random(-.65, .65), random(1300, 5600), random(.035, .29), random(.012, .072), 1.2);
        nextPop = now + random(.075, .51) / (1 + activity);
      }
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
      return clamp(rms * 5, 0, 1);
    }
  };
}
