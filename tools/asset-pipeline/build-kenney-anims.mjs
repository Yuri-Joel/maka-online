/**
 * Empacota as animações do pack Kenney Animated Characters Protagonists
 * num único GLB leve (sem malhas, sem poses de referência, sem escalas,
 * e com pistas de translação apenas em HipsCtrl para preservar as
 * proporções de adolescentes e adultos ao fazer retargeting).
 *
 * Uso:
 *   node tools/asset-pipeline/build-kenney-anims.mjs [dir-animacoes-kenney]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");

const DEFAULT_SRC_DIR =
  "C:/Users/Adalberto Dev/Downloads/Compressed/kenney_animated-characters-protagonists/Animations/GLB format";
const SRC_DIR = path.resolve(process.argv[2] ?? DEFAULT_SRC_DIR);
const OUT_FILE = path.join(
  REPO_ROOT,
  "apps",
  "web",
  "public",
  "models",
  "characters",
  "kenney",
  "animations.glb",
);

const CLIP_FILES = [
  "idle.glb",
  "walk.glb",
  "run.glb",
  "jump.glb",
  "punch.glb",
  "attack.glb",
  "kick.glb",
  "crouch.glb",
  "shoot.glb",
  "death.glb",
];

const COMPONENT_BYTES = {
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4, // FLOAT
};

const TYPE_COMPONENTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

function readGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  if (magic !== 0x46546c67 || version !== 2) {
    throw new Error(`Arquivo GLB inválido: ${filePath}`);
  }

  let offset = 12;
  let json = null;
  let bin = Buffer.alloc(0);

  while (offset < buf.length) {
    const chunkLen = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    const chunkData = buf.subarray(offset + 8, offset + 8 + chunkLen);
    if (chunkType === 0x4e4f534a) {
      json = JSON.parse(chunkData.toString("utf8"));
    } else if (chunkType === 0x004e4942) {
      bin = chunkData;
    }
    offset += 8 + chunkLen;
  }

  if (!json) throw new Error(`Chunk JSON ausente em ${filePath}`);
  return { json, bin };
}

function copyAccessorSlice(srcJson, srcBin, accIdx) {
  const acc = srcJson.accessors[accIdx];
  const bv = srcJson.bufferViews[acc.bufferView];
  if (!acc || !bv) throw new Error(`Accessor inválido: ${accIdx}`);

  const compBytes = COMPONENT_BYTES[acc.componentType];
  const compCount = TYPE_COMPONENTS[acc.type];
  if (!compBytes || !compCount) {
    throw new Error(`Tipo de accessor não suportado: ${acc.type} (${acc.componentType})`);
  }

  const elemBytes = compBytes * compCount;
  const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const stride = bv.byteStride ?? elemBytes;

  let slice;
  if (stride === elemBytes) {
    slice = Buffer.from(srcBin.subarray(start, start + acc.count * elemBytes));
  } else {
    slice = Buffer.allocUnsafe(acc.count * elemBytes);
    for (let i = 0; i < acc.count; i++) {
      srcBin.copy(slice, i * elemBytes, start + i * stride, start + i * stride + elemBytes);
    }
  }

  // Verificar NaNs em floats
  if (acc.componentType === 5126) {
    for (let off = 0; off < slice.length; off += 4) {
      if (!Number.isFinite(slice.readFloatLE(off))) {
        throw new Error(`Valor não finito detectado no accessor ${accIdx}`);
      }
    }
  }

  return {
    bytes: slice,
    meta: {
      componentType: acc.componentType,
      count: acc.count,
      type: acc.type,
      ...(acc.normalized ? { normalized: true } : {}),
      ...(acc.min ? { min: acc.min } : {}),
      ...(acc.max ? { max: acc.max } : {}),
    },
  };
}

function buildAnimationsGlb() {
  const basePath = path.join(SRC_DIR, CLIP_FILES[0]);
  const base = readGlb(basePath);

  // Esqueleto limpo apenas com hierarquia de ossos
  const outNodes = base.json.nodes.map((n) => {
    const clean = { name: n.name };
    if (n.children) clean.children = [...n.children];
    if (n.translation) clean.translation = [...n.translation];
    if (n.rotation) clean.rotation = [...n.rotation];
    if (n.scale) clean.scale = [...n.scale];
    return clean;
  });

  const nodeIdxByName = new Map(outNodes.map((n, i) => [n.name, i]));
  const hipsCtrlOutIdx = nodeIdxByName.get("HipsCtrl");
  if (hipsCtrlOutIdx === undefined) {
    throw new Error("Nó HipsCtrl não encontrado no esqueleto Kenney.");
  }

  const rootOutIdx = nodeIdxByName.get("Root") ?? outNodes.length - 1;

  const outBufferViews = [];
  const outAccessors = [];
  const outAnimations = [];
  const binChunks = [];
  let binOffset = 0;

  function appendAccessor(copied) {
    const pad = (4 - (binOffset % 4)) % 4;
    if (pad > 0) {
      binChunks.push(Buffer.alloc(pad));
      binOffset += pad;
    }

    const bvIdx = outBufferViews.length;
    outBufferViews.push({
      buffer: 0,
      byteOffset: binOffset,
      byteLength: copied.bytes.length,
    });
    binChunks.push(copied.bytes);
    binOffset += copied.bytes.length;

    const accIdx = outAccessors.length;
    outAccessors.push({
      bufferView: bvIdx,
      ...copied.meta,
    });
    return accIdx;
  }

  for (const file of CLIP_FILES) {
    const full = path.join(SRC_DIR, file);
    const { json, bin } = readGlb(full);
    const clip = json.animations?.find((a) => a.name && a.name !== "0.Targeting Pose");
    if (!clip) {
      throw new Error(`Animação principal não encontrada em ${file}`);
    }

    const srcHipsCtrlIdx = json.nodes.findIndex((n) => n.name === "HipsCtrl");
    const samplerRemap = new Map();
    const outSamplers = [];
    const outChannels = [];
    const accessorCache = new Map();

    const getOutAccessor = (srcAccIdx) => {
      if (accessorCache.has(srcAccIdx)) return accessorCache.get(srcAccIdx);
      const copied = copyAccessorSlice(json, bin, srcAccIdx);
      const outIdx = appendAccessor(copied);
      accessorCache.set(srcAccIdx, outIdx);
      return outIdx;
    };

    for (const ch of clip.channels) {
      const targetNode = ch.target?.node;
      const targetPath = ch.target?.path;
      if (targetNode === undefined || !targetPath) continue;

      // Manter todas as rotações e APENAS a translação de HipsCtrl (para retargeting sem distorcer ossos)
      if (targetPath === "scale") continue;
      if (targetPath === "translation" && targetNode !== srcHipsCtrlIdx) continue;
      if (targetPath !== "rotation" && targetPath !== "translation") continue;

      const srcNodeName = json.nodes[targetNode]?.name;
      const outNodeIdx = srcNodeName ? nodeIdxByName.get(srcNodeName) : undefined;
      if (outNodeIdx === undefined) continue;

      let outSamplerIdx = samplerRemap.get(ch.sampler);
      if (outSamplerIdx === undefined) {
        const srcSampler = clip.samplers[ch.sampler];
        outSamplerIdx = outSamplers.length;
        outSamplers.push({
          input: getOutAccessor(srcSampler.input),
          interpolation: srcSampler.interpolation ?? "LINEAR",
          output: getOutAccessor(srcSampler.output),
        });
        samplerRemap.set(ch.sampler, outSamplerIdx);
      }

      outChannels.push({
        sampler: outSamplerIdx,
        target: {
          node: outNodeIdx,
          path: targetPath,
        },
      });
    }

    outAnimations.push({
      name: clip.name,
      samplers: outSamplers,
      channels: outChannels,
    });
  }

  const finalPad = (4 - (binOffset % 4)) % 4;
  if (finalPad > 0) {
    binChunks.push(Buffer.alloc(finalPad));
    binOffset += finalPad;
  }
  const finalBin = Buffer.concat(binChunks);

  const outJson = {
    asset: {
      version: "2.0",
      generator: "maka-online build-kenney-anims.mjs",
    },
    scene: 0,
    scenes: [{ nodes: [rootOutIdx] }],
    nodes: outNodes,
    animations: outAnimations,
    accessors: outAccessors,
    bufferViews: outBufferViews,
    buffers: [{ byteLength: finalBin.length }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(outJson), "utf8");
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jsonPad > 0) {
    jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  }

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // glTF
  header.writeUInt32LE(2, 4); // version
  header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + finalBin.length, 8);

  const jsonChunkHdr = Buffer.alloc(8);
  jsonChunkHdr.writeUInt32LE(jsonBuf.length, 0);
  jsonChunkHdr.writeUInt32LE(0x4e4f534a, 4); // JSON

  const binChunkHdr = Buffer.alloc(8);
  binChunkHdr.writeUInt32LE(finalBin.length, 0);
  binChunkHdr.writeUInt32LE(0x004e4942, 4); // BIN

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, Buffer.concat([header, jsonChunkHdr, jsonBuf, binChunkHdr, finalBin]));
  console.log(
    `OK: ${OUT_FILE} (${(fs.statSync(OUT_FILE).size / 1024).toFixed(1)} KB, ${outAnimations.length} clips)`,
  );
}

buildAnimationsGlb();
