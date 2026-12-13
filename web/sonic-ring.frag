precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform vec2 uCenter;
uniform float uScale;
uniform float uRingAlpha;
uniform float uSpacesOpen;

#define TAU 6.28318530718

void main() {
  vec2 uv = (gl_FragCoord.xy - (uCenter - uMouse * vec2(0.012, 0.013)) * uRes) / uRes.y;
  float radius = min(uRes.x / uRes.y * 0.44, 0.39) * uScale;
  float r = length(uv);
  if (abs(r - radius * 0.92) > radius * 0.13 + 2.0 / uRes.y) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float angle = atan(uv.y, uv.x);
  float ripple = sin(angle * 9.0 + uTime * 1.65) * cos(angle * 3.0 - uTime * 0.7);
  float center = radius * (0.923 + ripple * mix(0.039, 0.026, uSpacesOpen));
  float halfBand = radius * (0.056 + 0.008 * sin(angle * 6.0 - uTime));
  float distance = r - center;
  float feather = 1.3 / uRes.y;
  float alpha = 1.0 - smoothstep(halfBand - feather, halfBand + feather, abs(distance));

  // Light a rounded cross-section so both edges belong to the same band.
  float across = clamp(distance / max(halfBand, 0.0001), -1.0, 1.0);
  vec3 normal = vec3(uv / max(r, 0.0001) * across, sqrt(max(0.0, 1.0 - across * across)));
  vec3 reflection = reflect(vec3(0.0, 0.0, -1.0), normal);
  float light = smoothstep(-0.42, 0.67, reflection.y);
  vec3 chrome = mix(vec3(0.07, 0.15, 0.37), vec3(0.78, 0.88, 0.99), light);
  chrome = mix(chrome, vec3(0.98, 0.99, 1.0), smoothstep(0.6, 0.95, reflection.y) * 0.8);

  const vec3 orange = vec3(1.0, 0.3451, 0.0431); // #ff580b
  float sweep = mod(angle - uTime * 0.42 + TAU * 0.5, TAU) - TAU * 0.5;
  float accent = exp(-sweep * sweep * 5.5) * (0.52 + 0.45 * normal.z);
  gl_FragColor = vec4(mix(chrome, orange, accent), alpha * uRingAlpha);
}
