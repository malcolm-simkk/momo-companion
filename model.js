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
    uniform vec3 head;
    uniform float yaw,part,paw,wave,breathe,squash,lift,lean,earL,earR,tailSway,tailLift,stand,posX,gait,stride;
    varying vec2 tex;varying vec3 N;varying float shade;
    mat2 rot(float t){return mat2(cos(t),sin(t),-sin(t),cos(t));}
    // Four-legged pose: the torso tips forward around the rump until it is level.
    const vec2 PIV=vec2(1.,-.4);
    vec3 torso(vec3 p){p.yz=rot(stand*1.15)*(p.yz-PIV)+PIV;p.y+=stand*.95;return p;}
    void main(){
      vec3 p=position,n=normal;bool done=false;
      if(part==3.){vec2 b=vec2(-.82,4.1);p.xy=rot(earL*.7)*(p.xy-b)+b;n.xy=rot(earL*.7)*n.xy;}
      if(part==4.){vec2 b=vec2(.82,4.1);p.xy=rot(-earR*.7)*(p.xy-b)+b;n.xy=rot(-earR*.7)*n.xy;}
      if(part==2.||part==12.){
        float sd=part==2.?1.:-1.;
        if(part==2.){
          vec2 s=vec2(2.5,.45);float a=-paw*1.45;
          p.yz=rot(a)*(p.yz-s)+s;n.yz=rot(a)*n.yz;
          p.x+=max(paw-.55,0.)*.55;vec2 sx=vec2(.45,2.5);p.xy=rot(wave*.35)*(p.xy-sx)+sx;n.xy=rot(wave*.35)*n.xy;
        }
        vec3 S=vec3(.45*sd,2.5,.45),S2=torso(S);
        vec3 q=p-S;q.y*=mix(1.,(S2.y-.03)/2.22,stand);q.z+=q.y*.3*stand;
        float ph=gait+(part==2.?3.14159:0.),a=-stride*.42*sin(ph);
        q.yz=rot(a)*q.yz;n.yz=rot(a)*n.yz;
        p=S2+q;p.y+=max(0.,cos(ph))*.2*stride*smoothstep(1.2,.2,S2.y-p.y+1.);
        done=true;
      }
      if(part==10.||part==11.){
        float sd=part==10.?-1.:1.;
        vec3 top=vec3(.55*sd,1.95,-.3),H=torso(vec3(.55*sd,.62,-.72));
        float k=(H.y-.02)/1.85;vec3 q=(p-top)*vec3(1.,k,k);
        float ph=gait+(part==11.?0.:3.14159),a=-stride*.45*sin(ph);
        q.yz=rot(a)*q.yz;n.yz=rot(a)*n.yz;
        p=H+q*max(stand,.001);p.y+=max(0.,cos(ph))*.2*stride;
        done=true;
      }
      if(part==13.){
        vec3 B=torso(vec3(0.,.5,-1.05));float w=uv.y;
        vec3 q=p;q.xz=rot(tailSway*.6*w)*q.xz;q.yz=rot(-tailLift*.25*w)*q.yz;
        p=B+q*max(stand,.001);done=true;
      }
      if(part==9.){vec3 c=vec3(sign(p.x)*.78,.5,.25);p=c+(p-c)*(1.-stand*.97);}
      if(part==5.){vec3 b=vec3(-.33,.97,-1.22);p=b+(p-b)*(1.-stand*.98);
        float s=smoothstep(.42,1.,uv.y);s*=s;p.y+=tailLift*s*.95;p.x+=tailSway*s*.55;p.z+=tailLift*s*.25;}
      if(part==1.||part==3.||part==4.||part==6.){
        vec3 c=vec3(0.,2.95,0.);p-=c;
        p.xy=rot(head.z)*p.xy;n.xy=rot(head.z)*n.xy;
        p.yz=rot(head.y)*p.yz;n.yz=rot(head.y)*n.yz;
        p.xz=rot(head.x)*p.xz;n.xz=rot(head.x)*n.xz;
        p+=c;p.y+=breathe*.035;
        p+=torso(c)-c+stand*vec3(0.,.55,.15);
      }else if(!done){
        float w=smoothstep(.7,2.3,p.y)*(1.-smoothstep(2.7,3.3,p.y));
        p.xz*=1.+breathe*.03*w;
        p=torso(p);n.yz=rot(stand*1.15)*n.yz;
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
  const names = ['scale','offset','head','yaw','part','paw','wave','breathe','squash','lift','lean','earL','earR','tailSway','tailLift','stand','posX','gait','stride',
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
    if (/^Foreleg and paw -1/.test(name)) return 12;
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
  // Standing hind legs, folded away (scaled to nothing) while Momo sits.
  const furColor = parts.find(p => p.rig === 0 && !p.textured)?.color || [.25, .18, .17];
  function tube(keys, rad, x0, rig, zone) {
    const NV = 40, NU = 18;
    const cr = (a, i, t) => { const p0 = a[Math.max(i - 1, 0)], p1 = a[i], p2 = a[Math.min(i + 1, a.length - 1)], p3 = a[Math.min(i + 2, a.length - 1)];
      return p1.map((_, j) => .5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t * t * t)); };
    const at = v => { const s = v * (keys.length - 1), i = Math.min(Math.floor(s), keys.length - 2), t = s - i; return [...cr(keys, i, t), rad[i] + (rad[i + 1] - rad[i]) * t]; };
    const pos = [], nor = [], uvs = [], occ = [], idx = [];
    for (let j = 0; j <= NV; j++) {
      const v = j / NV, [y, z, r0] = at(v), [y2, z2] = at(Math.min(1, v + .01)), [y1, z1] = at(Math.max(0, v - .01));
      let ty = y2 - y1, tz = z2 - z1; const tl = Math.hypot(ty, tz) || 1; ty /= tl; tz /= tl;
      const r = r0 * Math.sqrt(Math.min(1, Math.min(v, 1 - v) * 9)) + .001;
      for (let i = 0; i <= NU; i++) {
        const a = i / NU * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), nx = s, ny = c * -tz, nz = c * ty;
        pos.push(x0 + r * nx * 1.05, y + r * ny, z + r * nz); nor.push(nx, ny, nz); uvs.push(i / NU, v);
        const shade = .8 + .2 * Math.min(1, v * 1.6); occ.push(shade, shade, shade);
      }
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    return {attributes: [new Float32Array(pos), new Float32Array(nor), new Float32Array(uvs), new Float32Array(occ)].map(d => buffer(d, gl.ARRAY_BUFFER)),
      elements: buffer(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER), count: idx.length, rig, zone, color: furColor, metal: 0, skin: white, lids: white, textured: 0};
  }
  const LEG = [[[1.95, -.3], [1.2, -.26], [.5, -.18], [.17, -.08], [.12, .2], [.16, .34]], [.4, .36, .28, .25, .25, .2]];
  const legs = [tube(...LEG, -.55, 10, 4), tube(...LEG, .55, 11, 4),
    tube([[0, 0], [.4, -.5], [1.1, -.78], [1.75, -.55], [1.95, -.12], [1.8, .1]], [.24, .22, .2, .18, .15, .1], 0, 13, 5)];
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
    for (const k of ['yaw','paw','wave','breathe','squash','lift','lean','earL','earR','tailSway','tailLift','stand','posX','gait','stride']) gl.uniform1f(uni[k], s[k] || 0);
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
    const list = (s.stand || 0) > .02 ? parts.concat(legs) : parts.slice(), open = Math.max(0, Math.min(1, s.mouth || 0));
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
    const st = s.stand || 0, torso = (y, z) => { let [a, b] = rot(y - 1, z + .4, st * 1.15); return [a + 1 + st * .95, b - .4]; };
    if (withHead) {
      let px = x, py = y - 2.95, pz = z;
      [px, py] = rot(px, py, s.headRoll || 0); [py, pz] = rot(py, pz, s.headPitch || 0); [px, pz] = rot(px, pz, s.headYaw || 0);
      const [ny, nz] = torso(2.95, 0);
      x = px; y = py + ny + st * .55; z = pz + nz + st * .15;
    } else if (!onFloor) [y, z] = torso(y, z);
    if (!onFloor) { y *= 1 - (s.squash || 0); [x, y] = rot(x, y, s.lean || 0); y += s.lift || 0; }
    [x, z] = rot(x, z, -(s.yaw || 0)); x += s.posX || 0; [y, z] = rot(y, z, -.038);
    const nx = x * L.sx + L.ox, ny = y * L.sy + L.oy;
    return {x: (nx + 1) / 2 * canvas.clientWidth, y: (1 - ny) / 2 * canvas.clientHeight, unit: L.fit / L.d};
  }
  return {draw, pick, project, ready};
}
