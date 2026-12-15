import { stage, element, notes, euros, chooseNote } from './shared.js';
import { createAudio } from './audio.js';
import { readState, createSession } from './session.js';
import { setupPip } from './pip.js';

const restored = await readState();
const denomination = value => notes.find(note => note.value === value);
const wholeNumber = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const nonNegative = value => Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER ? value : 0;
const preferences = {
  people: wholeNumber(restored.people, 1, 50) ? restored.people : 5,
  hourly: Number.isFinite(restored.hourly * 50) && typeof restored.hourly === 'number' && restored.hourly >= 0 ?
    restored.hourly : element('hourly').valueAsNumber,
  quality: [...element('quality').options].some(option => option.value === restored.quality) ? restored.quality : 'auto',
  volume: wholeNumber(restored.volume, 0, 100) ? restored.volume : 55,
  lastNote: denomination(restored.lastNote)?.value ?? 50
};
let fireplace;
let startupThrows = [];
let paused = restored.paused === true;
let muted = restored.muted !== false;
let elapsedMs = nonNegative(restored.elapsedMs);
let total = nonNegative(restored.total) + nonNegative(restored.pending);
// Version 1 tracked unpaid spend, not prepaid time. Carry over the ledger but
// let the next automatic note start the new balance.
const restoredCredit = restored.credit;
let credit = restored.v === 2 && Number.isFinite(restoredCredit) &&
  Math.abs(restoredCredit) <= Number.MAX_SAFE_INTEGER ? restoredCredit : 0;
let next = denomination(restored.next) ?? chooseNote();
let lastTick = Date.now();
let lastEvent = 0;
let flights = 0;
let pending = 0;
const burning = new Set();

const { saveState, checkpointDue } = createSession(() => ({
  v: 2, ...preferences, muted, paused, total, pending, elapsedMs, credit, next: next.value
}));

const durationFormat = seconds => {
  const minutes = Math.floor(seconds / 60);
  const twoDigits = value => String(value).padStart(2, '0');
  if (minutes < 60) return twoDigits(minutes) + ':' + twoDigits(seconds % 60);
  return Math.floor(minutes / 60) + ':' + twoDigits(minutes % 60) + ':' + twoDigits(seconds % 60);
};

function updateCounter() {
  element('total').textContent = euros(total);
}

function showBurning() {
  const count = burning.size;
  element('burning').textContent = count ? count + (count === 1 ? ' bill burning' : ' bills burning') : '';
}

function throwBill(note, origin) {
  const id = ++lastEvent;
  const landed = (x = 0) => {
    flights--;
    pending -= note.value;
    total += note.value;
    updateCounter();
    burning.add(id);
    showBurning();
    element('last').textContent = euros(note.value) + ' added · ' + origin;
    soundscape?.flare(x);
    void saveState();
  };
  const finished = () => { burning.delete(id); showBurning(); };
  flights++;
  pending += note.value;
  credit += note.value;
  const play = () => {
    if (fireplace) fireplace.toss(note, landed, finished);
    else {
      landed();
      setTimeout(finished, note.seconds * 1000);
    }
  };
  if (startupThrows) startupThrows.push(play);
  else play();
  void saveState();
  updateCountdown();
}

function updateCountdown() {
  const rate = preferences.people * preferences.hourly;
  const seconds = Math.ceil(Math.max(0, credit) / rate * 3600);
  element('next-bill').textContent = 'Next: ' + euros(next.value);
  element('next-time').textContent = paused ? 'Paused' : !rate ? 'No spend' :
    !Number.isSafeInteger(seconds) || seconds > 35999999 ? '> 9,999 h' : durationFormat(seconds);
}

