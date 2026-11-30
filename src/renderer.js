// Minimal WebGL2 renderer. Everything in the game is a box, drawn with one shader
// that paints world-space grid lines (the "sandbox" look), dark box edges, soft sun
// shadows (shadow map + PCF) and a gradient sky.
import { mat4, ortho, lookDir, mul } from './math.js';

const VERT = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
// per-instance data for batched static scenery (uInst = 1): model matrix, scale + AO, colour + alpha, grid/edges/emissive, material
layout(location=2) in vec4 iM0;
layout(location=3) in vec4 iM1;
layout(location=4) in vec4 iM2;
layout(location=5) in vec4 iM3;
layout(location=6) in vec4 iS;
layout(location=7) in vec4 iC;
layout(location=8) in vec4 iP;
layout(location=9) in vec4 iMt;
uniform mat4 uProj, uView, uModel, uLightVP;
uniform vec3 uScale, uColor;
uniform float uGrid, uEdges, uEmissive, uAlpha, uAO, uInst;
uniform vec2 uMat;
out vec3 vWorld, vNormal, vLocal, vLocalN;
out vec4 vLightPos;
out float vViewZ;
flat out vec3 fColor, fScale, fMat;
flat out vec4 fP;
void main() {
  bool inst = uInst > 0.5;
  mat4 M = inst ? mat4(iM0, iM1, iM2, iM3) : uModel;
  vec3 sc = inst ? iS.xyz : uScale;
  fScale = sc;
  fColor = inst ? iC.rgb : uColor;
  fP = inst ? vec4(iP.xyz, iC.a) : vec4(uGrid, uEdges, uEmissive, uAlpha);
  fMat = inst ? vec3(iMt.xy, iS.w) : vec3(uMat, uAO);
  vec4 w = M * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vLocal = aPos;
  vLocalN = aNormal;
  vNormal = normalize(mat3(M) * (aNormal / sc));
  vLightPos = uLightVP * vec4(w.xyz + vNormal * 0.035, 1.0); // normal offset vs. acne
  vec4 v = uView * w;
  vViewZ = -v.z;
  gl_Position = uProj * v;
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vWorld, vNormal, vLocal, vLocalN;
in vec4 vLightPos;
in float vViewZ;
uniform vec3 uFogColor, uSunDir, uCamPos, uSkyTop;
uniform float uFogDensity, uShadowOn, uSky, uViewUnder, uTime;
uniform vec4 uRoom;     // a roofed room above ground (x0, z0, x1, z1), lit by its own lamps: the test-range armoury
uniform float uRoomTop;
uniform vec3 uRim;
uniform vec4 uRoads[24];   // DEAD AIR terrain: road segments (x0, z0, x1, z1)
uniform float uRoadN, uWater;
uniform sampler2D uGround;  // DEAD AIR ground map: r = road distance, g = town, b = forest, a = water depth
uniform vec4 uGroundBox;    // x0, z0, span (0 = none)
uniform vec4 uHaze;         // density, height falloff, clouds on, far distance (0 = old fog)
uniform vec4 uDay;          // DEAD AIR time of day: sun strength, night (0..1), ambient, on
uniform vec3 uSunTint;
uniform vec4 uSpotA, uSpotB; // searchlight: position + on, direction + cos(cone)
uniform vec4 uCityA[4], uCityB[4]; // street grids: x0, z0, pitch x, pitch z / avenue width, street width, 0, 0
// per-draw values arrive from the vertex shader (uniforms for single draws, instance data for batches)
flat in vec3 fColor, fScale, fMat;   // fMat: x = metalness, y = roughness (< 0: automatic from colour), z = AO
flat in vec4 fP;                     // grid / material, edges, emissive, alpha
#define uColor fColor
#define uScale fScale
#define uGrid fP.x
#define uEdges fP.y
#define uEmissive fP.z
#define uAlpha fP.w
#define uMat fMat.xy
#define uAO fMat.z
uniform vec3 uStudio, uStudioFwd, uStudioKey;   // menu studio: backdrop colour (zero = off), camera forward, key light dir
uniform sampler2DShadow uShadowMap;
out vec4 outColor;
const float UNDER_Y = -1.2;     // below this, you're in the underground arena: lamp light, no sun

// ---- lighting is done in linear space, then ACES tone-mapped back to sRGB ----
vec3 toLin(vec3 c) { return pow(c, vec3(2.2)); }
vec3 toSrgb(vec3 c) { return pow(c, vec3(1.0 / 2.2)); }
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

// anti-aliased "inside the pane" mask for a repeating cell: margin m (fraction of the cell) on each side
float pane(vec2 c, vec2 m) {
  vec2 fw = max(fwidth(c), vec2(1e-4));
  vec2 f = fract(c);
  vec2 a = smoothstep(m - fw, m + fw, f) * (1.0 - smoothstep(1.0 - m - fw, 1.0 - m + fw, f));
  float v = a.x * a.y;
  float far = smoothstep(0.25, 0.6, max(fw.x, fw.y));      // far away: blend to the average
  return mix(v, (1.0 - 2.0 * m.x) * (1.0 - 2.0 * m.y), far);
}
float band(float y, float a, float b) {                       // 1 between a and b (fractions of a cell)
  float fw = max(fwidth(y), 1e-4), f = fract(y);
  float v = smoothstep(a - fw, a + fw, f) * (1.0 - smoothstep(b - fw, b + fw, f));
  return mix(v, b - a, smoothstep(0.25, 0.6, fw));
}

float grid(vec2 p, float spacing, float px) {
  vec2 c = p / spacing;
  vec2 fw = max(fwidth(c), vec2(1e-4));
  vec2 d = abs(fract(c - 0.5) - 0.5) / fw;
  float line = 1.0 - clamp(min(d.x, d.y) - px * 0.5 + 0.5, 0.0, 1.0);
  float fade = 1.0 - smoothstep(0.15, 0.45, max(fw.x, fw.y)); // kill moire far away
  return line * fade;
}

// soft shadow: 12-tap rotated disc
const vec2 DISC[12] = vec2[](vec2(-0.326,-0.406), vec2(-0.840,-0.074), vec2(-0.696,0.457), vec2(-0.203,0.621),
  vec2(0.962,-0.195), vec2(0.473,-0.480), vec2(0.519,0.767), vec2(0.185,-0.893), vec2(0.507,0.064),
  vec2(0.896,0.412), vec2(-0.322,-0.933), vec2(-0.792,-0.598));
float shadow() {
  vec3 p = vLightPos.xyz / vLightPos.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float a = hash(floor(vWorld * 40.0)) * 6.2832;
  mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
  float s = 0.0;
  for (int i = 0; i < 12; i++) s += texture(uShadowMap, vec3(p.xy + r * DISC[i] * texel * 2.2, p.z - 0.0008));
  return s / 12.0;
}

// seamless studio backdrop: brighter behind the subject, a soft diagonal light shaft, darker toward the top and edges
vec3 studioBg(vec3 d) {
  vec3 c = uStudio;
  vec3 f = normalize(uStudioFwd);
  vec3 r = normalize(cross(f, vec3(0.0, 1.0, 0.0)));        // screen right
  float x = dot(d, r), y = d.y, z = max(dot(d, f), 0.0);
  float glow = pow(z, 5.0);
  float shaft = smoothstep(-0.03, 0.16, x + 0.62 * y - 0.1) * (1.0 - smoothstep(0.45, 0.95, x + 0.2 * y));
  vec3 col = c * (0.5 + 0.42 * glow);
  col = mix(col, mix(c, vec3(1.0, 0.82, 0.85), 0.22) * 1.08, shaft * 0.32);
  col *= mix(1.0, 0.5, smoothstep(0.08, 0.75, y));
  col *= mix(1.0, 0.62, smoothstep(0.35, 0.95, abs(x)));
  col *= mix(1.0, 0.8, smoothstep(-0.05, -0.5, y));
  return col;
}

vec3 skyColor(vec3 d) {
  if (dot(uStudio, uStudio) > 0.0) return studioBg(d);
  float t = clamp(d.y, 0.0, 1.0);
  vec3 horizon = uFogColor;
  vec3 zenith = uSkyTop;
  vec3 c = mix(horizon, zenith, pow(t, 0.55));
  float sd = max(dot(d, uSunDir), 0.0);
  c += vec3(1.0, 0.93, 0.8) * (pow(sd, 6.0) * 0.12 + pow(sd, 64.0) * 0.35);   // glow
  if (uHaze.z > 0.5 && d.y > 0.0) {
    // clouds: a layer overhead, drifting, lit warm on the sun side and grey underneath
    vec2 uv = d.xz / (d.y + 0.06) * 1.3 + vec2(uTime * 0.006, uTime * 0.003);
    float cl = noise(vec3(uv * 1.1, 1.0)) * 0.5 + noise(vec3(uv * 2.6, 2.0)) * 0.3 + noise(vec3(uv * 6.3, 3.0)) * 0.2;
    float cov = smoothstep(0.48, 0.74, cl) * smoothstep(0.0, 0.22, d.y);
    float lit = clamp(0.5 + 0.6 * dot(normalize(vec3(d.x, 0.25, d.z)), uSunDir), 0.0, 1.0);
    vec3 cc = mix(vec3(0.5, 0.5, 0.55), vec3(1.0, 0.9, 0.78), lit);
    cc = mix(cc * 0.72, cc * 1.05, smoothstep(0.5, 0.85, cl));
    cc *= mix(1.0, 0.12, uDay.y);
    c = mix(c, cc, cov * 0.9);
  }
  if (uDay.w > 0.5 && uDay.y > 0.01 && d.y > 0.0) {
    // stars
    vec3 sp = floor(d * 380.0);
    float st = step(0.9965, hash(sp)) * (0.5 + 0.5 * hash(sp + 3.0));
    c += vec3(st) * uDay.y * smoothstep(0.02, 0.2, d.y) * 0.9;
  }
  c = mix(c, vec3(1.0, 0.98, 0.94), smoothstep(0.9993, 0.9997, sd));          // sun disc
  c = mix(c, horizon * 0.96, smoothstep(0.0, -0.08, d.y));                     // below horizon
  return c;
}

void main() {
  if (uSky > 0.5) {
    outColor = vec4(skyColor(normalize(vWorld - uCamPos)), 1.0);
    return;
  }

  vec3 n = normalize(vNormal);
  vec3 base = uColor;
  bool world = uShadowOn > 0.5;

  // ---- realistic surfaces (uGrid >= 2 picks a procedural material instead of the sandbox grid)
  float tRough = -1.0, tMetal = -1.0, tGlow = 0.0, gunFill = 0.0;
  if (uGrid > 1.5) {
    int k = int(uGrid + 0.5);
    vec3 an = abs(n);
    bool top = an.y > 0.5;
    vec2 p = top ? vWorld.xz : (an.x > 0.5 ? vWorld.zy : vWorld.xy);
    float blot = noise(vWorld * 0.18) * 0.6 + noise(vWorld * 0.9) * 0.4;
    if (k == 2 && !top) {
      // glass curtain wall: 1.5 m panes, a spandrel band at every 4.5 m floor, slim mullions
      vec2 c = vec2(p.x / 1.5, p.y / 4.5);
      float glass = pane(c, vec2(0.035, 0.02)) * (1.0 - band(c.y, 0.0, 0.13));
      float tint = hash(vec3(floor(c), 3.0));
      vec3 g = base * (0.75 + 0.35 * tint);
      base = mix(vec3(0.2, 0.21, 0.23), g, glass);
      tRough = mix(0.45, 0.04, glass);
      tMetal = mix(0.6, 0.9, glass);
      tGlow = glass * step(0.93, hash(vec3(floor(c), 7.0))) * 0.25;
    } else if (k == 17 && !top) {
      // art deco limestone: pale stone piers every 3 m, recessed window strips between with dark metal spandrels
      vec2 c = vec2(p.x / 3.0, p.y / 4.0);
      float pier = 1.0 - band(c.x, 0.2, 0.8);
      float win = band(c.x, 0.26, 0.74) * band(c.y, 0.18, 0.82);
      float spand = band(c.x, 0.2, 0.8) * (1.0 - band(c.y, 0.14, 0.86));
      float lit = step(0.84, hash(vec3(floor(c), 5.0)));
      vec3 stone = base * (0.9 + 0.12 * blot) * (0.95 + 0.08 * hash(vec3(floor(p / vec2(1.5, 0.6)), 2.0)));
      vec3 glass = mix(vec3(0.07, 0.09, 0.11), vec3(0.95, 0.82, 0.58), lit * 0.45);
      base = mix(stone, vec3(0.16, 0.15, 0.14), spand);
      base = mix(base, glass, win);
      base *= 1.0 - (1.0 - pier) * 0.06;
      tRough = mix(0.82, 0.06, win); tMetal = mix(0.0, 0.8, win) + spand * 0.4;
      tGlow = win * lit * 0.12;
    } else if (k == 18 && !top) {
      // shopfronts: a stone plinth, big shop windows with mullions and doors, some shutters down, a sign band on top
      float hy = (vLocal.y + 0.5) * uScale.y;
      vec2 c = vec2(p.x / 4.0, hy);
      float bay = floor(c.x), fx = fract(c.x);
      float hb = hash(vec3(bay, floor(vWorld.x * 0.01 + vWorld.z * 0.013), 31.0));
      float glass = band(fx, 0.06, 0.94) * band(hy / 4.5, 0.11, 0.74);
      float door = step(0.6, hb) * band(fx, 0.38, 0.62) * band(hy / 4.5, 0.02, 0.74);
      float shutter = step(0.72, hash(vec3(bay, 7.0, 33.0)));
      vec3 sign = vec3(hash(vec3(bay, 1.0, 9.0)), hash(vec3(bay, 2.0, 9.0)), hash(vec3(bay, 3.0, 9.0)));
      sign = mix(vec3(0.15), sign, 0.85);
      float signB = band(hy / 4.5, 0.78, 0.97);
      vec3 shop = mix(vec3(0.04, 0.05, 0.06), vec3(0.95, 0.85, 0.65), step(0.5, hash(vec3(bay, 4.0, 3.0))) * 0.35);
      float rib = 0.75 + 0.25 * sin(hy * 30.0);
      vec3 shut = vec3(0.45, 0.46, 0.48) * rib;
      shut = mix(shut, vec3(hash(vec3(bay, 5.0, 1.0)), 0.3, hash(vec3(bay, 6.0, 1.0))) * 0.8, step(0.6, noise(vec3(p * 1.3, bay))) * 0.6);   // graffiti
      vec3 wall = base * (0.88 + 0.15 * blot);
      vec3 g = mix(shop, shut, shutter);
      base = mix(wall, g, max(glass, door));
      base = mix(base, vec3(0.12, 0.1, 0.09), door * (1.0 - shutter));
      base = mix(base, sign, signB * band(fx, 0.04, 0.96));
      base = mix(base, vec3(0.5, 0.49, 0.46), 1.0 - step(0.45, hy));
      tRough = mix(0.85, mix(0.05, 0.5, shutter), glass);
      tMetal = glass * (1.0 - shutter) * 0.7;
      tGlow = signB * step(0.45, hash(vec3(bay, 8.0, 2.0))) * 0.35 + glass * (1.0 - shutter) * 0.08;
    } else if (k == 3) {
      // concrete: precast panels with seams, stains running down
      vec2 c = top ? p / 3.0 : vec2(p.x / 3.0, p.y / 1.5);
      float seam = 1.0 - pane(c, vec2(0.006, 0.012));
      float streak = noise(vec3(p.x * 2.5, p.y * 0.12, 1.0));
      float tone = 0.94 + 0.1 * hash(vec3(floor(c), 17.0));
      // formwork tie holes on a 0.75 m grid (walls only), fading out with distance
      vec2 q = (fract(p / 0.75) - 0.5) * 0.75;
      float tie = top ? 0.0 : (1.0 - smoothstep(0.018, 0.03, length(q))) * (1.0 - smoothstep(0.02, 0.06, fwidth(p.x)));
      base *= tone * (0.88 + 0.22 * blot) * (1.0 - seam * 0.35) * (1.0 - (top ? 0.0 : streak * 0.12)) * (1.0 - tie * 0.45);
      tRough = 0.9; tMetal = 0.0;
    } else if (k == 4) {
      // paving: 1 m slabs, each a slightly different tone
      vec2 c = p / (top ? 1.5 : 0.5);
      float seam = (1.0 - pane(c, vec2(0.012, 0.012))) * (1.0 - smoothstep(0.3, 1.0, fwidth(c.x) * 8.0));
      base *= (0.93 + 0.1 * hash(vec3(floor(c), 1.0))) * (0.9 + 0.16 * blot) * (1.0 - seam * 0.3);
      base *= 1.0 - smoothstep(0.62, 0.8, noise(vWorld * 0.7)) * 0.12;                        // stains
      // a granite curb round the edge of the slab
      vec3 lq = (vLocal + 0.5) * uScale;
      float ed = min(min(lq.x, uScale.x - lq.x), min(lq.z, uScale.z - lq.z));
      float curb = top ? 1.0 - smoothstep(0.3, 0.36, ed) : step(uScale.y, 0.6);
      base = mix(base, vec3(0.58, 0.57, 0.55) * (0.9 + 0.1 * noise(vWorld * 3.0)), curb * 0.85);
      tRough = 0.82; tMetal = 0.0;
    } else if (k == 5) {
      // ribbed metal cladding
      float r = sin(p.x * 15.7) * 0.5 + 0.5;
      float fw = fwidth(p.x * 15.7);
      r = mix(r, 0.5, smoothstep(0.6, 2.0, fw));
      base *= top ? 0.95 : (0.8 + 0.3 * r);
      base *= 0.94 + 0.1 * blot;
      tRough = 0.38; tMetal = 0.65;
    } else if (k == 6 && !top) {
      // office facade: ribbon windows between concrete spandrels, mullions every 1.8 m, a few lit rooms
      vec2 c = vec2(p.x / 1.8, p.y / 4.5);
      float win = band(c.y, 0.24, 0.84) * pane(vec2(c.x, 0.5), vec2(0.05, 0.0));
      float lit = step(0.8, hash(vec3(floor(c.x / 3.0), floor(c.y), 5.0)));
      vec3 glass = mix(vec3(0.1, 0.13, 0.17), vec3(0.95, 0.85, 0.62), lit * 0.35);
      // blinds pulled part-way down in some windows
      float hb = 0.84 - 0.5 * hash(vec3(floor(c), 8.0));
      float blind = step(0.55, hash(vec3(floor(c), 9.0))) * step(hb, fract(c.y));
      float slat = mix(0.86 + 0.14 * sin(p.y * 70.0), 0.93, smoothstep(0.3, 1.0, fwidth(p.y * 70.0)));
      glass = mix(glass, vec3(0.78, 0.77, 0.72) * slat, blind * 0.9);
      float sill = band(c.y, 0.215, 0.24) * pane(vec2(c.x, 0.5), vec2(0.02, 0.0));
      base = mix(base * (0.9 + 0.15 * blot), glass, win);
      base = mix(base, vec3(0.86, 0.86, 0.84), sill);
      tRough = mix(0.88, 0.06, win); tMetal = mix(0.0, 0.8, win);
      tGlow = win * lit * 0.12;
    } else if (k == 7) {
      // asphalt / rubber
      base *= 0.85 + 0.25 * noise(vWorld * 6.0) + 0.1 * blot;
      tRough = 0.95; tMetal = 0.0;
    } else if (k == 63 || k == 64 || k == 66 || k == 67) {
      // CITY STREETS: knows the street grid (uCityA/B: 63 = the island, 64 = the borough), so it paints avenues with
      // a double yellow line, lane dashes and a parking lane, side streets with a dashed centre line, zebra crossings
      // and stop lines at every junction, manholes, patches, cracks and the dark tyre tracks down each lane
      int gi = k == 63 ? 0 : k == 64 ? 1 : k == 66 ? 2 : 3;
      vec4 A = uCityA[gi], Bc = uCityB[gi];
      vec2 q = vWorld.xz;
      float lx = mod(q.x - A.x, A.z), lz = mod(q.y - A.y, A.w);
      float AV = Bc.x, ST = Bc.y;
      bool inA = lx < AV, inS = lz < ST;
      float ax = lx - AV * 0.5, sz = lz - ST * 0.5;
      float fw = max(fwidth(q.x), fwidth(q.y)), near = 1.0 - smoothstep(0.08, 0.35, fw);
      // asphalt: tone, patches, cracks, tyre tracks
      float n1 = noise(vec3(q * 0.08, 1.0)), n2 = noise(vec3(q * 0.6, 2.0)), n3 = noise(vec3(q * 3.1, 3.0));
      vec3 asp = vec3(0.17, 0.17, 0.18) * (0.85 + 0.25 * n1 + 0.1 * n2 * near);
      asp = mix(asp, vec3(0.13, 0.13, 0.14), smoothstep(0.62, 0.66, noise(vec3(floor(q / 2.5) * 0.37, 4.0))) * 0.6 * (1.0 - smoothstep(0.2, 0.9, fw)));          // patched squares
      float crack = (1.0 - smoothstep(0.0, 0.02, abs(noise(vec3(q * 0.35, 5.0)) - 0.5))) * smoothstep(0.55, 0.7, n1) * near;
      asp = mix(asp, vec3(0.07), crack * 0.8);
      float lane = inA ? abs(mod(abs(ax), 3.5) - 1.75) : abs(abs(sz) - 3.0);
      asp *= 1.0 - (1.0 - smoothstep(0.35, 0.7, abs(lane - 0.9))) * 0.12;                   // tyre tracks
      base = asp;
      float paint = 0.0; vec3 pc = vec3(0.86, 0.86, 0.8);
      float dashZ = step(0.55, fract(q.y / 9.0)), dashX = step(0.55, fract(q.x / 9.0));
      if (inA && !inS) {
        float yl = (1.0 - smoothstep(0.08, 0.12, abs(abs(ax) - 0.22)));
        if (yl > 0.0) { paint = yl; pc = vec3(0.9, 0.72, 0.18); }
        paint = max(paint, (1.0 - smoothstep(0.07, 0.11, abs(abs(ax) - 3.6))) * dashZ);
        paint = max(paint, 1.0 - smoothstep(0.07, 0.11, abs(abs(ax) - (AV * 0.5 - 2.4))));      // parking lane
        // zebra crossing and stop line at each end of the block
        float toS = min(lz - ST, A.w - lz);
        if (toS < 3.8) paint = max(paint, step(0.5, fract(ax / 1.1)) * (1.0 - step(abs(ax), 0.5)) * step(0.4, toS));
        if (toS > 4.3 && toS < 4.7 && abs(ax) > 0.5) paint = max(paint, 1.0);
      } else if (inS && !inA) {
        paint = max(paint, (1.0 - smoothstep(0.06, 0.1, abs(sz))) * dashX);
        float toA = min(lx - AV, A.z - lx);
        if (toA < 3.4) paint = max(paint, step(0.5, fract(sz / 1.1)) * step(0.4, toA));
        if (toA > 3.9 && toA < 4.3) paint = max(paint, 1.0);
      }
      paint *= 0.55 + 0.45 * smoothstep(0.25, 0.6, noise(vec3(q * 1.7, 6.0)));                // worn
      base = mix(base, pc, paint * 0.85);
      // manholes
      vec2 mc = floor(q / 13.0), mo = (fract(q / 13.0) - 0.5) * 13.0 + vec2(hash(vec3(mc, 1.0)), hash(vec3(mc, 2.0))) * 4.0 - 2.0;
      float mh = (1.0 - smoothstep(0.38, 0.42, length(mo))) * step(0.7, hash(vec3(mc, 3.0)));
      base = mix(base, vec3(0.1, 0.1, 0.1) * (0.8 + 0.4 * step(0.5, fract(mo.x * 4.0))), mh);
      tRough = mix(0.9, 0.6, paint); tMetal = mh * 0.5;
    } else if (k == 8) {
      // seats with spectators: each 0.6 m seat is either empty (seat colour) or a fan in a random colour
      vec2 c = top ? p / 0.6 : vec2(p.x / 0.6, p.y / 0.9);
      vec2 cell = floor(c);
      float h = hash(vec3(cell, 9.0));
      vec3 fan = vec3(hash(vec3(cell, 1.0)), hash(vec3(cell, 2.0)), hash(vec3(cell, 4.0)));
      fan = mix(vec3(0.85, 0.8, 0.75), fan, 0.75);
      float person = pane(c, vec2(0.12, 0.1)) * step(0.32, h);
      base = mix(base, fan, person * 0.85);
      tRough = 0.85; tMetal = 0.0;
    } else if (k == 10) {
      // painted plaster: roller texture, a dark skirting board at every storey, scuffs low down
      if (!top) {
        float fy = fract(vWorld.y / 4.5) * 4.5;            // height above this storey's floor
        float skirt = 1.0 - smoothstep(0.115, 0.13, fy);
        float roll = noise(vec3(p.x * 0.7, p.y * 9.0, 2.0));
        base *= 0.95 + 0.06 * roll + 0.04 * blot;
        base *= 1.0 - (1.0 - smoothstep(0.15, 0.9, fy)) * 0.14 * noise(vWorld * 3.0);
        base = mix(base, vec3(0.24, 0.24, 0.26), skirt);
        tRough = mix(0.78, 0.35, skirt);
      } else tRough = 0.8;
      tMetal = 0.0;
    } else if (k == 11 || k == 12) {
      // interior floor slab: tiles (11) or oak planks (12) on top, ceiling tiles underneath, concrete edges
      if (top && n.y > 0.0) {
        if (k == 11) {
          vec2 c = p / 0.9;
          float g = 1.0 - pane(c, vec2(0.012, 0.012));
          base *= (0.94 + 0.08 * hash(vec3(floor(c), 11.0))) * (0.95 + 0.07 * blot) * (1.0 - g * 0.4);
          tRough = mix(0.3, 0.8, g);
        } else {
          vec2 c = vec2(p.x / 1.4, p.y / 0.18);
          c.x += hash(vec3(0.0, floor(c.y), 12.0));
          vec2 cell = floor(c);
          float g = 1.0 - pane(c, vec2(0.004, 0.05));
          float gr = noise(vec3(p.x * 0.8, p.y * 45.0, cell.x));
          base = vec3(0.5, 0.35, 0.21) * (0.82 + 0.3 * hash(vec3(cell, 13.0))) * (0.88 + 0.18 * gr) * (1.0 - g * 0.5);
          tRough = 0.42;
        }
      } else if (top) {
        vec2 c = p / 0.6;
        float g = 1.0 - pane(c, vec2(0.025, 0.025));
        base = mix(vec3(0.88, 0.88, 0.86), vec3(0.58, 0.59, 0.61), g) * (0.97 + 0.05 * noise(vWorld * 4.0));
        tRough = 0.92;
      } else {
        base *= 0.88 + 0.2 * blot;
        tRough = 0.9;
      }
      tMetal = 0.0;
    } else if (k == 13 && !top) {
      // brick with punched windows: 1.8 m bays, stone lintels and sills, white frames, a few lit rooms
      vec2 c = vec2(p.x / 1.8, p.y / 4.5);
      float wx = band(c.x, 0.18, 0.82), wy = band(c.y, 0.22, 0.72);
      float win = wx * wy;
      float inner = band(c.x, 0.205, 0.795) * band(c.y, 0.24, 0.7) * (1.0 - band(c.x, 0.492, 0.508));
      float frame = clamp(win - inner, 0.0, 1.0);
      vec2 bc = vec2(p.x / 0.225, p.y / 0.075);
      bc.x += 0.5 * mod(floor(bc.y), 2.0);
      float far = smoothstep(0.25, 0.7, fwidth(bc.y));
      float mortar = (1.0 - pane(bc, vec2(0.04, 0.12))) * (1.0 - far);
      vec3 brick = base * mix(0.8 + 0.35 * hash(vec3(floor(bc), 21.0)), 0.97, far) * (0.92 + 0.12 * blot);
      brick = mix(brick, vec3(0.7, 0.68, 0.64), mortar * 0.8);
      float stone = band(c.x, 0.16, 0.84) * (band(c.y, 0.72, 0.765) + band(c.y, 0.195, 0.22));
      float lit = step(0.82, hash(vec3(floor(c), 5.0)));
      vec3 glass = mix(vec3(0.08, 0.1, 0.13), vec3(0.95, 0.82, 0.6), lit * 0.4);
      vec3 col = mix(brick, vec3(0.8, 0.78, 0.74), stone);
      col = mix(col, vec3(0.9, 0.9, 0.88), frame);
      base = mix(col, glass, inner);
      tRough = mix(mix(0.9, 0.5, frame), 0.05, inner);
      tMetal = inner * 0.8;
      tGlow = inner * lit * 0.12;
    } else if (k == 14) {
      // shipping containers: one box can be a whole stack. Each 2.6 m level is its own container in its own
      // colour (picked from uColor as a seed), with corrugated sides, door ends with locking bars, and seams.
      float lvl = floor(vWorld.y / 2.6 + 0.001);
      float seed = uColor.r * 97.0 + uColor.g * 13.0 + uColor.b * 7.0;
      float hsh = hash(vec3(lvl, seed, 4.0));
      vec3 pal[8] = vec3[8](vec3(0.72, 0.17, 0.12), vec3(0.13, 0.32, 0.58), vec3(0.85, 0.56, 0.1), vec3(0.16, 0.45, 0.3),
        vec3(0.82, 0.82, 0.8), vec3(0.45, 0.17, 0.4), vec3(0.24, 0.26, 0.3), vec3(0.85, 0.36, 0.1));
      vec3 box = pal[int(hsh * 7.99)] * (0.9 + 0.2 * hash(vec3(lvl, seed, 9.0)));
      float fy = fract(vWorld.y / 2.6 + 0.001) * 2.6;
      float seamY = 1.0 - smoothstep(0.04, 0.09, fy) * (1.0 - smoothstep(2.48, 2.53, fy));      // top and bottom rails
      if (top) {
        float rib = sin(p.x * 9.0) * 0.5 + 0.5;
        base = box * (0.88 + 0.12 * rib) * (0.92 + 0.1 * blot);
      } else if (an.x > 0.5) {
        // door end: two leaves, four locking bars, a dark gasket
        float u = fract(p.x / 2.44 + 0.0001) * 2.44;
        float bars = 0.0;
        for (int i = 0; i < 4; i++) { float bx = 0.3 + float(i) * 0.6; bars = max(bars, 1.0 - smoothstep(0.02, 0.04, abs(u - bx))); }
        float mid = 1.0 - smoothstep(0.015, 0.03, abs(u - 1.22));
        base = box * (0.9 + 0.08 * blot);
        base = mix(base, box * 0.55, mid);
        base = mix(base, vec3(0.62, 0.63, 0.65), bars * step(0.2, fy) * step(fy, 2.4) * 0.8);
      } else {
        float r = sin(p.x * 10.5) * 0.5 + 0.5;
        float fw = fwidth(p.x * 10.5);
        r = mix(r, 0.5, smoothstep(0.6, 2.0, fw));
        base = box * (0.78 + 0.32 * r) * (0.9 + 0.12 * blot);
        // rust streaks and a stencilled ID band
        base *= 1.0 - 0.18 * smoothstep(0.55, 0.9, noise(vec3(p.x * 1.5, p.y * 0.3, seed))) * (1.0 - smoothstep(0.0, 1.6, fy));
        float id = step(1.9, fy) * step(fy, 2.15) * step(0.3, fract(p.x / 12.2)) * step(fract(p.x / 12.2), 0.45);
        base = mix(base, vec3(0.92), id * 0.6);
      }
      base = mix(base, box * 0.45, seamY);
      tRough = 0.55; tMetal = 0.35;
    } else if (k == 16) {
      // gun finish: fine grain and faint machining streaks, with the paint worn bright along the edges
      vec3 lp = vLocal * uScale;
      float grain = noise(lp * 900.0) * 0.6 + noise(lp * 230.0) * 0.4;
      float streak = noise(vec3(lp.x * 1400.0, lp.y * 1400.0, lp.z * 30.0));
      base = base * 0.92 + vec3(0.04, 0.042, 0.047);                  // nothing is pure black: lifted so the shapes read
      gunFill = 1.0;
      vec3 ln6 = abs(vLocalN);
      vec2 uv6 = ln6.x > 0.5 ? lp.zy : (ln6.y > 0.5 ? lp.xz : lp.xy);
      float mR = uMat.y, mM = uMat.x;
      if (mM < 0.05 && mR > 0.85) {
        // rubber grips: moulded diamond stippling
        vec2 d6 = vec2(uv6.x + uv6.y, uv6.x - uv6.y) * 330.0;
        float dia = max(abs(fract(d6.x) - 0.5), abs(fract(d6.y) - 0.5));
        base *= 0.78 + 0.5 * smoothstep(0.28, 0.46, dia) + 0.06 * grain;
        tRough = 0.8 - 0.2 * smoothstep(0.3, 0.46, dia);
      } else if (mM < 0.05 && mR > 0.55) {
        // polymer furniture: a fine pebbled texture
        float peb = noise(lp * 1500.0);
        base *= 0.88 + 0.2 * peb + 0.06 * grain;
        tRough = 0.5 + 0.2 * peb;
      } else if (mM < 0.05 && mR > 0.45 && mR < 0.52) {
        // wood: long grain with darker figure
        float gw = noise(vec3(uv6.x * 14.0, uv6.y * 260.0, 3.0) + noise(lp * 40.0) * 1.5);
        base *= 0.72 + 0.5 * gw;
        base = mix(base, base * vec3(1.15, 0.95, 0.8), 0.4);
        tRough = 0.38 + 0.2 * gw;
      } else {
        // metal and paint: machining streaks along the part, a satin sheen, and the odd bright scratch
        float lng = uScale.z > uScale.x && uScale.z > uScale.y ? lp.z : (uScale.x > uScale.y ? lp.x : lp.y);
        float brush = noise(vec3(uv6 * 1800.0, 1.0) - vec3(lng * 1750.0, 0.0, 0.0));
        base *= 0.9 + 0.1 * grain + 0.07 * streak + 0.05 * brush;
        float sc = noise(vec3(uv6.x * 900.0 + uv6.y * 260.0, uv6.y * 40.0, 5.0));
        float scratch = smoothstep(0.86, 0.9, sc) * step(0.55, noise(lp * 35.0));
        base = mix(base, base * 1.5 + vec3(0.06), scratch * 0.5);
      }
      vec3 dE = uScale * 0.5 - abs(lp);
      float a0 = min(dE.x, min(dE.y, dE.z)), c0 = max(dE.x, max(dE.y, dE.z));
      float b0 = dE.x + dE.y + dE.z - a0 - c0;                       // distance to the nearest edge
      // every edge catches the light (a thin bright bevel), and the paint is worn through to bare metal along it
      float bevel = 1.0 - smoothstep(0.0004, 0.0019, b0);
      float wear = (1.0 - smoothstep(0.0005, 0.0042, b0)) * smoothstep(0.35, 0.7, noise(lp * 420.0) * 0.7 + noise(lp * 90.0) * 0.5);
      float darkPaint = 1.0 - smoothstep(0.12, 0.45, dot(base, vec3(0.3, 0.55, 0.15)));
      base = mix(base, base * 1.5 + vec3(0.06), bevel * (0.35 + 0.4 * darkPaint));
      base = mix(base, mM > 0.05 ? vec3(0.5, 0.51, 0.54) : base * 1.35 + vec3(0.04), wear * (0.3 + 0.35 * darkPaint));
      // a darker line just inside the bevel, like a machined step
      base *= 1.0 - 0.22 * smoothstep(0.0019, 0.003, b0) * (1.0 - smoothstep(0.003, 0.0052, b0));
    } else if (k == 15) {
      // the sea: a rolling swell with glints, darker in the troughs
      vec2 q = vWorld.xz;
      float t = uTime;
      float a1 = q.x * 0.06 + q.y * 0.04 + t * 0.7, a2 = -q.x * 0.11 + q.y * 0.09 + t * 1.1, a3 = q.x * 0.23 - q.y * 0.19 + t * 1.7;
      float h = sin(a1) * 0.5 + sin(a2) * 0.3 + sin(a3) * 0.15 + noise(vec3(q * 0.18, t * 0.25)) * 0.5;
      n = normalize(vec3(-(cos(a1) * 0.03 - cos(a2) * 0.033 + cos(a3) * 0.035), 1.0, -(cos(a1) * 0.02 + cos(a2) * 0.027 - cos(a3) * 0.028)));
      base = base * (0.8 + 0.3 * h);
      base = mix(base, vec3(0.8, 0.88, 0.9), smoothstep(0.82, 1.05, h) * 0.35);       // whitecaps
      tRough = 0.08; tMetal = 0.6;
      if (uGroundBox.z > 0.0) {
        // lakes and rivers: calm, dark and clear, small ripples close up (smoothed out far away so it doesn't sparkle),
        // the bottom showing through in the shallows, a lapping line of foam at the shore
        float far = smoothstep(120.0, 700.0, vViewZ);
        float r1 = noise(vec3(q * 0.35, t * 0.4)), r2 = noise(vec3(q * 1.3 + 9.0, t * 0.7));
        n = normalize(mix(vec3((r1 - 0.5) * 0.12 + (r2 - 0.5) * 0.06, 1.0, (noise(vec3(q * 0.35 + 4.0, t * 0.4)) - 0.5) * 0.12 + (r2 - 0.5) * 0.05), vec3(0.0, 1.0, 0.0), far));
        float dep = texture(uGround, (q - uGroundBox.xy) / uGroundBox.z).a * 32.0;
        base = mix(vec3(0.05, 0.12, 0.14), vec3(0.03, 0.08, 0.1), smoothstep(2.0, 14.0, dep));
        base = mix(vec3(0.26, 0.3, 0.2), base, smoothstep(0.2, 3.5, dep));
        float foam = (1.0 - smoothstep(0.0, 0.9, dep)) * (0.5 + 0.5 * sin(dep * 10.0 - t * 2.0 + r1 * 5.0)) * (1.0 - far);
        base = mix(base, vec3(0.8, 0.83, 0.8), foam * 0.55);
        tRough = mix(0.06, 0.18, far); tMetal = mix(0.15, 0.85, smoothstep(0.2, 2.5, dep));
      }
    } else if (k == 60) {
      // DEAD AIR terrain: meadows, farm fields, forest floor, rock with strata on the slopes, snow up high, sand and mud at
      // the water, packed dirt in the towns, tarmac roads. The ground map says where the roads, towns, woods and water are.
      vec3 q = vWorld;
      vec4 G = uGroundBox.z > 0.0 ? texture(uGround, (q.xz - uGroundBox.xy) / uGroundBox.z) : vec4(1.0, 0.0, 0.0, 0.0);
      float road = G.r * 16.0, urban = G.g, forest = G.b;
      float slope = 1.0 - n.y, dist = vViewZ;
      float n1 = noise(q * 0.018), n2 = noise(q * 0.09), n3 = noise(q * 0.55), n4 = noise(q * 2.9);
      float nz = n1 * 0.45 + n2 * 0.3 + n3 * 0.17 + n4 * 0.08;
      float near = 1.0 - smoothstep(60.0, 320.0, dist);
      vec3 grass = mix(vec3(0.19, 0.29, 0.09), vec3(0.32, 0.37, 0.14), smoothstep(0.3, 0.7, n2));
      grass = mix(grass, vec3(0.46, 0.42, 0.22), smoothstep(0.55, 0.85, n1) * 0.75);
      grass *= 0.86 + 0.3 * n4 * near;
      // a patchwork of fields away from the woods and the hills
      vec2 fq = q.xz + vec2(n1 - 0.5, n2 - 0.5) * 40.0;
      vec2 fc = floor(fq / vec2(96.0, 74.0));
      float fh = hash(vec3(fc, 4.0));
      float fieldMask = (1.0 - smoothstep(0.1, 0.3, forest)) * (1.0 - smoothstep(0.06, 0.14, slope)) * step(0.3, fh) * (1.0 - urban) * smoothstep(uWater + 2.0, uWater + 5.0, q.y);
      vec2 fe = abs(fract(fq / vec2(96.0, 74.0)) - 0.5);
      fieldMask *= 1.0 - smoothstep(0.44, 0.49, max(fe.x, fe.y));          // hedges between them
      float ra = hash(vec3(fc, 9.0)) * 3.14159, rr = q.x * cos(ra) + q.z * sin(ra);
      float rows = mix(0.5 + 0.5 * sin(rr * 2.4), 0.5, smoothstep(0.15, 0.6, fwidth(rr * 2.4)));
      vec3 crop = fh > 0.82 ? vec3(0.62, 0.52, 0.24) : fh > 0.64 ? vec3(0.36, 0.27, 0.16) : fh > 0.47 ? vec3(0.44, 0.47, 0.17) : vec3(0.25, 0.35, 0.11);
      crop *= 0.84 + 0.24 * rows * near;
      base = mix(grass, crop, fieldMask);
      // forest floor (only under real woods): moss and needles
      base = mix(base, mix(vec3(0.13, 0.18, 0.08), vec3(0.19, 0.17, 0.09), n3), smoothstep(0.5, 0.85, forest) * 0.85);
      // rock on the slopes, in layers
      float strata = noise(vec3(q.x * 0.04, q.y * 0.8, q.z * 0.04));
      vec3 rock = mix(vec3(0.29, 0.28, 0.26), vec3(0.52, 0.49, 0.45), strata * 0.65 + n3 * 0.35);
      float rockAmt = smoothstep(0.17, 0.33, slope + (nz - 0.5) * 0.2);
      base = mix(base, rock, rockAmt);
      float snow = smoothstep(205.0, 245.0, q.y + nz * 30.0) * (1.0 - smoothstep(0.4, 0.65, slope));
      base = mix(base, vec3(0.88, 0.9, 0.94), snow);
      // towns: mown lawns with stripes, a gravel verge along the roads
      float mow = 0.5 + 0.5 * sign(sin((q.x + q.z) * 0.55));
      vec3 lawn = mix(vec3(0.22, 0.33, 0.11), vec3(0.245, 0.35, 0.12), mow * near * smoothstep(0.4, 0.9, urban)) * (0.88 + 0.16 * n2) * (0.9 + 0.15 * n3 * near);
      lawn = mix(lawn, vec3(0.42, 0.4, 0.34) * (0.85 + 0.25 * n3), (1.0 - smoothstep(6.0, 9.0, road)) * 0.85);
      base = mix(base, lawn, smoothstep(0.05, 0.5, urban) * (1.0 - fieldMask) * 0.85);
      // the shore: sand, then dark wet mud at the waterline
      float shore = 1.0 - smoothstep(uWater + 0.6, uWater + (slope > 0.12 ? 6.0 : 3.2), q.y + nz * 1.4);
      vec3 sand = mix(vec3(0.56, 0.5, 0.36), vec3(0.67, 0.61, 0.46), n4);
      vec3 riprap = mix(vec3(0.33, 0.32, 0.3), vec3(0.52, 0.5, 0.47), step(0.5, noise(q * 1.4))) * (0.8 + 0.3 * n3);
      base = mix(base, mix(sand, riprap, smoothstep(0.08, 0.2, slope)), shore);
      base = mix(base, vec3(0.2, 0.18, 0.13), 1.0 - smoothstep(uWater - 0.3, uWater + 0.8, q.y));
      // roads: tarmac, patched, with gravel shoulders and a faded edge line
      float tarmac = 1.0 - smoothstep(4.3, 5.0, road), shoulder = (1.0 - smoothstep(5.2, 7.2, road)) * (1.0 - tarmac);
      base = mix(base, vec3(0.41, 0.38, 0.32) * (0.85 + 0.3 * nz), shoulder);
      vec3 tar = vec3(0.13, 0.13, 0.14) * (0.78 + 0.32 * n3 + 0.2 * n4 * near);
      tar = mix(tar, vec3(0.075), smoothstep(0.62, 0.8, noise(q * 0.3)) * 0.7);
      base = mix(base, tar, tarmac);
      base = mix(base, vec3(0.72, 0.7, 0.62), (smoothstep(3.6, 3.75, road) - smoothstep(3.85, 4.0, road)) * 0.55 * near);
      base = mix(base, vec3(0.85, 0.7, 0.2), (1.0 - smoothstep(0.1, 0.18, road)) * 0.65 * near * tarmac);
      // small bumps for the light to catch, close up
      vec3 bump = vec3(noise(q * 0.7) - 0.5, 0.0, noise(q * 0.7 + 7.3) - 0.5) * (0.5 * rockAmt + 0.16) * (1.0 - tarmac) * near;
      n = normalize(n + bump);
      tRough = mix(0.96, 0.78, tarmac); tMetal = 0.0;
      if (snow > 0.5) tRough = 0.55;
    } else if (k == 61) {
      // leaves / needles: clumpy light and dark, darker inside the crown and underneath
      float lf = noise(vWorld * 1.6) * 0.55 + noise(vWorld * 4.7) * 0.45;
      base *= (0.6 + 0.65 * lf) * mix(0.5, 1.08, smoothstep(-0.5, 0.45, vLocal.y));
      tRough = 0.93; tMetal = 0.0;
    } else if (k == 62) {
      // bark
      float br = noise(vec3(vWorld.x * 7.0, vWorld.y * 0.9, vWorld.z * 7.0));
      base *= 0.65 + 0.55 * br; tRough = 0.97; tMetal = 0.0;
    } else if (k == 70) {
      tRough = 1.0; tMetal = 0.0;
    } else if (k == 65 || k == 68 || (k >= 81 && k <= 89)) {
      // aircraft skin: riveted panels, slight tone changes panel to panel, oil and soot streaks running back and down,
      // and paint worn to bare metal on the edges. All in the part's own space so it moves with the helicopter.
      vec3 lp = vLocal * uScale, ln = abs(vLocalN);
      if (k >= 81) {
        // camouflage over the paint
        int cm = k - 80;
        vec3 dark = base * 0.5, light = min(base * 1.45 + 0.04, vec3(1.0)), brown = mix(base, vec3(0.3, 0.22, 0.13), 0.65), blk = vec3(0.05);
        float g0 = dot(base, vec3(0.333));
        if (cm == 1) {
          float a = noise(lp * 0.55), b = noise(lp * 0.8 + 11.0), c = noise(lp * 1.3 + 23.0);
          base = a > 0.56 ? dark : (b > 0.6 ? brown : (c > 0.7 ? blk : base));
        } else if (cm == 2) {
          float a = noise(lp * 0.35), b = noise(lp * 0.6 + 5.0);
          base = a > 0.55 ? mix(base, vec3(0.78, 0.68, 0.48), 0.6) : (b > 0.6 ? mix(base, vec3(0.45, 0.36, 0.24), 0.6) : base);
        } else if (cm == 3) {
          float a = noise(lp * 0.6), b = noise(lp * 0.9 + 3.0);
          base = vec3(a > 0.55 ? g0 * 0.55 : (b > 0.6 ? min(1.0, g0 * 1.5 + 0.05) : g0));
        } else if (cm == 4) {
          float w = sin(lp.z * 2.6 + noise(lp * 0.8) * 4.0 + lp.y * 0.8);
          base = w > 0.55 ? blk : base;
        } else if (cm == 5) {
          vec2 q2 = vec2(lp.z * 0.8 + lp.y * 0.5, lp.y * 0.9 - lp.z * 0.35 + lp.x * 0.3);
          float h1 = hash(vec3(floor(q2 * 0.9), 1.0)), h2 = hash(vec3(floor((q2 + vec2(0.5, 0.2)) * vec2(1.3, 0.7)), 2.0));
          base = h1 > 0.6 ? dark : (h2 > 0.7 ? light : base);
        } else if (cm == 7) {
          // arctic: white and pale grey blotches
          float a = noise(lp * 0.5), b = noise(lp * 0.9 + 7.0);
          base = a > 0.52 ? vec3(0.9, 0.91, 0.92) : (b > 0.62 ? vec3(0.55, 0.57, 0.6) : mix(base, vec3(0.8), 0.5));
        } else if (cm == 8) {
          // jungle: three greens and a brown, in small busy shapes
          float a = noise(lp * 1.1), b = noise(lp * 1.6 + 9.0), c = noise(lp * 0.7 + 17.0);
          base = a > 0.58 ? vec3(0.1, 0.17, 0.08) : (b > 0.6 ? vec3(0.32, 0.4, 0.16) : (c > 0.62 ? vec3(0.3, 0.22, 0.12) : vec3(0.18, 0.27, 0.12)));
        } else if (cm == 9) {
          // lizard: long ragged horizontal streaks
          float w = noise(vec3(lp.x * 0.5, lp.y * 3.2, lp.z * 0.4));
          base = w > 0.6 ? dark : (w < 0.34 ? brown : base);
        } else {
          vec3 c3 = floor(lp * 4.0);
          float a = noise(c3 * 0.13), b = hash(c3);
          base = a > 0.55 ? (b > 0.5 ? dark : brown) : ((a < 0.38 && b > 0.6) ? light : base);
        }
      }
      vec2 q = ln.x > 0.5 ? lp.zy : (ln.y > 0.5 ? lp.xz : lp.xy);
      vec2 cell = q / vec2(1.3, 0.85) + 0.37;
      vec2 f = abs(fract(cell) - 0.5), fw = fwidth(cell);
      vec2 wl = vec2(0.01) / vec2(1.3, 0.85);
      vec2 l2 = 1.0 - smoothstep(0.5 - wl - fw * 1.2, 0.5 - wl * 0.2, f);
      float line = max(1.0 - l2.x, 1.0 - l2.y);
      line = max(line, 0.0) * (1.0 - smoothstep(0.25, 0.6, max(fw.x, fw.y)));
      // rivets: little dots just inside every panel seam
      vec2 rq = q / 0.13;
      float rd = length(fract(rq) - 0.5);
      vec2 near = smoothstep(0.5 - wl * 4.0, 0.5 - wl * 2.4, f) * (1.0 - smoothstep(0.5 - wl * 2.0, 0.5 - wl * 1.2, f));
      float riv = (1.0 - smoothstep(0.16, 0.26, rd)) * max(near.x, near.y) * (1.0 - smoothstep(0.2, 0.5, fwidth(rq.x)));
      float tone = hash(vec3(floor(cell), 3.0));
      base *= 0.97 + 0.05 * tone;
      base *= 1.0 - 0.2 * line;
      base *= 1.0 + 0.12 * riv;
      // streaks: thin, running along the length, heavier low down and towards the back
      float st = noise(vec3(q.x * 0.6, q.y * 9.0, lp.z * 0.2)) * noise(vec3(q.x * 2.3, q.y * 3.1, 2.0));
      float low = smoothstep(0.25, -0.5, vLocal.y);
      base *= 1.0 - 0.2 * smoothstep(0.18, 0.5, st) * (0.35 + 0.65 * low);
      // chipped paint on the edges: bare grey metal shows through
      vec3 dE = uScale * 0.5 - abs(lp) + ln * 1000.0;
      float ed = min(dE.x, min(dE.y, dE.z));
      float chip = (1.0 - smoothstep(0.02, 0.07, ed)) * step(0.55, noise(lp * 14.0));
      if (k == 65) base = mix(base, vec3(0.46, 0.47, 0.48), chip * 0.55);
    } else if (k == 9) {
      // LED screen: tiny pixels, gently scrolling bands
      vec2 c = p / 0.12;
      float px = pane(c, vec2(0.18, 0.18));
      float wave = 0.65 + 0.35 * sin(p.y * 0.8 + p.x * 0.15 + uCamPos.x * 0.0);
      base = base * mix(0.35, 1.0, px) * wave;
    } else if (k >= 40) {
      // ---- animated weapon skins. The part's colour carries live values instead of a colour:
      // r = energy (heat from firing), g = the part's original brightness (dark parts get the dark variant),
      // b = streak (kills this life, 0..1). Patterns live in the part's own space so they don't swim as the gun moves.
      // (red packs two values: the whole part is heat x100, the fraction is the kill pulse)
      float E = min(1.0, floor(uColor.r) / 100.0), KP = fract(uColor.r), T = uColor.g, S = uColor.b;
      gunFill = 0.6;
      vec3 sig = k == 40 ? vec3(0.3, 0.65, 1.0) : k == 41 ? vec3(1.0, 0.5, 0.08) : k == 42 ? vec3(0.7, 0.8, 0.95) : k == 43 ? vec3(0.8, 0.86, 0.95)
        : k == 44 ? vec3(1.0, 0.45, 0.05) : k == 45 ? vec3(0.65, 0.25, 1.0) : k == 46 ? vec3(1.0, 0.45, 0.9) : k == 47 ? vec3(0.15, 1.0, 0.85)
        : k == 48 ? vec3(0.5, 0.85, 1.0) : k == 49 ? vec3(0.4, 0.68, 1.0) : k == 50 ? vec3(1.0, 0.08, 0.06) : k == 51 ? vec3(0.85, 0.95, 1.0) : k == 52 ? vec3(1.0, 0.8, 0.3)
        : k == 53 ? vec3(0.15, 1.0, 0.45) : k == 54 ? vec3(1.0, 0.2, 0.7) : vec3(0.6, 0.85, 1.0);
      float dk = 1.0 - smoothstep(0.1, 0.2, T);
      vec3 lp = vLocal * uScale + vec3(hash(uScale * 37.0), hash(uScale * 53.0), hash(uScale * 71.0)) * 0.3;
      vec3 ln = abs(vLocalN);
      vec2 q = ln.x > 0.5 ? lp.zy : (ln.y > 0.5 ? lp.xz : lp.xy);
      float t = uTime;
      vec3 V0 = normalize(uCamPos - vWorld);
      float fres = pow(1.0 - max(dot(n, V0), 0.0), 2.0);
      if (k == 40) {
        // DIGITAL: 8 mm pixels in three blues
        vec2 c = floor(q * 125.0);
        float h = hash(vec3(floor(c / 3.0), 1.0)) * 0.6 + hash(vec3(c, 2.0)) * 0.4;
        base = h < 0.35 ? vec3(0.08, 0.1, 0.14) : h < 0.65 ? vec3(0.22, 0.32, 0.46) : vec3(0.55, 0.62, 0.7);
        base *= mix(1.0, 0.45, dk);
        // some pixels are lit: they blink on and off, more of them as the gun heats up
        float lit = step(0.93 - E * 0.25, hash(vec3(c, floor(t * 3.0 + hash(vec3(c, 3.0)) * 5.0))));
        base = mix(base, vec3(0.35, 0.85, 1.0), lit);
        tGlow = lit * 1.4;
        tRough = 0.45; tMetal = 0.25;
      } else if (k == 41) {
        // TIGER: bold wavy stripes, orange on black
        float w = q.x * 34.0 + q.y * 9.0 + noise(lp * 26.0) * 5.0;
        float st = smoothstep(0.55, 0.62, sin(w) * 0.5 + 0.5 + noise(lp * 60.0) * 0.12);
        base = mix(vec3(1.0, 0.45, 0.06), vec3(0.03, 0.025, 0.02), st);
        base *= mix(1.0, 0.4, dk);
        // the edges of the stripes smoulder, and flare up when you fire
        float rimS = st * (1.0 - st) * 4.0;
        base = mix(base, vec3(1.0, 0.8, 0.3), rimS * (0.35 + 0.65 * E));
        tGlow = rimS * (0.5 + 1.6 * E) * (0.75 + 0.25 * sin(t * 5.0 + q.x * 60.0));
        tRough = 0.35; tMetal = 0.3;
      } else if (k == 42) {
        // CARBON FIBRE: a tight 2x2 twill weave with a sheen that moves as you turn it
        vec2 c = q * 260.0;
        float cell = mod(floor(c.x) + floor(c.y), 2.0);
        float f = cell > 0.5 ? fract(c.x) : fract(c.y);
        float thread = sin(f * 3.14159);
        base = vec3(0.05, 0.05, 0.06) + vec3(0.1, 0.105, 0.12) * thread * (0.4 + 0.9 * fres);
        // red thread woven through every eighth tow; it glows as the gun heats
        float redT = step(7.0, mod(floor(c.x) - floor(c.y), 8.0)) * thread;
        base = mix(base, vec3(0.9, 0.08, 0.05), redT * 0.8);
        tGlow = redT * E * 1.2;
        tRough = 0.14; tMetal = 0.45;
      } else if (k == 43) {
        // DAMASCUS: folded steel, wavy layers of bright and dark
        float w = q.x * 70.0 + noise(lp * 18.0 + vec3(0.0, t * 0.05, 0.0)) * 9.0 + noise(lp * 55.0) * 2.0 + q.y * 20.0 + t * (0.4 + E * 3.0);
        float l = sin(w) * 0.5 + 0.5;
        base = mix(vec3(0.2, 0.21, 0.23), vec3(0.78, 0.8, 0.83), smoothstep(0.35, 0.65, l));
        base *= mix(1.0, 0.55, dk);
        tRough = 0.28; tMetal = 1.0;
      } else if (k == 44 || k == 48) {
        // cells shared by MOLTEN and FROSTBITE: crack lines between cells
        vec2 p = q * (k == 44 ? 22.0 : 30.0) + vec2(0.0, k == 44 ? t * 0.06 : 0.0);
        vec2 i = floor(p), f = fract(p);
        float d1 = 8.0, d2 = 8.0, id = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 g = vec2(float(x), float(y));
          vec2 o = vec2(hash(vec3(i + g, 1.0)), hash(vec3(i + g, 2.0)));
          if (k == 44) o = 0.5 + 0.4 * sin(t * 0.7 + 6.2831 * o);
          vec2 r = g + o - f;
          float d = dot(r, r);
          if (d < d1) { d2 = d1; d1 = d; id = hash(vec3(i + g, 3.0)); } else if (d < d2) d2 = d;
        }
        float edge = sqrt(d2) - sqrt(d1);
        float crack = 1.0 - smoothstep(0.02, 0.12 + 0.1 * E, edge);
        if (k == 44) {
          // MOLTEN: black basalt, glowing cracks; firing heats it until the whole gun goes red-hot
          float pulse = 0.75 + 0.25 * sin(t * 3.0 + id * 6.0);
          vec3 rock = vec3(0.06, 0.045, 0.04) * (0.7 + 0.6 * id);
          vec3 hot = mix(vec3(1.0, 0.25, 0.02), vec3(1.0, 0.85, 0.3), E);
          base = mix(rock, hot, crack);
          base = mix(base, vec3(0.6, 0.08, 0.02), E * 0.45 * (1.0 - crack));
          tGlow = crack * pulse * (0.45 + 1.3 * E) + E * 0.25;
          tRough = 0.85; tMetal = 0.0;
        } else {
          // FROSTBITE: pale ice crystals; keep firing and a blue glow cracks through from the inside
          vec3 ice = mix(vec3(0.62, 0.8, 0.95), vec3(0.92, 0.97, 1.0), id);
          base = mix(ice, vec3(0.3, 0.55, 0.85), crack * 0.7);
          base *= mix(1.0, 0.55, dk);
          float spark = step(0.985, hash(vec3(floor(q * 300.0), floor(t * 4.0))));
          tGlow = spark * 1.5 + crack * E * 1.2;
          if (E > 0.01) base = mix(base, vec3(0.3, 0.8, 1.0), crack * E);
          tRough = 0.12; tMetal = 0.3;
        }
      } else if (k == 45) {
        // DARK MATTER: swirling purple space with twinkling stars; it churns faster while you shoot
        vec3 w = lp * 9.0;
        float sp = 0.15 + E * 0.6;
        float a = noise(w + vec3(t * sp, 0.0, t * sp * 0.6));
        float b = noise(w * 2.1 + vec3(a * 3.0, t * sp * 1.3, 0.0));
        vec3 deep = vec3(0.04, 0.0, 0.09);
        vec3 neb = mix(vec3(0.5, 0.05, 0.9), vec3(0.1, 0.45, 1.0), b);
        float m = smoothstep(0.45, 0.85, b * a * 1.8);
        base = mix(deep, neb, m);
        vec2 sc = floor(q * 220.0);
        float star = step(0.992, hash(vec3(sc, 5.0))) * (0.5 + 0.5 * sin(t * 4.0 + hash(vec3(sc, 6.0)) * 40.0));
        base = mix(base, vec3(1.0), star);
        tGlow = m * (0.35 + E * 1.0) + star * 1.5 + fres * 0.3;
        tRough = 0.2; tMetal = 0.4;
      } else if (k == 46) {
        // HOLOGRAPHIC: an oil-slick rainbow that slides as you look around (and races when firing)
        float h = fract(fres * 1.6 + lp.z * 3.0 + lp.y * 2.0 + t * (0.05 + E * 0.6));
        vec3 rb = 0.5 + 0.5 * cos(6.2831 * (h + vec3(0.0, 0.33, 0.67)));
        base = mix(vec3(0.62), rb, 0.62);
        base *= mix(0.9, 0.45, dk);
        tGlow = 0.12 + E * 0.4;
        tRough = 0.12; tMetal = 1.0;
      } else if (k == 47) {
        // CIRCUIT: a black board with traces; light pulses run along them, faster as you fire, gold when you're on a streak
        vec2 c = q * 70.0;
        vec2 cf = fract(c), ci = floor(c);
        float hz = step(0.5, hash(vec3(ci, 8.0)));
        float trace = hz > 0.5 ? 1.0 - smoothstep(0.06, 0.12, abs(cf.y - 0.5)) : 1.0 - smoothstep(0.06, 0.12, abs(cf.x - 0.5));
        float pad = 1.0 - smoothstep(0.1, 0.18, length(cf - 0.5));
        float along = hz > 0.5 ? c.x : c.y;
        float pulse = smoothstep(0.85, 1.0, fract(along * 0.12 - t * (0.4 + 2.5 * E) + hash(vec3(ci, 9.0))));
        vec3 lit = mix(vec3(0.1, 0.95, 0.85), vec3(1.0, 0.75, 0.15), S);
        base = mix(vec3(0.03, 0.06, 0.05), vec3(0.12, 0.2, 0.17), max(trace, pad));
        base = mix(base, lit, pulse * max(trace, pad));
        tGlow = pulse * max(trace, pad) * 1.6 + max(trace, pad) * 0.08;
        tRough = 0.4; tMetal = 0.3;
      } else if (k == 49) {
        // STORM: dark slate with lightning crawling over it; it flashes when you fire
        vec3 w = lp * 14.0;
        float rid = 1.0 - abs(noise(w + vec3(0.0, 0.0, floor(t * 6.0) * 1.7)) * 2.0 - 1.0);
        float bolt = smoothstep(0.93 - E * 0.08, 0.99, rid);
        float flick = step(0.35 - E * 0.3, hash(vec3(floor(t * 9.0), 1.0, 2.0)));
        base = mix(vec3(0.08, 0.09, 0.13), vec3(0.75, 0.85, 1.0), bolt * flick);
        base *= mix(1.0, 0.6, dk);
        tGlow = bolt * flick * (1.2 + E * 1.5);
        tRough = 0.5; tMetal = 0.2;
      } else if (k == 50) {
        // BLOODLINE: matte black; red veins creep further over the gun with every kill this life, beating like a heart
        float v = noise(lp * 20.0) * 0.6 + noise(lp * 55.0) * 0.4;
        float reach = 0.12 + S * 0.7;
        float vein = 1.0 - smoothstep(0.0, 0.012, abs(v - 0.5) - (0.006 + 0.012 * S));
        float grow = step(hash(floor(lp * 12.0) + 4.0), reach);
        float beat = pow(0.5 + 0.5 * sin(t * (4.0 + S * 4.0)), 6.0);
        base = mix(vec3(0.04, 0.035, 0.035), vec3(0.85, 0.04, 0.03), vein * grow);
        if (S > 0.99) base = mix(base, vec3(1.0, 0.62, 0.15), vein * 0.25);
        tGlow = vein * grow * (0.3 + beat * 1.2 + E * 0.6);
        tRough = 0.75; tMetal = 0.1;
      } else if (k == 51) {
        // DIAMOND: faceted crystal that throws sparkles as it moves
        vec2 p = q * 45.0;
        vec2 i = floor(p), f = fract(p);
        float d1 = 8.0, id = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 g = vec2(float(x), float(y));
          vec2 r = g + vec2(hash(vec3(i + g, 1.0)), hash(vec3(i + g, 2.0))) - f;
          float d = dot(r, r);
          if (d < d1) { d1 = d; id = hash(vec3(i + g, 3.0)); }
        }
        float face = fract(id * 7.0 + dot(n, V0) * 3.0 + t * 0.1);
        base = mix(vec3(0.75, 0.85, 0.95), vec3(1.0), smoothstep(0.6, 1.0, face));
        base = mix(base, vec3(0.6, 0.8, 1.0), 0.2 * sin(id * 20.0 + t));
        float spark = step(0.97, face) * 2.0;
        tGlow = spark + 0.08;
        tRough = 0.05; tMetal = 0.85;
      } else if (k == 53) {
        // DEV · SOURCE CODE: black with columns of green code raining down it; firing speeds the rain and lights it up
        vec2 c = floor(q * vec2(90.0, 110.0));
        float sp = 4.0 + hash(vec3(c.x, 0.0, 5.0)) * 6.0 + E * 10.0;
        float head = fract(hash(vec3(c.x, 1.0, 5.0)) - t * sp / 40.0 + c.y / 40.0);
        float trail = pow(1.0 - head, 6.0);
        float glyph = step(0.35, hash(vec3(c, floor(t * 8.0 + hash(vec3(c, 6.0)) * 8.0))));
        float cell = pane(fract(q * vec2(90.0, 110.0)), vec2(0.15, 0.1));
        float lit = trail * glyph * cell;
        base = mix(vec3(0.01, 0.025, 0.015), vec3(0.15, 1.0, 0.45), lit) + vec3(0.8, 1.0, 0.85) * step(0.985, 1.0 - head) * glyph * cell;
        tGlow = lit * (0.9 + E * 1.2) + 0.03;
        tRough = 0.4; tMetal = 0.2;
      } else if (k == 54) {
        // DEV · GLITCH: blocks of colour that jump about, scanlines rolling down, and the picture tearing sideways
        float jt = floor(t * 7.0);
        float tear = step(0.86, hash(vec3(floor(q.y * 30.0), jt, 3.0))) * (hash(vec3(jt, 1.0, 9.0)) - 0.5) * 0.15;
        vec2 g = floor((q + vec2(tear, 0.0)) * vec2(28.0, 42.0));
        float h = hash(vec3(g, floor(t * (2.0 + E * 8.0) + hash(vec3(g, 4.0)) * 4.0)));
        vec3 col = h < 0.3 ? vec3(1.0, 0.1, 0.45) : h < 0.55 ? vec3(0.1, 0.85, 1.0) : h < 0.7 ? vec3(0.2, 1.0, 0.4) : vec3(0.03, 0.03, 0.05);
        float scan = 0.75 + 0.25 * sin(q.y * 600.0 + t * 30.0);
        float roll = smoothstep(0.0, 0.03, fract(q.y * 2.0 - t * 0.6)) * (1.0 - smoothstep(0.03, 0.06, fract(q.y * 2.0 - t * 0.6)));
        base = col * scan * mix(1.0, 0.55, dk) + roll * 0.6;
        tGlow = (h < 0.7 ? 0.45 : 0.0) * scan + roll + E * 0.4;
        tRough = 0.3; tMetal = 0.3;
      } else if (k == 55) {
        // DEV · ROOT ACCESS: dark chrome cut with glowing circuit lines that run every colour of the rainbow
        vec2 g = q * 60.0, gi = floor(g), gf = fract(g);
        float hx = step(0.5, hash(vec3(gi, 11.0))), lineA = 1.0 - smoothstep(0.04, 0.09, abs(gf.y - 0.5)), lineB = 1.0 - smoothstep(0.04, 0.09, abs(gf.x - 0.5));
        float trace = max(lineA * hx, lineB * (1.0 - hx));
        float node = 1.0 - smoothstep(0.12, 0.2, length(gf - 0.5));
        node *= step(0.8, hash(vec3(gi, 12.0)));
        float hue = q.x * 4.0 + q.y * 3.0 - t * (0.6 + E * 2.0);
        vec3 rb = 0.5 + 0.5 * cos(6.2832 * (hue + vec3(0.0, 0.33, 0.67)));
        float pulse = 0.5 + 0.5 * sin(hue * 6.2832 * 2.0);
        base = mix(vec3(0.06, 0.065, 0.08), rb, max(trace, node) * (0.55 + 0.45 * pulse));
        base += vec3(0.25) * fres;
        tGlow = max(trace, node) * (0.6 + pulse * 0.8 + E);
        tRough = 0.12; tMetal = 0.9;
      } else {
        // AURUM: polished gold with a light sweeping down the gun; firing makes it glow
        float sweep = smoothstep(0.92, 1.0, sin(lp.z * 8.0 + lp.y * 4.0 - t * 2.5) * 0.5 + 0.5);
        base = mix(vec3(1.0, 0.76, 0.25), vec3(1.0, 0.95, 0.75), sweep);
        base *= mix(1.0, 0.55, dk);
        tGlow = sweep * 0.6 + E * 0.5;
        // engraved filigree: fine scrollwork cut into the gold
        float fil = sin(q.x * 190.0 + sin(q.y * 150.0) * 2.5) * sin(q.y * 190.0 + sin(q.x * 150.0) * 2.5);
        base *= 1.0 - 0.35 * smoothstep(0.55, 0.9, fil);
        tRough = 0.14; tMetal = 1.0;
      }
      // ---- shared by every live skin ----
      // a band of light sweeps down the gun; faster and brighter the more kills you have this life
      float swp = fract(t * (0.2 + 0.55 * S) - (lp.z * 1.4 + lp.y * 0.8 + lp.x * 0.5));
      float sheen = smoothstep(0.0, 0.05, swp) * (1.0 - smoothstep(0.05, 0.16, swp));
      base += sig * sheen * (0.14 + 0.5 * S);
      tGlow += sheen * (0.08 + 0.7 * S);
      // an aura of the skin's colour round the edges: it grows with every kill
      float aura = fres * (0.1 + 1.0 * S) * (0.8 + 0.2 * sin(t * 6.0 + lp.z * 40.0));
      base = mix(base, sig, clamp(aura * 0.35, 0.0, 0.45));
      tGlow += aura * 0.9;
      // on a streak, embers drift across it
      if (S > 0.15) {
        vec2 ec = floor(q * 170.0 + vec2(0.0, t * 2.5));
        float ember = step(1.0 - 0.025 * S, hash(vec3(ec, 7.0)));
        base = mix(base, min(sig * 1.3, vec3(1.0)), ember);
        tGlow += ember * 2.0;
      }
      // a kill: a shockwave of light tears through the pattern, bigger with each kill
      if (KP > 0.004) {
        float wv = sin(length(lp) * 70.0 - (1.0 - KP) * 34.0) * 0.5 + 0.5;
        float kf = clamp(KP * (0.3 + 0.7 * wv), 0.0, 0.8);
        base = mix(base, mix(sig, vec3(1.0), 0.35), kf);
        tGlow += kf * 2.4;
      }
    }
  } else if (uGrid > 0.5) {
    vec3 an = abs(n);
    vec2 p = an.y > 0.5 ? vWorld.xz : (an.x > 0.5 ? vWorld.zy : vWorld.xy);
    float minor = grid(p, 0.5, 1.0) * 0.1;
    float major = grid(p, 2.0, 1.4) * 0.32;
    base = mix(base, base * 0.62, max(minor, major));
  }

  // material grain: large blotches + fine speckle, like painted concrete / worn metal
  float lum0 = dot(base, vec3(0.3, 0.59, 0.11));
  if (uEmissive < 0.5) {
    vec3 q = world ? vWorld : vLocal * uScale * 4.0;
    float n1 = noise(q * 0.9), n2 = noise(q * 7.0), n3 = noise(q * 31.0);
    float grain = (n1 - 0.5) * 0.12 + (n2 - 0.5) * 0.07 + (n3 - 0.5) * 0.05;
    base *= 1.0 + grain * (world ? 1.0 : 0.6);
  }

  float edge = 0.0;
  if (uEdges > 0.5) {
    vec3 lp = abs(vLocal * uScale);
    vec3 e = uScale * 0.5 - lp + abs(vLocalN) * 1000.0;
    float em = min(e.x, min(e.y, e.z));
    float fw = fwidth(em);
    edge = 1.0 - smoothstep(0.01, 0.01 + fw * 1.5 + 0.004, em);
    base = mix(base, base * 0.5, edge * 0.6);
  }

  // contact shadow at the bottom of vertical faces + a little extra under overhangs
  float ao = 1.0;
  if (uAO < 0.5) {
    // characters / props: soft top-down occlusion instead of the box contact shadow
    ao = mix(0.78, 1.0, n.y * 0.5 + 0.5);
  } else if (abs(n.y) < 0.5) {
    float h = (vLocal.y + 0.5) * uScale.y;
    ao = mix(0.62, 1.0, smoothstep(0.0, 1.1, h));
  } else if (n.y < -0.5) ao = 0.7;

  vec3 albedo = toLin(base) * (world ? 0.82 : 1.0);   // real-world whites are greyer than paper
  vec3 V = normalize(uCamPos - vWorld);
  bool inRoom = vWorld.x > uRoom.x && vWorld.x < uRoom.z && vWorld.z > uRoom.y && vWorld.z < uRoom.w && vWorld.y < uRoomTop && vWorld.y > -0.5;
  bool indoor = inRoom || (world ? vWorld.y < UNDER_Y : uViewUnder > 0.5);
  bool studio = dot(uStudio, uStudio) > 0.0;
  if (studio) indoor = false;
  vec3 L = studio ? normalize(uStudioKey) : indoor ? normalize(vec3(0.25, 1.0, 0.2)) : uSunDir;
  float ndl = max(dot(n, L), 0.0);
  float sh = (world && !indoor && ndl > 0.0) ? shadow() : 1.0;

  // sun + sky (hemisphere) + bounce light from the floor
  vec3 sunCol = vec3(1.0, 0.95, 0.86) * 2.25;
  vec3 skyCol = mix(vec3(0.3), toLin(uSkyTop) * 0.6, 0.45) + vec3(0.03);
  vec3 groundCol = vec3(0.2, 0.19, 0.18);
  bool dayOn = uDay.w > 0.5 && !studio && !indoor;
  if (dayOn) { sunCol *= uSunTint * uDay.x; skyCol *= uDay.z; groundCol *= uDay.z; }
  vec3 hemi = mix(groundCol, skyCol, n.y * 0.5 + 0.5);
  float pool = 0.6;
  if (studio) {
    vec3 sc = toLin(uStudio);
    sunCol = vec3(1.0, 0.95, 0.92) * 1.7;
    skyCol = sc * 0.55 + vec3(0.04);
    hemi = mix(sc * 0.3, sc * 0.2 + vec3(0.07), n.y * 0.5 + 0.5);    // red floor bounce from below, softer from above
  }
  if (indoor) {
    // ceiling lamps every 8 m (at x, z = 8k + 4): warm pools of light on the floor
    vec2 g = (fract(vWorld.xz / 8.0) - 0.5) * 8.0;
    float r2 = dot(g * vec2(0.75, 1.5), g * vec2(0.75, 1.5));
    pool = world ? exp(-r2 * 0.05) : 0.55;
    sunCol = vec3(1.0, 0.88, 0.74) * (0.35 + 1.9 * pool);
    skyCol = vec3(0.12, 0.13, 0.16);
    hemi = mix(vec3(0.035, 0.035, 0.045), vec3(0.13, 0.14, 0.17), n.y * 0.5 + 0.5);
    hemi += vec3(0.2, 0.17, 0.13) * (1.0 - abs(n.y)) * (0.22 + pool * 0.7);   // light washing down the walls
    if (inRoom) {
      // the armoury: bright, even shop lighting from the lamp strips, light on the walls so the racks read
      pool = 0.8;
      sunCol = vec3(1.0, 0.96, 0.9) * 1.7;
      skyCol = vec3(0.32, 0.33, 0.36);
      hemi = mix(vec3(0.16, 0.16, 0.17), vec3(0.5, 0.5, 0.53), n.y * 0.5 + 0.5) + vec3(0.32, 0.3, 0.27) * (1.0 - abs(n.y));
    }
  }

  // glossier when dark (metal, rubber), rougher when light (paint, concrete) -- unless the part has a material
  float rough = tRough >= 0.0 ? tRough : uMat.y >= 0.0 ? uMat.y : mix(0.32, 0.82, smoothstep(0.02, 0.45, lum0));
  float metal = tMetal >= 0.0 ? tMetal : uMat.x;
  float specPow = 2.0 / max(rough * rough * rough * rough, 0.002) - 2.0;
  vec3 H = normalize(L + V);
  float ndh = max(dot(n, H), 0.0), vdh = max(dot(V, H), 0.0), ndv = max(dot(n, V), 0.0);
  vec3 F0 = mix(vec3(0.04), albedo * 1.6 + 0.03, metal);
  vec3 Fh = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);
  vec3 spec = pow(ndh, specPow) * (specPow + 8.0) / 25.13 * Fh;
  vec3 Fv = F0 + (1.0 - F0) * pow(1.0 - ndv, 5.0);
  // reflected environment: ground below, sky above, with a bright soft band like a studio light
  vec3 Rv = reflect(-V, n);
  vec3 env = studio ? toLin(studioBg(Rv)) * 1.3 : mix(groundCol * 0.8, skyCol * 1.5, smoothstep(-0.25, 0.5, Rv.y));
  env += vec3(1.0, 0.97, 0.92) * smoothstep(0.55, 0.8, Rv.y) * (1.0 - smoothstep(0.86, 0.98, Rv.y)) * (indoor ? 0.35 : 1.1);
  float gloss = (1.0 - rough) * (1.0 - rough);

  if (dayOn) env *= mix(1.0, 0.18, uDay.y);
  vec3 col = albedo * (1.0 - metal * 0.88) * (hemi * ao + sunCol * ndl * sh) + sunCol * spec * ndl * sh * (1.0 - edge * 0.5)
           + env * Fv * mix(0.25, 1.0, metal) * mix(0.08, 1.0, gloss) * ao;
  if (uSpotA.w > 0.5 && world) {
    // the searchlight: a bright cone from under the nose
    vec3 ls = uSpotA.xyz - vWorld; float ld = length(ls); vec3 lsn = ls / ld;
    float cone = smoothstep(uSpotB.w, uSpotB.w + 0.025, dot(-lsn, uSpotB.xyz));
    float att = 1.0 / (1.0 + ld * ld * 0.00025);
    col += albedo * vec3(1.0, 0.96, 0.88) * 9.0 * cone * att * max(dot(n, lsn), 0.0) * (0.6 + 0.4 * uSpotA.w);
  }
  if (gunFill > 0.0) {
    // guns get their own soft fill and a second highlight from over your shoulder, so the side facing you isn't a black slab
    vec3 K2 = normalize(V + vec3(0.25, 0.9, 0.15));
    float n2 = max(dot(n, K2), 0.0);
    col += albedo * (1.0 - metal * 0.6) * vec3(0.75, 0.8, 0.9) * (0.35 + 0.65 * n2) * gunFill * (indoor ? 0.6 : 1.0);
    col += F0 * pow(n2, mix(60.0, 10.0, rough)) * mix(1.6, 0.35, rough) * gunFill;
  }
  if (!world && uMat.x < 0.01 && abs(uMat.y - 0.55) < 0.01) {
    // skin: light bleeds round the shadow edge in red, and thin edges (fingers, ears) glow warm against the light
    float wrap = max((dot(n, L) + 0.5) / 1.5, 0.0) - ndl;
    col += albedo * vec3(1.0, 0.3, 0.2) * sunCol * wrap * 0.4;
    col += albedo * vec3(1.0, 0.45, 0.35) * pow(1.0 - ndv, 3.0) * 0.4;
    col *= 0.94 + 0.1 * noise(vLocal * uScale * 900.0);          // pores: breaks up the plastic look
  }
  // rim light (used for characters in the showroom / arena)
  col += toLin(uRim) * pow(1.0 - max(dot(n, V), 0.0), 3.0) * 1.6;
  col = mix(col, toLin(uColor) * 2.2, uEmissive);
  col += toLin(base) * tGlow * 2.0 * (1.0 + uDay.y * 7.0);

  vec3 display = toSrgb(aces(col * 0.85));

  // fog in display space so it blends into the sky's horizon, warmer toward the sun
  float f = 1.0 - exp(-pow(uFogDensity * vViewZ, 2.0));
  vec3 vd = -V;
  vec3 fogCol = uFogColor + vec3(0.06, 0.04, 0.0) * pow(max(dot(vd, L), 0.0), 8.0);
  if (studio) fogCol = studioBg(vd);
  if (indoor && !inRoom) {
    fogCol = vec3(0.045, 0.05, 0.065);
    f = 1.0 - exp(-pow(uFogDensity * 1.7 * vViewZ, 2.0));
  }
  if (uHaze.x > 0.0 && !studio && !(indoor && !inRoom)) {
    // aerial haze: thicker low down, thinner up high; light from the sun scattered into it; a fade at the far edge
    float dist = length(vWorld - uCamPos), dy = vWorld.y - uCamPos.y, k = uHaze.y;
    float hf = exp(-k * max(uCamPos.y, 0.0)) * (abs(k * dy) > 0.01 ? (1.0 - exp(-k * dy)) / (k * dy) : 1.0);
    f = 1.0 - exp(-uHaze.x * dist * hf);
    f = max(f, smoothstep(uHaze.w * 0.72, uHaze.w, dist));
    fogCol = uFogColor + vec3(0.32, 0.2, 0.06) * pow(max(dot(vd, L), 0.0), 6.0) * (uDay.w > 0.5 ? uDay.x : 1.0);
  }
  display = mix(display, fogCol, f);
  float aOut = uAlpha;
  if (int(uGrid + 0.5) == 70) {
    // soft puffs (smoke): see-through at the rim, a little lumpy
    float facing = abs(dot(n, V));
    aOut *= smoothstep(0.05, 0.75, facing) * (0.75 + 0.5 * noise(vLocal * 3.0 + vec3(uTime * 0.05)));
  }
  outColor = vec4(display, aOut);
}`;

const SHADOW_VERT = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=2) in vec4 iM0;
layout(location=3) in vec4 iM1;
layout(location=4) in vec4 iM2;
layout(location=5) in vec4 iM3;
uniform mat4 uLightVP, uModel;
uniform float uInst;
void main() { mat4 M = uInst > 0.5 ? mat4(iM0, iM1, iM2, iM3) : uModel; gl_Position = uLightVP * M * vec4(aPos, 1.0); }`;
const SHADOW_FRAG = `#version 300 es
precision mediump float;
void main() {}`;

