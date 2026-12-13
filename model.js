// Momo's rig: renders the UV-mapped glTF built by source/build_model.py and
// animates it in the vertex shader (head, ears, tail, paw, breathing, mouth).
// No libraries; plain WebGL 1 so it also runs from a local file.
'use strict';
function createMomo(canvas, bytes) {
  const gl = canvas.getContext('webgl', {alpha: true, antialias: true, premultipliedAlpha: true});
  if (!gl) return null;
  const header = new DataView(bytes.buffer, bytes.byteOffset);
  const jsonSize = header.getUint32(12, true);
  const model = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonSize)));
  const binaryStart = bytes.byteOffset + 28 + jsonSize;
  const raw = bytes.buffer;
  function segment(index) {
    const view = model.bufferViews[index], start = binaryStart + (view.byteOffset || 0);
    return new Uint8Array(raw, start, view.byteLength);
  }

  const program = gl.createProgram();
  function shader(type, source) {
    const object = gl.createShader(type); gl.shaderSource(object, source); gl.compileShader(object);
    if (!gl.getShaderParameter(object, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(object));
    gl.attachShader(program, object);
  }
  shader(gl.VERTEX_SHADER, `
    attribute vec3 position,normal,occlusion;attribute vec2 uv;
    uniform vec2 scale,offset;
    uniform vec3 head,headOff;
    uniform float yaw,part,paw,wave,breathe,squash,lift,lean,earL,earR,tailSway,tailLift,posX,walk;
    varying vec2 tex;varying vec3 N;varying float shade;
    mat2 rot(float t){return mat2(cos(t),sin(t),-sin(t),cos(t));}
    void main(){
      vec3 p=position,n=normal;
      if(part==3.){vec2 b=vec2(-.82,4.1);p.xy=rot(earL*.7)*(p.xy-b)+b;n.xy=rot(earL*.7)*n.xy;}
      if(part==4.){vec2 b=vec2(.82,4.1);p.xy=rot(-earR*.7)*(p.xy-b)+b;n.xy=rot(-earR*.7)*n.xy;}
      if(part==12.){
        vec2 s=vec2(2.5,.45);float a=-paw*1.45;
        p.yz=rot(a)*(p.yz-s)+s;n.yz=rot(a)*n.yz;
        p.x-=max(paw-.55,0.)*.85;vec2 sx=vec2(-.45,2.5);p.xy=rot(wave*.35)*(p.xy-sx)+sx;n.xy=rot(wave*.35)*n.xy;
      }
      if(part==5.){float s=smoothstep(.42,1.,uv.y);s*=s;p.y+=tailLift*s*.95;p.x+=tailSway*s*.55;p.z+=tailLift*s*.25;}
      if(walk>.5&&part==22.){vec3 c=vec3(0.,2.62,.06);p=(p-c)*vec3(.94,.92,.94);p.yz=rot(.72)*p.yz;n.yz=rot(.72)*n.yz;p+=vec3(0.,2.19,1.29);}
      if(walk>.5&&part==23.){vec3 c=vec3(.6,2.2,.85);p=(p-c)*.86;p.yz=rot(-.35)*p.yz;n.yz=rot(-.35)*n.yz;p+=vec3(.24,1.81,2.03);}
      if(part==1.||part==3.||part==4.||part==6.){
        vec3 c=vec3(0.,2.95,0.);p-=c;
        p.xy=rot(head.z)*p.xy;n.xy=rot(head.z)*n.xy;
        p.yz=rot(head.y)*p.yz;n.yz=rot(head.y)*n.yz;
        p.xz=rot(head.x)*p.xz;n.xz=rot(head.x)*n.xz;
        p+=c;p.y+=breathe*.035;p+=headOff;
      }else if(part>=20.){
        p.x*=1.+breathe*.03*smoothstep(.8,1.6,p.y);
      }else if(walk<.5){
        float w=smoothstep(.7,2.3,p.y)*(1.-smoothstep(2.7,3.3,p.y));
        p.xz*=1.+breathe*.03*w;
      }
      p.y*=1.-squash;p.xz*=1.+squash*.55;
      p.xy=rot(lean)*p.xy;n.xy=rot(lean)*n.xy;
      p.y+=lift;
      p.xz=rot(-yaw)*p.xz;n.xz=rot(-yaw)*n.xz;p.x+=posX;
      p.yz=rot(-.038)*p.yz;n.yz=rot(-.038)*n.yz;
      gl_Position=vec4(p.xy*scale+offset,-p.z/6.,1.);N=n;tex=uv;shade=pow(occlusion.r,1./2.2);
    }`);
  shader(gl.FRAGMENT_SHADER, `
    precision highp float;
    uniform sampler2D skin,lids;uniform vec3 base,tint;
    uniform float expression,textured,metal,picking,pickId,blush;
    varying vec2 tex;varying vec3 N;varying float shade;
    void main(){
      if(picking>.5){gl_FragColor=vec4(pickId/255.,0.,0.,1.);return;}
      vec3 n=normalize(N),L=normalize(vec3(-.64,.80,.8));
      vec3 albedo=base*mix(texture2D(skin,tex).rgb,texture2D(lids,tex).rgb,expression);
      float key=max(dot(n,L),0.);
      float rim=pow(1.-max(n.z,0.),3.);
      vec3 softbox=vec3(.69,.68,.69)+vec3(.56,.52,.48)*key;
      vec3 c=albedo*mix(softbox,vec3(.79)+vec3(.35)*key,textured);
      c+=vec3(.16,.085,.039)*rim*max(-n.x,0.)*(1.-metal);
      c+=vec3(1.,.90,.72)*(.016+metal*.52)*pow(max(dot(n,normalize(L+vec3(0,0,1))),0.),mix(30.,68.,metal));
      c=mix(c,c*vec3(1.45,.72,.66)+vec3(.13,.0,.0),blush*.8);
      gl_FragColor=vec4(c*shade*tint,1.);
    }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program); gl.enable(gl.DEPTH_TEST);
  const names = ['scale','offset','head','yaw','part','paw','wave','breathe','squash','lift','lean','earL','earR','tailSway','tailLift','posX','walk','headOff',
    'skin','lids','base','tint','expression','textured','metal','picking','pickId','blush'];
  const uni = Object.fromEntries(names.map(k => [k, gl.getUniformLocation(program, k)]));
  const attrib = ['position','normal','uv','occlusion'].map(k => gl.getAttribLocation(program, k));

  function texture() {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255,255,255,255]));
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
    return tex;
  }
  const white = texture();
  let pending = model.images.length;
  const ready = new Promise(resolve => { if (!pending) resolve(); model._done = resolve; });
  const textures = model.images.map(info => {
    const target = texture(), image = new Image(), url = URL.createObjectURL(new Blob([segment(info.bufferView)], {type: info.mimeType}));
    const finish = () => { URL.revokeObjectURL(url); if (--pending === 0) model._done(); };
    image.onload = () => { gl.bindTexture(gl.TEXTURE_2D, target); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image); finish(); };
    image.onerror = finish; image.src = url; return target;
  });
  function buffer(data, type, usage = gl.STATIC_DRAW) {
    const buf = gl.createBuffer(); gl.bindBuffer(type, buf); gl.bufferData(type, data, usage); return buf;
  }
  function accessorData(index) { return segment(model.accessors[index].bufferView); }

  // Rig groups and touch zones, chosen from node names.
  function rigOf(name, group) {
    if (/^Cupped ear -1/.test(name)) return 3;
    if (/^Cupped ear 1/.test(name)) return 4;
    if (/^Tail/.test(name)) return 5;
    if (/^Folded hind leg/.test(name)) return 8;
    if (/^Hind paw/.test(name)) return 9;
    if (/^(Foreleg and paw -1|Paw pad)/.test(name)) return 12;
    if (/^Knitted neck wrap/.test(name)) return 22;
    if (/^Scarf end/.test(name)) return 23;
    if (group === 'paw') return 2;
    return group === 'head' ? 1 : 0;
  }
  function zoneOf(name) {
    if (/ear/i.test(name)) return 2;
    if (/Tail/.test(name)) return 5;
    if (/leg|paw/i.test(name)) return 4;
    if (/Sloping|wrap|Scarf/.test(name)) return 3;
    return 1;
  }
  let headPositions = null;
  const parts = model.nodes.map(node => {
    const p = model.meshes[node.mesh].primitives[0], a = p.attributes, material = model.materials[p.material];
    const m = material.pbrMetallicRoughness, maps = material.extras?.expressions;
    if (/^Cheeks/.test(node.name)) {
      const seg = accessorData(a.POSITION); headPositions = new Float32Array(seg.buffer, seg.byteOffset, seg.byteLength / 4);
    }
    return {
      attributes: [a.POSITION, a.NORMAL, a.TEXCOORD_0, a.COLOR_0].map(i => buffer(accessorData(i), gl.ARRAY_BUFFER)),
      elements: buffer(accessorData(p.indices), gl.ELEMENT_ARRAY_BUFFER), count: model.accessors[p.indices].count,
      rig: rigOf(node.name, node.extras?.group), zone: zoneOf(node.name),
      color: m.baseColorFactor.slice(0, 3).map(x => x ** (1 / 2.2)), metal: m.metallicFactor,
      skin: maps ? textures[maps.calm] : white, lids: maps ? textures[maps.happy ?? maps.calm] : white, textured: maps ? 1 : 0
    };
  });

  // Height field of the muzzle so the mouth sits on the face.
  const G = {x0: -.42, y0: 3.0, step: .02, nx: 43, ny: 41};
  const grid = new Float32Array(G.nx * G.ny).fill(-9);
  for (let i = 0; i < headPositions.length; i += 3) {
    const x = headPositions[i], y = headPositions[i + 1], z = headPositions[i + 2];
    if (z < .5) continue;
    const gx = Math.round((x - G.x0) / G.step), gy = Math.round((y - G.y0) / G.step);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const X = gx + dx, Y = gy + dy; if (X < 0 || Y < 0 || X >= G.nx || Y >= G.ny) continue;
      const k = Y * G.nx + X; if (z > grid[k]) grid[k] = z;
    }
  }
  function surfaceZ(x, y) {
    const fx = Math.max(0, Math.min(G.nx - 1.001, (x - G.x0) / G.step)), fy = Math.max(0, Math.min(G.ny - 1.001, (y - G.y0) / G.step));
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, at = (a, b) => grid[b * G.nx + a];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  }
  // Two dynamic fans: the open mouth and the tongue.
  const SEG = 30;
  function fan(color) {
    const n = SEG + 2, idx = new Uint16Array(SEG * 3);
    for (let i = 0; i < SEG; i++) idx.set([0, i + 1, i + 2], i * 3);
    const normals = new Float32Array(n * 3); for (let i = 0; i < n; i++) normals[i * 3 + 2] = 1;
    const occl = new Float32Array(n * 3).fill(1), uvs = new Float32Array(n * 2);
    const pos = new Float32Array(n * 3);
    return {pos, attributes: [buffer(pos, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW), buffer(normals, gl.ARRAY_BUFFER), buffer(uvs, gl.ARRAY_BUFFER), buffer(occl, gl.ARRAY_BUFFER)],
      elements: buffer(idx, gl.ELEMENT_ARRAY_BUFFER), count: idx.length, rig: 6, zone: 1, color, metal: 0, skin: white, lids: white, textured: 0};
  }
  // ---------- Walking body ----------
  // When Momo gets up he swaps his seated body for a four-legged one: a cat torso,
  // jointed legs solved with two-bone IK every frame, and a curled tail. Head and scarf carry over.
  const furColor = parts.find(p => p.rig === 0 && !p.textured)?.color || [.25, .18, .17];
  const HEAD_OFF = [0, 2.4 - 2.95, 1.42];
  const v3 = {add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm: a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }};
  function catmull(keys, v) {
    const s = Math.max(0, Math.min(.99999, v)) * (keys.length - 1), i = Math.floor(s), t = s - i;
    const p0 = keys[Math.max(i - 1, 0)], p1 = keys[i], p2 = keys[Math.min(i + 1, keys.length - 1)], p3 = keys[Math.min(i + 2, keys.length - 1)];
    return p1.map((_, j) => .5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t * t * t));
  }
  function gridMesh(NU, NV, rig, zone, dynamic) {
    const n = (NU + 1) * (NV + 1), idx = [];
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uvs = new Float32Array(n * 2), occ = new Float32Array(n * 3).fill(1);
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) uvs.set([i / NU, j / NV], (j * (NU + 1) + i) * 2);
    const usage = dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW;
    return {NU, NV, pos, nor, occ, attributes: [buffer(pos, gl.ARRAY_BUFFER, usage), buffer(nor, gl.ARRAY_BUFFER, usage), buffer(uvs, gl.ARRAY_BUFFER), buffer(occ, gl.ARRAY_BUFFER, usage)],
      elements: buffer(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER), count: idx.length, rig, zone, color: furColor, metal: 0, skin: white, lids: white, textured: 0};
  }
  // Fill positions from fn(u,v), derive smooth normals and soft underside shading, then upload.
  function fillMesh(M, fn, normalFn, shadeFn) {
    const {NU, NV, pos, nor, occ} = M, at = (i, j) => (j * (NU + 1) + i) * 3;
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) pos.set(fn(i / NU, j / NV), at(i, j));
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
      const P = k => [pos[k], pos[k + 1], pos[k + 2]];
      const du = v3.sub(P(at((i + 1) % NU, j)), P(at((i - 1 + NU) % NU, j)));
      const dv = v3.sub(P(at(i, Math.min(NV, j + 1))), P(at(i, Math.max(0, j - 1))));
      let nn = normalFn ? normalFn(P(at(i, j))) : v3.norm(v3.cross(dv, du));
      if (Math.hypot(...v3.cross(dv, du)) < 1e-9) nn = v3.norm(v3.sub(P(at(i, j)), P(at(0, j === 0 ? 1 : NV - 1))));
      nor.set(nn, at(i, j));
      const sh = (.7 + .3 * (nn[1] * .5 + .5)) * (shadeFn ? shadeFn(j / NV) : 1); occ.set([sh, sh, sh], at(i, j));
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, M.attributes[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
    gl.bindBuffer(gl.ARRAY_BUFFER, M.attributes[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, nor);
    gl.bindBuffer(gl.ARRAY_BUFFER, M.attributes[3]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, occ);
  }
  // Torso: [z, centre y, half width, top, bottom].
  const TORSO = [[-1.88, 1.72, .03, .03, .03], [-1.7, 1.74, .66, .6, .58], [-1.3, 1.76, 1.02, .84, .92], [-.85, 1.78, 1.04, .82, .94], [-.25, 1.78, .96, .8, .9],
    [.35, 1.84, .98, .82, .94], [.85, 2.0, .9, .78, .88], [1.2, 2.28, .66, .62, .6], [1.42, 2.52, .46, .45, .42], [1.54, 2.68, .05, .05, .05]];
  const torsoMesh = gridMesh(56, 64, 20, 3, false);
  fillMesh(torsoMesh, (u, v) => {
    const [z, yc, rx, rt, rb] = catmull(TORSO, v), a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const sp = (x, e) => Math.sign(x) * Math.abs(x) ** e;
    return [rx * sp(s, .88), yc + sp(c, .9) * (rb + (rt - rb) * (.5 + .5 * c)), z];
  });
  function tubeFn(keys, radii) {
    let lv = -1, c, n1, n2, r;
    return (u, v) => {
      if (v !== lv) {
      lv = v; c = catmull(keys, v); const d = v3.norm(v3.sub(catmull(keys, Math.min(1, v + .01)), catmull(keys, Math.max(0, v - .01))));
      n1 = v3.norm(v3.cross(d, [1, 0, 0])); n2 = v3.cross(n1, d);
      const e = Math.min(v, 1 - v), cap = e < .08 ? Math.sqrt(1 - ((.08 - e) / .08) ** 2) : 1; r = catmull(radii.map(x => [x]), v)[0] * cap + .002; }
      const a = u * Math.PI * 2;
      return v3.add(c, v3.add(v3.mul(n1, r * Math.cos(a)), v3.mul(n2, r * Math.sin(a) * 1.04)));
    };
  }
  function ik(R, T, a, b, bend) {
    const dz = T[2] - R[2], dy = T[1] - R[1];
    const d = Math.max(Math.abs(a - b) + .001, Math.min(a + b - .001, Math.hypot(dz, dy)));
    const A = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)))) * bend;
    const ux = dz / Math.hypot(dz, dy), uy = dy / Math.hypot(dz, dy);
    const kz = ux * Math.cos(A) - uy * Math.sin(A), ky = ux * Math.sin(A) + uy * Math.cos(A);
    return [R[0] + (T[0] - R[0]) * a / (a + b), R[1] + ky * a, R[2] + kz * a];
  }
  const LEGS = [
    {side: -1, front: false, off: 0}, {side: -1, front: true, off: .25}, {side: 1, front: false, off: .5}, {side: 1, front: true, off: .75}
  ].map(l => Object.assign(l, {mesh: gridMesh(20, 36, 21, 4, true), paw: gridMesh(16, 12, 21, 4, true)}));
  const tailMesh = gridMesh(16, 36, 21, 5, true);
  const legShade = v => .78 + .22 * Math.min(1, v * 4);
  function bean(M, c, r) {
    fillMesh(M, (u, v) => { const a = u * Math.PI * 2, b = (v - .5) * Math.PI; return [c[0] + r[0] * Math.cos(b) * Math.sin(a), c[1] + r[1] * Math.sin(b) * -1, c[2] + r[2] * Math.cos(b) * Math.cos(a)]; },
      p => v3.norm([(p[0] - c[0]) / r[0] ** 2, (p[1] - c[1]) / r[1] ** 2, (p[2] - c[2]) / r[2] ** 2]));
  }
  function poseWalker(s) {
    const amt = s.stride || 0, SL = (s.strideLen || .75), run = s.run ? 1 : 0, ph = (s.gait || 0) / (Math.PI * 2), duty = run ? .45 : .62;
    for (const l of LEGS) {
      let u = ((ph + l.off) % 1 + 1) % 1, fz, fy = 0;
      if (u < duty) fz = SL / 2 - SL * u / duty;
      else { const k = (u - duty) / (1 - duty), e = k * k * (3 - 2 * k); fz = -SL / 2 + SL * e; fy = Math.sin(Math.PI * k) * (.17 + .1 * run); }
      const sx = l.side;
      if (l.front) {
        const R = [sx * .32, 1.38, .86], foot = [sx * .36, fy * amt, .98 + fz * amt], W = v3.add(foot, [0, .17, -.04]);
        const E = ik(R, W, .62, .64, -1);
        fillMesh(l.mesh, tubeFn([v3.add(R, [0, .6, -.06]), v3.add(R, [0, .3, -.03]), R, E, W, v3.add(foot, [0, .13, .06])], [.2, .3, .33, .29, .24, .22]), null, legShade);
        bean(l.paw, v3.add(foot, [0, .13, .12]), [.27, .14, .32]);
      } else {
        const R = [sx * .4, 1.36, -1.05], foot = [sx * .42, fy * amt, -1.1 + fz * amt], H = v3.add(foot, [0, .45, -.18]);
        const K = ik(R, H, .52, .52, 1);
        fillMesh(l.mesh, tubeFn([v3.add(R, [0, .6, .06]), v3.add(R, [0, .3, .03]), R, K, H, v3.add(foot, [0, .13, .02])], [.24, .36, .4, .33, .24, .21]), null, legShade);
        bean(l.paw, v3.add(foot, [0, .13, .1]), [.26, .14, .31]);
      }
    }
    const t = (s.time || 0), sw = s.tailSway || 0, lf = s.tailLift || 0, wv = k => Math.sin(t * 2.2 - k * 2.4) * .18 * k;
    const keys = [[0, 2.3, -1.5], [sw * .2 + wv(.2), 2.45, -1.85], [sw * .45 + wv(.45), 2.7 + lf * .2, -2.0], [sw * .7 + wv(.7), 3.42 + lf * .3, -2.13], [sw * .85 + wv(.85), 3.96 + lf * .3, -1.82], [sw + wv(1), 3.92 + lf * .3, -1.35]];
    fillMesh(tailMesh, tubeFn(keys, [.34, .38, .4, .4, .36, .29]));
  }
  const walker = [torsoMesh, ...LEGS.flatMap(l => [l.mesh, l.paw]), tailMesh];
  const mouth = fan([.32, .06, .09]), tongue = fan([.80, .42, .47]);
  const MOUTH_TOP = 3.53;
  function shapeFan(f, cx, cy, rx, ry, lift) {
    const P = f.pos; P[0] = cx; P[1] = cy; P[2] = surfaceZ(cx, cy) + lift;
    for (let i = 0; i <= SEG; i++) {
      const a = i / SEG * Math.PI * 2, x = cx + rx * Math.cos(a), y = cy + ry * Math.sin(a);
      P.set([x, y, surfaceZ(x, y) + lift], (i + 1) * 3);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, f.attributes[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, P);
  }

  gl.uniform1i(uni.skin, 0); gl.uniform1i(uni.lids, 1);
  let last = null, fb = null, fbTex = null, fbDepth = null, fbW = 0, fbH = 0;

  function layout(state) {
    const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const fit = Math.min(h * (state.size || .5) / 6, w * .82 / 3.6);
    return {w, h, d, fit, sx: 2 * fit / w, sy: 2 * fit / h, ox: (state.centerX ?? 0), oy: 1 - 2 * (state.feetY ?? .85)};
  }
  function setUniforms(s, L) {
    gl.uniform2f(uni.scale, L.sx, L.sy); gl.uniform2f(uni.offset, L.ox, L.oy);
    gl.uniform3f(uni.head, s.headYaw || 0, s.headPitch || 0, s.headRoll || 0);
    const wk = (s.walk || 0) > .5, ho = wk ? HEAD_OFF : [0, 0, 0]; gl.uniform3f(uni.headOff, ho[0], ho[1], ho[2]); gl.uniform1f(uni.walk, wk ? 1 : 0);
    for (const k of ['yaw','paw','wave','breathe','squash','lift','lean','earL','earR','tailSway','tailLift','posX']) gl.uniform1f(uni[k], s[k] || 0);
    gl.uniform1f(uni.expression, Math.max(0, Math.min(1, s.eyes || 0)));
    const t = s.tint || [1, 1, 1]; gl.uniform3f(uni.tint, t[0], t[1], t[2]);
  }
  function drawPart(part, picking, blush) {
    part.attributes.forEach((buf, i) => {
      if (attrib[i] < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(attrib[i]); gl.vertexAttribPointer(attrib[i], i === 2 ? 2 : 3, gl.FLOAT, false, 0, 0);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.elements);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, part.skin);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, part.lids);
    gl.uniform3fv(uni.base, part.color); gl.uniform1f(uni.part, part.rig);
    gl.uniform1f(uni.metal, part.metal); gl.uniform1f(uni.textured, part.textured);
    gl.uniform1f(uni.picking, picking ? 1 : 0); gl.uniform1f(uni.pickId, part.zone);
    gl.uniform1f(uni.blush, [1, 3, 4, 6].includes(part.rig) ? blush : 0);
    gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, 0);
  }
  function scene(s, picking) {
    const wk = (s.walk || 0) > .5;
    if (wk && !picking) poseWalker(s);
    const list = wk ? parts.filter(p => [1, 3, 4, 22, 23].includes(p.rig)).concat(walker) : parts.slice(), open = Math.max(0, Math.min(1, s.mouth || 0));
    if (open > .03) {
      const rx = .085 + .06 * open, ry = .02 + .15 * open, cy = MOUTH_TOP - .055 - ry;
      shapeFan(mouth, 0, cy, rx, ry, .022);
      list.push(mouth);
      if (open > .22) { shapeFan(tongue, 0, cy - ry * .42, rx * .62, ry * .48, .03); list.push(tongue); }
    }
    for (const part of list) drawPart(part, picking, s.blush || 0);
  }
  function draw(state) {
    last = state; const L = layout(state);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, L.w, L.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    setUniforms(state, L); scene(state, false);
  }
  // Render zone ids off-screen and read the pixel under the pointer.
  function pick(cssX, cssY) {
    if (!last) return 0;
    const L = layout(last);
    if (!fb || fbW !== L.w || fbH !== L.h) {
      fb = fb || gl.createFramebuffer(); fbTex = fbTex || gl.createTexture(); fbDepth = fbDepth || gl.createRenderbuffer();
      gl.bindTexture(gl.TEXTURE_2D, fbTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, L.w, L.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindRenderbuffer(gl.RENDERBUFFER, fbDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, L.w, L.h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fbTex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, fbDepth);
      fbW = L.w; fbH = L.h;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, L.w, L.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    setUniforms(last, L); scene(last, true);
    const px = new Uint8Array(4), x = Math.round(cssX * L.d), y = Math.round(L.h - cssY * L.d);
    // Sample a small cross so thin parts are easy to hit.
    let id = 0;
    for (const [dx, dy] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) {
      gl.readPixels(Math.max(0, Math.min(L.w - 1, x + dx)), Math.max(0, Math.min(L.h - 1, y + dy)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (px[0]) { id = px[0]; break; }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return ['none', 'head', 'ear', 'belly', 'paw', 'tail'][id] || 'none';
  }
  // Model point -> CSS pixels (applies head pose when head=true).
  function project(x, y, z, withHead = false, onFloor = false) {
    const s = last || {}, L = layout(s), rot = (a, b, t) => [Math.cos(t) * a - Math.sin(t) * b, Math.sin(t) * a + Math.cos(t) * b];
    const wk = (s.walk || 0) > .5;
    if (withHead) {
      let px = x, py = y - 2.95, pz = z;
      [px, py] = rot(px, py, s.headRoll || 0); [py, pz] = rot(py, pz, s.headPitch || 0); [px, pz] = rot(px, pz, s.headYaw || 0);
      x = px; y = py + 2.95; z = pz;
      if (wk) { x += HEAD_OFF[0]; y += HEAD_OFF[1]; z += HEAD_OFF[2]; }
    } else if (wk && !onFloor) { y = Math.min(y, 2.2); z += .8; }
    if (!onFloor) { y *= 1 - (s.squash || 0); [x, y] = rot(x, y, s.lean || 0); y += s.lift || 0; }
    [x, z] = rot(x, z, -(s.yaw || 0)); x += s.posX || 0; [y, z] = rot(y, z, -.038);
    const nx = x * L.sx + L.ox, ny = y * L.sy + L.oy;
    return {x: (nx + 1) / 2 * canvas.clientWidth, y: (1 - ny) / 2 * canvas.clientHeight, unit: L.fit / L.d};
  }
  return {draw, pick, project, ready, motion: model.extras};
}
