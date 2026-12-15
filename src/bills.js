import * as THREE from 'three';
import { element, notes, random, clamp } from './shared.js';
import { SPARK, SMOKE, ASH } from './particles.js';
import noiseGLSL from './noise.glsl';
import { ashHeight } from './hearth.js';

const riseSeconds = .34;
const releaseSeconds = riseSeconds + .39;

export function createBills(scene, camera, renderer, timber, particles, volume) {
  const { emit } = particles;
  const { fireVolume, paperJets } = volume;
  const textureLoader = new THREE.TextureLoader();
  const noteMaps = new Map(notes.map(note => {
    const loadSide = side => {
      const asset = element('ecb-' + note.value + '-' + side);
      const texture = textureLoader.load(asset.textContent);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
      return texture;
    };
    return [note.value, { front: loadSide('front'), reverse: loadSide('reverse') }];
  }));
  const activeBills = [];
  const burnPosition = new THREE.Vector3();
  const paperRow = new THREE.Vector3();
  const paperPoint = new THREE.Vector3();
  const paperColumns = 24, paperRows = 14;
  function locateOnPaper(mesh, u, v) {
    const vertices = mesh.geometry.attributes.position;
    const col = clamp(u, 0, 1) * paperColumns;
    const row = (1 - clamp(v, 0, 1)) * paperRows;
    const left = Math.min(Math.floor(col), paperColumns - 1);
    const top = Math.min(Math.floor(row), paperRows - 1);
    const index = top * (paperColumns + 1) + left;
    const below = index + paperColumns + 1;
    burnPosition.fromBufferAttribute(vertices, index).lerp(paperPoint.fromBufferAttribute(vertices, index + 1), col - left);
    paperRow.fromBufferAttribute(vertices, below).lerp(paperPoint.fromBufferAttribute(vertices, below + 1), col - left);
    burnPosition.lerp(paperRow, row - top).applyMatrix4(mesh.matrixWorld);
  }
  const surfaceProbe = new THREE.Vector3();
  const worldUpLocal = new THREE.Vector3();
  const inversePaperRotation = new THREE.Quaternion();
  const landingRotation = new THREE.Euler(0, 0, 0, 'YXZ');

  function woodSurface(x, z) {
    let top = Math.max(.07, ashHeight(x, z));
    for (const { a, b, radius, length } of timber) {
      const along = ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / (length * length);
      if (along < 0 || along > 1) continue;
      const offsetX = x - THREE.MathUtils.lerp(a.x, b.x, along);
      const offsetZ = z - THREE.MathUtils.lerp(a.z, b.z, along);
      const riseSquared = (radius * 1.01) ** 2 - offsetX ** 2 - offsetZ ** 2;
      if (riseSquared > 0) top = Math.max(top, THREE.MathUtils.lerp(a.y, b.y, along) + Math.sqrt(riseSquared));
    }
    return top;
  }

  function contactHeight(x, z, width, height, pitch, yaw, roll) {
    landingRotation.set(pitch, yaw, roll);
    let floor = .16;
    for (const u of [-.5, 0, .5]) {
      for (const v of [-.5, 0, .5]) {
        surfaceProbe.set(u * width, v * height, 0).applyEuler(landingRotation);
        floor = Math.max(floor, woodSurface(x + surfaceProbe.x, z + surfaceProbe.z) - surfaceProbe.y);
      }
    }
    return floor + .035;
  }
  function toss(note, onLand, onFinish) {
    const maps = noteMaps.get(note.value);
    const angle = random(0, Math.PI * 2);
    const edgeDirection = new THREE.Vector2(Math.cos(angle), Math.sin(angle));
    const hole = new THREE.Vector3(random(.17, .83), random(.2, .8), Math.random() < .72 ? random(.23, .62) : 1.4);
    const signal = { value: -.34 };
    const reveal = { value: 1 };
    const seed = { value: random(0, 99) };
    const paper = new THREE.MeshStandardMaterial({
      map: maps.front, side: THREE.DoubleSide, roughness: .88,
      emissive: 0x6a3017, emissiveIntensity: .18
    });
    paper.onBeforeCompile = shader => {
      shader.uniforms.burnFront = signal;
      shader.uniforms.reveal = reveal;
      shader.uniforms.billSeed = seed;
      shader.uniforms.edgeDirection = { value: edgeDirection };
      shader.uniforms.hole = { value: hole };
      shader.uniforms.reverseMap = { value: maps.reverse };
      shader.fragmentShader = `
        uniform float burnFront;
        uniform float reveal;
        uniform float billSeed;
        uniform vec2 edgeDirection;
        uniform vec3 hole;
        uniform sampler2D reverseMap;
        ${noiseGLSL}
      ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        vec2 p = vMapUv;
        diffuseColor *= gl_FrontFacing ? texture2D(map, p) : texture2D(reverseMap, vec2(1. - p.x, p.y));
        float projection = dot(p - .5, edgeDirection) / dot(abs(edgeDirection), vec2(1.)) + .5;
        float rearIgnition = hole.z + length((p - hole.xy) * vec2(1., .84)) * 1.35;
        float fibrous = (fbm(p * vec2(14., 11.) + billSeed) - .5) * .29;
        float tear = min(projection, rearIgnition) + fibrous;
        float edge = tear - burnFront;
        float crust = fbm(p * vec2(46., 29.) + billSeed);
        float fracture = smoothstep(.37, .67, crust) * .105;
        if (edge < -fracture) discard;
        float uncharred = smoothstep(.035, .17 + fibrous * .32, edge);
        vec3 carbon = vec3(.012, .009, .008) * (.28 + crust);
        vec3 ash = vec3(.21, .19, .17) * crust * crust;
        diffuseColor.rgb = mix(mix(ash, carbon, smoothstep(-.075, -.018, edge)), diffuseColor.rgb, uncharred);
      `).replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        totalEmissiveRadiance *= uncharred;
        totalEmissiveRadiance += diffuseColor.rgb * .48 * reveal;
        totalEmissiveRadiance += vec3(2.7, .32, .013) * (1. - smoothstep(.0, .028, abs(edge))) * (.25 + crust);
      `);
    };
    const width = 1.37 + Math.log10(note.value) * .15;
    const height = width * Number(element('ecb-' + note.value + '-front').dataset.ratio);
    const geometry = new THREE.PlaneGeometry(width, height, paperColumns, paperRows);
    const mesh = new THREE.Mesh(geometry, paper);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.layers.enable(2);
    scene.add(mesh);
    const side = Math.random() > .5 ? 1 : -1;
    const flip = Math.random() < .48 ? (Math.random() < .5 ? -1 : 1) : 0;
    const turn = Math.random() < .37 ? side * Math.PI : 0;
    const bill = {
      mesh, geometry, paper, signal, reveal, width, height, onLand, onFinish, start: performance.now(),
      base: geometry.attributes.position.array.slice(), side,
      x: random(-1.11, 1.11), z: random(.67, 1.01), landed: false,
      yaw: random(-.7, .7) + turn, pitch: random(-1.53, -1.01) + flip * Math.PI, bank: random(-.33, .33),
      face: flip ? -1 : 1, drift: random(.36, 1.12) * side, lift: random(.85, 1.6),
      slide: random(.09, .27), flight: random(1.04, 1.55), nextSpark: 0,
      edgeDirection, hole, ignition: random(.35, 2.7),
      duration: note.seconds * random(.9, 1.1), curl: random(-.32, .39),
      bankSwing: random(.23, .94) * side,
      wobble: random(16, 25), phase: random(0, 6.28)
    };
    const contactPitch = bill.pitch + .24;
    bill.contactHeight = contactHeight(bill.x, bill.z, width, height, contactPitch, bill.yaw, bill.bank);
    bill.restHeight = contactHeight(bill.x - bill.side * bill.slide, bill.z - .16, width, height, bill.pitch, bill.yaw, 0);
    activeBills.push(bill);
  }

  function disposeBill(bill) {
    scene.remove(bill.mesh);
    bill.geometry.dispose();
    bill.paper.dispose();
  }

  function clearBurn() {
    for (const bill of activeBills) disposeBill(bill);
    activeBills.length = 0;
    particles.clear();
  }

  function updateBill(bill, now, time) {
    const age = (now - bill.start) / 1000;
    const airborne = age - releaseSeconds;
    const landingAge = airborne - bill.flight;
    const u = clamp(airborne / bill.flight, 0, 1);
    const burn = clamp((landingAge - bill.ignition) / bill.duration, 0, 1);
    const pulse = burn + .035 * (Math.sin(burn * 12.566 + bill.phase) - Math.sin(bill.phase)) * Math.sin(burn * Math.PI);
    if (!bill.landed && u >= 1) {
      bill.landed = true;
      bill.onLand(bill.x);
      const y = bill.contactHeight - .10;
      for (let j = 0; j < 15; j++) emit(bill.x + random(-.24, .24), y, bill.z, SPARK, random(.9, 1.65));
      for (let j = 0; j < 7; j++) emit(bill.x + random(-.38, .38), y + random(.04, .38), bill.z + random(-.12, .18), SMOKE, random(.7, 1.45));
      for (let j = 0; j < 4; j++) emit(bill.x + random(-.22, .22), y, bill.z, ASH);
    }
    if (burn >= 1) {
      disposeBill(bill);
      bill.onFinish();
      return false;
    }

    const { mesh, base, signal } = bill;
    mesh.visible = true;
    const settleTime = Math.max(0, landingAge);
    const drag = 1 - (1 - clamp(settleTime / .63, 0, 1)) ** 3;
    const recoil = Math.sin(settleTime * 26) * Math.exp(-settleTime * 8.5);
    // Frame the face in camera space, including on narrow phones and in PiP.
    const frameWidth = Math.min(.71, .6 * camera.aspect);
    const halfHeight = bill.width / (2 * frameWidth);
    const depth = halfHeight / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const below = (1 - clamp(age / riseSeconds, 0, 1)) ** 3;
    const startY = -.24 * halfHeight - below * (.76 * halfHeight + bill.height * .67);
    const startX = camera.aspect < 1.15 ? -.29 : .08 * bill.side;
    mesh.position.set(startX, startY, -depth).applyQuaternion(camera.quaternion).add(camera.position);

    const arc = 4 * u * (1 - u);
    const reach = 1 - (1 - u) ** 1.65;
    const spin = THREE.MathUtils.smootherstep(u, 0, 1);
    const flutter = Math.sin(airborne * bill.wobble + bill.phase) * arc;
    const { lerp } = THREE.MathUtils;
    mesh.position.x = lerp(mesh.position.x, bill.x, reach) + bill.drift * arc - bill.side * bill.slide * drag;
    mesh.position.y = lerp(mesh.position.y, lerp(bill.contactHeight, bill.restHeight, drag), u) +
      bill.lift * arc + .11 * recoil + .065 * flutter;
    mesh.position.z = lerp(mesh.position.z, bill.z, reach) - .16 * drag;
    mesh.rotation.set(
      lerp(camera.rotation.x, bill.pitch + .24 * (1 - drag), spin) + flutter * .35 - recoil * .18,
      bill.yaw * spin + .31 * bill.side * Math.sin(u * Math.PI * 2) * arc,
      bill.bank * spin * (1 - drag) + bill.bankSwing * arc - flutter * .2 + .16 * recoil,
      'YXZ'
    );
    bill.reveal.value = 1 - THREE.MathUtils.smoothstep(u, 0, .55);
    signal.value = burn === 0 ? -.34 : -.105 + 1.23 * pulse + .14 * burn ** 8;
    const vertices = bill.geometry.attributes.position;
    const nearWood = u > .81;
    if (nearWood) {
      mesh.updateMatrixWorld();
      inversePaperRotation.copy(mesh.quaternion).invert();
      worldUpLocal.set(0, 1, 0).applyQuaternion(inversePaperRotation);
    }
    for (let i = 0; i < vertices.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1];
      const wake = Math.sin(x * 3.6 - age * bill.wobble + y * 4.1 + bill.phase) * (.006 + arc * .078);
      const impactWave = .14 * Math.sin(settleTime * 25 - y * 13 + x * 2) *
        (1 - Math.exp(-settleTime * 30)) * Math.exp(-settleTime * 7);
      const edgeAxis = x * bill.edgeDirection.x + y * bill.edgeDirection.y;
      const buckle = edgeAxis ** 2 * (.15 * spin + burn * (.95 + bill.curl));
      const sag = -.16 * x ** 2 * drag + .16 * burn * Math.sin(x * 4.7 + y * 5 + bill.phase);
      const z = wake + bill.face * (impactWave + buckle + sag);
      if (nearWood) {
        surfaceProbe.set(x, y, z).applyMatrix4(mesh.matrixWorld);
        const correction = Math.max(0, woodSurface(surfaceProbe.x, surfaceProbe.z) + .022 - surfaceProbe.y);
        vertices.setXYZ(i, x + worldUpLocal.x * correction, y + worldUpLocal.y * correction, z + worldUpLocal.z * correction);
      } else {
        vertices.setXYZ(i, x, y, z);
      }
    }
    vertices.needsUpdate = true;
    bill.geometry.computeVertexNormals();

    if (signal.value > -.04 && signal.value < 1.04) {
      // Follow the shader's projected burn front on the curled, settled mesh.
      const { x, y } = bill.edgeDirection;
      const across = clamp(signal.value, 0, 1) - .5;
      const sideways = .29 * Math.sin(time * 2.8 + bill.phase) * (1 - 2 * Math.abs(across));
      locateOnPaper(mesh, .5 + Math.sign(x) * across - y * sideways, .5 + Math.sign(y) * across + x * sideways);
      const count = fireVolume.uniforms.jetCount;
      if (count.value < paperJets.length) {
        const fade = Math.min(1, (signal.value + .04) * 10, (1.04 - signal.value) * 10);
        const height = (.57 + .19 * Math.sin(time * 6.7 + bill.phase)) * fade;
        paperJets[count.value++].set(burnPosition.x, burnPosition.y, burnPosition.z, height);
      }
      if (age >= bill.nextSpark) {
        emit(burnPosition.x, burnPosition.y, burnPosition.z + .1, Math.random() < .35 + burn * .58 ? ASH : SPARK);
        if (Math.random() < .48) emit(burnPosition.x, burnPosition.y + .2, burnPosition.z + .1, SMOKE, 1 - burn * .54);
        if (Math.abs(signal.value - bill.hole.z) < .1) {
          locateOnPaper(mesh, bill.hole.x, bill.hole.y);
          emit(burnPosition.x, burnPosition.y, burnPosition.z, ASH);
        }
        bill.nextSpark = age + random(.08, .39);
      }
    }
    return true;
  }

  function update(now, time) {
    fireVolume.uniforms.jetCount.value = 0;
    for (let i = activeBills.length - 1; i >= 0; i--) {
      if (!updateBill(activeBills[i], now, time)) activeBills.splice(i, 1);
    }
  }
  return { toss, clearBurn, update, get active() { return activeBills.length > 0; } };
}
