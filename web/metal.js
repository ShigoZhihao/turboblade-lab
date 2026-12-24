/* TBRender: small dependency-free WebGL renderer for a machined metal runner.
 * API: window.TBRender.create(canvas, {antialias:true}) -> R | null
 *   R.setMesh(mesh), R.draw(view, style), R.resize(), R.dispose()
 * Shading: GGX split-sum (analytic env BRDF) against a procedural studio
 * environment, per-vertex ambient occlusion baked on the CPU in setMesh,
 * ACES tone mapping, sRGB output, dithering. Output is premultiplied alpha.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- shaders
  // GLSL ES 1.00 so the same source runs on WebGL1 and WebGL2.
  var PROJ = [
    'uniform vec4 uRot;', // cos yaw, sin yaw, sin el, cos el
    'uniform vec4 uVP;',  // 2*zoom/W, 2*zoom/H, 2*px/W, -2*py/H
    'vec3 rotYaw(vec3 p){ return vec3(p.x*uRot.x - p.y*uRot.y, p.x*uRot.y + p.y*uRot.x, p.z); }',
    'vec4 project(vec3 q){', // q already yaw-rotated
    '  float up = q.y*uRot.z + q.z*uRot.w;',
    '  float depth = q.y*uRot.w - q.z*uRot.z;',
    '  return vec4(q.x*uVP.x + uVP.z, up*uVP.y + uVP.w, depth*0.2, 1.0);',
    '}'
  ].join('\n');

  var VS_MESH = [
    'attribute vec3 aPos; attribute vec3 aNrm; attribute float aT; attribute float aAO;',
    PROJ,
    'varying vec3 vN; varying float vT; varying float vAO; varying vec3 vP;',
    'void main(){',
    '  vec3 q = rotYaw(aPos);',
    '  gl_Position = project(q);',
    '  vN = rotYaw(aNrm); vT = aT; vAO = aAO; vP = aPos;',
    '}'
  ].join('\n');

  // With CLIP defined (a second program, made on the first draw with cut planes), the fragments on the
  // positive side of uClip0 or uClip1 are cut away: dot(vec4(model position, 1), plane) > 0.
  var FS_MESH = [
    'precision highp float;',
    'varying vec3 vN; varying float vT; varying float vAO;',
    '#ifdef CLIP',
    'varying vec3 vP; uniform vec4 uClip0; uniform vec4 uClip1;',
    '#endif',
    'uniform vec3 uView;',      // unit vector toward the camera, yaw frame
    'uniform float uMode;',     // 0 metal, 1 ramp, 2 arrow
    'uniform vec3 uBase; uniform vec3 uHub;',
    'uniform vec3 uR0; uniform vec3 uR1; uniform vec3 uR2; uniform vec3 uR3; uniform vec3 uR4;',
    'uniform float uRough; uniform vec4 uTint; uniform float uExposure;',
    // soft rectangular light panel seen through gnomonic projection
    'float panel(vec3 d, vec3 c, vec2 h, float s){',
    '  float k = dot(d, c);',
    '  vec3 u = normalize(vec3(-c.y, c.x, 0.0));',
    '  vec3 v = cross(c, u);',
    '  vec2 p = vec2(dot(d, u), dot(d, v)) / max(k, 1e-3);',
    '  vec2 q = 1.0 - smoothstep(h - s, h + s, abs(p));',
    '  float g = (h.x / max(h.x, s)) * (h.y / max(h.y, s));',
    '  return q.x * q.y * g * smoothstep(0.0, 0.25, k);',
    '}',
    'vec3 env(vec3 d, float a){',
    '  float z = d.z;',
    '  vec3 col = mix(vec3(0.030,0.029,0.028), vec3(0.10,0.105,0.11), smoothstep(-0.45 - a, 0.05 + a, z));',
    '  col = mix(col, vec3(0.20,0.21,0.23), smoothstep(0.1, 1.0, z));',
    '  float s = 0.04 + a;',
    // large overhead panel
    '  vec2 pt = d.xy / max(z, 1e-3);',
    '  vec2 qt = 1.0 - smoothstep(vec2(0.7,0.45) - s, vec2(0.7,0.45) + s, abs(pt - vec2(-0.1, 0.15)));',
    '  float grad = 0.45 + 0.55 * smoothstep(-0.6, 0.6, pt.y);',
    '  col += vec3(1.5,1.54,1.6) * grad * qt.x * qt.y * (0.7/max(0.7,s)) * (0.45/max(0.45,s)) * smoothstep(0.0, 0.3, z);',
    // key softbox, front left
    '  col += vec3(5.2,5.0,4.8) * panel(d, normalize(vec3(-0.78,-0.50,0.36)), vec2(0.30,0.42), s);',
    // tall strip light, right back (rim)
    '  col += vec3(3.6,3.7,4.0) * panel(d, normalize(vec3(0.86,0.30,0.22)), vec2(0.07,0.65), s);',
    // low wide fill, front right
    '  col += vec3(0.8,0.82,0.85) * panel(d, normalize(vec3(0.55,-0.83,0.02)), vec2(0.45,0.12), s);',
    // studio horizon band
    '  float w = 0.0015 + 0.25*a*a;',
    '  col += vec3(0.45,0.46,0.48) * exp(-(z-0.03)*(z-0.03)/w) * sqrt(0.0015/w);',
    '  return col;',
    '}',
    // Camera studio (uCam > 0.5): the lights move with the camera, so every orbit angle is lit.
    // Directions are in camera space: x screen right, y screen up, z toward the viewer.
    'uniform float uCam; uniform vec3 uCamR; uniform vec3 uCamU; uniform float uMatte;',
    'vec3 toCam(vec3 d){ return vec3(dot(d, uCamR), dot(d, uCamU), dot(d, uView)); }',
    'vec3 envCam(vec3 d, float a){',
    '  float s = 0.06 + a;',
    // soft neutral dome, brighter above than below and on the key side than on the far side
    '  vec3 col = mix(vec3(0.125,0.125,0.13), vec3(0.31,0.315,0.32), smoothstep(-0.9, 0.9, d.y));',
    '  col *= 0.62 + 0.66 * smoothstep(-0.9, 0.9, -d.x);',
    // key softbox, up left of the view direction
    '  col += vec3(3.4,3.3,3.2) * panel(d, normalize(vec3(-0.62,0.5,0.6)), vec2(0.38,0.48), s);',
    // fill, right of the view direction, a little low
    '  col += vec3(0.8,0.81,0.84) * panel(d, normalize(vec3(0.8,-0.12,0.58)), vec2(0.3,0.6), s);',
    // rim strip, behind the part, top right
    '  col += vec3(2.0,2.05,2.15) * panel(d, normalize(vec3(0.6,0.45,-0.66)), vec2(0.1,0.6), s);',
    '  return col;',
    '}',
    'vec2 envBRDF(float r, float ndv){',
    '  vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);',
    '  vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);',
    '  vec4 rr = r * c0 + c1;',
    '  float a004 = min(rr.x*rr.x, exp2(-9.28*ndv)) * rr.x + rr.y;',
    '  return vec2(-1.04, 1.04) * a004 + rr.zw;',
    '}',
    'vec3 aces(vec3 x){ return clamp((x*(2.51*x + 0.03)) / (x*(2.43*x + 0.59) + 0.14), 0.0, 1.0); }',
    'vec3 lin(vec3 c){ return pow(max(c, 0.0), vec3(2.2)); }',
    'vec3 ramp(float t){',
    '  float x = clamp(t, 0.0, 1.0) * 4.0;',
    '  vec3 c = mix(uR0, uR1, clamp(x, 0.0, 1.0));',
    '  c = mix(c, uR2, clamp(x - 1.0, 0.0, 1.0));',
    '  c = mix(c, uR3, clamp(x - 2.0, 0.0, 1.0));',
    '  c = mix(c, uR4, clamp(x - 3.0, 0.0, 1.0));',
    '  return c;',
    '}',
    'vec3 shadeCam(vec3 V, vec3 N){',
    '  if (dot(N, V) < 0.0) N = -N;', // two-sided: thin sheets and mixed winding are lit on the visible side
    '  float ndv = clamp(dot(N, V), 1e-3, 1.0);',
    '  vec3 R = reflect(-V, N);',
    '  float a = uRough * uRough;',
    '  float ao = mix(1.0, vAO, 0.75);', // softer occlusion: deep passages stay readable
    '  vec3 F0; vec3 alb;',
    // metal: the rough lobe of the steel acts like a diffuse term, so the form reads from the light direction
    '  if (uMode < 0.5) { F0 = uBase; alb = uBase * 0.45; }',
    // ramp mode: solid bodies (t < 0) are steel like the metal mode; tinted bodies are a satin paint
    '  else if (uMode < 1.5) {',
    '    if (vT < 0.0) { F0 = uHub; alb = uHub * 0.45; }',
    '    else { alb = lin(ramp(vT)); F0 = vec3(0.04) + alb * 0.12; }',
    '  }',
    '  else { alb = lin(uTint.rgb); F0 = vec3(0.04); ao = 1.0; }',
    '  if (uMatte > 0.5) {',
    '    vec3 g = (uMode > 1.5 || (uMode > 0.5 && vT >= 0.0)) ? alb : vec3(0.30);',
    // CAD-viewer shading: wrapped Lambert key and fill fixed to the camera, plus a flat ambient
    '    vec3 n = toCam(N);',
    '    float key = max(dot(n, normalize(vec3(-0.45,0.5,0.74))) + 0.15, 0.0) / 1.15;',
    '    float fill = max(dot(n, normalize(vec3(0.7,-0.1,0.7))) + 0.35, 0.0) / 1.35;',
    '    return g * (0.22 + 0.95 * key + 0.15 * fill) * mix(1.0, ao, 0.6);',
    '  }',
    '  vec2 AB = envBRDF(uRough, ndv);',
    '  vec3 kS = F0 * AB.x + AB.y;',
    '  float specOcc = clamp(pow(ndv + ao, exp2(-16.0*a - 1.0)) - 1.0 + ao, 0.0, 1.0);',
    '  vec3 irr = envCam(toCam(N), 1.2);',
    '  return alb * (1.0 - kS) * irr * ao + envCam(toCam(R), 1.6 * a) * kS * specOcc;',
    '}',
    'void main(){',
    '#ifdef CLIP',
    '  if (dot(vec4(vP, 1.0), uClip0) > 0.0 || dot(vec4(vP, 1.0), uClip1) > 0.0) discard;',
    '#endif',
    '  vec3 V = uView;',
    '  vec3 N = normalize(vN);',
    '  if (uMode > 2.5) { gl_FragColor = vec4(uTint.rgb * uTint.a, uTint.a); return; }',
    '  if (uCam > 0.5) {',
    '    vec3 c = aces(shadeCam(V, N) * uExposure);',
    '    c = pow(c, vec3(1.0/2.2));',
    '    float nn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));',
    '    c = clamp(c + (nn - 0.5) / 255.0, 0.0, 1.0);',
    '    float al = uMode > 1.5 ? uTint.a : 1.0;',
    '    gl_FragColor = vec4(c * al, al);',
    '    return;',
    '  }',
    '  float ndv = dot(N, V);',
    '  if (ndv < 0.02) { N = normalize(N + V * (0.02 - ndv)); ndv = dot(N, V); }',
    '  ndv = clamp(ndv, 1e-3, 1.0);',
    '  vec3 R = reflect(-V, N);',
    '  float rough = uRough;',
    '  float a = rough * rough;',
    '  float blur = 1.6 * a;',
    '  float ao = vAO;',
    '  vec3 F0; vec3 diff; float alpha = 1.0;',
    '  if (uMode < 0.5) { F0 = uBase; diff = vec3(0.0); }',
    '  else if (uMode < 1.5) {',
    '    vec3 alb = vT < 0.0 ? lin(uHub) : lin(ramp(vT));',
    '    F0 = vec3(0.04); diff = alb;',
    '  } else {',
    '    F0 = vec3(0.04); diff = lin(uTint.rgb); alpha = uTint.a; ao = 1.0;',
    '  }',
    '  vec2 AB = envBRDF(rough, ndv);',
    '  vec3 kS = F0 * AB.x + AB.y;',
    '  float specOcc = clamp(pow(ndv + ao, exp2(-16.0*a - 1.0)) - 1.0 + ao, 0.0, 1.0);',
    '  vec3 irr = env(N, 1.1) * 1.1;',
    '  vec3 col = diff * (1.0 - kS) * irr * ao + env(R, blur) * kS * specOcc;',
    '  col = aces(col * uExposure);',
    '  col = pow(col, vec3(1.0/2.2));',
    '  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));',
    '  col += (n - 0.5) / 255.0;',
    '  col = clamp(col, 0.0, 1.0);',
    '  gl_FragColor = vec4(col * alpha, alpha);',
    '}'
  ].join('\n');

  var VS_GROUND = [
    'attribute vec3 aPos;',
    PROJ,
    'varying vec2 vXY;',
    'void main(){ vXY = aPos.xy; gl_Position = project(rotYaw(aPos)); }'
  ].join('\n');

  var FS_GROUND = [
    'precision highp float;',
    'varying vec2 vXY;',
    'uniform float uRad; uniform float uStrength;',
    'void main(){',
    '  float r = length(vXY) / uRad;',
    '  float soft = 1.0 - smoothstep(0.1, 1.35, r);',
    '  float core = 1.0 - smoothstep(0.55, 1.03, r);',
    '  float a = uStrength * (0.38 * soft * soft + 0.30 * core);',
    '  gl_FragColor = vec4(0.0, 0.0, 0.0, a);',
    '}'
  ].join('\n');

  var VS_AXIS = [
    'attribute vec3 aPos;', // x = side (-1/+1), z = model z
    PROJ,
    'uniform float uHalfW;', // half width in clip units
    'varying float vZ;',
    'void main(){',
    '  vec4 p = project(vec3(0.0, 0.0, aPos.z));',
    '  p.x += aPos.x * uHalfW;',
    '  p.z -= 0.0005;',
    '  vZ = aPos.z; gl_Position = p;',
    '}'
  ].join('\n');

  var FS_AXIS = [
    'precision highp float;',
    'varying float vZ; uniform vec4 uColor;',
    'void main(){',
    '  if (fract(vZ * 10.0) > 0.6) discard;',
    '  gl_FragColor = vec4(uColor.rgb * uColor.a, uColor.a);',
    '}'
  ].join('\n');

  // ---------------------------------------------------------------- helpers
  function computeNormals(P, I) {
    var N = new Float32Array(P.length), i;
    for (i = 0; i < I.length; i += 3) {
      var a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      var ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      var vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      N[a] += nx; N[a + 1] += ny; N[a + 2] += nz;
      N[b] += nx; N[b + 1] += ny; N[b + 2] += nz;
      N[c] += nx; N[c + 1] += ny; N[c + 2] += nz;
    }
    for (i = 0; i < N.length; i += 3) {
      var l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      N[i] /= l; N[i + 1] /= l; N[i + 2] /= l;
    }
    return N;
  }

  // Per-vertex ambient occlusion: voxelise the surface, then march short
  // rays over the normal hemisphere. About 0.1-0.3 s for 60k vertices.
  function computeAO(P, N, I) {
    var n = P.length / 3, i, k;
    var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (i = 0; i < P.length; i += 3) for (k = 0; k < 3; k++) {
      if (P[i + k] < mn[k]) mn[k] = P[i + k];
      if (P[i + k] > mx[k]) mx[k] = P[i + k];
    }
    var ext = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
    var cell = ext / 90, pad = 4;
    var ox = mn[0] - pad * cell, oy = mn[1] - pad * cell, oz = mn[2] - pad * cell;
    var nx = Math.ceil((mx[0] - mn[0]) / cell) + 2 * pad;
    var ny = Math.ceil((mx[1] - mn[1]) / cell) + 2 * pad;
    var nz = Math.ceil((mx[2] - mn[2]) / cell) + 2 * pad;
    var grid = new Uint8Array(nx * ny * nz), inv = 1 / cell;
    function mark(x, y, z) {
      var gx = ((x - ox) * inv) | 0, gy = ((y - oy) * inv) | 0, gz = ((z - oz) * inv) | 0;
      grid[(gz * ny + gy) * nx + gx] = 1;
    }
    for (i = 0; i < I.length; i += 3) {
      var a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      var e = Math.max(
        Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]),
        Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]),
        Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2]));
      var m = Math.max(1, Math.ceil(e / (cell * 0.6)));
      for (var s = 0; s <= m; s++) for (var t = 0; t <= m - s; t++) {
        var u = s / m, v = t / m, w = 1 - u - v;
        mark(P[a] * w + P[b] * u + P[c] * v, P[a + 1] * w + P[b + 1] * u + P[c + 1] * v,
             P[a + 2] * w + P[b + 2] * u + P[c + 2] * v);
      }
    }
    var D = 40, dirs = new Float32Array(D * 3), ga = Math.PI * (3 - Math.sqrt(5));
    for (i = 0; i < D; i++) {
      var zz = 1 - 2 * (i + 0.5) / D, rr = Math.sqrt(1 - zz * zz);
      dirs[i * 3] = Math.cos(ga * i) * rr; dirs[i * 3 + 1] = Math.sin(ga * i) * rr; dirs[i * 3 + 2] = zz;
    }
    var STEPS = 9, AO = new Float32Array(n);
    for (i = 0; i < n; i++) {
      var px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2];
      var qx = N[i * 3], qy = N[i * 3 + 1], qz = N[i * 3 + 2];
      var sx = px + qx * cell * 1.8, sy = py + qy * cell * 1.8, sz = pz + qz * cell * 1.8;
      var occ = 0, tot = 0;
      for (var d = 0; d < D; d++) {
        var dx = dirs[d * 3], dy = dirs[d * 3 + 1], dz = dirs[d * 3 + 2];
        var cd = dx * qx + dy * qy + dz * qz;
        if (cd < 0.25) continue;
        tot += cd;
        for (k = 0; k < STEPS; k++) {
          var dist = cell * (1.0 + k * 1.5);
          var gx = ((sx + dx * dist - ox) * inv) | 0, gy = ((sy + dy * dist - oy) * inv) | 0,
              gz = ((sz + dz * dist - oz) * inv) | 0;
          if (gx < 0 || gy < 0 || gz < 0 || gx >= nx || gy >= ny || gz >= nz) break;
          if (grid[(gz * ny + gy) * nx + gx]) { occ += cd * (1 - 0.5 * k / STEPS); break; }
        }
      }
      AO[i] = tot > 0 ? 1 - occ / tot : 1;
    }
    // smooth over mesh edges to remove voxel noise
    var acc = new Float32Array(n), cnt = new Float32Array(n);
    for (var pass = 0; pass < 3; pass++) {
      acc.fill(0); cnt.fill(0);
      for (i = 0; i < I.length; i += 3) {
        var i0 = I[i], i1 = I[i + 1], i2 = I[i + 2], sm = AO[i0] + AO[i1] + AO[i2];
        acc[i0] += sm; acc[i1] += sm; acc[i2] += sm;
        cnt[i0] += 3; cnt[i1] += 3; cnt[i2] += 3;
      }
      for (i = 0; i < n; i++) if (cnt[i]) AO[i] = acc[i] / cnt[i];
    }
    for (i = 0; i < n; i++) AO[i] = 0.35 + 0.65 * AO[i];
    return AO;
  }

  function buildArrow(dir) {
    // Tube along an arc (radius 1.2, z 0.1, 70 deg), cone head at the end
    // that points toward increasing theta when dir = +1.
    var RAD = 1.2, Z0 = 0.1, SPAN = 70 * Math.PI / 180, TR = 0.022, HR = 0.06, HEAD = 0.13;
    var P = [], I = [], SEG = 14;
    var headFrac = HEAD / (RAD * SPAN);
    var centres = [-Math.PI / 2 + 0.5, Math.PI / 2 + 0.5];
    var rings = [], j, s;
    for (j = 0; j <= 40; j++) rings.push([(1 - headFrac) * j / 40, TR]);
    rings.push([1 - headFrac, TR * 0.5]);
    rings.push([1 - headFrac, HR]);
    for (j = 1; j <= 8; j++) rings.push([1 - headFrac + headFrac * j / 8, HR * (1 - j / 8) + 1e-4]);
    centres.forEach(function (tc) {
      var base = P.length / 3;
      rings.forEach(function (rg) {
        s = rg[0];
        var th = dir > 0 ? tc - SPAN / 2 + s * SPAN : tc + SPAN / 2 - s * SPAN;
        var cx = Math.cos(th), cy = Math.sin(th);
        for (var q = 0; q < SEG; q++) {
          var ph = 2 * Math.PI * q / SEG, cr = Math.cos(ph) * rg[1], cz = Math.sin(ph) * rg[1];
          P.push((RAD + cr) * cx, (RAD + cr) * cy, Z0 + cz);
        }
      });
      for (j = 0; j < rings.length - 1; j++) for (var q = 0; q < SEG; q++) {
        var a = base + j * SEG + q, b = base + j * SEG + (q + 1) % SEG;
        I.push(a, b, a + SEG, b, b + SEG, a + SEG);
      }
    });
    P = new Float32Array(P); I = new Uint32Array(I);
    var Nn = computeNormals(P, I), T = new Float32Array(P.length / 3).fill(-1);
    return { positions: P, normals: Nn, indices: I, t: T, ao: new Float32Array(P.length / 3).fill(1) };
  }

  // ---------------------------------------------------------------- create
  function create(canvas, opts) {
    opts = opts || {};
    var attrs = { antialias: opts.antialias !== false, alpha: true, premultipliedAlpha: true,
                  preserveDrawingBuffer: true, depth: true, stencil: false };
    var gl = null, gl2 = false, uintOK = true;
    try { gl = canvas.getContext('webgl2', attrs); } catch (e) { gl = null; }
    if (gl) gl2 = true;
    else {
      try { gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs); }
      catch (e) { gl = null; }
      if (!gl) return null;
      uintOK = !!gl.getExtension('OES_element_index_uint');
    }

    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        var log = gl.getShaderInfoLog(sh); gl.deleteShader(sh);
        throw new Error('TBRender shader: ' + log);
      }
      return sh;
    }
    function program(vs, fs) {
      var p = gl.createProgram();
      var v = compile(gl.VERTEX_SHADER, vs), f = compile(gl.FRAGMENT_SHADER, fs);
      gl.attachShader(p, v); gl.attachShader(p, f);
      gl.bindAttribLocation(p, 0, 'aPos'); gl.bindAttribLocation(p, 1, 'aNrm');
      gl.bindAttribLocation(p, 2, 'aT'); gl.bindAttribLocation(p, 3, 'aAO');
      gl.linkProgram(p);
      gl.deleteShader(v); gl.deleteShader(f);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('TBRender link: ' + gl.getProgramInfoLog(p));
      var u = {}, cnt = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < cnt; i++) {
        var info = gl.getActiveUniform(p, i);
        u[info.name] = gl.getUniformLocation(p, info.name);
      }
      return { p: p, u: u };
    }

    var progMesh, progGround, progAxis, progClip = null;
    try {
      progMesh = program(VS_MESH, FS_MESH);
      progGround = program(VS_GROUND, FS_GROUND);
      progAxis = program(VS_AXIS, FS_AXIS);
    } catch (e) {
      if (window.console) console.error(e);
      return null;
    }
    // The cut-plane program has a discard, which can stop the early depth test on some GPUs, so the
    // drawing without cut planes keeps the program without it.
    function clipProgram() {
      if (progClip === null) {
        try { progClip = program(VS_MESH, '#define CLIP\n' + FS_MESH); }
        catch (e) { if (window.console) console.error(e); progClip = false; }
      }
      return progClip || null;
    }
    var CLIP_OFF = [0, 0, 0, -1];

    function makeGeo(mesh, ao) {
      var nVert = mesh.positions.length / 3;
      var idx = mesh.indices, type = gl.UNSIGNED_INT;
      if (!(idx instanceof Uint32Array)) idx = new Uint32Array(idx);
      if (!gl2 && !uintOK) {
        if (nVert > 65535) return null;
        idx = new Uint16Array(idx); type = gl.UNSIGNED_SHORT;
      }
      function buf(target, data) {
        var b = gl.createBuffer(); gl.bindBuffer(target, b);
        gl.bufferData(target, data, gl.STATIC_DRAW); return b;
      }
      var t = mesh.t || new Float32Array(nVert).fill(-1);
      return {
        pos: buf(gl.ARRAY_BUFFER, mesh.positions instanceof Float32Array ? mesh.positions : new Float32Array(mesh.positions)),
        nrm: buf(gl.ARRAY_BUFFER, mesh.normals instanceof Float32Array ? mesh.normals : new Float32Array(mesh.normals)),
        t: buf(gl.ARRAY_BUFFER, t instanceof Float32Array ? t : new Float32Array(t)),
        ao: buf(gl.ARRAY_BUFFER, ao),
        idx: buf(gl.ELEMENT_ARRAY_BUFFER, idx), count: idx.length, type: type, edges: null
      };
    }
    function freeGeo(g) {
      if (!g) return;
      [g.pos, g.nrm, g.t, g.ao, g.idx].forEach(function (b) { gl.deleteBuffer(b); });
      if (g.edges) gl.deleteBuffer(g.edges.buf);
    }
    function bindGeo(g) {
      var list = [[g.pos, 3], [g.nrm, 3], [g.t, 1], [g.ao, 1]];
      for (var i = 0; i < 4; i++) {
        gl.bindBuffer(gl.ARRAY_BUFFER, list[i][0]);
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, list[i][1], gl.FLOAT, false, 0, 0);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idx);
    }
    function bindPosOnly(b) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      for (var i = 1; i < 4; i++) gl.disableVertexAttribArray(i);
    }

    var lastMesh = null, geo = null, glassGeo = null, glassRanges = null, bounds = { zMin: -0.6, rMax: 1 };
    var arrowGeo = {}; // keyed by dir
    var groundBuf = gl.createBuffer(), axisBuf = gl.createBuffer();
    var axisData = new Float32Array([-1, 0, -0.4, 1, 0, -0.4, -1, 0, 1.3, 1, 0, 1.3]);
    gl.bindBuffer(gl.ARRAY_BUFFER, axisBuf);
    gl.bufferData(gl.ARRAY_BUFFER, axisData, gl.STATIC_DRAW);

    var cssW = 1, cssH = 1;
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      cssW = canvas.clientWidth || canvas.width || 1;
      cssH = canvas.clientHeight || canvas.height || 1;
      var w = Math.max(1, Math.round(cssW * dpr)), h = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      gl.viewport(0, 0, w, h);
    }

    function setMesh(mesh) {
      freeGeo(geo); geo = null;
      if (!mesh) return;
      var P = mesh.positions, zMin = 1e9, zMax = -1e9, rMax = 0;
      for (var i = 0; i < P.length; i += 3) {
        if (P[i + 2] < zMin) zMin = P[i + 2];
        if (P[i + 2] > zMax) zMax = P[i + 2];
        var r = Math.hypot(P[i], P[i + 1]); if (r > rMax) rMax = r;
      }
      // The axis line runs a quarter of the largest radius past both axial ends of the part.
      gl.bindBuffer(gl.ARRAY_BUFFER, axisBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, zMin - 0.25, 1, 0, zMin - 0.25, -1, 0, zMax + 0.25, 1, 0, zMax + 0.25]), gl.STATIC_DRAW);
      bounds.zMin = zMin; bounds.rMax = rMax || 1;
      lastMesh = mesh;
      var ao = computeAO(P, mesh.normals, mesh.indices);
      geo = makeGeo(mesh, ao);
      var g = 2.2 * bounds.rMax, zg = zMin - 0.01;
      gl.bindBuffer(gl.ARRAY_BUFFER, groundBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-g, -g, zg, g, -g, zg, -g, g, zg, g, g, zg]), gl.STATIC_DRAW);
    }

    // See-through parts (for example the shroud) drawn over the runner: one nearest layer each, blended.
    // mesh.ranges [{first, count, color}] (index offsets) gives each part its own colour [r,g,b,a];
    // color null uses style.glass. The parts are drawn in the order of the list.
    function setGlass(mesh) {
      freeGeo(glassGeo); glassGeo = null; glassRanges = null;
      if (!mesh || !mesh.indices.length) return;
      glassGeo = makeGeo(mesh, new Float32Array(mesh.positions.length / 3).fill(1));
      glassRanges = mesh.ranges || null;
    }

    // Mesh edges for the wireframe (built once per mesh, on the first wireframe draw). The longest edge of each
    // triangle is left out unless another triangle keeps it, so a quad grid shows its grid lines, not the diagonals.
    function edgeBuffer(g, mesh) {
      var I = mesh.indices, P = mesh.positions, seen = new Set(), E = [], nv = P.length / 3;
      function len2(a, b) { var x = P[3 * a] - P[3 * b], y = P[3 * a + 1] - P[3 * b + 1], z = P[3 * a + 2] - P[3 * b + 2]; return x * x + y * y + z * z; }
      for (var i = 0; i < I.length; i += 3) {
        var L = [len2(I[i], I[i + 1]), len2(I[i + 1], I[i + 2]), len2(I[i + 2], I[i])];
        var skip = L[0] >= L[1] && L[0] >= L[2] ? 0 : L[1] >= L[2] ? 1 : 2;
        for (var k = 0; k < 3; k++) {
          if (k === skip) continue;
          var a = I[i + k], b = I[i + (k + 1) % 3], lo = Math.min(a, b), hi = Math.max(a, b), key = lo * nv + hi;
          if (!seen.has(key)) { seen.add(key); E.push(lo, hi); }
        }
      }
      var arr = g.type === gl.UNSIGNED_SHORT ? new Uint16Array(E) : new Uint32Array(E);
      var b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idx);
      return { buf: b, count: E.length };
    }
    // Wireframe: the surfaces fill the depth buffer only (hidden lines removed), then the mesh edges in one colour.
    function drawWire(g, style, u) {
      if (!g.edges) g.edges = edgeBuffer(g, lastMesh);
      var wc = style.wireColor || [0.2, 0.22, 0.25, 1];
      gl.colorMask(false, false, false, false);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.0, 1.0);
      gl.drawElements(gl.TRIANGLES, g.count, g.type, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.colorMask(true, true, true, true);
      gl.uniform1f(u.uMode, 3);
      gl.uniform4f(u.uTint, wc[0], wc[1], wc[2], wc[3]);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.edges.buf);
      gl.drawElements(gl.LINES, g.edges.count, g.type, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idx);
      gl.uniform1f(u.uMode, style.mode === 'ramp' ? 1 : 0);
    }

    function setProj(prog, yaw, view) {
      var el = view.el || 0, zoom = view.zoom || 100;
      gl.uniform4f(prog.u.uRot, Math.cos(yaw), Math.sin(yaw), Math.sin(el), Math.cos(el));
      gl.uniform4f(prog.u.uVP, 2 * zoom / cssW, 2 * zoom / cssH, 2 * (view.px || 0) / cssW, -2 * (view.py || 0) / cssH);
    }
    function v3(c, d) { return c && c.length >= 3 ? c : d; }

    function draw(view, style) {
      view = view || {}; style = style || {};
      resize();
      var yaw = view.yaw || 0, yawCam = view.yawCam == null ? yaw : view.yawCam, el = view.el || 0;
      var bg = style.bg;
      gl.disable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true);
      gl.depthMask(true);
      if (bg) gl.clearColor(bg[0], bg[1], bg[2], 1); else gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (!geo && !glassGeo) return;
      // style.lighting 'camera': lights fixed to the view (app). Default: the studio fixed to model +Z (brand art).
      var camLight = style.lighting === 'camera';
      // With camera lights the ground shadow fades out as the view goes below the ground plane.
      var shadowK = camLight ? Math.max(0, Math.min(1, Math.sin(el) * 4)) : 1.0;
      // style.clip: up to two planes [a,b,c,d] in model coordinates; the side where a*x+b*y+c*z+d > 0 is cut away.
      var clip = style.clip && style.clip.length ? style.clip : null;

      // 1. ground contact shadow (under everything, no depth write)
      if (geo && style.shadow && shadowK > 0) {
        gl.useProgram(progGround.p);
        setProj(progGround, yaw, view);
        gl.uniform1f(progGround.u.uRad, bounds.rMax);
        gl.uniform1f(progGround.u.uStrength, shadowK);
        bindPosOnly(groundBuf);
        gl.enable(gl.BLEND); gl.depthMask(false);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.depthMask(true); gl.disable(gl.BLEND);
      }

      // 2. runner
      var pm = (clip && clipProgram()) || progMesh, u = pm.u;
      gl.useProgram(pm.p);
      setProj(pm, yaw, view);
      function setClip(c0, c1) { gl.uniform4f(u.uClip0, c0[0], c0[1], c0[2], c0[3]); gl.uniform4f(u.uClip1, c1[0], c1[1], c1[2], c1[3]); }
      if (pm !== progMesh) setClip(clip[0], clip[1] || CLIP_OFF);
      gl.uniform3f(u.uView, 0, -Math.cos(el), Math.sin(el));
      gl.uniform1f(u.uCam, camLight ? 1 : 0);
      gl.uniform1f(u.uMatte, camLight && style.render === 'shaded' ? 1 : 0);
      gl.uniform3f(u.uCamR, 1, 0, 0);
      gl.uniform3f(u.uCamU, 0, Math.sin(el), Math.cos(el));
      var rough = style.roughness == null ? 0.35 : Math.max(0.03, Math.min(1, style.roughness));
      gl.uniform1f(u.uRough, rough);
      gl.uniform1f(u.uExposure, style.exposure || 1.0);
      gl.uniform1f(u.uMode, style.mode === 'ramp' ? 1 : 0);
      var base = v3(style.base, [0.72, 0.74, 0.76]);
      gl.uniform3f(u.uBase, base[0], base[1], base[2]);
      var hub = v3(style.hubColor, [0.6, 0.62, 0.66]);
      gl.uniform3f(u.uHub, hub[0], hub[1], hub[2]);
      var rp = style.ramp && style.ramp.length >= 5 ? style.ramp :
        [[0.1, 0.25, 0.85], [0.1, 0.7, 0.9], [0.3, 0.85, 0.35], [0.98, 0.8, 0.2], [0.92, 0.3, 0.15]];
      ['uR0', 'uR1', 'uR2', 'uR3', 'uR4'].forEach(function (nm, i) { gl.uniform3f(u[nm], rp[i][0], rp[i][1], rp[i][2]); });
      gl.uniform4f(u.uTint, 1, 1, 1, 1);
      if (geo) {
        bindGeo(geo);
        if (camLight && style.render === 'wireframe') drawWire(geo, style, u);
        else gl.drawElements(gl.TRIANGLES, geo.count, geo.type, 0);
      }

      // 2b. see-through parts: each a depth pre-pass, then one blended layer, so the parts behind stay readable
      if (glassGeo) {
        var bytes = glassGeo.type === gl.UNSIGNED_SHORT ? 2 : 4;
        var parts = glassRanges || [{ first: 0, count: glassGeo.count, color: null }];
        gl.uniform1f(u.uMode, 2);
        gl.uniform1f(u.uRough, 0.25);
        bindGeo(glassGeo);
        parts.forEach(function (r) {
          var gc = r.color || style.glass || [0.78, 0.8, 0.84, 0.3];
          gl.uniform4f(u.uTint, gc[0], gc[1], gc[2], gc[3]);
          gl.colorMask(false, false, false, false);
          gl.drawElements(gl.TRIANGLES, r.count, glassGeo.type, r.first * bytes);
          gl.colorMask(true, true, true, true);
          gl.depthMask(false); gl.enable(gl.BLEND);
          gl.drawElements(gl.TRIANGLES, r.count, glassGeo.type, r.first * bytes);
          gl.disable(gl.BLEND); gl.depthMask(true);
        });
      }

      // 3. axis (dashed, depth-tested)
      if (style.axis) {
        gl.useProgram(progAxis.p);
        setProj(progAxis, yaw, view);
        gl.uniform1f(progAxis.u.uHalfW, 1.0 / cssW); // 1 CSS px wide
        var ac = style.axisColor || (bg && (bg[0] + bg[1] + bg[2]) > 1.5 ? [0.25, 0.27, 0.3, 0.8] : [0.75, 0.78, 0.82, 0.8]);
        gl.uniform4f(progAxis.u.uColor, ac[0], ac[1], ac[2], ac[3]);
        bindPosOnly(axisBuf);
        gl.enable(gl.BLEND); gl.depthMask(false);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.depthMask(true); gl.disable(gl.BLEND);
      }

      // 4. arrows: depth pre-pass, then one blended layer (no double alpha)
      if (style.arrows) {
        var dir = style.arrows.dir < 0 ? -1 : 1;
        if (!arrowGeo[dir]) { var am = buildArrow(dir); arrowGeo[dir] = makeGeo(am, am.ao); }
        var ag = arrowGeo[dir], col = style.arrows.color || [0.9, 0.93, 1, 0.6];
        gl.useProgram(pm.p);
        setProj(pm, yawCam, view);
        if (pm !== progMesh) setClip(CLIP_OFF, CLIP_OFF); // the arrows are not part of the runner
        gl.uniform1f(u.uMode, 2);
        gl.uniform1f(u.uRough, 0.45);
        gl.uniform4f(u.uTint, col[0], col[1], col[2], col[3] == null ? 0.6 : col[3]);
        bindGeo(ag);
        gl.colorMask(false, false, false, false);
        gl.drawElements(gl.TRIANGLES, ag.count, ag.type, 0);
        gl.colorMask(true, true, true, true);
        gl.depthMask(false); gl.enable(gl.BLEND);
        gl.drawElements(gl.TRIANGLES, ag.count, ag.type, 0);
        gl.disable(gl.BLEND); gl.depthMask(true);
      }
    }

    function dispose() {
      freeGeo(geo); geo = null; freeGeo(glassGeo); glassGeo = null;
      Object.keys(arrowGeo).forEach(function (k) { freeGeo(arrowGeo[k]); });
      arrowGeo = {};
      gl.deleteBuffer(groundBuf); gl.deleteBuffer(axisBuf);
      [progMesh, progGround, progAxis, progClip].forEach(function (p) { if (p) gl.deleteProgram(p.p); });
      var lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }

    return { setMesh: setMesh, setGlass: setGlass, draw: draw, resize: resize, dispose: dispose, gl: gl, webgl2: gl2 };
  }

  window.TBRender = { create: create, util: { computeNormals: computeNormals } };
})();