function cubeGeometry() {
  const faces = [
    [[1, 0, 0], [[.5, -.5, .5], [.5, -.5, -.5], [.5, .5, -.5], [.5, .5, .5]]],
    [[-1, 0, 0], [[-.5, -.5, -.5], [-.5, -.5, .5], [-.5, .5, .5], [-.5, .5, -.5]]],
    [[0, 1, 0], [[-.5, .5, .5], [.5, .5, .5], [.5, .5, -.5], [-.5, .5, -.5]]],
    [[0, -1, 0], [[-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5], [-.5, -.5, .5]]],
    [[0, 0, 1], [[-.5, -.5, .5], [.5, -.5, .5], [.5, .5, .5], [-.5, .5, .5]]],
    [[0, 0, -1], [[.5, -.5, -.5], [-.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5]]],
  ];
  const v = [], idx = [];
  faces.forEach(([n, quad], f) => {
    quad.forEach((p) => v.push(...p, ...n));
    const o = f * 4;
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  return { verts: new Float32Array(v), indices: new Uint16Array(idx) };
}

// ---- rounded shapes (all in unit space, centred, extents -0.5..0.5) ----
function sphereGeometry(seg = 40, rings = 28) {
  const v = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const th = (i / rings) * Math.PI, y = Math.cos(th), r = Math.sin(th);
    for (let j = 0; j <= seg; j++) {
      const ph = (j / seg) * Math.PI * 2, x = r * Math.cos(ph), z = r * Math.sin(ph);
      v.push(x * 0.5, y * 0.5, z * 0.5, x, y, z);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  return { verts: new Float32Array(v), indices: new Uint16Array(idx) };
}

// cylinder along Z (radius 0.5), with caps
function cylinderGeometry(seg = 28) {
  const v = [], idx = [];
  for (let j = 0; j <= seg; j++) {
    const a = (j / seg) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
    v.push(x * 0.5, y * 0.5, -0.5, x, y, 0, x * 0.5, y * 0.5, 0.5, x, y, 0);
  }
  for (let j = 0; j < seg; j++) { const a = j * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  for (const zs of [-1, 1]) {
    const c = v.length / 6;
    v.push(0, 0, zs * 0.5, 0, 0, zs);
    for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI * 2; v.push(Math.cos(a) * 0.5, Math.sin(a) * 0.5, zs * 0.5, 0, 0, zs); }
    for (let j = 0; j < seg; j++) zs > 0 ? idx.push(c, c + 1 + j, c + 2 + j) : idx.push(c, c + 2 + j, c + 1 + j);
  }
  return { verts: new Float32Array(v), indices: new Uint16Array(idx) };
}

// the same cylinder stood upright (along Y), for columns and pads
function cylinderYGeometry(seg = 28) {
  const g = cylinderGeometry(seg), v = g.verts;
  for (let i = 0; i < v.length; i += 3) { const y = v[i + 1]; v[i + 1] = v[i + 2]; v[i + 2] = -y; }
  return g;
}

// trees: a pine is a stack of drooping cones (layers = 1 gives a single cone), in a unit box (base at y = -0.5)
function pineGeometry(layers = 4, seg = 9) {
  const v = [], idx = [];
  for (let L = 0; L < layers; L++) {
    const f = layers === 1 ? 0 : L / layers;
    const y0 = -0.5 + f * 0.78, y1 = layers === 1 ? 0.5 : y0 + 0.42, r = layers === 1 ? 0.5 : 0.5 * (1 - f * 0.78);
    const c = v.length / 6, ny = r / (y1 - y0 + 1e-6);
    v.push(0, y1, 0, 0, 1, 0);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2 + L * 0.7, x = Math.cos(a), z = Math.sin(a), rr = r * (0.9 + 0.2 * ((j * 7 + L * 3) % 5) / 5);
      const l = Math.hypot(1, ny);
      v.push(x * rr, y0 - 0.04, z * rr, x / l, ny / l, z / l);
    }
    for (let j = 0; j < seg; j++) idx.push(c, c + 2 + j, c + 1 + j);
    const b = v.length / 6;                               // underside
    v.push(0, y0 + 0.06, 0, 0, -1, 0);
    for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI * 2 + L * 0.7; v.push(Math.cos(a) * r * 0.95, y0 - 0.03, Math.sin(a) * r * 0.95, 0, -1, 0); }
    for (let j = 0; j < seg; j++) idx.push(b, b + 1 + j, b + 2 + j);
  }
  return { verts: new Float32Array(v), indices: new Uint16Array(idx) };
}
// a lumpy round crown for broadleaf trees
function blobGeometry(seg = 11, rings = 7) {
  const v = [], idx = [];
  const bump = (x, y, z) => 1 + 0.16 * Math.sin(x * 5.1 + y * 2.3) * Math.sin(z * 4.7 - y * 3.1) + 0.08 * Math.sin(x * 11 + z * 9);
  for (let i = 0; i <= rings; i++) {
    const th = (i / rings) * Math.PI, sy = Math.cos(th), sr = Math.sin(th);
    for (let j = 0; j <= seg; j++) {
      const ph = (j / seg) * Math.PI * 2, x = Math.cos(ph) * sr, z = Math.sin(ph) * sr, k = bump(x, sy, z) * (sy < -0.3 ? 0.85 : 1);
      v.push(x * 0.5 * k, sy * 0.5 * k, z * 0.5 * k, x, sy, z);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  return { verts: new Float32Array(v), indices: new Uint16Array(idx) };
}

// box with real (physical) rounded edges of radius r, for a box of size D; returned in unit space
function roundedBoxGeometry(D, r, steps = 4) {
  r = Math.max(0.0005, Math.min(r, Math.min(...D) * 0.48));
  const axisVals = (h) => {
    const a = [];
    for (let k = 0; k <= steps; k++) a.push(-h + r * (1 - Math.cos((k / steps) * Math.PI / 2)));
    for (let k = steps; k >= 0; k--) a.push(h - r * (1 - Math.cos((k / steps) * Math.PI / 2)));
    return a;
  };
  const vals = D.map((d) => axisVals(d / 2));
  const v = [], idx = [];
  for (let f = 0; f < 6; f++) {
    const ax = f >> 1, sg = f & 1 ? -1 : 1;
    const u = (ax + 1) % 3, w = (ax + 2) % 3;
    const base = v.length / 6, nu = vals[u].length, nw = vals[w].length;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nw; j++) {
      const P = [0, 0, 0];
      P[ax] = sg * D[ax] / 2; P[u] = vals[u][i]; P[w] = vals[w][j];
      const inner = P.map((c, k) => Math.max(-D[k] / 2 + r, Math.min(D[k] / 2 - r, c)));
      let N = P.map((c, k) => c - inner[k]);
      const l = Math.hypot(...N);
      if (l < 1e-6) { N = [0, 0, 0]; N[ax] = sg; } else N = N.map((c) => c / l);
      const pos = inner.map((c, k) => (c + N[k] * r) / D[k]);
      v.push(...pos, ...N);
    }
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nw - 1; j++) {
      const a = base + i * nw + j, b = a + nw;
      if (sg > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return { verts: new Float32Array(v), indices: new Uint16Array(idx) };
}

// tapered capsule along Z: sphere radius r1 centred at -L/2, r2 at +L/2, joined by a cone.
// Built in physical units then divided by D = [2rm, 2rm, L + 2rm] so it scales like the others.
function capsuleGeometry(L, r1, r2, seg = 32, ringsPerCap = 10) {
  const rm = Math.max(r1, r2), D = [2 * rm, 2 * rm, L + 2 * rm];
  // profile: [z, r, nz, nr]
  const prof = [];
  const k = Math.max(-1, Math.min(1, (r1 - r2) / Math.max(L, 1e-4)));   // cone tangency angle
  const phi = Math.asin(k);
  for (let i = 0; i <= ringsPerCap; i++) {                // back cap: from the tip (-z) to the tangent
    const a = (i / ringsPerCap) * (Math.PI / 2 + phi);
    prof.push([-L / 2 - r1 * Math.cos(a), r1 * Math.sin(a), -Math.cos(a), Math.sin(a)]);
  }
  for (let i = 0; i <= ringsPerCap; i++) {                // front cap: from the tangent to the tip (+z)
    const a = Math.PI / 2 + phi + (i / ringsPerCap) * (Math.PI / 2 - phi);
    prof.push([L / 2 - r2 * Math.cos(a), r2 * Math.sin(a), -Math.cos(a), Math.sin(a)]);
  }
  const v = [], idx = [];
  prof.forEach(([z, r, nz, nr]) => {
    for (let j = 0; j <= seg; j++) {
      const t = (j / seg) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
      v.push(c * r / D[0], sn * r / D[1], z / D[2], c * nr, sn * nr, nz);
    }
  });
  for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);       // counter-clockwise seen from outside
  }
  return { verts: new Float32Array(v), indices: new Uint16Array(idx) };
}

// surface materials: [metalness, roughness]; roughness < 0 = pick it from the colour
export const INST_FLOATS = 32;
const MATS = {
  auto: [0, -1],
  metal: [0.55, 0.36],     // anodised / cerakoted metal
  steel: [1, 0.22],        // polished bits: bolts, triggers, pins
  paint: [0.15, 0.34],     // painted metal: a bit of a clear-coat shine
  poly: [0, 0.6],          // polymer furniture
  rubber: [0, 0.88],
  cloth: [0, 0.82],       // fabric: no shine
  skin: [0, 0.55],
  wood: [0, 0.5],
  brass: [1, 0.28],
  glass: [0.3, 0.05],
};

function compile(gl, vs, fs) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  return prog;
}

const SHADOW_SIZE = 2048;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;

    this.prog = compile(gl, VERT, FRAG);
    this.shadowProg = compile(gl, SHADOW_VERT, SHADOW_FRAG);
    this.u = {};
    for (const name of ['uProj', 'uView', 'uModel', 'uScale', 'uColor', 'uFogColor', 'uSunDir', 'uCamPos',
      'uSkyTop', 'uGrid', 'uEdges', 'uEmissive', 'uAlpha', 'uFogDensity', 'uShadowOn', 'uSky', 'uLightVP', 'uShadowMap', 'uViewUnder', 'uRoom', 'uRoomTop', 'uAO', 'uRim', 'uMat', 'uStudio', 'uStudioFwd', 'uStudioKey', 'uTime', 'uInst', 'uRoads', 'uRoadN', 'uWater', 'uGround', 'uGroundBox', 'uHaze', 'uDay', 'uSunTint', 'uSpotA', 'uSpotB', 'uCityA', 'uCityB']) {
      this.u[name] = gl.getUniformLocation(this.prog, name);
    }
    this.su = {
      uLightVP: gl.getUniformLocation(this.shadowProg, 'uLightVP'),
      uModel: gl.getUniformLocation(this.shadowProg, 'uModel'),
      uInst: gl.getUniformLocation(this.shadowProg, 'uInst'),
    };
    this.meshIds = 0;

    const cube = this.makeMesh(cubeGeometry());
    this.vao = cube.vao;
    this.indexCount = cube.count;
    this.cube = cube;
    this.meshes = { sphere: this.makeMesh(sphereGeometry()), cyl: this.makeMesh(cylinderGeometry()), cylY: this.makeMesh(cylinderYGeometry()), pine: this.makeMesh(pineGeometry()), blob: this.makeMesh(blobGeometry()), cone: this.makeMesh(pineGeometry(1)) };
    this.meshesLo = { sphere: this.makeMesh(sphereGeometry(20, 13)), cyl: this.makeMesh(cylinderGeometry(18)), cylY: this.makeMesh(cylinderYGeometry(18)), pine: this.meshes.pine, blob: this.meshes.blob, cone: this.meshes.cone };
    this.camPos = [0, 0, 0];
    this.lodDist = 16;      // past this, curved parts use the lighter meshes (still smooth)
    this.rounded = new Map();
    gl.bindVertexArray(this.vao);

    // shadow map
    this.shadowTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    this.fogColor = [0.86, 0.89, 0.93];
    const sd = [0.45, 0.8, 0.38], l = Math.hypot(...sd);
    this.sunDir = sd.map((v) => v / l);
    this.lightVP = mat4();
    this.setShadowArea([0, 0, 0], 50);

    gl.useProgram(this.prog);
    gl.uniform3fv(this.u.uSunDir, this.sunDir);
    gl.uniform3fv(this.u.uFogColor, this.fogColor);
    gl.uniform3fv(this.u.uSkyTop, [0.48, 0.64, 0.86]);
    gl.uniform1i(this.u.uShadowMap, 1);
    gl.uniform1i(this.u.uGround, 2);
    gl.uniformMatrix4fv(this.u.uLightVP, false, this.lightVP);
    this.drawCalls = 0;
  }

  // extra named shapes (helicopter bodies...): drawn with shape: name, at scale 1 (the geometry is in metres)
  registerShapes(G) { for (const [k, g] of Object.entries(G)) { if (this.meshes[k]) continue; this.meshes[k] = this.meshesLo[k] = this.makeMesh(g); } }

  makeMesh({ verts, indices }) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.boundMesh = null;
    return { vao, vb, ib, count: indices.length, id: ++this.meshIds };
  }

  // shape: undefined = plain box, 'sphere', 'cyl' (along Z), 'cylY' (upright), or a number = box with rounded edges of that radius (m)
  // lo = a low-poly version for things far from the camera and for the shadow map
  meshFor(shape, scl, lo = false) {
    if (shape == null) return this.cube;
    if (typeof shape === 'string') return (lo ? this.meshesLo[shape] : this.meshes[shape]) || this.cube;
    const q = (x) => Math.max(1, Math.round(Math.abs(x) * 500));      // 2 mm buckets
    let key, make;
    if (typeof shape === 'object' && shape.taper) {
      // { taper: [kx, kz], r }: a rounded box whose bottom is narrower than its top (x and z scaled by kx, kz there)
      const [kx, kz] = shape.taper, r = shape.r || 0.02;
      key = `t${q(scl[0])}_${q(scl[1])}_${q(scl[2])}_${q(r)}_${Math.round(kx * 50)}_${Math.round(kz * 50)}${lo ? 'l' : ''}`;
      make = () => {
        const D = [q(scl[0]) / 500, q(scl[1]) / 500, q(scl[2]) / 500];
        const g = roundedBoxGeometry(D, q(r) / 500, lo ? 1 : 4), v = g.verts;
        const tx = (1 - kx) * D[0] / 2 / D[1], tz = (1 - kz) * D[2] / 2 / D[1];      // how far the sides lean out per unit height
        for (let i = 0; i < v.length; i += 6) {
          const f = v[i + 1] + 0.5;
          v[i] *= kx + (1 - kx) * f; v[i + 2] *= kz + (1 - kz) * f;
          let nx = v[i + 3], ny = v[i + 4] - Math.abs(v[i + 3]) * tx - Math.abs(v[i + 5]) * tz, nz = v[i + 5];
          const l = Math.hypot(nx, ny, nz) || 1;
          v[i + 3] = nx / l; v[i + 4] = ny / l; v[i + 5] = nz / l;
        }
        return g;
      };
    } else if (typeof shape === 'object') {
      // { cap: [r1, r2] } with scl = [2rm, 2rm, L + 2rm]
      const [r1, r2] = shape.cap, rm = Math.max(r1, r2);
      const L = Math.max(0.002, scl[2] - 2 * rm);
      key = `c${q(L)}_${q(r1)}_${q(r2)}${lo ? 'l' : ''}`;
      make = () => capsuleGeometry(q(L) / 500, q(r1) / 500, q(r2) / 500, lo ? 18 : 32, lo ? 5 : 10);
    } else {
      key = `${q(scl[0])}_${q(scl[1])}_${q(scl[2])}_${q(shape)}${lo ? 'l' : ''}`;
      make = () => roundedBoxGeometry([q(scl[0]) / 500, q(scl[1]) / 500, q(scl[2]) / 500], q(shape) / 500, lo ? 1 : q(shape) < 4 ? 2 : 4);   // small bevels need fewer steps
    }
    let m = this.rounded.get(key);
    if (!m) {
      if (this.rounded.size > 4000) this.rounded.clear();
      m = this.makeMesh(make());
      this.rounded.set(key, m);
    }
    return m;
  }

  bindMesh(m) {
    if (this.boundMesh !== m) { this.gl.bindVertexArray(m.vao); this.boundMesh = m; }
  }

  // ---- instanced batches (static scenery: one draw per mesh per chunk instead of one per box) ----
  // data: Float32Array of INST_FLOATS per instance (see instanceData)
  makeBatch(mesh) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vb);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ib);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (let i = 0; i < 8; i++) {
      gl.enableVertexAttribArray(2 + i);
      gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, INST_FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(2 + i, 1);
    }
    gl.bindVertexArray(null);
    this.boundMesh = null;
    return { vao, buf, mesh, count: 0, casters: 0 };
  }

  fillBatch(batch, data, count, casters) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * INST_FLOATS), gl.STATIC_DRAW);
    batch.count = count; batch.casters = casters;
  }

  freeBatch(batch) {
    const gl = this.gl;
    gl.deleteBuffer(batch.buf);
    gl.deleteVertexArray(batch.vao);
    if (this.boundMesh) this.boundMesh = null;
  }

  // write one box's instance into data at slot i
  instanceData(data, i, b) {
    const o = i * INST_FLOATS, m = b.model, s = b.scale, c = b.color;
    for (let k = 0; k < 16; k++) data[o + k] = m[k];
    const shaped = b.shape != null;
    const mt = b.mat ? (MATS[b.mat] || b.mat) : MATS.auto;
    data[o + 16] = s[0]; data[o + 17] = s[1]; data[o + 18] = s[2]; data[o + 19] = shaped ? 0 : 1;
    data[o + 20] = c[0]; data[o + 21] = c[1]; data[o + 22] = c[2]; data[o + 23] = b.alpha ?? 1;
    data[o + 24] = b.tex || (b.grid ? 1 : 0); data[o + 25] = shaped ? 0 : (b.edges ? 1 : 0); data[o + 26] = b.emissive || 0; data[o + 27] = 0;
    data[o + 28] = mt[0]; data[o + 29] = mt[1]; data[o + 30] = 0; data[o + 31] = 0;
  }

  drawBatch(batch) {
    const gl = this.gl;
    if (!batch.count) return;
    if (!this.instOn) { gl.uniform1f(this.u.uInst, 1); this.instOn = true; }
    gl.bindVertexArray(batch.vao); this.boundMesh = null;
    gl.drawElementsInstanced(gl.TRIANGLES, batch.mesh.count, gl.UNSIGNED_SHORT, 0, batch.count);
    this.drawCalls++;
  }

  endBatches() {
    if (this.instOn) { this.gl.uniform1f(this.u.uInst, 0); this.instOn = false; }
    this.gl.bindVertexArray(null); this.boundMesh = null;
  }

  shadowBatch(batch) {
    const gl = this.gl;
    if (!batch.casters) return;
    gl.uniform1f(this.su.uInst, 1);
    gl.bindVertexArray(batch.vao); this.boundMesh = null;
    gl.drawElementsInstanced(gl.TRIANGLES, batch.mesh.count, gl.UNSIGNED_SHORT, 0, batch.casters);
    gl.uniform1f(this.su.uInst, 0);
  }

  // Orthographic sun camera covering a square area around `center`.
  setShadowArea(center, half) {
    const proj = ortho(mat4(), -half, half, -half, half, 1, 200);
    const eye = center.map((c, i) => c + this.sunDir[i] * 90);
    const view = lookDir(mat4(), eye, this.sunDir.map((v) => -v));
    mul(this.lightVP, proj, view);
  }

  resize() {
    // resScale is lowered automatically when frames run slow (see main.js), so the game stays smooth
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * (this.resScale || 1);
    // reading the canvas size forces the browser to lay the page out: only do it when the size could have changed
    if (!this.cssSize || this.cssDirty) {
      if (!this.sizeWatch && typeof ResizeObserver !== 'undefined') { this.sizeWatch = new ResizeObserver(() => { this.cssDirty = true; }); this.sizeWatch.observe(this.canvas); }
      this.cssSize = [this.canvas.clientWidth, this.canvas.clientHeight]; this.cssDirty = !this.sizeWatch;
    }
    const w = Math.floor(this.cssSize[0] * dpr), h = Math.floor(this.cssSize[1] * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.size = [w, h];
    return w / h;
  }

  // ---- shadow pass ----
  beginShadow() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shadowProg);
    gl.uniformMatrix4fv(this.su.uLightVP, false, this.lightVP);
    gl.disable(gl.CULL_FACE); // thin boxes cast cleaner shadows double-sided
  }

  // DEAD AIR terrain: a mesh in world coordinates (no AO, no edges), and its road list
  setRoads(list, water) {
    const gl = this.gl, a = new Float32Array(96);
    list.slice(0, 24).forEach((r, i) => a.set(r, i * 4));
    gl.useProgram(this.prog);
    gl.uniform4fv(this.u.uRoads, a); gl.uniform1f(this.u.uRoadN, Math.min(24, list.length)); gl.uniform1f(this.u.uWater, water);
  }
  // the ground map texture (Uint8 RGBA, size x size) covering a square of the world
  setGround(data, size, x0, z0, span) {
    const gl = this.gl;
    if (!this.groundTex) this.groundTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.groundTex);
    if (data) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(this.prog);
    gl.uniform1i(this.u.uGround, 2);
    gl.uniform4f(this.u.uGroundBox, x0, z0, data ? span : 0, 0);
  }
  setDay(sun, night, amb, tint, on = 1) { const gl = this.gl; gl.useProgram(this.prog); gl.uniform4f(this.u.uDay, sun, night, amb, on); gl.uniform3fv(this.u.uSunTint, tint); }
  setCityGrids(a, b) { const gl = this.gl; gl.useProgram(this.prog); gl.uniform4fv(this.u.uCityA, new Float32Array(a)); gl.uniform4fv(this.u.uCityB, new Float32Array(b)); }
  setSpot(pos, dir, cosA, on) { const gl = this.gl; gl.useProgram(this.prog); gl.uniform4f(this.u.uSpotA, pos[0], pos[1], pos[2], on); gl.uniform4f(this.u.uSpotB, dir[0], dir[1], dir[2], cosA); }
  setHaze(density, falloff, clouds, far) { const gl = this.gl; gl.useProgram(this.prog); gl.uniform4f(this.u.uHaze, density, falloff, clouds ? 1 : 0, far); }
  drawMesh(m, model, color, grid = 0, mat) {
    const gl = this.gl, u = this.u;
    const mt = mat ? (MATS[mat] || mat) : MATS.auto;
    if (mt !== this.lastMat) { gl.uniform2fv(u.uMat, mt); this.lastMat = mt; }
    this.bindMesh(m);
    gl.uniform1f(u.uAO, 0);
    gl.uniformMatrix4fv(u.uModel, false, model);
    gl.uniform3fv(u.uScale, [1, 1, 1]);
    gl.uniform3fv(u.uColor, color);
    gl.uniform1f(u.uGrid, grid); gl.uniform1f(u.uEdges, 0); gl.uniform1f(u.uEmissive, 0); gl.uniform1f(u.uAlpha, 1);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    this.drawCalls++;
  }
  shadowMesh(m, model) {
    this.bindMesh(m);
    this.gl.uniformMatrix4fv(this.su.uModel, false, model);
    this.gl.drawElements(this.gl.TRIANGLES, m.count, this.gl.UNSIGNED_SHORT, 0);
  }

  shadowDraw(model, shape, scl) {
    const m = this.meshFor(shape, scl, true);
    this.bindMesh(m);
    this.gl.uniformMatrix4fv(this.su.uModel, false, model);
    this.gl.drawElements(this.gl.TRIANGLES, m.count, this.gl.UNSIGNED_SHORT, 0);
  }

  endShadow() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.CULL_FACE);
    gl.useProgram(this.prog);
  }

  // ---- main pass ----
  begin() {
    const gl = this.gl;
    this.boundMesh = null;
    this.lastMat = null;
    this.instOn = false;
    gl.viewport(0, 0, this.size[0], this.size[1]);
    gl.clearColor(...this.fogColor, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.uniform1f(this.u.uInst, 0);
    if (this.u.uTime) gl.uniform1f(this.u.uTime, (performance.now() / 1000) % 3600);
    this.drawCalls = 0;
  }

  clearDepth() { this.gl.clear(this.gl.DEPTH_BUFFER_BIT); }
  clearTo(c) { const gl = this.gl; gl.clearColor(c[0], c[1], c[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }

  // the gun is lit by lamps instead of the sun when you're underground
  setUnder(on) { this.gl.uniform1f(this.u.uViewUnder, on ? 1 : 0); }
  // a roofed room lit by lamps instead of the sun (pass null for none)
  setRoom(r) { const g = this.gl; g.useProgram(this.prog); g.uniform4f(this.u.uRoom, ...(r ? [r[0], r[1], r[2], r[3]] : [1e9, 1e9, -1e9, -1e9])); g.uniform1f(this.u.uRoomTop, r ? r[4] : -1e9); }

  setCamera(proj, view, fogDensity, camPos = [0, 0, 0], shadows = true) {
    const gl = this.gl;
    gl.uniformMatrix4fv(this.u.uProj, false, proj);
    gl.uniformMatrix4fv(this.u.uView, false, view);
    gl.uniform1f(this.u.uFogDensity, fogDensity);
    gl.uniform3fv(this.u.uCamPos, camPos);
    this.camPos = camPos;
    gl.uniform1f(this.u.uShadowOn, shadows ? 1 : 0);
    gl.uniformMatrix4fv(this.u.uLightVP, false, this.lightVP);
  }

  drawSky(camPos) {
    const gl = this.gl;
    const m = mat4();
    m[0] = m[5] = m[10] = 400;
    m[12] = camPos[0]; m[13] = camPos[1]; m[14] = camPos[2];
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.uniform1f(this.u.uSky, 1);
    gl.uniform1f(this.u.uAlpha, 1);
    gl.uniformMatrix4fv(this.u.uModel, false, m);
    gl.uniform3fv(this.u.uScale, [400, 400, 400]);
    this.bindMesh(this.cube);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
    gl.uniform1f(this.u.uSky, 0);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
  }

  setBlend(on) {
    const gl = this.gl;
    if (on) { gl.enable(gl.BLEND); gl.depthMask(false); } else { gl.disable(gl.BLEND); gl.depthMask(true); }
  }

  draw(model, scl, color, grid = 0, edges = 1, emissive = 0, alpha = 1, shape, mat) {
    const gl = this.gl, u = this.u;
    const mt = mat ? (MATS[mat] || mat) : MATS.auto;
    if (mt !== this.lastMat) { gl.uniform2fv(u.uMat, mt); this.lastMat = mt; }
    let lo = false;
    if (shape != null) {
      const c = this.camPos, dx = model[12] - c[0], dy = model[13] - c[1], dz = model[14] - c[2];
      lo = dx * dx + dy * dy + dz * dz > this.lodDist * this.lodDist;
    }
    const m = this.meshFor(shape, scl, lo);
    this.bindMesh(m);
    if (shape != null) edges = 0;
    gl.uniform1f(u.uAO, shape != null ? 0 : 1);
    gl.uniformMatrix4fv(u.uModel, false, model);
    gl.uniform3fv(u.uScale, scl);
    gl.uniform3fv(u.uColor, color);
    gl.uniform1f(u.uGrid, grid);
    gl.uniform1f(u.uEdges, edges);
    gl.uniform1f(u.uEmissive, emissive);
    gl.uniform1f(u.uAlpha, alpha);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    this.drawCalls++;
  }

  // the menu's studio look: backdrop colour (null = off), camera forward and key light direction
  setStudio(col, fwd = [0, 0, 1], key = [0.5, 0.8, -0.6]) {
    const gl = this.gl;
    gl.uniform3fv(this.u.uStudio, col || [0, 0, 0]);
    gl.uniform3fv(this.u.uStudioFwd, fwd);
    gl.uniform3fv(this.u.uStudioKey, key);
  }
  setRim(c) { this.gl.uniform3fv(this.u.uRim, c || [0, 0, 0]); }

  // draw a part object { model, scale, color, emissive, shape, alpha }
  drawPart(p, edges = 1) {
    this.draw(p.model, p.scale, p.color, p.tex || 0, p.edges ?? edges, p.emissive || 0, p.alpha ?? 1, p.shape, p.mat);
  }

  drawBox(b) {
    this.draw(b.model, b.scale, b.color, b.tex || (b.grid ? 1 : 0), b.edges ? 1 : 0, b.emissive, b.alpha ?? 1, b.shape, b.mat);
  }
}
