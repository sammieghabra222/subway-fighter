// Cheaper copies of the characters, so a packed car is affordable.
// lod.bin only holds index lists into the full models (made by tools/assets/lod.mjs). At load, each character's
// parts are merged into one mesh per level with one small atlas texture: one draw call instead of three.
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { models, clips, makeModel } from './people.js';
import { bytes, json } from './assets.js';

const LOD = {}; // name -> {geo: [mid, far], map, skin}
// where each part sits in the 768x512 atlas: x, y, size
const SPOT = { body: [0, 0, 512], head: [512, 0, 256], opacity: [512, 256, 256] };

export async function loadLods() {
  const [idx, bin] = await Promise.all([json('lod.json'), bytes('lod.bin'), MeshoptDecoder.ready]);
  for (const [name, src] of Object.entries(models)) {
    const parts = [];
    src.traverse((m) => m.isSkinnedMesh && parts.push(m));
    const head = parts.find((m) => m.material.name === 'head');
    const f = skinTone(head?.material.map?.image),
      h = hands(parts.find((m) => m.material.name === 'body')) || f;
    const rec = (LOD[name] = { skin: new THREE.Vector4(f.x, f.y, h.x, h.y) });
    if (!idx[name] || idx[name].length !== parts.length) continue; // a model added since lod.mjs last ran: always drawn in full
    const cv = document.createElement('canvas');
    cv.width = 768;
    cv.height = 512;
    const g = cv.getContext('2d');
    for (const m of parts) {
      const [x, y, s] = SPOT[m.material.name] || SPOT.body;
      if (m.material.map) g.drawImage(m.material.map.image, x, y, s, s);
    }
    rec.map = new THREE.CanvasTexture(cv);
    rec.map.colorSpace = THREE.SRGBColorSpace;
    rec.map.flipY = false;
    rec.map.anisotropy = 4;
    rec.geo = [0, 1].map((l) =>
      merge(
        parts.map((m, i) => {
          const [at, len, n] = idx[name][i][l],
            ix = new Uint32Array(n);
          MeshoptDecoder.decodeIndexBuffer(new Uint8Array(ix.buffer), n, 4, new Uint8Array(bin, at, len));
          return [m, ix];
        }),
      ),
    );
  }
}
// Mark the vertices of the hands so they are never dyed with the clothes, and read their colour off the texture,
// which finds bare forearms too
function hands(m) {
  if (!m?.material.map) return null;
  const g = m.geometry,
    a = g.attributes,
    is = m.skeleton.bones.map((b) => /Hand|Finger/.test(b.name)),
    out = new Float32Array(a.position.count),
    c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.drawImage(m.material.map.image, 0, 0, 128, 128);
  const d = x.getImageData(0, 0, 128, 128).data,
    q = [],
    col = new THREE.Color();
  for (let i = 0; i < out.length; i++) {
    let w = 0;
    for (let j = 0; j < 4; j++) if (is[a.skinIndex.getComponent(i, j)]) w += a.skinWeight.getComponent(i, j);
    out[i] = Math.min(1, w * 1.6);
    if (w < 0.9) continue;
    const o = (Math.min(127, (a.uv.getY(i) * 128) | 0) * 128 + Math.min(127, (a.uv.getX(i) * 128) | 0)) * 4;
    col.setRGB(d[o] / 255, d[o + 1] / 255, d[o + 2] / 255, THREE.SRGBColorSpace);
    const s = col.r + col.g + col.b + 1e-4;
    q.push([col.r / s, col.g / s]);
  }
  g.setAttribute('aHand', new THREE.BufferAttribute(out, 1));
  if (q.length < 20) return null;
  const mid = (k) => q.map((v) => v[k]).sort((p, r) => p - r)[q.length >> 1];
  return new THREE.Vector2(mid(0), mid(1));
}
function merge(list) {
  const P = [],
    N = [],
    U = [],
    I = [],
    W = [],
    X = [],
    H = [];
  let n = 0;
  for (const [m, ix] of list) {
    const a = m.geometry.attributes,
      map = new Map(),
      [x, y, s] = SPOT[m.material.name] || SPOT.body;
    for (const v of ix) {
      let k = map.get(v);
      if (k === undefined) {
        map.set(v, (k = n++));
        P.push(a.position.getX(v), a.position.getY(v), a.position.getZ(v));
        N.push(a.normal.getX(v), a.normal.getY(v), a.normal.getZ(v));
        H.push(a.aHand ? a.aHand.getX(v) : 0);
        const c = (t) => Math.min(0.995, Math.max(0.005, t));
        U.push((x + c(a.uv.getX(v)) * s) / 768, (y + c(a.uv.getY(v)) * s) / 512);
        for (let j = 0; j < 4; j++) {
          I.push(a.skinIndex.getComponent(v, j));
          W.push(a.skinWeight.getComponent(v, j));
        }
      }
      X.push(k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(I, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4));
  g.setAttribute('aHand', new THREE.Float32BufferAttribute(H, 1));
  g.setIndex(X);
  return g;
}

// the average skin colour of a face, as linear r and g shares, so tinting can leave hands and arms alone
function skinTone(img) {
  const out = new THREE.Vector2(0.55, 0.28);
  if (!img) return out;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, 32, 32);
  const d = g.getImageData(0, 0, 32, 32).data,
    q = [],
    col = new THREE.Color();
  for (let i = 0; i < d.length; i += 4) {
    if (!(d[i] > d[i + 1] && d[i + 1] >= d[i + 2] && d[i] > 60)) continue;
    col.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace);
    const s = col.r + col.g + col.b;
    q.push([col.r / s, col.g / s]);
  }
  if (q.length < 60) return out;
  const mid = (k) => q.map((v) => v[k]).sort((a, b) => a - b)[q.length >> 1];
  return out.set(mid(0), mid(1));
}

