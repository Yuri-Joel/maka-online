/**
 * Versão leve dos bonecos para o telemóvel, a partir dos GLB já preparados por build-characters.mjs:
 *  - tira os olhos (de cima, a 12 m, não se vêem e custam uma draw call por boneco),
 *  - simplifica o corpo para ~metade dos triângulos (mantém a máscara da roupa em COLOR_0 e os ossos),
 *  - volta a comprimir com meshopt.
 *
 *   node build-lod.mjs <pasta characters> [ratio=0.5]
 *   (lê male.glb e female.glb e escreve male-lo.glb e female-lo.glb na mesma pasta)
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt, prune, simplify, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import path from "node:path";

const [, , dir, ratioArg] = process.argv;
if (!dir) {
  console.error("uso: node build-lod.mjs <pasta characters> [ratio]");
  process.exit(1);
}
const ratio = Number(ratioArg ?? 0.5);

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

const tris = (doc) =>
  doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);

for (const name of ["male", "female"]) {
  const doc = await io.read(path.join(dir, `${name}.glb`));
  const before = tris(doc);
  // os olhos: material MI_Eyes
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    if (mesh.listPrimitives().every((p) => /eye/i.test(p.getMaterial()?.getName() ?? ""))) {
      node.setMesh(null);
      mesh.dispose();
    }
  }
  await doc.transform(
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02 }),
    prune(),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  const out = path.join(dir, `${name}-lo.glb`);
  await io.write(out, doc);
  console.log(`${name}: ${before} → ${tris(doc)} triângulos (${out})`);
}
