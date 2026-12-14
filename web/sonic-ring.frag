precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform vec2 uCenter;
uniform float uScale;
uniform float uRingAlpha;
uniform float uSpacesOpen;

#define PI 3.14159265359
#define TAU 6.28318530718
const vec3 brandRed = vec3(198.0, 46.0, 46.0) / 255.0; // #c62e2e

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
  env = mix(env, vec3(0.87, 0.93, 0.99), topBox * 0.90);

  float rimBox = (1.0 - smoothstep(-0.78, -0.32, y)) * smoothstep(0.10, 0.65, -x);
  env += vec3(0.74, 0.84, 1.0) * rimBox * 0.48;

  // Tint the reflection without clipping its red highlight to pink.
  float crimsonBounce = (1.0 - smoothstep(-0.75, -0.12, y)) * smoothstep(0.05, 0.70, x);
  env = mix(env, brandRed, crimsonBounce * 0.56);
  env = mix(env, brandRed, pulseSweep * 0.92);
  return env;
}

float lightningDistance(vec2 p) {
  // The supplied bolt outline, with its long tip facing the direction of travel.
  vec2 points[11];
  points[0] = vec2(-1.050, 0.074);
  points[1] = vec2(-0.981, 0.393);
  points[2] = vec2(-0.421, 0.065);
  points[3] = vec2(-0.375, 0.420);
  points[4] = vec2(0.041, 0.092);
  points[5] = vec2(0.094, 0.341);
  points[6] = vec2(1.050, -0.420);
  points[7] = vec2(0.344, -0.066);
  points[8] = vec2(0.298, -0.402);
  points[9] = vec2(-0.153, -0.099);
  points[10] = vec2(-0.211, -0.420);
  float distanceSquared = 10.0;
  float signDistance = 1.0;
  vec2 previous = points[10];
  for (int i = 0; i < 11; i++) {
    vec2 current = points[i];
    vec2 edge = current - previous;
    vec2 offset = p - previous;
    vec2 nearest = offset - edge * clamp(dot(offset, edge) / dot(edge, edge), 0.0, 1.0);
    distanceSquared = min(distanceSquared, dot(nearest, nearest));
    if ((p.y >= previous.y) != (p.y >= current.y) &&
        (edge.x * offset.y > edge.y * offset.x) == (edge.y > 0.0)) {
      signDistance = -signDistance;
    }
    previous = current;
  }
  return signDistance * sqrt(distanceSquared);
}

void main() {
  vec2 st = gl_FragCoord.xy / uRes.xy;
  float aspect = uRes.x / max(uRes.y, 1.0);

  vec2 centerPos = uCenter - uMouse * vec2(0.014, 0.016);
  vec2 uv = (st - centerPos) * vec2(aspect, 1.0);
  float r = length(uv);
  float baseR = min(aspect * 0.44, 0.39) * uScale;
  float ang = atan(uv.y, uv.x);

  float pulseAng = uTime * 0.34 - PI * 0.5;
  float mouseAng = atan(-uMouse.y, uMouse.x);
  float mouseInf = clamp(length(uMouse) * 2.2, 0.0, 1.0);

  vec2 prof = getSonicProfile(ang, uTime, mouseAng, mouseInf, uSpacesOpen);
  float outerR = baseR * prof.x;
  float innerR = baseR * 0.855;

  float aa = 1.35 / max(uRes.y, 1.0);
  float innerFeather = mix(0.012, aa, uSpacesOpen);
  float ringMask = (1.0 - smoothstep(outerR - aa, outerR + aa, r)) *
    smoothstep(innerR, innerR + innerFeather, r);

  if (ringMask <= 0.0) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float eps = 0.0022;
  float hC = evalRingHeight(r, ang, innerR, baseR, uTime, mouseAng, mouseInf, uSpacesOpen);
  float hX = evalRingHeight(length(uv + vec2(eps, 0.0)), atan(uv.y, uv.x + eps), innerR, baseR, uTime, mouseAng, mouseInf, uSpacesOpen);
  float hY = evalRingHeight(length(uv + vec2(0.0, eps)), atan(uv.y + eps, uv.x), innerR, baseR, uTime, mouseAng, mouseInf, uSpacesOpen);

  vec2 grad = vec2(hX - hC, hY - hC) / eps;
  vec3 N = normalize(vec3(-grad * 0.036, 1.0));
  vec3 V = normalize(vec3(-uv * 0.45, 1.0));
  vec3 R = reflect(-V, N);

  float along = mod(ang - pulseAng + PI, TAU) - PI;
  float bandWidth = max(outerR - innerR, 0.001);
  float across = (r - innerR) / bandWidth - 0.5;
  float trailing = max(-along, 0.0);
  float trailWidth = mix(0.29, 0.08, smoothstep(0.10, 0.85, trailing));
  float pulseSweep = 0.66 * exp(-trailing * 3.5) * (1.0 - smoothstep(0.48, 0.95, trailing))
    * (1.0 - smoothstep(-0.035, 0.045, along)) * (1.0 - smoothstep(0.02, trailWidth, abs(across)));

  vec3 chromeCol = sampleChromeStudio(R, pulseSweep);
  float fresnel = pow(max(1.0 - max(N.z, 0.0), 0.0001), 2.4);
  chromeCol += vec3(0.88, 0.94, 1.0) * fresnel * 0.43 * (1.0 - pulseSweep);
  float chromePeak = max(max(chromeCol.r, chromeCol.g), chromeCol.b);
  chromeCol *= 1.0 - 0.07 * smoothstep(0.68, 1.0, chromePeak);
  if (abs(along) < 0.23) {
    // Anchor the shape to the band at the bolt's center so the chrome's
    // individual ripples don't stretch each point independently.
    float anchorBand = max(baseR * getSonicProfile(pulseAng, uTime, mouseAng, mouseInf, uSpacesOpen).x - innerR, 0.001);
    float anchoredAcross = (r - innerR) / anchorBand - 0.5;
    vec2 bolt = vec2(along * 5.8, mix(across, anchoredAcross, 0.58));
    float edgeWidth = clamp(aa / bandWidth, 0.012, 0.055);
    float distanceToBolt = lightningDistance(bolt);
    float halo = 1.0 - smoothstep(0.0, 0.10, distanceToBolt);
    float silhouette = 1.0 - smoothstep(-edgeWidth, edgeWidth, distanceToBolt);
    float bevel = smoothstep(-0.080, 0.0, distanceToBolt);
    chromeCol = mix(chromeCol, brandRed, halo * 0.30);
    chromeCol = mix(chromeCol, brandRed * (1.0 - 0.24 * bevel), silhouette);
  }

  gl_FragColor = vec4(clamp(chromeCol, 0.0, 1.0), ringMask * uRingAlpha);
}
