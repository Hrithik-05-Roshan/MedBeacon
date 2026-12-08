// @ts-check
/**
 * GLSL vertex and fragment shader sources for the editorial sky & horizon backdrop.
 */

/** Fullscreen quad vertex shader. */
export const VERTEX_SHADER_SOURCE = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

/** Soft daytime sky and layered hill silhouette fragment shader. */
export const FRAGMENT_SHADER_SOURCE = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec3 topSky = vec3(0.90, 0.94, 0.99);
  vec3 horizonSky = vec3(0.99, 0.94, 0.90);
  vec3 base = mix(horizonSky, topSky, smoothstep(0.0, 1.0, v_uv.y));
  float drift = noise(vec2(v_uv.x * 3.0 + u_time * 0.04, v_uv.y * 2.2));
  vec3 cloudTint = mix(base, vec3(1.0), drift * 0.25);
  float ridge = 0.20 + 0.04 * sin(v_uv.x * 5.0 + 1.2);
  vec3 hill = vec3(0.93, 0.92, 0.89);
  vec3 finalColor = mix(hill, cloudTint, smoothstep(ridge - 0.01, ridge + 0.02, v_uv.y));
  gl_FragColor = vec4(finalColor, 1.0);
}
`;
