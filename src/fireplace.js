import * as THREE from 'three';
import { element, random, clamp } from './shared.js';
import { createHearth } from './hearth.js';
import { createParticles, SPARK, SMOKE } from './particles.js';
import { createVolume } from './volume.js';
import { createBills } from './bills.js';
import { createHeat } from './heat.js';
import { createFrameBudget } from './quality.js';

export function createFireplace(stage, burning, getTotal, getAudio, quality) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.setClearColor(0x100b09);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', 'Animated 3D fireplace with glowing logs, flames, and embers');
  stage.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(29, 1, .1, 35);
  camera.position.set(0, 3.8, 10.4);
  camera.lookAt(0, 1.82, -.15);
  const ambient = new THREE.HemisphereLight(0xffdfc4, 0x4b2820, .54);
  const warm = new THREE.PointLight(0xff914a, 36, 10, 2);
  warm.position.set(-.35, 1.25, .48);
  const coals = new THREE.PointLight(0xff4b17, 9, 6, 2);
  coals.position.set(.9, .45, .35);
  const fill = new THREE.DirectionalLight(0xe4c3a9, .61);
  fill.position.set(-2, 4, 8);
  scene.add(ambient, warm, coals, fill);

  const { timber, glow, emberHeat, coalMats } = createHearth(renderer, scene);
  const volume = createVolume(scene, camera);
  const { fireVolume } = volume;
  const heat = createHeat(renderer, camera, fireVolume.uniforms);
  const particles = createParticles(scene, getTotal);
  const { emit } = particles;
  const bills = createBills(scene, camera, renderer, timber, particles, volume);
  const { toss, clearBurn } = bills;

  let budget = createFrameBudget(quality);
  const outputSize = new THREE.Vector2();
  const resize = () => {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    const ratio = stage.ownerDocument.defaultView.devicePixelRatio || 1;
    const scale = Math.min(ratio, 1.4, Math.sqrt(budget.level.pixels / (width * height)));
    renderer.setDrawingBufferSize(width, height, scale);
    renderer.getDrawingBufferSize(outputSize);
    volume.resize(outputSize.x, outputSize.y, budget.level);
    camera.aspect = width / height;
    const verticalSpan = Math.max(5.9, 4.24 / camera.aspect);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(verticalSpan / 20.5));
    camera.updateProjectionMatrix();
    heat.resize(outputSize.x, outputSize.y, budget.level.postprocess);
    particles.pixelScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
  };
  function setQuality(mode) {
    budget = createFrameBudget(mode);
    resize();
  }
  new ResizeObserver(resize).observe(stage);

  const started = performance.now();
  let previous = started;
  let emberClock = 0;
  let smokeClock = 0;
  let crackleClock = 0;
  let flicker = .48;
  let frameWindow;
  let frameRequest;
  let contextLost = false;
  function setFrameWindow(host) {
    if (host === frameWindow) return;
    frameWindow?.cancelAnimationFrame(frameRequest);
    frameWindow = host;
    budget.reset();
    resize();
    frameRequest = host.requestAnimationFrame(renderFrame);
  }
  function renderFrame(timestamp) {
    frameRequest = frameWindow.requestAnimationFrame(renderFrame);
    if (frameWindow.document.hidden || contextLost) {
      budget.reset();
      return;
    }
    const level = budget.level;
    if (!budget.shouldRender(timestamp)) return;
    if (budget.level !== level) resize();
    const now = performance.now();
    const time = (now - started) / 1000;
    const elapsed = (now - previous) / 1000;
    const dt = clamp(elapsed, 0, .05);
    previous = now;
    flicker = .53 + Math.sin(time * 8.6) * .14 + Math.cos(time * 13.3) * .095 + Math.sin(time * 3.23) * .17;
    warm.intensity = 18 + flicker * 17 + Math.min(burning.size, 5) * 2;
    warm.position.x = -.35 + Math.cos(time * 3.7) * .36;
    coals.intensity = 8.6 + Math.sin(time * 4.8) * 2.6;
    emberHeat.value = .58 + flicker * .45;
    glow.material.opacity = .3 + flicker * .22;
    for (let i = 5; i < coalMats.length; i++) {
      coalMats[i].emissiveIntensity = 5 + Math.sin(time * 3.1 + i * 13.9) * 3 + flicker * 3;
    }
    fireVolume.uniforms.time.value = time;
    fireVolume.uniforms.heat.value = Math.min(1, burning.size * .18);
    fireVolume.uniforms.draught.value.set(
      .32 + .26 * Math.sin(time * 2.3) + .16 * Math.sin(time * 4.1 + 1.1),
      .46 + .44 * Math.sin(time * 1.55 + 1.5) + .24 * Math.sin(time * 3.19),
      .37 + .31 * Math.sin(time * 2.01 + 5.3) + .17 * Math.cos(time * 4.5),
      .35 + .21 * Math.sin(time * 3.4) + .22 * Math.sin(time * 5.1 + 2.1)
    );
    if (time >= emberClock) {
      emit(random(-1.6, 1.6), random(.55, 1.35), random(-.3, .9));
      emberClock = time + random(.035, .12);
    }
    const audio = getAudio();
    const snap = audio?.playing ? audio.spark() : null;
    if (snap || (!audio?.playing && time >= crackleClock)) {
      const strength = snap?.strength ?? random(.35, .85);
      const x = snap ? clamp(snap.pan * 2 + random(-.65, .65), -1.5, 1.5) : random(-1.5, 1.5);
      const z = random(.35, .9);
      if (!snap) audio?.crackle(x);
      for (let i = 0; i < 2 + Math.round(8 * strength); i++) {
        emit(x + random(-.1, .1), random(.62, .86), z, SPARK, random(.8, 1.2) + strength * .7);
      }
      crackleClock = time + random(.65, 2.8);
    }
    if (time >= smokeClock) {
      emit(random(-1.1, 1.1), random(1.28, 1.95), random(-.9, -.24), SMOKE, .25);
      smokeClock = time + random(.22, .46);
    }
    bills.update(now, time);
    particles.update(dt, time);
    heat.advance(dt);
    volume.render(renderer, bills.active);
    renderer.render(scene, camera);
    if (budget.level.postprocess) heat.draw();
  }
  setFrameWindow(stage.ownerDocument.defaultView);
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    const status = element('render-status');
    status.textContent = 'The 3D fireplace is temporarily unavailable.';
    status.hidden = false;
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    resize();
    element('render-status').hidden = true;
  });
  return { toss, clearBurn, setFrameWindow, setQuality, get flicker() { return flicker; } };
}
