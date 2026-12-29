// Makes the cheap versions of the characters used in crowds: public/assets/lod.bin + lod.json.
// Only index lists are stored. They point at the vertices of the full models, so two extra levels of
// detail for everybody cost a few hundred KB, and the game shares one set of vertices between them.
// Run it again after adding or rebuilding anything in public/assets/people:
//   node tools/assets/lod.mjs        (needs @gltf-transform/core, /extensions and meshoptimizer)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import fs from 'fs';
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
MeshoptSimplifier.useExperimentalFeatures = true;
const A = process.argv[2] || new URL('../../public/assets/', import.meta.url).pathname;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
// triangles wanted per part, middle distance then far
const WANT = { body: [1700, 560], head: [1050, 330], opacity: [330, 130] };
const out = {},
  bin = [];
let at = 0;
for (const f of fs.readdirSync(A + 'people').filter((x) => x.endsWith('.glb'))) {
  const d = await io.read(A + 'people/' + f),
    prims = d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()),
    rec = [],
    n = [0, 0];
  for (const p of prims) {
    const pa = p.getAttribute('POSITION'),
      na = p.getAttribute('NORMAL'),
      ua = p.getAttribute('TEXCOORD_0'),
      N = pa.getCount(),
      pos = new Float32Array(N * 3),
      att = new Float32Array(N * 5),
      ix = Uint32Array.from(p.getIndices().getArray()),
      name = p.getMaterial().getName();
    for (let i = 0; i < N; i++) {
      pos.set(pa.getElement(i, []), i * 3);
      att.set([...na.getElement(i, []), ...ua.getElement(i, [])], i * 5);
    }
    const lv = [];
    for (const l of [0, 1]) {
      const want = Math.min(ix.length, (WANT[name] || WANT.body)[l] * 3),
        w = l ? 0.15 : 0.35;
      let [r] = MeshoptSimplifier.simplifyWithAttributes(ix, pos, 3, att, 5, [w, w, w, 1.2, 1.2], null, want, 0.12, ['Prune']);
      if (r.length > want * 1.35) [r] = MeshoptSimplifier.simplifySloppy(ix, pos, 3, null, want, 0.2);
      const [remap] = MeshoptEncoder.reorderMesh(r, true, true), // better triangle order, but it renumbers the vertices
        back = [];
      remap.forEach((x, i) => x !== 0xffffffff && (back[x] = i));
      r = r.map((x) => back[x]);
      const enc = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(new Uint32Array(r).buffer), r.length, 4);
      bin.push(Buffer.from(enc));
      lv.push([at, enc.length, r.length]);
      at += enc.length;
      n[l] += r.length / 3;
    }
    rec.push(lv);
  }
  out[f.replace('.glb', '')] = rec;
  console.log(f, n.join(' / '));
}
fs.writeFileSync(A + 'lod.bin', Buffer.concat(bin));
fs.writeFileSync(A + 'lod.json', JSON.stringify(out));
console.log('KB', at >> 10);
