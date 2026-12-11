precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform vec2 uCenter;
uniform float uScale;
uniform float uRingAlpha;
uniform float uPulseAge;
uniform float uSpacesOpen;

#define PI 3.14159265359
#define TAU 6.28318530718

vec2 getSonicProfile(float ang, float t, float mouseAng, float mouseInf, float spacesOpen) {
  float pull = 1.0 + 0.032 * mouseInf * pow(max(cos(ang - mouseAng), 0.0001), 3.0);
  float w1 = sin(ang * 12.0 + t * 2.1) * cos(ang * 4.0 - t * 1.1);
  float w2 = sin(ang * 24.0 - t * 3.2) * 0.35;
  float env = 0.62 + 0.38 * sin(ang * 3.0 + t * 0.85);
  float amp = mix(0.068, 0.036, spacesOpen);
  float rMult = (0.965 + amp * (w1 + w2) * env) * pull;
  float crease = clamp(0.5 + 0.5 * w1, 0.0, 1.0);
  return vec2(rMult, crease);
}

float evalRingHeight(float r, float ang, float innerR, float baseR, float t, float mouseAng, float mouseInf, float spacesOpen) {
  vec2 prof = getSonicProfile(ang, t, mouseAng, mouseInf, spacesOpen);
  float outerR = baseR * prof.x;
  float bandW = max(outerR - innerR, 0.001);
  float u = clamp((r - innerR) / bandW, 0.0, 1.0);
  float cushion = pow(max(sin(u * PI), 0.0001), 0.68);
  float ridge = 1.0 + 0.28 * prof.y * smoothstep(0.35, 0.92, u);
  return cushion * ridge;
}

vec3 sampleChromeStudio(vec3 refl, float pulseSweep) {
  float y = refl.y;
  float x = refl.x;

  float topBox = smoothstep(0.26, 0.78, y) * (1.0 - smoothstep(0.18, 0.95, abs(x)));
  float horizonDark = (1.0 - smoothstep(0.0, 0.25, abs(y + 0.05)));

  vec3 skyCol = vec3(0.66, 0.80, 1.0);
  vec3 floorCol = vec3(0.05, 0.13, 0.36);
  vec3 env = mix(floorCol, skyCol, smoothstep(-0.45, 0.45, y));

  env = mix(env, vec3(0.02, 0.06, 0.19), horizonDark * 0.82);
  env = mix(env, vec3(1.0, 1.0, 1.0), topBox * 0.97);

  float rimBox = (1.0 - smoothstep(-0.78, -0.32, y)) * smoothstep(0.10, 0.65, -x);
  env += vec3(0.74, 0.84, 1.0) * rimBox * 0.48;

  // Lightning Crimson studio reflection & traveling laser pulse
  float crimsonBounce = (1.0 - smoothstep(-0.75, -0.12, y)) * smoothstep(0.05, 0.70, x);
  env += vec3(0.902, 0.180, 0.145) * crimsonBounce * 0.56;
  env += vec3(0.94, 0.22, 0.18) * pulseSweep * 0.92;
  return env;
}

