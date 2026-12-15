varying vec2 coord;
uniform sampler2D frame, flow;
uniform vec2 extent;

void main() {
  vec2 p = (coord - .5) * extent + vec2(.5, .455);
  vec2 uv = coord;
  if (min(p.x, p.y) < .0 || max(p.x, p.y) > 1.) {
    gl_FragColor = texture2D(frame, uv);
    return;
  }
  vec3 plume = texture2D(flow, p).rgb;
  float lift = smoothstep(.24, .5, p.y) * (1. - smoothstep(.8, 1., p.y));
  uv += (plume.rg - .5) * vec2(.042, .008) * plume.b * lift / extent;
  vec3 color = texture2D(frame, uv).rgb;
  vec3 bloom = vec3(0.);
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.4;
    vec2 offset = vec2(cos(a), sin(a)) * (.003 + float(i) * .0019) / extent;
    vec3 tap = texture2D(frame, uv + offset).rgb;
    bloom += tap * smoothstep(.52, .93, tap.g);
  }
  color += (1. - color) * vec3(.042, .023, .012) * bloom;
  gl_FragColor = vec4(color, 1.);
}