// ---- clothes in other colours. rgb = the new colour, a = how much of it (0 keeps the original outfit)
const C = (h, a, l = 1) => {
  const c = new THREE.Color(h);
  return new THREE.Vector4(c.r * l, c.g * l, c.b * l, a);
};
const TOPS = ['#8a2b2b', '#2c4a7c', '#3f5a3a', '#8b6a3f', '#5b5f66', '#6b3f63', '#2f6d6a', '#b08a3a', '#8f8f8a', '#a5573a', '#33363d'];
const LEGS = ['#3b4a63', '#2a2b2e', '#6d6250', '#4a4d52', '#54422f', '#39465a'];
export function outfit(k) {
  // k = how many copies of this character are already about
  if (!k) return { top: C('#fff', 0), leg: C('#fff', 0) };
  const t = (Math.random() * TOPS.length) | 0;
  return { top: C(TOPS[t], 0.88), leg: C(LEGS[(Math.random() * LEGS.length) | 0], 0.8) };
}
const VERT = 'varying float vHi;attribute float aHand;varying float vHand;\n#ifdef USE_INSTANCING\nattribute vec4 aTop;attribute vec4 aLeg;varying vec4 vTop;varying vec4 vLeg;\n#endif\n';
// reaches what is above the phone and facing it, which is mostly a chin and a nose
const GLOW = `#include <emissivemap_fragment>
#ifndef USE_INSTANCING
if(uGlow.w>.01){vec3 gl=(viewMatrix*vec4(uGlow.xyz,1.)).xyz+vViewPosition;float d2=dot(gl,gl);
totalEmissiveRadiance+=diffuseColor.rgb*vec3(.72,.88,1.15)*uGlow.w*max(0.,dot(normal,normalize(gl)))*smoothstep(-.02,.14,-dot(gl,(viewMatrix*vec4(0.,1.,0.,0.)).xyz))/(d2*9.+.55);}
#endif`;
const FRAG = `varying float vHi;varying float vHand;uniform vec4 uSkin;
#ifdef USE_INSTANCING
varying vec4 vTop;varying vec4 vLeg;
#define CTOP vTop
#define CLEG vLeg
#else
uniform vec4 uTop;uniform vec4 uLeg;uniform vec4 uGlow;
#define CTOP uTop
#define CLEG uLeg
#endif
`;
export function tintable(m, u) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader =
      VERT +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvHi=position.z;vHand=aHand;\n#ifdef USE_INSTANCING\nvHi=uv2h;vTop=aTop;vLeg=aLeg;transformed.xz+=vec2(sin(uTime*.9+instanceMatrix[3].z*7.),sin(uTime*.7+instanceMatrix[3].z*3.))*.011*transformed.y;\n#endif',
      );
    s.vertexShader = s.vertexShader.replace('void main() {', '#ifdef USE_INSTANCING\nattribute float uv2h;uniform float uTime;\n#endif\nvoid main() {');
    s.fragmentShader =
      FRAG +
      s.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
