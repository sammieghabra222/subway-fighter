// Second half of riders.py: puts the painted textures and added clothing on the avatar and writes people/rider_<name>.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import fs from 'fs';
import sharp from 'sharp';
await MeshoptEncoder.ready;
const W = '/tmp/w/riders/',
  io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
fs.mkdirSync(W + 'out/people', { recursive: true });
for (const n of process.argv.slice(2)) {
  const D = `${W}bake/${n}/`,
    X = JSON.parse(fs.readFileSync(D + 'extra.json')),
    bin = fs.readFileSync(D + 'extra.bin');
  const d = await io.read(`${W}raw_${X.src}.glb`),
    r = d.getRoot(),
    buf = r.listBuffers()[0],
    mesh = r.listMeshes()[0];
  for (const a of r.listAnimations()) a.dispose();
  const get = ([o, l], T) => new T(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + l));
  const tex = async (f, q, extra = {}) =>
    d
      .createTexture(f)
      .setMimeType('image/webp')
      .setImage(
        await sharp(D + f + '.png')
          .webp({ quality: q, alphaQuality: 85, ...extra })
          .toBuffer(),
      );
  const kind = (m) => m.getName().split('_').pop();
  for (const p of mesh.listPrimitives()) {
    const k = kind(p.getMaterial());
    if ((X.drop && new RegExp(X.drop).test(k)) || (k === 'opacity' && X.keep && !X.keep[1])) {
      p.dispose();
      continue;
    }
    p.getAttribute('COLOR_0') && p.setAttribute('COLOR_0', null);
    if (X.moved?.[k]) p.getAttribute('POSITION').setArray(get(X.moved[k], Float32Array));
    if (k === 'opacity' && X.keep) p.getIndices().setArray(get(X.keep, Uint32Array));
  }
  for (const m of r.listMaterials()) {
    const k = kind(m);
    if (k === 'glasses' || (X.drop && new RegExp(X.drop).test(k)) || !m.listParents().some((p) => p.propertyType === 'Primitive')) continue;
    m.setBaseColorTexture(await tex(k, 80))
      .setBaseColorFactor([1, 1, 1, 1])
      .setMetallicFactor(0)
      .setRoughnessFactor(k === 'head' ? 0.74 : 0.95)
      .setMetallicRoughnessTexture(null)
      .setNormalTexture(k === 'opacity' ? null : await tex(k + '_n', 78))
      .setEmissiveFactor([0, 0, 0])
      .setEmissiveTexture(null)
      .setOcclusionTexture(null)
      .setName(k);
    if (k === 'opacity') m.setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true);
    else m.setAlphaMode('OPAQUE');
  }
  for (const P of X.parts) {
    const m = d
      .createMaterial(P.mat)
      .setBaseColorTexture(await tex(P.mat, 74))
      .setMetallicFactor(0)
      .setRoughnessFactor(P.mat === 'hair' ? 0.8 : 0.96)
      .setDoubleSided(true);
    if (P.mat === 'hair') m.setAlphaMode('MASK').setAlphaCutoff(0.45);
    const acc = (k, type, T) => d.createAccessor().setType(type).setArray(get(P.a[k], T)).setBuffer(buf);
    mesh.addPrimitive(
      d
        .createPrimitive()
        .setMaterial(m)
        .setAttribute('POSITION', acc('P', 'VEC3', Float32Array))
        .setAttribute('NORMAL', acc('N', 'VEC3', Float32Array))
        .setAttribute('TEXCOORD_0', acc('uv', 'VEC2', Float32Array))
        .setAttribute('JOINTS_0', acc('j', 'VEC4', Uint16Array))
        .setAttribute('WEIGHTS_0', acc('w', 'VEC4', Float32Array))
        .setIndices(acc('t', 'SCALAR', Uint32Array)),
    );
  }
  await d.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const f = `${W}out/people/rider_${n}.glb`;
  await io.write(f, d);
  console.log(n, fs.statSync(f).size >> 10, 'KB');
}
