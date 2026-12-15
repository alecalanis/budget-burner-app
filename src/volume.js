import * as THREE from 'three';
import { random } from './shared.js';

export function createVolume(scene, camera) {
  const paperJets = Array.from({ length: 6 }, () => new THREE.Vector4());
  // Integrate an emissive, turbulent volume behind the front logs. The box is only
  // a ray entry surface; the visible flame shape is evaluated inside it each frame.
  const noiseSize = 32;
  const noiseData = Uint8Array.from({ length: noiseSize ** 3 }, () => Math.floor(random(0, 256)));
  const turbulenceMap = new THREE.Data3DTexture(noiseData, noiseSize, noiseSize, noiseSize);
  turbulenceMap.format = THREE.RedFormat;
  turbulenceMap.minFilter = turbulenceMap.magFilter = THREE.LinearFilter;
  turbulenceMap.wrapS = turbulenceMap.wrapT = turbulenceMap.wrapR = THREE.RepeatWrapping;
  turbulenceMap.needsUpdate = true;

  // Only logs and notes intersect the flames. Cache their depth until a
  // note moves, burns through, disappears, or the camera changes.
  const hearthDepth = new THREE.WebGLRenderTarget(1, 1, {
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)
  });
  const logDepth = new THREE.MeshDepthMaterial({ colorWrite: false });
  let depthDirty = true;
  const volumeBounds = new THREE.Vector3(5, 3.9, 3.28);
  const volumeCenter = new THREE.Vector3(0, 2.04, -.04);
  const halfVolume = volumeBounds.clone().multiplyScalar(.5);
  const fireVolume = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      turbulence: { value: turbulenceMap },
      flow: { value: null },
      sceneDepth: { value: hearthDepth.depthTexture },
      viewport: { value: new THREE.Vector2() },
      steps: { value: 44 },
      clipping: { value: new THREE.Vector2(camera.near, camera.far) },
      boundsMin: { value: volumeCenter.clone().sub(halfVolume) },
      boundsMax: { value: volumeCenter.clone().add(halfVolume) },
      time: { value: 0 },
      draught: { value: new THREE.Vector4() },
      paperJets: { value: paperJets },
      jetCount: { value: 0 },
      heat: { value: 0 }
    },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      out vec3 entry;
      void main() {
        entry = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(entry, 1.);
      }
    `,
    fragmentShader: `
      precision highp sampler3D;
      uniform sampler3D turbulence;
      uniform sampler2D flow;
      uniform sampler2D sceneDepth;
      uniform vec2 viewport;
      uniform int steps;
      uniform vec2 clipping;
      uniform vec3 boundsMin;
      uniform vec3 boundsMax;
      uniform float time;
      uniform vec4 draught;
      uniform vec4 paperJets[${paperJets.length}];
      uniform int jetCount;
      uniform float heat;
      in vec3 entry;
      out vec4 pixel;

      float noiseAt(vec3 p) {
        return texture(turbulence, (p + .5) / 32.).r;
      }

      float jet(vec3 p, vec3 base, float width, float height, float lean) {
        float rise = p.y - base.y;
        float age = max(rise, 0.) / height;
        vec2 lateral = p.xz - base.xz - vec2(lean * max(rise, 0.), -.12 * rise);
        lateral.y *= 1.55;
        float radius = width * mix(1., .17, smoothstep(.08, 1., age));
        return radius - length(lateral) - max(age - .78, 0.) * .62 - max(-rise, 0.) * 1.4;
      }

      vec3 flameColor(float temperature) {
        vec3 color = mix(vec3(.93, .13, .012), vec3(1., .49, .055), smoothstep(.04, .5, temperature));
        color = mix(color, vec3(1., .83, .34), smoothstep(.32, .77, temperature));
        return mix(color, vec3(1., .98, .84), smoothstep(.65, 1., temperature));
      }

      void main() {
        vec3 ray = normalize(entry - cameraPosition);
        vec3 safeRay = sign(ray + 1e-8) * max(abs(ray), .00001);
        vec3 farSide = max((boundsMin - cameraPosition) / safeRay, (boundsMax - cameraPosition) / safeRay);
        float exitDistance = min(farSide.x, min(farSide.y, farSide.z));
        float depth = texture(sceneDepth, gl_FragCoord.xy / viewport).r;
        float viewZ = clipping.x * clipping.y / ((clipping.y - clipping.x) * depth - clipping.y);
        float surfaceDistance = viewZ / (viewMatrix * vec4(ray, 0.)).z;
        float travel = min(exitDistance, surfaceDistance) - length(entry - cameraPosition);
        if (travel <= .0) discard;

        float stride = travel / float(steps);
        vec3 jitter = fract(vec3(gl_FragCoord.xyx) * .1031);
        jitter += dot(jitter, jitter.yzx + 33.33);
        float dither = .46 + .08 * fract((jitter.x + jitter.y) * jitter.z);
        vec3 p = entry + ray * stride * dither;
        vec4 light = vec4(0.);
        for (int i = 0; i < steps; i++, p += ray * stride) {
          float y = p.y / 3.9;
          vec3 plumeFlow = texture(flow, vec2(.5 + p.x * .2, p.y * .25)).rgb;
          // Shear and fold rising fuel at three different scales. Thin reaction
          // fronts are bright; the spent, turbulent tips are dim and wispy.
          vec3 q = p * vec3(3.6, 1.65, 3.7) - vec3(0., time * 3.35, 0.);
          q.y += .62 * y * y + .32 * sin(q.x + time * 2.1);
          float roll = noiseAt(q * .50 + vec3(2., 3., 6.));
          float eddy = noiseAt(q * 1.25 + vec3(2. * roll, .25 * roll, 1.6 * roll));
          float thread = noiseAt(q * 3.55 + vec3(eddy * 2., roll, .3));
          vec3 fuel = p;
          fuel.xy -= (plumeFlow.rg - .5) * vec2(.9, .65) * plumeFlow.b;
          fuel.x += (roll - .5) * (.29 + y * 1.24) + (eddy - .5) * (.21 + y * .77);
          fuel.z += (eddy - .5) * (.24 + y * .77);
          float source = max(jet(fuel, vec3(-1.04, .47, -.16), .40, 1.54 + draught.x, .19),
                             jet(fuel, vec3(-.25, .48, -.52), .55, 2.23 + draught.y, -.08));
          source = max(source, jet(fuel, vec3(.59, .54, -.37), .44, 1.76 + draught.z, -.04));
          source = max(source, jet(fuel, vec3(1.11, .38, .20), .29, .72 + .60 * draught.w, -.28));
          source = max(source, jet(fuel, vec3(-.58, .38, .52), .23, .74 + .55 * draught.x, .24));
          source = max(source, jet(fuel, vec3(.19, .26, .58), .21, .86 + .63 * draught.w, .17));

          float field = source + (eddy - .57) * (.42 + y * .39) + (thread - .48) * (.10 + y * .13);
          field += .095 * plumeFlow.b;
          float paper = 0.;
          if (jetCount > 0 && p.y < 2.9) {
            for (int j = 0; j < jetCount; j++) {
              vec4 jetData = paperJets[j];
              vec3 delta = p - jetData.xyz;
              float rise = delta.y / jetData.w;
              if (rise < -.12 || rise > 1.35) continue;
              delta.xz += vec2(roll - .5, eddy - .5) * (.08 + .54 * delta.y);
              float edge = jetData.w * (.25 - .24 * rise) - length(delta.xz) + (thread - .5) * .085;
              paper = max(paper, smoothstep(-.035, .035, edge) * smoothstep(-.12, .02, rise));
            }
          }
          float sheet = 1. - smoothstep(.012, .094, abs(field - .035));
          float interior = smoothstep(.015, .14, field);
          float fuelFade = smoothstep(.13, .30, p.y) * (1. - smoothstep(.68, .99, y));
          float filament = mix(.27, 1., smoothstep(.17, .78, thread));
          float density = (sheet * filament + interior * .19) * fuelFade + paper * 1.17;
          float transparency = 1. - exp(-stride * density * (7.6 + heat));
          float temperature = clamp(.025 + .92 * exp(-p.y * .62) + .19 * sheet + .17 * interior +
                                    (thread - .5) * .19 + heat * .06 + .35 * paper, 0., 1.);
          vec3 color = flameColor(temperature);
          float blueRoot = (1. - smoothstep(.19, .40, p.y)) * (1. - interior) * .41;
          color = mix(color, vec3(.43, .30, .65), blueRoot);
          // Smoke gathers in the cooler folds above the reaction zone.
          float plume = 1. - smoothstep(.22, .95, length(fuel.xz * vec2(.5, .86) + vec2(0., .28)));
          float soot = smoothstep(.33, .77, y) * (1. - smoothstep(.77, 1., y)) * plume *
                       smoothstep(.43, .85, .65 * eddy + .35 * thread) * stride * (.38 + heat * .38);
          vec3 smoke = mix(vec3(.56, .38, .24), vec3(.36, .36, .39), y);
          light += (1. - light.a) * vec4(color * transparency + smoke * soot, transparency + soot);
          if (light.a > .985) break;
        }
        if (light.a < .006) discard;
        pixel = vec4(light.rgb, light.a * .79);
      }
    `
  });
  const volume = new THREE.Mesh(new THREE.BoxGeometry(...volumeBounds.toArray()), fireVolume);
  volume.position.copy(volumeCenter);
  volume.renderOrder = 1;
  scene.add(volume);

  const flames = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const overlay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { flames: { value: flames.texture } },
    vertexShader: `
      varying vec2 coord;
      void main() {
        coord = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }
    `,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D flames;
      void main() { gl_FragColor = texture2D(flames, coord); }
    `,
    transparent: true, premultipliedAlpha: true, depthWrite: false, depthTest: false
  }));
  overlay.frustumCulled = false;
  overlay.renderOrder = 1;
  scene.add(overlay);

  function resize(width, height, quality) {
    const viewport = fireVolume.uniforms.viewport.value;
    viewport.set(Math.max(1, Math.round(width * quality.fireScale)), Math.max(1, Math.round(height * quality.fireScale)));
    fireVolume.uniforms.steps.value = quality.steps;
    overlay.visible = quality.fireScale < 1;
    volume.layers.set(overlay.visible ? 3 : 0);
    if (overlay.visible) flames.setSize(viewport.x, viewport.y);
    hearthDepth.setSize(Math.max(1, Math.round(width * .75)), Math.max(1, Math.round(height * .75)));
    depthDirty = true;
  }

  function render(renderer, active) {
    if (active || depthDirty) {
      renderer.setRenderTarget(hearthDepth);
      camera.layers.set(1);
      scene.overrideMaterial = logDepth;
      renderer.render(scene, camera);
      scene.overrideMaterial = null;
      if (active) {
        // Keep the paper shader's discard mask so flames show through holes.
        camera.layers.set(2);
        renderer.autoClear = false;
        renderer.render(scene, camera);
        renderer.autoClear = true;
      }
      depthDirty = active;
    }
    if (overlay.visible) {
      renderer.setRenderTarget(flames);
      renderer.setClearColor(0, 0);
      camera.layers.set(3);
      renderer.render(scene, camera);
      renderer.setClearColor(0x100b09);
    }
    camera.layers.set(0);
    renderer.setRenderTarget(null);
  }
  return { fireVolume, paperJets, resize, render };
}