#ifdef CROWD_ATLAS
if(vMapUv.x<.6667)
#endif
{vec3 c=diffuseColor.rgb;float sum=c.r+c.g+c.b+1e-4;
vec2 ch=c.rg/sum;
float cloth=max(smoothstep(.045,.1,min(distance(ch,uSkin.xy),distance(ch,uSkin.zw))),1.-smoothstep(.015,.05,sum))*(1.-smoothstep(.75,.97,vHand));
vec4 t=vHi>.02?CTOP:CLEG;if(vHi<-.9)t.a*=.3;
float L=dot(c,vec3(.3,.59,.11)),T=dot(t.rgb,vec3(.3,.59,.11));
diffuseColor.rgb=mix(c,t.rgb*(.25*L/max(T,.02)+.9*sqrt(L)+.06),t.a*cloth);}`,
      );
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', GLOW);
  };
  return m;
}
export const uTime = { value: 0 };

// Give a Person two cheaper bodies on the same skeleton, and an outfit
export function dress(p, look) {
  const r = LOD[p.name],
    full = [];
  p.model.traverse((m) => m.isSkinnedMesh && full.push(m));
  p.look2 = look;
  p.own = [];
  p.glow = new THREE.Vector4(); // light from a phone: where it is, and how strong
  const u = { uGlow: { value: p.glow }, uTop: { value: look.top }, uLeg: { value: look.leg }, uSkin: { value: r?.skin || new THREE.Vector4(0.55, 0.28, 0.55, 0.28) } };
  for (const m of full)
    if (m.material.name === 'body') {
      m.material = tintable(m.material.clone(), u);
      p.own.push(m.material);
    } else if (m.material.name === 'head') {
      m.material = m.material.clone();
      m.material.onBeforeCompile = (s) => {
        s.uniforms.uGlow = u.uGlow;
        s.fragmentShader = 'uniform vec4 uGlow;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', GLOW);
      };
      p.own.push(m.material);
    }
  p.lv = [full];
  if (r?.geo) {
    const mat = tintable(
      new THREE.MeshStandardMaterial({ map: r.map, roughness: 0.8, alphaTest: 0.45, side: THREE.DoubleSide, envMapIntensity: 0.55 }),
      u,
    );
    mat.defines = { ...mat.defines, CROWD_ATLAS: 1 };
    p.own.push(mat);
    for (const g of r.geo) {
      const m = new THREE.SkinnedMesh(g, mat),
        f = full[0];
      m.bind(f.skeleton, f.bindMatrix);
      m.position.copy(f.position);
      m.quaternion.copy(f.quaternion);
      m.scale.copy(f.scale);
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.visible = false;
      f.parent.add(m);
      p.lv.push([m]);
    }
  }
  p.level = 0;
  thrifty(full[0].skeleton);
  skipBones(p.model);
}

// The renderer looks through everything visible for things to draw, and 80 bones a head adds up to thousands.
// Hidden bones still move the body, so hide every bone that has nothing hanging from it, until something does.
function skipBones(o) {
  let used = !o.isBone;
  for (const c of o.children) if (skipBones(c)) used = true;
  if (!o.isBone) return true;
  o.visible = used;
  o.add = function (...a) {
    for (let b = o; b?.isBone; b = b.parent) b.visible = true;
    return THREE.Object3D.prototype.add.apply(o, a);
  };
  return used;
}

// Riders at a distance move at a few frames a second, so on most frames their bones are exactly where they were.
// Then there is nothing to work out or send to the graphics card again.
function thrifty(sk) {
  const n = sk.bones.length,
    was = new Float64Array(n * 16).fill(NaN);
  sk.update = function () {
    let same = true;
    for (let i = 0, o = 0; i < n; i++, o += 16) {
      const e = sk.bones[i].matrixWorld.elements;
      for (let k = 0; k < 16; k++)
        if (was[o + k] !== e[k]) {
          was[o + k] = e[k];
          same = false;
        }
    }
    if (!same) THREE.Skeleton.prototype.update.call(sk);
  };
}
export function setLevel(p, l, shadow = true) {
  // -1 hides them
  l = Math.min(l, p.lv.length - 1);
  if (l === p.level && shadow === p.shade) return;
  p.level = l;
  p.shade = shadow;
  p.lv.forEach((ms, i) => {
    for (const m of ms) {
      m.visible = i === l;
      m.castShadow = shadow;
    }
  });
}

// ---- people on the platform: frozen in a pose, drawn as instances
const baked = {};
export function bake(name, clip, at) {
  const key = name + clip;
  if (baked[key]) return baked[key];
  const r = LOD[name],
    f = [];
  if (!r?.geo) return null;
  const src = makeModel(name).o;
  src.traverse((m) => m.isSkinnedMesh && f.push(m));
  const mx = new THREE.AnimationMixer(src),
    a = mx.clipAction(clips[clip]);
  a.play();
  mx.setTime(at);
  src.updateMatrixWorld(true);
  const sk = f[0].skeleton,
    m = new THREE.SkinnedMesh(r.geo[1], f[0].material);
  sk.update();
  m.bind(sk, f[0].bindMatrix);
  m.matrixWorld.copy(f[0].matrixWorld);
  m.bindMatrixInverse.copy(m.matrixWorld).invert();
  const g = r.geo[1],
    n = g.attributes.position.count,
    P = new Float32Array(n * 3),
    N = new Float32Array(n * 3),
    H = new Float32Array(n),
    v = new THREE.Vector3(),
    w = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(g.attributes.position, i);
    H[i] = v.z;
    w.fromBufferAttribute(g.attributes.normal, i).multiplyScalar(0.01).add(v);
    m.applyBoneTransform(i, v).applyMatrix4(m.matrixWorld);
    m.applyBoneTransform(i, w).applyMatrix4(m.matrixWorld).sub(v).normalize();
    v.toArray(P, i * 3);
    w.toArray(N, i * 3);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.BufferAttribute(P, 3));
  o.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  o.setAttribute('uv', g.attributes.uv);
  o.setAttribute('aHand', g.attributes.aHand);
  o.setAttribute('uv2h', new THREE.BufferAttribute(H, 1));
  o.setIndex(g.index);
  const hand = src.getObjectByName('Bip01_R_Hand').matrixWorld.clone();
  sk.dispose();
  const mat = tintable(
    new THREE.MeshStandardMaterial({ map: r.map, roughness: 0.8, alphaTest: 0.45, side: THREE.DoubleSide, envMapIntensity: 0.55 }),
    { uSkin: { value: r.skin }, uTime },
  );
  mat.defines = { ...mat.defines, CROWD_ATLAS: 1 };
  return (baked[key] = { geo: o, mat, hand });
}
