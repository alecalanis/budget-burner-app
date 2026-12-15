varying vec2 coord;
uniform sampler2D flow;
uniform float time, dt;
uniform vec4 paperJets[MAX_JETS];
uniform int jetCount;

// RG encodes signed velocity, B heat. A zero-alpha texel is undisturbed air.
vec3 cell(vec2 p) {
  vec4 c = texture2D(flow, p);
  return vec3((c.rg - .5) * c.a, c.b);
}

void main() {
  vec2 here = vec2((coord.x - .5) * 5., coord.y * 4.);
  vec2 back = coord - dt * (cell(coord).xy + vec2(0., .08));
  vec3 carried = cell(back);
  float heat = carried.z * exp(-dt * 1.25);
  vec2 v = carried.xy * exp(-dt * 2.);
  float base = exp(-12. * abs(here.y - .55)) * (1. - smoothstep(.9, 1.5, abs(here.x)));
  float feed = base * (.62 + .34 * sin(here.x * 8. + time * 5.));
  for (int i = 0; i < jetCount; i++) {
    vec2 d = here - paperJets[i].xy;
    feed += exp(-40. * dot(d, d)) * paperJets[i].w;
  }
  heat = min(1., heat + dt * 14. * feed);
  float slope = cell(back + vec2(.012, 0.)).z - cell(back - vec2(.012, 0.)).z;
  v.x += dt * (.66 * slope + .48 * heat * sin(time * 4. - here.y * 6. + here.x * 5.));
  v.y += dt * (1.5 * heat + .31 * feed);
  gl_FragColor = vec4(clamp(v, -.47, .47) + .5, heat, 1.);
}
