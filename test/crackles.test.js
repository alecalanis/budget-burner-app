import test from 'node:test';
import assert from 'node:assert/strict';
import { detectCrackles, createSparkClock } from '../src/crackles.js';

test('a low rumble and a ringing snap produce just one directional shower', () => {
  const rate = 48000;
  const left = Float32Array.from({ length: rate }, (_, i) => .15 * Math.sin(i * 2 * Math.PI * 90 / rate));
  const right = left.slice();
  for (const t of [.3, .32, .38]) right[Math.round(t * rate) + 2] += .75;
  const events = detectCrackles({
    length: rate, numberOfChannels: 2, sampleRate: rate, getChannelData: i => [left, right][i]
  });
  assert.equal(events.length, 1);
  assert.ok(Math.abs(events[0].time - .3) < .01);
  assert.ok(events[0].pan > .9);
});

test('the audio clock emits once per snap across loop boundaries and skips stale events', () => {
  const events = [{ time: .2 }, { time: .97 }];
  const spark = createSparkClock(events, 1);
  assert.equal(spark(.01), undefined);
  assert.equal(spark(.24), events[0]);
  assert.equal(spark(.26), undefined);
  assert.equal(spark(1.02), events[1]);
  assert.equal(spark(1.03), undefined);
  assert.equal(spark(1.22), events[0]);
  assert.equal(spark(8.6), undefined);
  assert.equal(spark(8.99), events[1]);
});
