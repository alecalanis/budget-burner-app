import * as THREE from 'three';
import advection from './advection.glsl';
import composite from './composite.glsl';

const vertexShader = `
  varying vec2 coord;
  void main() {
    coord = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

export function createHeat(renderer, camera, uniforms) {
  const quad = new THREE.PlaneGeometry(2, 2);
  const screen = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const flow = uniforms.flow;
  let current = new THREE.WebGLRenderTarget(160, 128, { depthBuffer: false });
  let next = current.clone();
  flow.value = current.texture;
  const dt = { value: 0 };
  const simulation = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    vertexShader, fragmentShader: advection,
    defines: { MAX_JETS: uniforms.paperJets.value.length },
    uniforms: { dt, flow, time: uniforms.time, paperJets: uniforms.paperJets, jetCount: uniforms.jetCount },
    depthTest: false, depthWrite: false
  }));
  const frame = { value: null };
  const extent = { value: new THREE.Vector2() };
  const effects = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    vertexShader, fragmentShader: composite,
    uniforms: { frame, flow, extent },
    depthTest: false, depthWrite: false
  }));
  return {
    resize(width, height, postprocess) {
      frame.value?.dispose();
      frame.value = null;
      if (!postprocess) return;
      frame.value = new THREE.FramebufferTexture(width, height);
      frame.value.minFilter = frame.value.magFilter = THREE.LinearFilter;
      const span = 2 * camera.position.length() * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      extent.value.set(span * camera.aspect / 5, span / 4);
    },
    advance(seconds) {
      dt.value = seconds;
      renderer.setRenderTarget(next);
      renderer.render(simulation, screen);
      [current, next] = [next, current];
      flow.value = current.texture;
    },
    draw() {
      // Sample the already tone-mapped scene; the DOM controls stay sharp.
      renderer.copyFramebufferToTexture(frame.value);
      renderer.render(effects, screen);
    }
  };
}
