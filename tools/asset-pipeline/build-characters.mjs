/**
 * Prepara os bonecos do Quaternius (Universal Base Characters, CC0) para o jogo:
 *  - simplifica a malha (~5 mil triângulos) e reduz as texturas a 512 px (só a cor; sem normal/roughness),
 *  - marca zonas de roupa num atributo de cor por vértice (R camisola, G calças, B sapatos, A cabelo),
 *    que o cliente usa para pintar a roupa com as cores de cada boneco (equipa, figurante),
 *  - comprime com meshopt.
 *
 *   node build-characters.mjs <pasta "Godot - UE"> <pasta de saída>
 */
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization, KHRTextureTransform } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, simplify, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import path from "node:path";

const [, , inDir, outDir] = process.argv;
if (!inDir || !outDir) {
  console.error("uso: node build-characters.mjs <pasta de entrada> <pasta de saída>");
  process.exit(1);
}

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization, KHRTextureTransform])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder });

const CHARS = [
  { src: "Superhero_Male_FullBody.gltf", out: "male.glb", height: 1.81, waist: 1.0, shirtTop: 1.5, sleeve: 0.43 },
  { src: "Superhero_Female_FullBody.gltf", out: "female.glb", height: 1.77, waist: 0.97, shirtTop: 1.46, sleeve: 0.38 },
];

for (const c of CHARS) {
  const doc = await io.read(path.join(inDir, c.src));
  const root = doc.getRoot();

  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      // só o essencial: posição, normal, UV, ossos
      for (const sem of prim.listSemantics()) {
        if (!["POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0"].includes(sem)) prim.setAttribute(sem, null);
      }
      const mat = prim.getMaterial();
      if (mat) {
        mat.setNormalTexture(null);
        mat.setMetallicRoughnessTexture(null);
        mat.setRoughnessFactor(0.85);
        mat.setMetallicFactor(0);
      }
      // a malha do corpo é a grande: marca as zonas de roupa
      const pos = prim.getAttribute("POSITION");
      if (!pos || pos.getCount() < 3000) continue;
      const n = pos.getCount();
      const col = new Float32Array(n * 4);
      const v = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        pos.getElement(i, v);
        const [x, y, z] = v;
        const ax = Math.abs(x);
        let shirt = 0;
        let pants = 0;
        let shoes = 0;
        let hair = 0;
        if (y < 0.1) shoes = 1;
        else if (y < c.waist && ax < 0.32) pants = 1;
        else if (y < c.shirtTop && ax < c.sleeve) shirt = 1;
        // cabelo rapado: topo e nuca da cabeça (a cara fica de fora)
        if (y > c.height - 0.085 || (y > c.height - 0.2 && z < -0.02 && ax < 0.12)) hair = 1;
        col.set([shirt, pants, shoes, hair], i * 4);
      }
      const acc = doc.createAccessor().setType("VEC4").setArray(col).setBuffer(root.listBuffers()[0]);
      prim.setAttribute("COLOR_0", acc);
    }
  }

  await doc.transform(
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.35, error: 0.004 }),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [512, 512] }),
    dedup(),
    prune(),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );

  let tris = 0;
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? 0) / 3;
  await io.write(path.join(outDir, c.out), doc);
  console.log(`${c.out}: ${tris} triângulos`);
}
