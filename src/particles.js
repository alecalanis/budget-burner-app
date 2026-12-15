import * as THREE from 'three';
import { random } from './shared.js';
import noiseGLSL from './noise.glsl';
import { ashHeight } from './hearth.js';

export const SPARK = 0, SMOKE = 1, ASH = 2;
export function createParticles(scene, getTotal) {
  const particleLimit = 420;
  const particles = [];
  const particleGeometry = new THREE.BufferGeometry();
  const positions = new Float32Array(particleLimit * 3);
  const attributes = new Float32Array(particleLimit * 3);
  const motion = new Float32Array(particleLimit * 3);
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  particleGeometry.setAttribute('detail', new THREE.BufferAttribute(attributes, 3).setUsage(THREE.DynamicDrawUsage));
  particleGeometry.setAttribute('motion', new THREE.BufferAttribute(motion, 3).setUsage(THREE.DynamicDrawUsage));
  particleGeometry.setDrawRange(0, 0);
  const particleMat = new THREE.ShaderMaterial({
    uniforms: { pixelScale: { value: 1 } },
    transparent: true, depthWrite: false,
    vertexShader: `
      attribute vec3 detail;
      attribute vec3 motion;
      uniform float pixelScale;
      varying vec3 info;
      varying vec3 drift;
      void main() {
        info = detail;
        drift = motion;
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(detail.x * pixelScale / max(1., -mv.z), 1., 160.);
      }
    `,
    fragmentShader: `
      varying vec3 info;
      varying vec3 drift;
      ${noiseGLSL}
      void main() {
        vec2 uv = gl_PointCoord * 2. - 1.;
        float s = sin(drift.x), c = cos(drift.x);
        vec2 xy = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y);
        float radius = length(xy);
        if (info.z < .5) {
          float trail = 1. - smoothstep(.03, .44, abs(xy.x) + .36 * abs(xy.y + .15));
          float tip = 1. - smoothstep(.02, .38, length(xy - vec2(0., .25)));
          float glow = max(0., 1. - radius);
          vec3 tone = mix(vec3(.86, .16, .025), vec3(1., .87, .62), tip * drift.y);
          gl_FragColor = vec4(tone, (tip * .68 + trail * .44 + glow * .25) * info.y);
        } else if (info.z < 1.5) {
          float folds = fbm(xy * 2.7 + vec2(drift.z, drift.y * 1.2));
          float cloud = smoothstep(.03, .58, 1. - length(xy * vec2(1.05, .91)) + (folds - .5) * .6);
          vec3 tone = mix(vec3(.26, .25, .25), vec3(.52, .43, .36), drift.y * .55);
          gl_FragColor = vec4(tone, cloud * (.34 + .66 * folds) * info.y);
        } else {
          float tilt = .24 + .76 * abs(sin(drift.x * 1.4));
          float shard = 1. - smoothstep(.49, .73, abs(xy.x + xy.y * .29) / tilt + abs(xy.y) * .64);
          vec3 tone = mix(vec3(.38, .35, .32) * (1. + tilt), vec3(1., .39, .06), smoothstep(.63, 1., drift.y));
          gl_FragColor = vec4(tone, shard * info.y);
        }
      }
    `
  });
  const pointCloud = new THREE.Points(particleGeometry, particleMat);
  pointCloud.frustumCulled = false;
  pointCloud.renderOrder = 2;
  scene.add(pointCloud);

  function emit(x, y, z, kind = SPARK, energy = 1) {
    if (particles.length >= particleLimit) return;
    const smoke = kind === SMOKE;
    const flake = kind === ASH;
    const life = smoke ? random(2.3, 4.2) : flake ? random(1.1, 2.4) : random(.42, 1.3);
    particles.push({
      x, y, z, kind, energy, life, maxLife: life,
      size: smoke ? random(.31, .62) : flake ? random(.027, .081) : random(.035, .105),
      vx: random(-.42, .42) * (smoke ? .65 : energy),
      vy: smoke ? random(.36, .67) : flake ? random(.18, .64) : random(.55, 1.74) * energy,
      vz: random(-.2, .28), phase: random(0, 12)
    });
  }

  function updateParticles(dt, time) {
    let count = 0;
    for (let i = 0; i < particles.length; i++) {
      const mote = particles[i];
      mote.life -= dt;
      if (mote.life <= 0) continue;
      const ratio = mote.life / mote.maxLife;
      const age = 1 - ratio;
      const breeze = Math.sin(time * 2.4 + mote.phase);
      const smoke = mote.kind === SMOKE;
      const flake = mote.kind === ASH;
      if (flake) mote.vy += dt * (1.7 - age * 5.6);
      else if (!smoke) mote.vy -= dt * .54;
      const vx = mote.vx + breeze * (smoke ? .24 + age * .28 : flake ? .42 : .13);
      mote.x += vx * dt;
      mote.y += mote.vy * dt;
      mote.z += mote.vz * dt;
      if (mote.y < .09 && !smoke) continue;
      const offset = count * 3;
      positions[offset] = mote.x;
      positions[offset + 1] = mote.y;
      positions[offset + 2] = mote.z;
      attributes[offset] = mote.size * (smoke ? 1 + age * 2.3 : .68 + ratio * .32);
      const opacity = smoke ? (.075 + .115 * mote.energy) * (1 - age * .55) : flake ? .78 : .79 + breeze * .2;
      attributes[offset + 1] = opacity * Math.min(1, ratio * 2.8, age * 12);
      attributes[offset + 2] = mote.kind;
      motion[offset] = smoke || flake ? mote.phase + age * (flake ? 8 : 1.45) : Math.atan2(-vx, mote.vy);
      motion[offset + 1] = ratio;
      motion[offset + 2] = mote.phase;
      particles[count++] = mote;
    }
    particles.length = count;
    particleGeometry.setDrawRange(0, count);
    particleGeometry.attributes.position.needsUpdate = true;
    particleGeometry.attributes.detail.needsUpdate = true;
    particleGeometry.attributes.motion.needsUpdate = true;
  }

  // A bounded bed of flakes grows with the total. Fixed placement within the
  // hearth makes the visible accumulation reproducible from a shared URL.
  const ashCapacity = 950;
  const ashBed = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0x26211e, emissiveIntensity: .24 }),
    ashCapacity
  );
  const flakeMesh = new THREE.Object3D();
  const flakeColor = new THREE.Color();
  const paleAsh = new THREE.Color(0xcac6bd);
  let ashSeed = 14721;
  const ashRandom = () => {
    ashSeed = (Math.imul(1664525, ashSeed) + 1013904223) >>> 0;
    return ashSeed / 4294967296;
  };
  for (let i = 0; i < ashCapacity; i++) {
    const angle = ashRandom() * Math.PI * 2;
    const distance = .61 + ashRandom() ** .72 * 1.45;
    const size = .008 + ashRandom() ** 2 * .057;
    const x = Math.cos(angle) * distance * 1.22;
    const z = .53 + Math.sin(angle) * distance * .8;
    flakeMesh.position.set(x, ashHeight(x, z) + size * .12, z);
    flakeMesh.rotation.set(ashRandom() * .49, ashRandom() * Math.PI, ashRandom() * .42);
    flakeMesh.scale.set(size, size * .1, size * (.21 + ashRandom() * .59));
    flakeMesh.updateMatrix();
    ashBed.setMatrixAt(i, flakeMesh.matrix);
    ashBed.setColorAt(i, flakeColor.set(0x342d28).lerp(paleAsh, ashRandom() ** 1.6));
  }
  ashBed.frustumCulled = false;
  const ashTarget = () => ashCapacity * (1 - Math.exp(-getTotal() / 620));
  let ashCount = ashTarget();
  ashBed.count = Math.round(ashCount);
  scene.add(ashBed);


  function clear() {
    particles.length = 0;
    particleGeometry.setDrawRange(0, 0);
    ashCount = 0;
    ashBed.count = 0;
  }
  function update(dt, time) {
    ashCount += (ashTarget() - ashCount) * Math.min(1, dt * .12);
    ashBed.count = Math.round(ashCount);
    updateParticles(dt, time);
  }
  return { emit, update, clear, pixelScale: particleMat.uniforms.pixelScale };
}
