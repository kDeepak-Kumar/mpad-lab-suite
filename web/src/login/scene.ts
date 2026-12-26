import * as THREE from 'three';

/*
 * The sign-in page picture: a building goes up floor by floor while night turns to sunrise.
 * Loaded on its own after the form is on screen, so signing in never waits for it.
 */

export interface LoginScene {
  setName(n: string): void;
  idle(): void;
  press(): void;
  done(): void;
  destroy(): void;
}
interface View {
  dist: number;
  w: number;
  h: number;
  small: boolean;
  lite: boolean;
  settled: boolean;
}
interface Pointer {
  x: number;
  y: number;
  sx: number;
  sy: number;
  on: boolean;
}
interface Mood {
  busy: number;
  lit: number;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const out = (t: number) => 1 - Math.pow(1 - clamp(t), 4);
const soft = (t: number) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};

function build(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera, view: View, pt: Pointer, mood: Mood, tags: HTMLElement[]) {
  // fixed pseudo-random numbers, so every visit shows the same town
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  let busy = 0,
    lit = 0;
  const S = new THREE.Scene(),
    F = 11,
    FH = 1.5,
    BX = [-3.6, -1.2, 1.2, 3.6],
    BZ = [-2.3, 0, 2.3],
    TOP = F * FH;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  const fog = new THREE.Fog(0xe39a6d, 10, 100);
  S.fog = fog;
  // sky turns from night to sunrise
  const U = { k: { value: 0 }, tm: { value: 0 }, sun: { value: new THREE.Vector3(-0.19, 0.09, -1).normalize() } };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(400, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: U,
      vertexShader: 'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 v;uniform float k,tm;uniform vec3 sun;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
    float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
    void main(){vec3 d=normalize(v);float y=abs(d.y);
      vec3 n=mix(vec3(.045,.17,.19),vec3(.015,.07,.09),smoothstep(0.,.5,y));
      vec3 a=mix(vec3(.98,.60,.36),vec3(.80,.50,.38),smoothstep(0.,.1,y));a=mix(a,vec3(.27,.46,.46),smoothstep(.06,.26,y));a=mix(a,vec3(.05,.23,.26),smoothstep(.2,.62,y));
      vec3 c=mix(n,a,k);vec3 e=vec3(d.x,y,d.z);float s=distance(e,sun);
      c+=k*vec3(1.,.46,.2)*(.55*exp(-s*s*22.)+.25*exp(-s*3.));vec2 q=vec2(atan(d.x,-d.z)*5.+tm*.012,y*30.);float cl=ns(q)*.55+ns(q*2.3+4.)*.3+ns(q*5.1)*.15;cl=smoothstep(.5,.8,cl)*smoothstep(.02,.1,y)*(1.-smoothstep(.32,.6,y));
      c+=(1.-k)*step(.9975,h(floor(vec2(atan(d.x,-d.z)*420.,d.y*420.))))*smoothstep(.06,.25,d.y)*.7;c=mix(c,vec3(1.,.93,.78),k*smoothstep(.074,.07,s));
      c=mix(c,mix(c*1.25,vec3(1.,.74,.56),k*.9),cl*mix(.35,.62,k));c+=(h(gl_FragCoord.xy)-.5)*.014;gl_FragColor=vec4(c,1.);}`,
    }),
  );
  dome.renderOrder = 2;
  S.add(dome);
  const std = (color: number, x?: object) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...x }),
    unit = new THREE.BoxGeometry(1, 1, 1),
    sets: THREE.InstancedMesh[] = [];
  const inst = (n: number, mat: THREE.Material, shadow = true) => {
    const m = new THREE.InstancedMesh(unit, mat, n);
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = shadow;
    S.add(m);
    sets.push(m);
    return m;
  };
  const conc = std(0xc9c2b8),
    slab = inst(F + 1, conc),
    colm = inst(F * 12, conc),
    lift = inst(F, std(0xa8a199)),
    bar = inst(48, std(0x9a4a24, { roughness: 0.6 }), false);
  const glow = inst(F, new THREE.MeshBasicMaterial({ color: 0xffffff }), false),
    GF = 8,
    pan: { f: number; x: number; z: number; w: number; d: number; r: number }[] = [],
    draw = (w: number, h: number, f: (g: CanvasRenderingContext2D) => void) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      f(c.getContext('2d')!);
      const x = new THREE.CanvasTexture(c);
      x.anisotropy = 4;
      return x;
    };
  const frame = draw(128, 96, (g) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 128, 96);
    g.fillStyle = '#4a5654';
    g.fillRect(0, 0, 128, 5);
    g.fillRect(0, 91, 128, 5);
    g.fillRect(0, 0, 4, 96);
    g.fillRect(124, 0, 4, 96);
    g.fillRect(62, 0, 4, 96);
    g.fillRect(0, 64, 128, 3);
  });
  const wins: number[][] = [];
  for (let y = 0; y < 14; y++) for (let x = 0; x < 6; x++) wins.push([6 + x * 20, 8 + y * 18, rnd()]);
  const cityMap = draw(128, 256, (g) => {
      g.fillStyle = '#fff';
      g.fillRect(0, 0, 128, 256);
      wins.forEach(([x, y, r]) => {
        g.fillStyle = r > 0.5 ? '#8c9c9b' : '#a9b5b2';
        g.fillRect(x, y, 13, 10);
      });
    }),
    cityLit = draw(128, 256, (g) => {
      g.fillStyle = '#000';
      g.fillRect(0, 0, 128, 256);
      wins.forEach(([x, y, r]) => {
        if (r > 0.58) {
          g.fillStyle = r > 0.8 ? '#ffcf8f' : '#b9824d';
          g.fillRect(x, y, 13, 10);
        }
      });
    });
  for (let f = 0; f < GF; f++) {
    for (let i = 0; i < 3; i++) for (const z of [1, -1]) pan.push({ f, x: -2.4 + i * 2.4, z: z * 2.32, w: 2.1, d: 0.06, r: rnd() });
    for (let i = 0; i < 2; i++) for (const x of [1, -1]) pan.push({ f, x: x * 3.62, z: -1.15 + i * 2.3, w: 0.06, d: 2, r: rnd() });
  }
  const glass = inst(pan.length, new THREE.MeshStandardMaterial({ color: 0xffffff, map: frame, roughness: 0.22, metalness: 0.35 }), false),
    C = new THREE.Color(),
    dark = new THREE.Color(0x0d2f33),
    warm = new THREE.Color(0xffc27d);
  const paintC = (m: THREE.InstancedMesh, i: number, c: THREE.Color) => m.setColorAt(i, c);
  for (let i = 0; i < pan.length; i++) paintC(glass, i, dark);
  for (let i = 0; i < F; i++) paintC(glow, i, warm);
  const near = std(0x1a4042, { map: cityMap, emissive: 0xffffff, emissiveMap: cityLit }),
    CN = 84,
    city = inst(CN, near, false);
  const D = new THREE.Object3D(),
    live = new Set<THREE.InstancedMesh>();
  let fixed = false,
    was = 0;
  // after the building is finished only the moving parts are recalculated
  const put = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, a: number, b: number, c: number) => {
    if (fixed && !live.has(m)) return;
    D.position.set(x, y, z);
    D.scale.set(Math.max(a, 1e-4), Math.max(b, 1e-4), Math.max(c, 1e-4));
    D.updateMatrix();
    m.setMatrixAt(i, D.matrix);
  };
  // streets run every 30 across and 26 deep; nothing is placed on them
  const road = (x: number, z: number, m: number) => Math.abs(((((x - 13) % 30) + 45) % 30) - 15) < m || Math.abs(((((z - 10.2) % 26) + 39) % 26) - 13) < m;
  const spread = <T>(n: number, a: number, b: number, m: number, f: (d: number) => T) => {
    const l: (T & { x: number; z: number })[] = [];
    for (let i = 0; l.length < n && i < 4000; i++) {
      const q = 0.45 + (rnd() - 0.5) * 3.5,
        d = a + rnd() * (b - a),
        x = Math.sin(q + Math.PI) * d,
        z = Math.cos(q + Math.PI) * d;
      if (!road(x, z, m) && !l.some((o) => Math.hypot(o.x - x, o.z - z) < m * 1.1)) l.push({ x, z, ...f(d) });
    }
    return l;
  };
  const town = spread(CN, 34, 125, 4.4, (d) => ({ h: (d < 55 ? 1.6 : 4) + rnd() * rnd() * (d < 55 ? 5 : 24), w: 3 + rnd() * 2.6 }));
  // draws all equal parts of a group in one go
  const bake = (g: THREE.Group, ...keep: THREE.Mesh[]) => {
    const by = new Map<string, THREE.Mesh[]>();
    for (const o of g.children)
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && !keep.includes(o)) {
        const k = o.geometry.uuid + (o.material as THREE.Material).uuid;
        by.set(k, [...(by.get(k) ?? []), o]);
      }
    by.forEach((l) => {
      if (l.length < 2) return;
      const m = new THREE.InstancedMesh(l[0].geometry, l[0].material, l.length);
      l.forEach((o, i) => {
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        g.remove(o);
      });
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      g.add(m);
    });
  };
  // tower crane
  const crane = new THREE.Group(),
    jib = new THREE.Group(),
    yel = std(0xf08a3c, { roughness: 0.6 }),
    box = (g: THREE.Group, x: number, y: number, z: number, a: number, b: number, c: number, rz = 0, mt = yel) => {
      const o = new THREE.Mesh(unit, mt);
      o.position.set(x, y, z);
      o.scale.set(a, b, c);
      o.rotation.z = rz;
      o.castShadow = true;
      g.add(o);
      return o;
    };
  const MH = TOP + 4.3;
  for (const x of [-0.35, 0.35]) for (const z of [-0.35, 0.35]) box(crane, x, MH / 2, z, 0.1, MH, 0.1);
  for (let y = 0.5; y < MH; y += 1) {
    for (const z of [-0.35, 0.35]) box(crane, 0, y, z, 0.06, 1.2, 0.06, (y % 2 < 1 ? 1 : -1) * 0.62);
    for (const x of [-0.35, 0.35]) box(crane, x, y, 0, 0.06, 0.06, 0.7);
  }
  jib.position.y = MH;
  crane.add(jib);
  box(jib, 0, 0.4, 0, 0.9, 0.9, 0.9);
  box(jib, 0, 1.7, 0, 0.14, 2.6, 0.14);
  for (const z of [-0.3, 0.3]) box(jib, 3.4, 0.3, z, 14.6, 0.09, 0.09);
  box(jib, 4, 1, 0, 12.4, 0.09, 0.09);
  for (let x = -1.8; x < 10; x += 0.8) box(jib, x + 0.4, 0.65, 0, 0.05, 1.05, 0.05, (Math.round(x / 0.8) % 2 ? 1 : -1) * 0.85);
  box(jib, -3.4, 0.1, 0, 1.1, 1.2, 0.9, 0, conc);
  box(jib, 5, 2, 0, 10.1, 0.04, 0.04, -0.2);
  box(jib, -1.8, 1.7, 0, 3.9, 0.04, 0.04, 0.6);
  const rope = box(jib, 6, -2, 0, 0.05, 4, 0.05),
    load = box(jib, 6, -4, 0, 1.9, 0.18, 1, 0, conc);
  crane.position.set(6.2, 0, -1.6);
  S.add(crane);
  bake(crane);
  bake(jib, rope, load);
  const W = { tm: { value: 0 }, k: { value: 0 }, sd: { value: new THREE.Vector3() }, cp: { value: cam.position } };
  const land = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.ShaderMaterial({
      uniforms: W,
      vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
      fragmentShader: `varying vec3 w;uniform float k;uniform vec3 sd,cp;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
      float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){vec2 p=w.xz;float r=distance(p,cp.xz),aa=.02+r*.0022;
      vec2 q=abs(vec2(mod(p.x-13.+15.,30.)-15.,mod(p.y-10.2+13.,26.)-13.));float e=min(q.x,q.y),x=max(q.x,q.y);
      float g=ns(p*.22)*.6+ns(p*1.3)*.3+ns(p*5.)*.1*smoothstep(90.,20.,r);
      vec3 c=mix(vec3(.26,.27,.20),vec3(.40,.33,.24),smoothstep(.3,.72,g)); // grass and bare earth
      c=mix(vec3(.47,.44,.39),c,smoothstep(2.1-aa,2.1+aa,e)); // footpath
      vec3 t=vec3(.17,.20,.205)+(g-.5)*.03;float along=q.x<q.y?p.y:p.x;
      float line=(1.-smoothstep(.05,.05+aa,e))*step(.45,fract(along*.42))*smoothstep(1.7,1.9,x)*smoothstep(110.,45.,r);t=mix(t,vec3(.86,.80,.68),line*.8);
      c=mix(t,c,smoothstep(1.7-aa,1.7+aa,e));
      float s=max(dot(normalize(p-cp.xz),normalize(sd.xz)),0.);
      c*=mix(vec3(.16,.34,.37),mix(vec3(.80,.84,.86),vec3(1.25,1.02,.80),pow(s,6.)*smoothstep(20.,70.,r)),k);
      vec3 hz=mix(vec3(.045,.17,.19),vec3(.95,.60,.38),k);c=mix(c,hz,smoothstep(38.,190.,r)*.94);gl_FragColor=vec4(c,1.);}`,
    }),
  );
  land.rotation.x = -Math.PI / 2;
  land.position.y = -0.14;
  land.renderOrder = 1;
  S.add(land);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.34, color: 0x06181a }));
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = -0.12;
  shade.receiveShadow = true;
  S.add(shade);
  // ---- the site: ground, fence, trees, mixer truck, bar stack and a row of test cubes
  const solo = (n: number, mat: THREE.Material, geo: THREE.BufferGeometry = unit) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    S.add(m);
    return m;
  };
  const site = new THREE.Group(),
    earth = std(0x4d3524),
    blk = std(0x15191a),
    org = std(0xd9551a),
    teal = std(0x0e5a5a);
  S.add(site);
  box(site, 0.6, -0.2, 0.3, 18.6, 0.46, 13.4, 0, earth);
  box(site, 0.6, -0.24, 0.3, 19, 0.42, 13.8, 0, std(0x7d766c));
  const fence = solo(34, teal),
    fp: number[][] = [];
  for (let i = 0; i < 20; i++) fp.push([-8.2 + i * 0.93, -6.1, 0.86, 0.05]);
  for (let i = 0; i < 14; i++) fp.push([-8.5, -5.6 + i * 0.93, 0.05, 0.86]);
  fp.forEach(([x, z, a, b], i) => put(fence, i, x, 0.48, z, a, 0.9, b));
  const leaf = solo(15, std(0x2d6a3a), new THREE.IcosahedronGeometry(0.5, 1)),
    trunk = solo(5, std(0x4a2f1c));
  [
    [-7.4, -4.6],
    [-7.6, -2.2],
    [-7.3, 5.6],
    [8.9, 5.9],
    [9, 3.6],
  ].forEach(([x, z], i) => {
    put(trunk, i, x, 0.4, z, 0.1, 0.9, 0.1);
    for (let j = 0; j < 3; j++) put(leaf, i * 3 + j, x + (j - 1) * 0.28, 1.15 + (j === 1 ? 0.42 : 0), z + (j - 1) * 0.12, 1.15 - j * 0.08, 1.05, 1.1);
  });
  // street trees, lamps and moving traffic
  const green = spread(46, 17, 60, 2.7, () => ({ s: 0.8 + rnd() * 0.7 })),
    tl = solo(46, std(0x2b5c38), new THREE.IcosahedronGeometry(0.8, 1)),
    tt = solo(46, std(0x3d2919));
  green.forEach((o, i) => {
    put(tl, i, o.x, 1.5 * o.s, o.z, 1.2 * o.s, 1.35 * o.s, 1.2 * o.s);
    put(tt, i, o.x, 0.4 * o.s, o.z, 0.12, 1.1 * o.s, 0.12);
  });
  const lp: number[][] = [];
  for (let i = 0; i < 9; i++) lp.push([-14 + i * 4.6 - 0.6, 7.75]);
  for (let i = 0; i < 6; i++) lp.push([10.75, 5 - i * 4.6]);
  const post = solo(lp.length, std(0x24393a)),
    bulb = solo(lp.length, new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), new THREE.SphereGeometry(0.13, 8, 6));
  bulb.castShadow = false;
  lp.forEach(([x, z], i) => {
    put(post, i, x, 0.85, z, 0.07, 2, 0.07);
    put(bulb, i, x, 1.9, z, 1, 1, 1);
  });
  const CARS = 8,
    car = solo(CARS, std(0xffffff, { roughness: 0.4 })),
    roof = solo(CARS, std(0x0c2629, { roughness: 0.2 })),
    beam = solo(CARS * 2, new THREE.MeshBasicMaterial({ color: 0xfff0cf }));
  beam.castShadow = false;
  [0xd9551a, 0xd8d2c8, 0x0e5a5a, 0xc9a23a, 0x33474a, 0xb9c4c2, 0x8f2f1c, 0xe6e0d4].forEach((h, i) => car.setColorAt(i, new THREE.Color(h)));
  const truck = new THREE.Group();
  site.add(truck);
  truck.position.set(-4.7, 0.03, 5);
  truck.rotation.y = 0.12;
  box(truck, 0, 0.42, 0, 3.6, 0.16, 0.8, 0, blk);
  box(truck, -1.45, 0.88, 0, 0.8, 0.95, 0.95, 0, org);
  box(truck, -1.6, 1.08, 0, 0.56, 0.36, 0.97, 0, std(0x0c2629, { roughness: 0.2 }));
  box(truck, 1.5, 0.7, 0, 0.12, 0.9, 0.7, 0, blk);
  const drum = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.62, 1.9, 20),
    new THREE.MeshStandardMaterial({
      roughness: 0.6,
      map: draw(128, 64, (g) => {
        g.fillStyle = '#efeae2';
        g.fillRect(0, 0, 128, 64);
        g.fillStyle = '#e0682a';
        for (let i = -1; i < 3; i++) {
          g.beginPath();
          g.moveTo(i * 64, 64);
          g.lineTo(i * 64 + 18, 64);
          g.lineTo(i * 64 + 82, 0);
          g.lineTo(i * 64 + 64, 0);
          g.fill();
        }
      }),
    }),
  );
  const dg = new THREE.Group();
  dg.position.set(0.35, 1.12, 0);
  dg.rotation.z = -1.32;
  dg.add(drum);
  drum.castShadow = true;
  truck.add(dg);
  const wh = new THREE.CylinderGeometry(0.27, 0.27, 0.16, 18);
  wh.rotateX(Math.PI / 2);
  for (const x of [-1.35, 0.55, 1.2])
    for (const z of [-0.42, 0.42]) {
      const o = new THREE.Mesh(wh, blk);
      o.position.set(x, 0.27, z);
      truck.add(o);
    }
  const stack = solo(14, std(0x7d3a1c));
  for (let i = 0; i < 14; i++) put(stack, i, 3.4, 0.12 + Math.floor(i / 5) * 0.12, 5.2 + (i % 5) * 0.12, 3.4, 0.07, 0.07);
  const cubes = solo(9, conc);
  for (let i = 0; i < 9; i++) put(cubes, i, -0.4 + (i % 5) * 0.46 + (i > 4 ? 0.23 : 0), i > 4 ? 0.6 : 0.24, 5.6, 0.36, 0.36, 0.36);
  // scaffold on the side, guard rails on the open floors, a lift on the outside
  const grey = std(0x9aa3a2, { roughness: 0.5 }),
    pole = solo(8 * 10, grey),
    deck = solo(8, std(0x8a5a30)),
    brace = solo(8 * 4, grey),
    rail = solo(24, org);
  const hoist = new THREE.Group();
  S.add(hoist);
  const HX = -4.75,
    mastH = TOP * 0.86,
    ladder = solo(26, grey),
    cab = box(hoist, HX - 0.02, 1, 1.2, 0.85, 1.05, 0.95, 0, org);
  for (const z of [-0.16, 0.16]) box(hoist, HX, mastH / 2, 1.2 + z, 0.07, mastH, 0.07, 0, grey);
  // people at work
  const men = [
      [-2.2, 9, 1.9],
      [0.4, 9, 1.8],
      [2.9, 10, 2],
      [-1, 11, 0.6],
      [1.9, 11, -0.4],
      [-2.4, 0, 4.3],
      [0.9, 0, 4.9],
      [5.2, 0, 3.9],
    ],
    body = solo(men.length, std(0xff6a1e, { emissive: 0x401200 })),
    legs = solo(men.length, std(0x1b2c3a)),
    hat = solo(men.length, std(0xf4efe2), new THREE.SphereGeometry(0.5, 10, 8));
  // rooftop sign with the company name; its letters switch on one by one
  const sc = document.createElement('canvas');
  sc.width = 1536;
  sc.height = 256;
  const sg = sc.getContext('2d')!,
    stx = new THREE.CanvasTexture(sc);
  stx.anisotropy = 8;
  stx.encoding = THREE.sRGBEncoding;
  let shown = -1,
    name = '';
  const signText = (n: number) => {
    shown = n;
    sg.clearRect(0, 0, 1536, 256);
    sg.font = '600 212px "Outfit Variable", Outfit, "Inter Variable", sans-serif';
    if (!name) {
      stx.needsUpdate = true;
      return;
    }
    sg.textBaseline = 'middle';
    const gap = 8,
      w = [...name].map((c) => sg.measureText(c).width + gap),
      sum = w.reduce((a, b) => a + b) - gap,
      fit = Math.min(1, 1460 / sum);
    let x = 0;
    sg.save();
    sg.translate((1536 - sum * fit) / 2, 138);
    sg.scale(fit, fit);
    [...name].forEach((c, i) => {
      sg.fillStyle = i < n ? '#fffaf0' : '#3a4a4a';
      sg.fillText(c, x, 0);
      x += w[i];
    });
    sg.restore();
    stx.needsUpdate = true;
  };
  const sign = new THREE.Group(),
    SY = TOP + 1.95;
  S.add(sign);
  const board = std(0x0a2224);
  box(sign, 0, SY, 2.62, 9.4, 1.62, 0.12, 0, board);
  for (const y of [-0.84, 0.84]) box(sign, 0, SY + y, 2.64, 9.6, 0.07, 0.2, 0, org);
  for (const x of [-3.6, -1.2, 1.2, 3.6]) {
    box(sign, x, TOP + 0.75, 2.5, 0.12, 1.4, 0.12, 0, grey);
    const o = box(sign, x, TOP + 1.1, 1.9, 0.08, 2.1, 0.08, 0, grey);
    o.rotation.x = 0.62;
  }
  const face = new THREE.Mesh(new THREE.PlaneGeometry(9.1, 9.1 / 6), new THREE.MeshBasicMaterial({ map: stx, transparent: true, fog: false }));
  face.position.set(0, SY, 2.7);
  sign.add(face);
  // blinking lamp and driver's cab on the crane, birds crossing the sun
  const red = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff3b20, fog: false }));
  red.position.y = 3.1;
  jib.add(red);
  box(jib, 0.75, -0.15, 0.35, 0.7, 0.75, 0.6, 0, std(0x0c2629, { roughness: 0.2 }));
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, -1, 0.0, -0.25, -0.35, 0, 0.25, 0, 0, 0, 1, 0, -0.25, 0.35, 0, 0.25]), 3));
  const birds = Array.from({ length: 7 }, (_, i) => {
    const o = new THREE.Mesh(bg.clone(), new THREE.MeshBasicMaterial({ color: 0x0c2a2c, side: THREE.DoubleSide, fog: false }));
    o.userData = { x: rnd() * 9, y: rnd() * 3.4, z: rnd() * 5, p: i * 1.7 };
    S.add(o);
    return o;
  });
  // dust in the light
  const P = new Float32Array(420);
  for (let i = 0; i < 140; i++) {
    P[i * 3] = (rnd() - 0.5) * 34;
    P[i * 3 + 1] = rnd() * 22;
    P[i * 3 + 2] = (rnd() - 0.5) * 22;
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(P, 3));
  const dust = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffd9b0, size: 0.09, transparent: true, opacity: 0, depthWrite: false }));
  S.add(dust);
  const hemi = new THREE.HemisphereLight(0xa9d4d2, 0x5a3a28, 0.3),
    sun = new THREE.DirectionalLight(0xffb27a, 0),
    fill = new THREE.DirectionalLight(0x9fd0d4, 0.3);
  sun.position.set(-16, 13, -9);
  fill.position.set(9, 12, 18);
  const key = new THREE.DirectionalLight(0xffc08d, 0);
  key.position.set(-18, 14, 12);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -15, right: 15, top: 20, bottom: -12, near: 1, far: 70 });
  key.shadow.bias = -0.0008;
  S.add(hemi, sun, fill, key);
  live.add(car).add(roof).add(beam).add(legs).add(body).add(hat);
  bake(site);
  bake(truck);
  bake(hoist, cab);
  bake(sign, face);
  if (view.lite) {
    r.shadowMap.enabled = false;
  }
  const fogN = new THREE.Color(0x06191c),
    fogD = new THREE.Color(0xe39a6d),
    spot = [
      [3.6, TOP - FH * 0.5, 2.4],
      [-3.75, FH * 6.1, 2.4],
      [-6.6, 0.1, 6.4],
    ].map((v) => new THREE.Vector3(...v)),
    v = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0),
    T0 = 0.25,
    GAP = 0.19;
  const setName = (n: string) => {
    name = n;
    return document.fonts
      .load('600 100px "Outfit Variable"')
      .catch(() => undefined)
      .then(() => signText(Math.max(0, shown)));
  };
  const step = (t: number, dt: number) => {
    fixed = was > 7.6 && t > 7.6;
    was = t;
    view.settled = fixed;
    r.shadowMap.autoUpdate = !fixed;
    if (fixed && !view.lite && Math.floor(t * 8) !== Math.floor((t - dt) * 8)) r.shadowMap.needsUpdate = true;
    busy = mix(busy, mood.busy, 1 - Math.exp(-dt * 5));
    lit = mix(lit, mood.lit, 1 - Math.exp(-dt * 2.4));
    const dawn = soft((t - 0.5) / 3.4);
    U.k.value = W.k.value = dawn;
    U.tm.value = W.tm.value = t;
    near.emissiveIntensity = mix(0.9, 0.0, dawn);
    U.sun.value.set(mix(-0.07, -0.19, clamp((view.w / view.h - 0.5) / 0.9)), mix(-0.12, view.w < 900 ? 0.03 : 0.13, out((t - 0.7) / 4)), -1).normalize();
    hemi.intensity = mix(0.3, 0.62, dawn);
    sun.intensity = dawn * 1.5;
    key.intensity = dawn * 0.95;
    fog.color.copy(fogN).lerp(fogD, dawn);
    fog.near = view.dist * 0.85;
    fog.far = view.dist + 120;
    const idle = Math.max(0, t - 4),
      az = 0.62 + Math.sin(idle * 0.16) * 0.16 + pt.sx * 0.2 - (1 - out(t / 4)) * 0.95,
      d = view.dist * mix(0.72, 1, soft(t / 3.6)) * (1 - lit * 0.1),
      ty = mix(3.2, 8.6, soft(t / 3.2));
    cam.position.set(Math.sin(az) * d, mix(2, 6.4, soft(t / 3.4)) + pt.sy * 1.6, Math.cos(az) * d);
    cam.lookAt(0, ty, 0);
    cam.updateMatrixWorld();
    // the sun and town stay behind the building while the view turns
    dome.rotation.y = az * 0.94;
    dome.position.copy(cam.position).setY(0);
    W.sd.value.copy(U.sun.value).applyAxisAngle(Y, dome.rotation.y);
    town.forEach((b, i) => put(city, i, b.x, b.h / 2 - 0.2, b.z, b.w, b.h, b.w));
    put(slab, F, 0, 0.05, 0, 9.2, 0.14, 6.4);
    const sweep = ((t - 4.2) * (3.2 + busy * 13)) % (F + 7),
      lamp: number[] = [];
    for (let f = 0; f < F; f++) {
      const s = t - T0 - f * GAP,
        g = out(s / 0.55),
        l = out((s - 0.22) / 0.75),
        y = f * FH;
      let k = 0;
      for (const x of BX) for (const z of BZ) put(colm, f * 12 + k++, x, y + (FH * g) / 2, z, g ? 0.26 : 0, FH * g, g ? 0.26 : 0);
      put(lift, f, 1.2, y + (FH * g) / 2, -1.1, 1.9 * Math.min(1, g * 9), FH * g, 1.7 * Math.min(1, g * 9));
      put(slab, f, 0, y + FH + (1 - l) * 3.4, 0, 8 * l, 0.2, 5.4 * l);
      put(glow, f, 0, y + FH - 0.13 + (1 - l) * 3.4, 0, 8.05 * l, 0.055, 5.45 * l);
      let e = Math.exp(-Math.max(0, s - 0.7) * 1.6) * (s > 0.3 ? 1 : 0);
      if (t > 4.2) e = Math.max(e, Math.exp(-Math.pow(f - sweep, 2) * 0.7));
      lamp[f] = e = Math.max(e, lit);
      paintC(glow, f, C.setRGB(mix(0.3, 1, e), mix(0.27, 0.62, e), mix(0.24, 0.28, e)));
    }
    pan.forEach((q, i) => {
      const e = out((t - T0 - q.f * GAP - 0.95 - q.r * 0.5) / 0.7),
        on = Math.max(q.r > 0.62 ? 0.85 : q.r * 0.12, lit * (0.7 + q.r * 0.3), lamp[q.f] * 0.35) * soft((t - 1.6 - q.r * 1.6) / 0.5);
      put(glass, i, q.x, q.f * FH + 0.1 + (1.26 * e) / 2, q.z, q.w * (e > 0 ? 1 : 0), 1.26 * e, q.d * (e > 0 ? 1 : 0));
      paintC(
        glass,
        i,
        C.copy(dark)
          .lerp(warm, on)
          .multiplyScalar(1 + on * 0.9),
      );
    });
    const rb = out((t - T0 - F * GAP - 0.3) / 0.8);
    let k = 0;
    for (const x of BX)
      for (const z of BZ)
        for (const o of [
          [-0.08, -0.08],
          [0.08, -0.08],
          [-0.08, 0.08],
          [0.08, 0.08],
        ])
          put(bar, k++, x + o[0], TOP + 0.55 * rb, z + o[1], rb ? 0.045 : 0, 1.1 * rb, rb ? 0.045 : 0);
    for (const m of sets) {
      if (!fixed) m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    for (let f = 0; f < 8; f++) {
      const e = out((t - T0 - f * GAP - 0.55) / 0.6),
        y = f * FH,
        on = e > 0 ? 1 : 0;
      let j = 0;
      for (const x of [4.3, 5]) for (let z = 0; z < 5; z++) put(pole, f * 10 + j++, x, y + (FH * e) / 2, -2.5 + z * 1.25, 0.06 * on, FH * e, 0.06 * on);
      put(deck, f, 4.65, y + FH - 0.03, 0, 0.72 * e, 0.06, 5.2 * e);
      for (let i = 0; i < 4; i++) put(brace, f * 4 + i, 5.03, y + (i < 2 ? 0.95 : 0.55), -1.25 + (i % 2) * 2.5, 0.04 * on, 0.04 * on, 2.5 * e);
    }
    for (let f = 0; f < 3; f++) {
      const e = out((t - T0 - (8 + f) * GAP - 0.9) / 0.6),
        y = (9 + f) * FH,
        on = e > 0 ? 1 : 0;
      let j = f * 8;
      for (const h of [0.32, 0.6]) {
        for (const z of [-2.62, 2.62]) put(rail, j++, 0, y + h, z, 7.9 * e, 0.045 * on, 0.045 * on);
        for (const x of [-3.92, 3.92]) put(rail, j++, x, y + h, 0, 0.045 * on, 0.045 * on, 5.3 * e);
      }
    }
    const hu = out((t - 0.5) / 2);
    hoist.scale.y = Math.max(0.001, hu);
    for (let i = 0; i < 26; i++) put(ladder, i, HX, ((i + 0.5) / 26) * mastH * hu, 1.2, 0.05, 0.05, 0.34);
    cab.position.y = mix(0.7, mastH - 1, soft(0.5 - 0.5 * Math.cos(Math.max(0, t - 2) * 0.42)));
    men.forEach(([x, f, z], i) => {
      const e = out((t - T0 - f * GAP - 1.3) / 0.5),
        y = f * FH + (f ? 0.1 : 0.03),
        s = 0.95,
        mx = x + Math.sin(t * 0.35 + i * 2) * 0.28;
      put(legs, i, mx, y + 0.17 * s, z, 0.15 * e, 0.34 * s * e, 0.13 * e);
      put(body, i, mx, y + 0.5 * s, z, 0.23 * e, 0.34 * s * e, 0.17 * e);
      put(hat, i, mx, y + 0.78 * s, z, 0.21 * e, 0.2 * e, 0.21 * e);
    });
    for (const m of fixed ? [car, roof, beam, legs, body, hat] : [car, roof, beam, pole, deck, brace, rail, ladder, legs, body, hat]) m.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < CARS; i++) {
      const o = i % 2 ? 1 : -1,
        front = i < 5,
        u = ((((t * (2.1 + (i % 3) * 0.35) * o + i * 17.3) % 90) + 90) % 90) - 45,
        la = o * 0.82;
      const X = front ? u : 13 - la,
        Z = front ? 10.2 + la : u,
        L = (m: THREE.InstancedMesh, j: number, dx: number, y: number, dz: number, a: number, b: number, c: number) =>
          front ? put(m, j, X + dx, y, Z + dz, a, b, c) : put(m, j, X + dz, y, Z + dx, c, b, a);
      L(car, i, 0, 0.22, 0, 1.7, 0.36, 0.76);
      L(roof, i, -0.1 * o, 0.5, 0, 0.95, 0.28, 0.66);
      L(beam, i * 2, 0.86 * o, 0.24, 0.24, 0.05, 0.1, 0.15);
      L(beam, i * 2 + 1, 0.86 * o, 0.24, -0.24, 0.05, 0.1, 0.15);
    }
    drum.rotation.y = t * 0.9;
    red.visible = t % 1.6 < 0.9;
    const su = out((t - T0 - F * GAP - 0.35) / 0.8);
    sign.scale.y = 1;
    sign.position.y = (1 - su) * 6;
    sign.visible = su > 0;
    const nl = Math.round(clamp((t - 3.35) / 1.1) * name.length);
    if (nl !== shown) signText(nl);
    birds.forEach((o, i) => {
      const u = o.userData,
        c = ((t * 0.9 + u.x) % 46) - 26,
        s = Math.sin(az),
        q = Math.cos(az),
        z = -14 - u.z;
      o.position.set(c * q + z * s, 15 + u.y + Math.sin(t * 0.5 + u.p) * 0.4, -c * s + z * q);
      o.rotation.y = az + 1.3;
      o.scale.setScalar(0.42 * dawn);
      const a = o.geometry.attributes.position as THREE.BufferAttribute,
        fl = Math.sin(t * 7 + u.p) * 0.45;
      a.setY(1, fl);
      a.setY(4, fl);
      a.needsUpdate = true;
    });
    const up = out((t - 0.1) / 2.3);
    crane.scale.y = Math.max(0.001, up);
    const a = 2.55 + Math.sin(t * 0.22) * 0.42 - (1 - out(t / 3.4)) * 1.8;
    jib.rotation.y = a;
    const drop = 3.4 + Math.sin(t * 0.5) * 0.6;
    rope.position.y = -drop / 2;
    rope.scale.y = drop;
    load.position.y = -drop;
    dust.position.y = Math.sin(t * 0.12) * 2;
    dust.rotation.y = t * 0.02;
    dust.material.opacity = dawn * 0.55;
    tags.forEach((el, i) => {
      v.copy(spot[i]).project(cam);
      el.style.opacity = String(view.small ? 0 : soft((t - 3.2 - i * 0.18) / 0.6) * (1 - lit));
      el.style.transform = `translate(${(((v.x + 1) / 2) * view.w - 14).toFixed(1)}px,${(((1 - v.y) / 2) * view.h - 17).toFixed(1)}px)`;
    });
  };
  return { scene: S, step, setName };
}

/** Starts the picture. Returns null where the browser cannot draw 3D; the page then keeps its plain sunrise background. */
export function startScene(host: HTMLElement, stage: HTMLElement, tags: HTMLElement[]): LoginScene | null {
  const canvas = document.createElement('canvas');
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // modest devices start on a lighter setting
  const lite = (nav.deviceMemory ?? 8) <= 3 || (nav.hardwareConcurrency || 8) <= 2 || Boolean(nav.connection?.saveData);
  let r: THREE.WebGLRenderer;
  try {
    r = new THREE.WebGLRenderer({ canvas, antialias: !lite, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  r.outputEncoding = THREE.sRGBEncoding;
  host.prepend(canvas);

  const FOV = 30,
    RADIUS = 12.4;
  const cam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 600);
  const view: View = { dist: 30, w: 1, h: 1, small: false, lite, settled: false };
  const pt: Pointer = { x: 0, y: 0, sx: 0, sy: 0, on: false };
  const mood: Mood = { busy: 0, lit: 0 };
  const world = build(r, cam, view, pt, mood, tags);
  let dpr = Math.min(devicePixelRatio || 1, lite ? 1 : 1.75);
  let t = 0,
    last = 0,
    slow = 0,
    n = 0,
    skip = 0,
    typed = -9999,
    raf = 0,
    frozen = false;

  const paint = (dt: number) => {
    t += dt;
    pt.sx = mix(pt.sx, pt.on ? pt.x : 0, 0.06);
    pt.sy = mix(pt.sy, pt.on ? pt.y : 0, 0.06);
    world.step(t, dt);
    r.render(world.scene, cam);
  };
  /** Keeps the building centred in the free part of the page at any screen size. */
  const size = () => {
    const w = host.clientWidth,
      h = host.clientHeight,
      s = stage.getBoundingClientRect(),
      o = host.getBoundingClientRect();
    if (!w || !h || !s.width || !s.height) return;
    dpr = Math.min(dpr, Math.sqrt(2.6e6 / (w * h)));
    r.setPixelRatio(dpr);
    r.setSize(w, h, false);
    cam.aspect = w / h;
    cam.setViewOffset(w, h, w / 2 - (s.left - o.left + s.width / 2), h / 2 - (s.top - o.top + s.height / 2), w, h);
    Object.assign(view, { w, h, small: s.width < 620, dist: RADIUS / ((Math.tan((FOV * Math.PI) / 360) * Math.min(s.width, s.height)) / h) });
    paint(0);
  };
  const lower = (v: number) => {
    dpr = v;
    r.setPixelRatio(dpr);
    r.setSize(view.w, view.h, false);
  };
  const loop = (now: number) => {
    if (frozen) return;
    raf = requestAnimationFrame(loop);
    const ms = now - last;
    last = now;
    if (ms > 250) return; // first frame, or back from another tab
    // on a slow device lower the drawing quality instead of dropping frames
    slow += ms;
    if (++n === 45) {
      const avg = slow / n;
      slow = n = 0;
      if ((avg > 24 && dpr > 1) || (avg > 40 && dpr > 0.7)) lower(Math.max(avg > 40 ? 0.7 : 1, dpr * 0.75));
      else if (avg > 40 && !view.lite) view.lite = true;
      else if (avg > 55 && view.settled) {
        frozen = true;
        return;
      } // far too slow: keep the finished picture and stop
    }
    // once the building is finished, 30 frames a second is enough on phones and while someone is typing
    if (view.settled && (view.w < 600 || now - typed < 2000) && (skip += ms) < 30) return;
    const step = skip || ms;
    skip = 0;
    paint(Math.min(step / 1000, 0.05));
  };
  const still = () => {
    if (calm || frozen) for (let i = 0; i < 40; i++) world.step(t, 0.05);
    if (calm || frozen) paint(0);
  };

  const off = new AbortController(),
    o = { signal: off.signal, passive: true };
  addEventListener(
    'pointermove',
    (e) => {
      pt.x = (e.clientX / innerWidth) * 2 - 1;
      pt.y = 1 - (e.clientY / innerHeight) * 2;
      pt.on = true;
    },
    o,
  );
  addEventListener(
    'pointerup',
    (e) => {
      if (e.pointerType !== 'mouse') pt.on = false;
    },
    o,
  );
  document.addEventListener(
    'pointerleave',
    () => {
      pt.on = false;
    },
    o,
  );
  addEventListener(
    'keydown',
    () => {
      typed = performance.now();
    },
    o,
  );
  const ro = new ResizeObserver(size);
  ro.observe(host);
  ro.observe(stage);
  size();
  if (calm) paint(9);
  else raf = requestAnimationFrame(loop);

  return {
    setName(v) {
      world.setName(v).then(() => {
        if (calm || frozen) paint(0);
      });
    },
    idle() {
      mood.busy = mood.lit = 0;
      still();
    },
    press() {
      mood.busy = 1;
      mood.lit = 0;
      still();
    },
    done() {
      mood.busy = 0;
      mood.lit = 1;
      still();
    },
    destroy() {
      frozen = true;
      cancelAnimationFrame(raf);
      off.abort();
      ro.disconnect();
      world.scene.traverse((x) => {
        const m = x as THREE.Mesh;
        m.geometry?.dispose();
        for (const k of [m.material ?? []].flat()) {
          const s = k as THREE.MeshStandardMaterial;
          s.map?.dispose();
          s.emissiveMap?.dispose();
          s.dispose();
        }
      });
      r.dispose();
      r.forceContextLoss();
      canvas.remove();
    },
  };
}