let elapsedSeconds = -1;
function tick() {
  const now = Date.now();
  const elapsed = Math.max(0, now - lastTick);
  lastTick = now;
  const rate = preferences.people * preferences.hourly;
  if (!paused) {
    elapsedMs += elapsed;
    credit -= elapsed / 3600000 * rate;
  }
  const secondsBurnt = Math.floor(elapsedMs / 1000);
  if (secondsBurnt !== elapsedSeconds) {
    elapsedSeconds = secondsBurnt;
    element('elapsed').textContent = durationFormat(secondsBurnt);
  }
  let unseenTotal = 0;
  let steps = 0;
  while (!paused && rate > 0 && credit <= 1e-9 && steps < 1000) {
    const due = next;
    next = chooseNote();
    steps++;
    // A throttled tab may owe many bills; count all, but only animate a few concurrently.
    if ((fireplace || startupThrows) && !stage.ownerDocument.hidden && burning.size + flights < 6) throwBill(due, 'Auto burn');
    else {
      credit += due.value;
      unseenTotal += due.value;
    }
  }
  if (unseenTotal) {
    total += unseenTotal;
    updateCounter();
    element('last').textContent = euros(unseenTotal) + ' added · Auto burn';
  }
  updateCountdown();
  if (steps || (!paused && checkpointDue(now))) void saveState();
}

function updateRate() {
  const { people, hourly } = preferences;
  element('rate-summary').textContent = people + (people === 1 ? ' person' : ' people') +
    ' × ' + euros(hourly) + '/hr · ' + euros(people * hourly) + '/hr total';
}

element('people').value = preferences.people;
element('hourly').value = preferences.hourly;
element('quality').value = preferences.quality;
element('volume').value = preferences.volume;
element('volume-value').textContent = preferences.volume + '%';

const dock = document.querySelector('.dock');
let openTool;
let pinned = false;
let hoverTimer;

function showPanel(tool, keepOpen = false) {
  clearTimeout(hoverTimer);
  if (openTool && openTool !== tool) {
    openTool.querySelector('.panel').hidden = true;
    openTool.querySelector('[aria-expanded]').setAttribute('aria-expanded', 'false');
  }
  openTool = tool;
  pinned = keepOpen;
  if (tool) {
    tool.querySelector('.panel').hidden = false;
    tool.querySelector('[aria-expanded]').setAttribute('aria-expanded', 'true');
  }
}

for (const tool of dock.querySelectorAll('.tool')) {
  const panel = tool.querySelector('.panel');
  const trigger = tool.querySelector('[aria-expanded]');
  tool.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(hoverTimer);
    if (openTool === tool || pinned || openTool?.querySelector('.panel').contains(tool.ownerDocument.activeElement)) return;
    hoverTimer = setTimeout(() => showPanel(tool), Number(tool.dataset.delay));
  });
  tool.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(hoverTimer);
    if (openTool === tool && !pinned && !panel.contains(tool.ownerDocument.activeElement)) {
      hoverTimer = setTimeout(() => showPanel(null), 120);
    }
  });
  tool.addEventListener('focusout', event => {
    if (openTool === tool && !pinned && !tool.contains(event.relatedTarget) && !tool.matches(':hover')) showPanel(null);
  });
  tool.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' && event.target instanceof HTMLButtonElement && !panel.contains(event.target)) {
      event.preventDefault();
      showPanel(tool, true);
      panel.querySelector('button, input')?.focus();
    }
    if (event.key === 'Escape' && openTool) {
      event.preventDefault();
      showPanel(null);
      trigger.focus();
    }
  });
}
stage.addEventListener('pointerdown', event => {
  if (openTool && !dock.contains(event.target)) showPanel(null);
});
for (const id of ['choose', 'settings-toggle']) {
  element(id).addEventListener('click', event => {
    const tool = event.currentTarget.closest('.tool');
    showPanel(openTool === tool && pinned ? null : tool, true);
  });
}

function updateRepeat() {
  const label = euros(preferences.lastNote);
  element('repeat-value').textContent = label;
  element('repeat').setAttribute('aria-label', 'Throw a ' + label + ' bill again');
  for (const button of element('notes').children) button.dataset.last = String(Number(button.value) === preferences.lastNote);
}

