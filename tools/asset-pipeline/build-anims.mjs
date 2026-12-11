/**
 * Pega na Universal Animation Library do Quaternius (CC0) e deixa só as animações que o jogo usa,
 * sem a malha do manequim, reamostradas e comprimidas (meshopt), para descarregar depressa no telemóvel.
 *
 *   node build-anims.mjs <UAL1_Standard.glb> <saída.glb>
 */
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { prune, resample, dedup, meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";

const KEEP = new Set([
  "Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop",
  "Punch_Jab", "Punch_Cross", "Hit_Chest", "Hit_Head", "Death01",
  "Push_Loop", "Roll", "Idle_Talking_Loop", "Sitting_Idle_Loop", "Interact",
]);

const [, , input, output] = process.argv;
if (!input || !output) {
  console.error("uso: node build-anims.mjs <entrada.glb> <saída.glb>");
  process.exit(1);
}
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const doc = await io.read(input);
const root = doc.getRoot();

for (const a of root.listAnimations()) if (!KEEP.has(a.getName())) a.dispose();
// dedos (40 dos 65 ossos) e escala: não se vêem de cima e pesam metade do ficheiro
const FINGERS = /^(index|middle|pinky|ring|thumb)_/;
for (const a of root.listAnimations()) {
  for (const ch of a.listChannels()) {
    const node = ch.getTargetNode();
    if (!node || FINGERS.test(node.getName()) || ch.getTargetPath() === "scale" ||
        (ch.getTargetPath() === "translation" && !["root", "pelvis"].includes(node.getName()))) {
      const sampler = ch.getSampler();
      ch.dispose();
      sampler?.dispose();
    }
  }
}
// só o esqueleto: tira a malha do manequim (os bonecos vêm noutro ficheiro com o mesmo esqueleto)
for (const n of root.listNodes()) if (n.getMesh()) n.setMesh(null);
for (const s of root.listSkins()) s.dispose();
for (const m of root.listMeshes()) m.dispose();

await doc.transform(resample({ tolerance: 1e-3 }), dedup(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: "high" }));
await io.write(output, doc);
console.log("animações:", root.listAnimations().map((a) => a.getName()).join(", "));
