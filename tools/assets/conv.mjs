import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, quantize, reorder, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'child_process';
import fs from 'fs';
import sharp from 'sharp';
await MeshoptEncoder.ready;
const SMALL = !!process.env.SMALL; // SMALL=1 halves the hair texture and squeezes the rest, for extras who are mostly seen in a crowd
const R = '/home/user/microsoft/microsoft-rocketbox/Assets/Avatars/';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
fs.mkdirSync('out/people', { recursive: true });
for (const c of process.argv.slice(2)) {
  const b = c.split('/').pop(),
    t = `/tmp/w/raw_${b}.glb`;
  execFileSync('node_modules/fbx2gltf/bin/Linux/FBX2glTF', ['-b', '-i', `${R}${c}/Export/${b}.fbx`, '-o', t], {
    stdio: 'ignore',
  });
  const d = await io.read(t);
  const T = `${R}${c}/Textures/`,
    files = fs.readdirSync(T);
  for (const a of d.getRoot().listAnimations()) a.dispose();
  // glasses share the hair material slot but not its texture, so leave them off. Tool belts stay at work
  for (const m of d.getRoot().listMeshes())
    for (const q of m.listPrimitives()) if (/glasses|tools/.test(q.getMaterial()?.getName())) q.dispose();
  const tex = async (f, size, q) => {
    if (!f) return null;
    const p = `/tmp/w/tx_${b}_${f}.png`;
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', T + f, '-vf', `scale=${size}:${size}`, p]);
    return d
      .createTexture(f)
      .setMimeType('image/webp')
      .setImage(await sharp(p).webp({ quality: q, alphaQuality: SMALL ? 70 : 90 }).toBuffer());
  };
  for (const m of d.getRoot().listMaterials()) {
    const n = m.getName();
    const k = /head/.test(n) ? 'head' : /body/.test(n) ? 'body' : /helmet/.test(n) ? 'helmet' : 'opacity';
    const pre = n.replace(/_(head|body|opacity).*/, '');
    const col = files.find((f) => f.includes(k + '_color') && f.startsWith(pre)) || files.find((f) => f.includes(k + '_color'));
    const nor = files.find((f) => f.includes(k + '_normal'));
    m.setBaseColorTexture(await tex(col, SMALL && k != 'body' ? 512 : 1024, SMALL ? 72 : 82))
      .setNormalTexture(await tex(nor, SMALL ? 256 : 512, 80))
      .setBaseColorFactor([1, 1, 1, 1])
      .setMetallicFactor(0)
      .setRoughnessFactor(k == 'head' ? 0.6 : 0.85)
      .setMetallicRoughnessTexture(null)
      .setEmissiveFactor([0, 0, 0])
      .setEmissiveTexture(null)
      .setOcclusionTexture(null)
      .setName(k == 'helmet' ? 'opacity' : k); // the game knows three kinds of part: body, head, opacity
    if (k == 'opacity') m.setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true);
    else m.setAlphaMode('OPAQUE');
  }
  await d.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`out/people/${b.toLowerCase()}.glb`, d);
  const mats = d
    .getRoot()
    .listMaterials()
    .map((m) => m.getName() + (m.getBaseColorTexture() ? '' : '!'));
  console.log(b, fs.statSync(`out/people/${b.toLowerCase()}.glb`).size >> 10, 'KB', mats.join());
}