for (const note of notes) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'note';
  button.value = note.value;
  button.style.setProperty('--note', note.ink);
  button.textContent = euros(note.value);
  button.setAttribute('aria-label', 'Throw a ' + euros(note.value) + ' bill');
  button.addEventListener('click', () => {
    preferences.lastNote = note.value;
    updateRepeat();
    showPanel(null);
    element('repeat').focus({ preventScroll: true });
    throwBill(note, 'Manual');
  });
  element('notes').append(button);
}
updateRepeat();
element('repeat').addEventListener('click', () => throwBill(notes.find(note => note.value === preferences.lastNote), 'Manual'));
element('settings').addEventListener('submit', event => {
  event.preventDefault();
  const hourly = element('hourly');
  if (!Number.isFinite(element('people').valueAsNumber * hourly.valueAsNumber)) return;
  tick();
  preferences.people = element('people').valueAsNumber;
  preferences.hourly = hourly.valueAsNumber;
  if (preferences.quality !== element('quality').value) {
    preferences.quality = element('quality').value;
    fireplace?.setQuality(preferences.quality);
  }
  updateRate();
  tick();
  void saveState();
  element('saved').textContent = 'Budget settings applied.';
});
function updatePauseButton() {
  const button = element('pause');
  button.dataset.paused = String(paused);
  button.setAttribute('aria-label', paused ? 'Resume auto burn' : 'Pause auto burn');
}
element('pause').addEventListener('click', () => {
  tick();
  paused = !paused;
  updatePauseButton();
  tick();
  void saveState();
});
element('restart').addEventListener('click', () => {
  elapsedMs = 0;
  total = 0;
  pending = 0;
  credit = 0;
  flights = 0;
  next = chooseNote();
  lastTick = Date.now();
  burning.clear();
  if (startupThrows) startupThrows.length = 0;
  fireplace?.clearBurn();
  showPanel(null);
  element('last').textContent = 'Burn restarted';
  updateCounter();
  showBurning();
  tick();
  void saveState();
});

let soundscape;
let audioReady = false;
function updateSoundButton() {
  const button = element('sound');
  button.dataset.muted = String(muted || !audioReady);
  button.setAttribute('aria-label', muted ? 'Unmute fire audio' : audioReady ? 'Mute fire audio' : 'Enable fire audio');
}

updateCounter();
updatePauseButton();
updateSoundButton();
updateRate();
tick();
void saveState();
document.addEventListener('visibilitychange', () => {
  tick();
  void saveState();
});

element('sound').addEventListener('click', async event => {
  const button = event.currentTarget;
  if (event.pointerType === 'touch') showPanel(button.closest('.tool'), true);
  button.disabled = true;
  try {
    if (!soundscape) soundscape = createAudio(burning);
    if (muted || !audioReady) {
      await soundscape.resume();
      audioReady = true;
      muted = false;
    } else {
      muted = true;
    }
    updateSoundButton();
    soundscape.volume(muted ? 0 : preferences.volume / 100);
    element('audio-status').hidden = true;
    void saveState();
  } catch {
    element('audio-status').textContent = 'Audio is not available in this browser.';
    element('audio-status').hidden = false;
    showPanel(button.closest('.tool'), true);
  } finally { button.disabled = false; }
});
element('volume').addEventListener('input', event => {
  preferences.volume = event.target.valueAsNumber;
  element('volume-value').textContent = preferences.volume + '%';
  if (!muted && audioReady) soundscape.volume(preferences.volume / 100);
});
element('volume').addEventListener('change', () => void saveState());
function updateAudioMeter() {
  element('level').value = soundscape?.update(fireplace?.flicker ?? .4) ?? 0;
}

let timerWindow;
let budgetTimer;
let meterTimer;
function runTimers(host) {
  timerWindow?.clearInterval(budgetTimer);
  timerWindow?.clearInterval(meterTimer);
  timerWindow = host;
  budgetTimer = host.setInterval(tick, 200);
  meterTimer = host.setInterval(updateAudioMeter, 70);
}
runTimers(window);

setupPip(host => {
  runTimers(host);
  fireplace?.setFrameWindow(host);
}, () => showPanel(null));

async function loadRenderer() {
  const bytes = Uint8Array.from(atob(element('renderer').textContent), c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const module = await new Response(stream, { headers: { 'Content-Type': 'text/javascript' } }).blob();
  const url = URL.createObjectURL(module);
  try {
    return await import(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

try {
  const { createFireplace } = await loadRenderer();
  fireplace = createFireplace(stage, burning, () => total, () => soundscape, preferences.quality);
  element('render-status').hidden = true;
} catch (error) {
  element('render-status').textContent = 'The 3D fireplace needs WebGL 2 and gzip support. The budget controls still work.';
  console.warn('Budget burner:', error);
} finally {
  const queued = startupThrows;
  startupThrows = null;
  for (const play of queued) play();
}
