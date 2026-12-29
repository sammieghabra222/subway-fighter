// Second half of visitors.py: puts the recoloured textures on the avatars and writes people/visitor_<name>.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'child_process';
import fs from 'fs';
import sharp from 'sharp';
await MeshoptEncoder.ready;
const W = '/tmp/w/vendors/',
  io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }),
  who = JSON.parse(fs.readFileSync(W + 'bake/who.json')),
  out = process.argv[2] || W + 'out/people/';
fs.mkdirSync(out, { recursive: true });
for (const [n, src] of Object.entries(who)) {
  const D = `${W}bake/${n}/`,
    raw = `${W}raw_${src}.glb`;
  if (!fs.existsSync(raw))
    execFileSync('/tmp/w/node_modules/fbx2gltf/bin/Linux/FBX2glTF', ['-b', '-i', `${W}fbx/${src}.fbx`, '-o', raw], { stdio: 'ignore' });
  const d = await io.read(raw),
    r = d.getRoot();
  for (const a of r.listAnimations()) a.dispose();
  for (const m of r.listMeshes())
    for (const p of m.listPrimitives()) if (/glasses/.test(p.getMaterial()?.getName())) p.dispose();
  if (n === 'luz')
    // leave the pearls at home: they are the triangles mapped to one small patch of the head texture
    for (const p of r.listMeshes().flatMap((m) => m.listPrimitives())) {
      if (!/head/.test(p.getMaterial().getName())) continue;
      const uv = p.getAttribute('TEXCOORD_0'),
        ix = p.getIndices().getArray(),
        keep = [];
      for (let i = 0; i < ix.length; i += 3) {
        const [x, y] = uv.getElement(ix[i], []);
        if (!(x > 0.125 && x < 0.212 && y > 0.665 && y < 0.795)) keep.push(ix[i], ix[i + 1], ix[i + 2]);
      }
      p.getIndices().setArray(new Uint32Array(keep));
    }
  const tex = async (f, q) =>
    d.createTexture(f).setMimeType('image/webp').setImage(await sharp(`${D}${f}.png`).webp({ quality: q, alphaQuality: 70 }).toBuffer());
  for (const m of r.listMaterials()) {
    const k = /head/.test(m.getName()) ? 'head' : /body/.test(m.getName()) ? 'body' : 'opacity';
    m.setBaseColorTexture(fs.existsSync(`${D}${k}.png`) ? await tex(k, 70) : null)
      .setNormalTexture(k === 'opacity' ? null : await tex(k + '_n', 66))
      .setBaseColorFactor([1, 1, 1, 1])
      .setMetallicFactor(0)
      .setRoughnessFactor(k === 'head' ? 0.62 : 0.88)
      .setMetallicRoughnessTexture(null)
      .setEmissiveFactor([0, 0, 0])
      .setEmissiveTexture(null)
      .setOcclusionTexture(null)
      .setName(k);
    if (k === 'opacity') m.setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true);
    else m.setAlphaMode('OPAQUE');
  }
  await d.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${out}visitor_${n}.glb`, d);
  console.log(n, fs.statSync(`${out}visitor_${n}.glb`).size >> 10, 'KB');
}