void main() {
  vec2 st = gl_FragCoord.xy / uRes.xy;
  float aspect = uRes.x / max(uRes.y, 1.0);

  vec2 centerPos = uCenter - uMouse * vec2(0.014, 0.016);
  vec2 uv = (st - centerPos) * vec2(aspect, 1.0);
  float r = length(uv);
  float baseR = min(aspect * 0.44, 0.39) * uScale;
  float ang = atan(uv.y, uv.x);

  float pulseAng = uTime * 0.48 - PI * 0.5;
  float mouseAng = atan(-uMouse.y, uMouse.x);
  float mouseInf = clamp(length(uMouse) * 2.2, 0.0, 1.0);

  // Skip the expensive chrome lighting for pixels far from the ring.
  if (r < baseR * 0.72 || r > baseR * 1.17) {
    float interior = (1.0 - smoothstep(baseR * 0.15, baseR * 0.87, r)) * uSpacesOpen;
    float p = min(uPulseAge / 1.35, 1.0);
    float wave = exp(-abs(r - baseR * (1.0 + p * 0.62)) / 0.0038) * (1.0 - p) * 0.44 * uSpacesOpen;
    gl_FragColor = vec4(vec3(0.015, 0.038, 0.12) + vec3(0.86, 0.92, 1.0) * wave,
      (interior * 0.36 + wave) * uRingAlpha);
    return;
  }
  vec2 prof = getSonicProfile(ang, uTime, mouseAng, mouseInf, uSpacesOpen);
  float outerR = baseR * prof.x;
  float innerR = baseR * 0.855;

  float aa = 0.0022;
  float innerFeather = mix(0.012, aa, uSpacesOpen);
  float ringMask = (1.0 - smoothstep(outerR - aa, outerR + aa, r)) *
    smoothstep(innerR - innerFeather, innerR + innerFeather, r);

  float eps = 0.0022;
  float hC = evalRingHeight(r, ang, innerR, baseR, uTime, mouseAng, mouseInf, uSpacesOpen);
  float hX = evalRingHeight(length(uv + vec2(eps, 0.0)), atan(uv.y, uv.x + eps), innerR, baseR, uTime, mouseAng, mouseInf, uSpacesOpen);
  float hY = evalRingHeight(length(uv + vec2(0.0, eps)), atan(uv.y + eps, uv.x), innerR, baseR, uTime, mouseAng, mouseInf, uSpacesOpen);

  vec2 grad = vec2(hX - hC, hY - hC) / eps;
  vec3 N = normalize(vec3(-grad * 0.036, 1.0));
  vec3 V = normalize(vec3(-uv * 0.45, 1.0));
  vec3 R = reflect(-V, N);

  float sweepDiff = mod(pulseAng - ang + TAU, TAU);
  float pulseSweep = exp(-sweepDiff * 3.6) * step(sweepDiff, 1.25);

  vec3 chromeCol = sampleChromeStudio(R, pulseSweep);
  float fresnel = pow(max(1.0 - max(N.z, 0.0), 0.0001), 2.4);
  chromeCol += vec3(0.88, 0.94, 1.0) * fresnel * 0.54;

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // Shade the inside of the ring on Spaces so the event details stay readable.
  float interior = (1.0 - smoothstep(innerR * 0.15, innerR * 1.02, r)) * uSpacesOpen;
  col += vec3(0.015, 0.038, 0.12) * interior * 0.62;
  alpha += interior * 0.36;

  // Molded 3D liquid-chrome torus
  col = mix(col, chromeCol, ringMask * 0.95);
  alpha = max(alpha, ringMask * 0.95);

  // Crisp specular outer & inner bevel rims
  float distOuter = abs(r - outerR);
  float distInner = abs(r - innerR);
  float outerRim = exp(-distOuter / 0.00145) * (0.72 + 0.28 * N.y);
  float innerRim = exp(-distInner / 0.00125) * 0.45 * uSpacesOpen;
  col += vec3(0.95, 0.98, 1.0) * (outerRim + innerRim);
  alpha = max(alpha, clamp(outerRim + innerRim, 0.0, 1.0));

  // Volumetric navy-silver corona halo
  float distOutside = max(r - outerR, 0.0);
  float halo = exp(-distOutside / 0.022) * 0.30 * mix(smoothstep(innerR - 0.02, innerR + 0.018, r), 1.0, uSpacesOpen);
  col += vec3(0.45, 0.64, 1.0) * halo;
  alpha = max(alpha, halo * 0.65);

  // Orbiting Lightning Crimson laser arc along outer edge
  float laserArc = exp(-distOuter / 0.0022) * pulseSweep * 0.94;
  col += vec3(0.902, 0.180, 0.145) * laserArc;
  alpha = max(alpha, laserArc * 0.9);

  // Subtle shockwave pulse on tap
  if (uSpacesOpen > 0.0 && uPulseAge < 1.35) {
    float p = uPulseAge / 1.35;
    float echoR = baseR * (1.0 + p * 0.62);
    float wave = exp(-abs(r - echoR) / 0.0038) * (1.0 - p) * 0.44 * uSpacesOpen;
    col += vec3(0.86, 0.92, 1.0) * wave;
    alpha = max(alpha, wave);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(alpha * uRingAlpha, 0.0, 1.0));
}
