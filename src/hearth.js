import * as THREE from 'three';
import { element, random } from './shared.js';

// A low, broken ridge of powder at the grate, tapering into the stone floor.
export function ashHeight(x, z) {
  const ridge = Math.sin(x * 5 + z * 7) * .032 + Math.sin(x * 11 - z * 6) * .021 +
    Math.sin(x * 24 + z * 15) * .014 + Math.sin(z * 39 - x * 33) * .009;
  const edge = Math.hypot(x * .41, (z - .42) * .64) + 1.6 * ridge;
  const cover = 1 - THREE.MathUtils.smoothstep(edge, .68, 1.08);
  return -.042 + cover * (.094 + ridge + .044 * Math.exp(-9 * (z - 1.15) ** 2));
}

export function createHearth(renderer, scene) {
  function paintedTexture(width, height, paint, repeating = false) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    paint(canvas.getContext('2d'), width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    if (repeating) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
    return texture;
  }

  function grain(ctx, width, height, amount, alpha) {
    const pixels = ctx.getImageData(0, 0, width, height);
    const data = pixels.data;
    for (let i = 0; i < data.length; i += 4) {
      const noise = random(-amount, amount);
      for (let channel = 0; channel < 3; channel++) data[i + channel] = data[i + channel] * (1 - alpha) + (data[i + channel] + noise) * alpha;
    }
    ctx.putImageData(pixels, 0, 0);
  }

  function masonry(outer) {
    return paintedTexture(768, 512, (ctx, width, height) => {
      ctx.fillStyle = outer ? '#392c26' : '#2c211d';
      ctx.fillRect(0, 0, width, height);
      const brickWidth = width / (outer ? 3 : 4);
      const brickHeight = height / (outer ? 5 : 6);
      for (let row = 0; row < Math.round(height / brickHeight); row++) {
        for (let col = -1; col < Math.round(width / brickWidth); col++) {
          const left = col * brickWidth + row % 2 * brickWidth * .5 + 2;
          const top = row * brickHeight + 2;
          const w = brickWidth - 4, h = brickHeight - 4;
          const value = random(29, 58) + (outer ? 7 : 0);
          const gradient = ctx.createLinearGradient(0, top, 0, top + h);
          gradient.addColorStop(0, `rgb(${value + 13} ${value * .69 + 10} ${value * .57 + 8})`);
          gradient.addColorStop(.12, `rgb(${value + 2} ${value * .69} ${value * .58})`);
          gradient.addColorStop(.85, `rgb(${value} ${value * .66} ${value * .55})`);
          gradient.addColorStop(1, '#1e1411');
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.moveTo(left + 3, top);
          ctx.lineTo(left + w - 3, top + random(-2, 2));
          ctx.lineTo(left + w, top + h - 4);
          ctx.lineTo(left + w - 4, top + h);
          ctx.lineTo(left + 2, top + h + random(-1, 1));
          ctx.lineTo(left, top + 3);
          ctx.closePath();
          ctx.fill();
          ctx.save();
          ctx.clip();
          for (let fleck = 0; fleck < 110; fleck++) {
            ctx.fillStyle = fleck % 2 ? '#f2b48a18' : '#0a04032f';
            ctx.fillRect(left + random(2, w), top + random(2, h), random(1, 12), random(1, 3));
          }
          ctx.restore();
        }
      }
      grain(ctx, width, height, 24, .38);
    }, true);
  }

  const brick = masonry(false);
  const surroundBrick = masonry(true);
  const masonryMaterial = (texture, x, y, color = 0xffffff) => {
    const tile = texture.clone();
    tile.repeat.set(x, y);
    return new THREE.MeshStandardMaterial({ map: tile, bumpMap: tile, bumpScale: .024, roughness: .93, color });
  };
  const stoneTexture = paintedTexture(512, 512, (ctx, width, height) => {
    ctx.fillStyle = '#40332d';
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = i % 2 ? '#efd5a811' : '#140c0966';
      ctx.fillRect(random(0, width), random(0, height), random(1, 14), random(1, 4));
    }
    grain(ctx, width, height, 31, .45);
  });
  const stone = new THREE.MeshStandardMaterial({
    map: stoneTexture, bumpMap: stoneTexture, bumpScale: .032, roughness: .96
  });
  const iron = new THREE.MeshStandardMaterial({ color: 0x221814, roughness: .62, metalness: .57 });

  function box(width, height, depth, x, y, z, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  }
  box(6.6, 4.65, .25, 0, 2.3, -2.25, masonryMaterial(brick, 1.45, 1.17));
  for (const sign of [-1, 1]) {
    box(.32, 4.6, 3.9, sign * 3.18, 2.3, -.24, masonryMaterial(brick, 1, 1.16, 0xbeb0a4));
    box(1.05, 5.7, .85, sign * 3.62, 2.52, 1.48, masonryMaterial(surroundBrick, .33, 1.36));
    box(.14, 4.2, .22, sign * 3.09, 2.11, 1.77, iron);
  }
  box(8.7, 1.25, .74, 0, 4.66, 1.49, masonryMaterial(surroundBrick, 2.4, .45));
  box(8.9, .14, .92, 0, 4.1, 1.51, iron);
  box(8.9, .16, 1, 0, 4.61, 1.61, stone);
  box(8.95, .18, 5.2, 0, -.13, .11, stone);
  box(8.94, .16, .64, 0, -.026, 2.71, stone);

  const dust = paintedTexture(1024, 512, (ctx, width, height) => {
    ctx.fillStyle = '#898680';
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 3200; i++) {
      const x = random(0, width), y = random(0, height);
      const patch = ctx.createRadialGradient(x, y, 0, x, y, random(3, 27));
      patch.addColorStop(0, i % 3 ? '#221e1b91' : '#e9e6dcba');
      patch.addColorStop(1, '#605a5200');
      ctx.fillStyle = patch;
      ctx.fillRect(x - 27, y - 27, 54, 54);
    }
    grain(ctx, width, height, 82, .82);
  });
  const bed = new THREE.PlaneGeometry(5.8, 3.8, 144, 94);
  bed.rotateX(-Math.PI / 2);
  bed.translate(0, 0, .42);
  const points = bed.attributes.position;
  const shades = [];
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), z = points.getZ(i);
    const h = ashHeight(x, z);
    points.setY(i, h);
    const soot = THREE.MathUtils.smoothstep(h, -.04, .11);
    const shadow = THREE.MathUtils.smoothstep(Math.hypot(x * .52, (z - .3) * 1.1), .45, 1.16);
    const value = (.085 + soot * .79) * (.24 + .76 * shadow);
    shades.push(value, value, value * 1.04, THREE.MathUtils.smoothstep(h, -.04, .025));
  }
  bed.setAttribute('color', new THREE.Float32BufferAttribute(shades, 4));
  bed.computeVertexNormals();
  const powder = new THREE.Mesh(bed, new THREE.MeshStandardMaterial({
    map: dust, bumpMap: dust, bumpScale: .018, vertexColors: true, transparent: true, roughness: 1
  }));
  scene.add(powder);

  const sootTexture = paintedTexture(256, 256, (ctx) => {
    const gradient = ctx.createRadialGradient(128, 128, 5, 128, 128, 127);
    gradient.addColorStop(0, '#070302e8');
    gradient.addColorStop(.47, '#090402ad');
    gradient.addColorStop(1, '#10070500');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
  });
  const soot = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 4.75), new THREE.MeshBasicMaterial({
    map: sootTexture, transparent: true, depthWrite: false
  }));
  soot.position.set(0, 3.04, -2.116);
  scene.add(soot);

  const loader = new THREE.TextureLoader();
  const bark = loader.load(element('bark').textContent);
  const relief = loader.load(element('height').textContent);
  const charcoal = loader.load(element('charcoal').textContent);
  charcoal.colorSpace = THREE.SRGBColorSpace;
  bark.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [bark, relief]) {
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.y = 2;
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  }
  const timberEnd = paintedTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#623c27';
    ctx.fillRect(0, 0, 256, 256);
    for (let ring = 0; ring < 19; ring++) {
      ctx.beginPath();
      const radius = 4 + ring * 7;
      for (let angle = 0; angle <= 6.3; angle += .08) {
        const r = radius + Math.sin(angle * 3 + ring * .15) * 3 + Math.sin(angle * 7) * 1.7;
        ctx.lineTo(120 + r * Math.cos(angle), 127 + r * Math.sin(angle));
      }
      ctx.strokeStyle = ring % 3 ? '#2b160ea0' : '#bd855a88';
      ctx.lineWidth = random(1.2, 3.5);
      ctx.stroke();
    }
    for (let i = 0; i < 7; i++) {
      const angle = random(0, Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(120 + Math.cos(angle) * 39, 127 + Math.sin(angle) * 39);
      ctx.lineTo(120 + Math.cos(angle + .08) * 105, 127 + Math.sin(angle + .08) * 105);
      ctx.lineTo(120 + Math.cos(angle) * 132, 127 + Math.sin(angle) * 132);
      ctx.strokeStyle = '#23110c';
      ctx.lineWidth = random(2, 5);
      ctx.stroke();
    }
    grain(ctx, 256, 256, 28, .5);
  });
  const fissures = paintedTexture(512, 256, (ctx, width, height) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 210; i++) {
      const x = random(0, width), y = random(0, height), length = random(5, 29);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + random(-3, 5), y + length * .31);
      ctx.lineTo(x + random(-5, 7), y + length * .71);
      ctx.lineTo(x + random(-6, 8), y + length);
      ctx.strokeStyle = i % 4 === 0 ? '#ffb343' : '#963913';
      ctx.shadowBlur = 5;
      ctx.shadowColor = '#ff4300';
      ctx.lineWidth = random(.7, 2.8);
      ctx.stroke();
    }
  });
  const emberHeat = { value: .65 };
  const barkMat = new THREE.MeshStandardMaterial({
    map: bark, color: 0xb9a99b, bumpMap: relief, bumpScale: .085, roughness: .98,
    emissive: 0xff8734, emissiveMap: fissures, emissiveIntensity: 1.1
  });
  barkMat.onBeforeCompile = shader => {
    shader.uniforms.emberHeat = emberHeat;
    shader.uniforms.charcoal = { value: charcoal };
    shader.vertexShader = 'varying vec3 timberPosition;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n timberPosition = (modelMatrix * vec4(position, 1.)).xyz;'
    );
    shader.fragmentShader = 'varying vec3 timberPosition;\n uniform float emberHeat;\n uniform sampler2D charcoal;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float hotPatch = 1. - smoothstep(.2, 1.59, length((timberPosition - vec3(.14, .44, .32)) * vec3(1., .82, 1.12)));
      float heatVariation = .56 + .44 * sin(timberPosition.x * 17. + timberPosition.z * 13.);
      vec3 charred = texture2D(charcoal, vec2(vMapUv.y * .5, .14 + .72 * vMapUv.x)).rgb;
      float groove = 1. - smoothstep(.003, .022, charred.r);
      totalEmissiveRadiance += vec3(1.2, .095, .006) * groove * groove;
      totalEmissiveRadiance *= hotPatch * mix(heatVariation, 1., .32) * emberHeat;
      diffuseColor.rgb = mix(diffuseColor.rgb, charred * .43, .23 + .77 * smoothstep(.01, .63, hotPatch));`
    );
  };
  const endMat = new THREE.MeshStandardMaterial({ map: timberEnd, roughness: .92, bumpMap: timberEnd, bumpScale: .025 });
  const timber = [];
  function log(from, to, radius) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const axis = b.clone().sub(a);
    timber.push({ a, b, radius, length: Math.hypot(axis.x, axis.z) });
    const length = axis.length();
    const geo = new THREE.CylinderGeometry(radius * .87, radius, length, 22, 14);
    const position = geo.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const phi = Math.atan2(x, z);
      const shape = 1 + .09 * Math.sin(phi * 5 + y * 2.6) + .043 * Math.sin(phi * 13 + y * 9.0);
      const endRoughness = (Math.abs(y) / (length * .5)) ** 9 * .021 * Math.sin(phi * 11);
      position.setXYZ(i, x * shape, y + endRoughness, z * shape);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, [barkMat, endMat, endMat]);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
    mesh.position.copy(a).lerp(b, .5);
    mesh.layers.enable(1);
    scene.add(mesh);
  }
  log([-1.85, .27, .56], [1.73, .24, .65], .275);
  log([1.62, .41, 1.08], [-1.4, .45, -.75], .26);
  log([-1.66, .35, 1.14], [1.59, .66, -.64], .27);
  log([1.4, .57, -.46], [-1.31, .36, -.78], .25);
  log([.93, .69, .36], [-.72, .61, -.62], .22);
  box(3.75, .065, .065, 0, .10, 1.23, iron);
  for (let x = -1.6; x <= 1.62; x += .4) box(.035, .066, 1.98, x, .09, .25, iron);

  const coalGeometry = new THREE.DodecahedronGeometry(1, 0);
  const chunks = coalGeometry.attributes.position;
  for (let i = 0; i < chunks.count; i++) {
    const x = chunks.getX(i), y = chunks.getY(i), z = chunks.getZ(i);
    const scale = .85 + .28 * Math.sin(x * 9 + y * 5 + z * 11);
    chunks.setXYZ(i, x * scale, y * scale, z * scale);
  }
  coalGeometry.computeVertexNormals();
  const coalMats = Array.from({ length: 10 }, (_, i) => new THREE.MeshStandardMaterial({
    color: i < 5 ? 0x241914 : 0x3c1a0e, roughness: 1,
    map: charcoal, bumpMap: charcoal, bumpScale: .014, emissiveMap: charcoal, emissive: 0xff5112, emissiveIntensity: i < 5 ? .045 : 6
  }));
  const coalsPerGroup = 48;
  const coalGroups = coalMats.map(material => new THREE.InstancedMesh(coalGeometry, material, coalsPerGroup));
  const coalCounts = coalMats.map(() => 0);
  const coal = new THREE.Object3D();
  for (let i = 0; i < coalsPerGroup * coalGroups.length; i++) {
    const group = i % coalGroups.length;
    const hot = group >= 5;
    const x = random(-1, 1) * (hot ? 1.65 : 2.26);
    const z = random(-.42, hot ? 1.26 : 1.84);
    const size = .012 + Math.random() ** 2 * (hot ? .083 : .06);
    coal.position.set(x, ashHeight(x, z) + size * .12, z);
    coal.scale.set(size * random(.8, 2.1), size * random(.33, .68), size * random(.5, 1.2));
    coal.rotation.set(random(-.38, .38), random(0, 6), random(-.32, .32));
    coal.updateMatrix();
    coalGroups[group].setMatrixAt(coalCounts[group]++, coal.matrix);
  }
  coalGroups.forEach((group, i) => {
    group.count = coalCounts[i];
    scene.add(group);
  });

  const glowTexture = paintedTexture(128, 128, (ctx) => {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, '#ff973c9a');
    gradient.addColorStop(.25, '#e4591259');
    gradient.addColorStop(.62, '#a02c101d');
    gradient.addColorStop(1, '#6d210000');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture, transparent: true, blending: THREE.AdditiveBlending, opacity: .43, depthWrite: false
  }));
  glow.position.set(0, .74, .94);
  glow.scale.set(6.0, 3.5, 1);
  scene.add(glow);

  return { timber, glow, emberHeat, coalMats };
}
