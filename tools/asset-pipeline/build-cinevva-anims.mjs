/**
 * Descarrega 21 animações CC0 da Cinevva Character Animation Library (cdn.cinevva.com)
 * e faz retargeting exacto em espaço global para o esqueleto Kenney Protagonists
 * (`character-medium.glb`), gerando um único GLB leve:
 *   apps/web/public/models/characters/kenney/cinevva-animations.glb
 *
 * Uso:
 *   node tools/asset-pipeline/build-cinevva-anims.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const require = createRequire(import.meta.url);
const THREE = require(path.join(REPO_ROOT, "apps", "web", "node_modules", "three"));

const CDN_BASE = "https://cdn.cinevva.com/rt/clips/1";
const CACHE_DIR =
  "C:/Users/Adalberto Dev/.gemini/antigravity/brain/0034a80c-1156-4284-9046-403ea717cd5b/scratch/cinevva-clips";
const DST_RIG_PATH = path.join(
  REPO_ROOT,
  "apps",
  "web",
  "public",
  "models",
  "characters",
  "kenney",
  "character-medium.glb",
);
const OUT_FILE = path.join(
  REPO_ROOT,
  "apps",
  "web",
  "public",
  "models",
  "characters",
  "kenney",
  "cinevva-animations.glb",
);

const CLIPS = [
  { file: "idle-loop.glb", name: "Idle" },
  { file: "idle-look-around-loop.glb", name: "IdleLook" },
  { file: "idle-fold-arms-loop.glb", name: "IdleArms" },
  { file: "idle-talking-loop.glb", name: "Talk" },
  { file: "idle-talking-phone-loop.glb", name: "TalkPhone" },
  { file: "walk-loop.glb", name: "Stroll" },
  { file: "jog-fwd-loop.glb", name: "Walk" },
  { file: "sprint-loop.glb", name: "Run" },
  { file: "jump-start.glb", name: "Jump" },
  { file: "punch-jab.glb", name: "PunchJab" },
  { file: "punch-cross.glb", name: "PunchCross" },
  { file: "kick.glb", name: "Kick" },
  { file: "push-loop.glb", name: "Grab" },
  { file: "idle-shield-loop.glb", name: "Block" },
  { file: "overhand-throw.glb", name: "Throw" },
  { file: "pistol-shoot.glb", name: "Shoot" },
  { file: "hit-chest.glb", name: "Hit" },
  { file: "death01.glb", name: "Death1" },
  { file: "death02.glb", name: "Death2" },
  { file: "dance-loop.glb", name: "Dance" },
  { file: "celebration.glb", name: "Celebrate" },
];

/** Ordem topológica estrita (pais sempre antes dos filhos). */
const BONE_MAP = [
  ["pelvis", "Hips"],
  ["spine_01", "Spine"],
  ["spine_02", "Chest"],
  ["spine_03", "UpperChest"],
  ["neck_01", "Neck"],
  ["Head", "Head"],
  ["clavicle_l", "LeftShoulder"],
  ["upperarm_l", "LeftArm"],
  ["lowerarm_l", "LeftForeArm"],
  ["hand_l", "LeftHand"],
  ["clavicle_r", "RightShoulder"],
  ["upperarm_r", "RightArm"],
  ["lowerarm_r", "RightForeArm"],
  ["hand_r", "RightHand"],
  ["thigh_l", "LeftUpLeg"],
  ["calf_l", "LeftLeg"],
  ["foot_l", "LeftFoot"],
  ["ball_l", "LeftToes"],
  ["thigh_r", "RightUpLeg"],
  ["calf_r", "RightLeg"],
  ["foot_r", "RightFoot"],
  ["ball_r", "RightToes"],
];

const FPS = 30;

const TYPE_COMPONENTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
};

function parseGlb(buf, label) {
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  if (magic !== 0x46546c67 || version !== 2) {
    throw new Error(`GLB inválido: ${label}`);
  }
  let offset = 12;
  let json = null;
  let bin = Buffer.alloc(0);
  while (offset < buf.length) {
    const chunkLen = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    const chunkData = buf.subarray(offset + 8, offset + 8 + chunkLen);
    if (chunkType === 0x4e4f534a) json = JSON.parse(chunkData.toString("utf8"));
    else if (chunkType === 0x004e4942) bin = chunkData;
    offset += 8 + chunkLen;
  }
  if (!json) throw new Error(`Chunk JSON ausente em ${label}`);
  return { json, bin };
}

function readFloatAccessor(json, bin, accIdx) {
  const acc = json.accessors[accIdx];
  const bv = json.bufferViews[acc.bufferView];
  const comps = TYPE_COMPONENTS[acc.type];
  if (!acc || !bv || !comps || acc.componentType !== 5126) {
    throw new Error(`Accessor float inválido: ${accIdx}`);
  }
  const stride = bv.byteStride ?? comps * 4;
  const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const out = new Float32Array(acc.count * comps);
  for (let i = 0; i < acc.count; i++) {
    const off = start + i * stride;
    for (let c = 0; c < comps; c++) {
      out[i * comps + c] = bin.readFloatLE(off + c * 4);
    }
  }
  return { count: acc.count, comps, data: out };
}

function buildSkeletonTree(json) {
  const nodes = json.nodes.map((n) => {
    const obj = new THREE.Object3D();
    obj.name = n.name ?? "";
    if (n.translation) obj.position.fromArray(n.translation);
    if (n.rotation) obj.quaternion.fromArray(n.rotation);
    if (n.scale) obj.scale.fromArray(n.scale);
    return obj;
  });

  const hasParent = new Set();
  json.nodes.forEach((n, i) => {
    for (const c of n.children ?? []) {
      nodes[i].add(nodes[c]);
      hasParent.add(c);
    }
  });

  const root = new THREE.Object3D();
  const rootIndices = json.scenes?.[json.scene ?? 0]?.nodes ?? [];
  if (rootIndices.length > 0) {
    for (const idx of rootIndices) root.add(nodes[idx]);
  } else {
    nodes.forEach((o, i) => {
      if (!hasParent.has(i)) root.add(o);
    });
  }
  root.updateMatrixWorld(true);

  const byName = new Map();
  for (const o of nodes) {
    if (o.name && !byName.has(o.name)) byName.set(o.name, o);
  }

  const restPos = nodes.map((o) => o.position.clone());
  const restQuat = nodes.map((o) => o.quaternion.clone());
  const restScale = nodes.map((o) => o.scale.clone());
  const restWorldQuat = nodes.map((o) => o.getWorldQuaternion(new THREE.Quaternion()));
  const restWorldPos = nodes.map((o) => o.getWorldPosition(new THREE.Vector3()));

  function resetToRest() {
    for (let i = 0; i < nodes.length; i++) {
      nodes[i].position.copy(restPos[i]);
      nodes[i].quaternion.copy(restQuat[i]);
      nodes[i].scale.copy(restScale[i]);
    }
    root.updateMatrixWorld(true);
  }

  return { nodes, root, byName, restWorldQuat, restWorldPos, resetToRest };
}

function sampleTrack(times, values, comps, interp, t, out) {
  const n = times.length;
  const block = interp === "CUBICSPLINE" ? 3 : 1;
  const valOffset = interp === "CUBICSPLINE" ? 1 : 0;

  if (n === 1 || t <= times[0]) {
    const base = valOffset * comps;
    for (let c = 0; c < comps; c++) out[c] = values[base + c];
    return;
  }
  if (t >= times[n - 1]) {
    const base = ((n - 1) * block + valOffset) * comps;
    for (let c = 0; c < comps; c++) out[c] = values[base + c];
    return;
  }

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }

  const dt = times[hi] - times[lo];
  const alpha = interp === "STEP" || dt <= 1e-7 ? 0 : (t - times[lo]) / dt;
  const b0 = (lo * block + valOffset) * comps;
  const b1 = (hi * block + valOffset) * comps;

  if (comps === 4) {
    const q0 = new THREE.Quaternion(values[b0], values[b0 + 1], values[b0 + 2], values[b0 + 3]).normalize();
    const q1 = new THREE.Quaternion(values[b1], values[b1 + 1], values[b1 + 2], values[b1 + 3]).normalize();
    q0.slerp(q1, alpha);
    out[0] = q0.x;
    out[1] = q0.y;
    out[2] = q0.z;
    out[3] = q0.w;
  } else {
    for (let c = 0; c < comps; c++) {
      out[c] = values[b0 + c] + (values[b1 + c] - values[b0 + c]) * alpha;
    }
  }
}

async function fetchOrLoadClip(file) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const cachePath = path.join(CACHE_DIR, file);
  if (fs.existsSync(cachePath)) {
    return fs.readFileSync(cachePath);
  }
  const url = `${CDN_BASE}/${file}`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!res.ok) {
    throw new Error(`Falha ao baixar ${url}: HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(cachePath, buf);
  return buf;
}

function retargetClip(srcBuf, dstTree, clipName) {
  dstTree.resetToRest();
  const { json: srcJson, bin: srcBin } = parseGlb(srcBuf, clipName);
  const srcAnim = srcJson.animations?.[0];
  if (!srcAnim) throw new Error(`Clip sem animação em ${clipName}`);

  const srcTree = buildSkeletonTree(srcJson);
  const srcIdxByName = new Map(srcJson.nodes.map((n, i) => [n.name, i]));
  const dstIdxByName = new Map();
  dstTree.nodes.forEach((o, i) => {
    if (o.name) dstIdxByName.set(o.name, i);
  });

  const srcPelvisIdx = srcIdxByName.get("pelvis");
  const dstHipsCtrlIdx = dstIdxByName.get("HipsCtrl");
  if (srcPelvisIdx === undefined || dstHipsCtrlIdx === undefined) {
    throw new Error(`Osso raiz ausente ao fazer retargeting de ${clipName}`);
  }

  const decodedChannels = [];
  let duration = 0;
  for (const ch of srcAnim.channels) {
    if (ch.target?.node === undefined || !ch.target?.path) continue;
    if (ch.target.path !== "rotation" && ch.target.path !== "translation") continue;
    const sampler = srcAnim.samplers[ch.sampler];
    const times = readFloatAccessor(srcJson, srcBin, sampler.input);
    const values = readFloatAccessor(srcJson, srcBin, sampler.output);
    const tMax = times.data[times.data.length - 1] ?? 0;
    if (tMax > duration) duration = tMax;
    decodedChannels.push({
      nodeIdx: ch.target.node,
      path: ch.target.path,
      interp: sampler.interpolation ?? "LINEAR",
      times: times.data,
      values: values.data,
      comps: values.comps,
    });
  }

  const frameCount = Math.max(2, Math.round(duration * FPS) + 1);
  const sampleTimes = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    sampleTimes[f] = f === frameCount - 1 ? duration : (f / (frameCount - 1)) * duration;
  }

  const srcPelvisNode = srcTree.nodes[srcPelvisIdx];
  const srcPelvisRestPos = srcTree.restWorldPos[srcPelvisIdx];
  const dstHipsCtrlNode = dstTree.nodes[dstHipsCtrlIdx];
  const dstHipsCtrlRestPos = dstHipsCtrlNode.position.clone();
  const dstHipsCtrlParent = dstHipsCtrlNode.parent;
  const scaleRatio = dstHipsCtrlRestPos.y / Math.max(0.1, srcPelvisRestPos.y);

  const hipsCtrlPositions = new Float32Array(frameCount * 3);
  const boneRotations = BONE_MAP.map(() => new Float32Array(frameCount * 4));
  const prevQuats = BONE_MAP.map(() => null);

  const tmpVec = [0, 0, 0];
  const tmpQuat = [0, 0, 0, 1];
  const srcWorldQ = new THREE.Quaternion();
  const invSrcRestQ = new THREE.Quaternion();
  const deltaWorldQ = new THREE.Quaternion();
  const dstTargetWorldQ = new THREE.Quaternion();
  const parentWorldQ = new THREE.Quaternion();
  const localQ = new THREE.Quaternion();
  const pelvisWorldPos = new THREE.Vector3();
  const pelvisDelta = new THREE.Vector3();
  const parentWorldQuat = new THREE.Quaternion();

  for (let f = 0; f < frameCount; f++) {
    const t = sampleTimes[f];
    srcTree.resetToRest();
    for (const ch of decodedChannels) {
      const node = srcTree.nodes[ch.nodeIdx];
      if (!node) continue;
      if (ch.path === "translation") {
        sampleTrack(ch.times, ch.values, 3, ch.interp, t, tmpVec);
        node.position.set(tmpVec[0], tmpVec[1], tmpVec[2]);
      } else if (ch.path === "rotation") {
        sampleTrack(ch.times, ch.values, 4, ch.interp, t, tmpQuat);
        node.quaternion.set(tmpQuat[0], tmpQuat[1], tmpQuat[2], tmpQuat[3]);
      }
    }
    srcTree.root.updateMatrixWorld(true);

    dstTree.resetToRest();

    // Translação de HipsCtrl no espaço do pai (Root) a partir do deslocamento mundial da pélvis
    srcPelvisNode.getWorldPosition(pelvisWorldPos);
    pelvisDelta.subVectors(pelvisWorldPos, srcPelvisRestPos).multiplyScalar(scaleRatio);
    if (dstHipsCtrlParent) {
      dstHipsCtrlParent.getWorldQuaternion(parentWorldQuat).invert();
      pelvisDelta.applyQuaternion(parentWorldQuat);
    }
    dstHipsCtrlNode.position.copy(dstHipsCtrlRestPos).add(pelvisDelta);
    dstTree.root.updateMatrixWorld(true);

    hipsCtrlPositions[f * 3] = dstHipsCtrlNode.position.x;
    hipsCtrlPositions[f * 3 + 1] = dstHipsCtrlNode.position.y;
    hipsCtrlPositions[f * 3 + 2] = dstHipsCtrlNode.position.z;

    for (let bi = 0; bi < BONE_MAP.length; bi++) {
      const [srcName, dstName] = BONE_MAP[bi];
      const sIdx = srcIdxByName.get(srcName);
      const dIdx = dstIdxByName.get(dstName);
      if (sIdx === undefined || dIdx === undefined) continue;

      const sNode = srcTree.nodes[sIdx];
      const dNode = dstTree.nodes[dIdx];
      sNode.getWorldQuaternion(srcWorldQ);
      invSrcRestQ.copy(srcTree.restWorldQuat[sIdx]).invert();

      deltaWorldQ.multiplyQuaternions(srcWorldQ, invSrcRestQ);
      dstTargetWorldQ.multiplyQuaternions(deltaWorldQ, dstTree.restWorldQuat[dIdx]);

      if (dNode.parent) {
        dNode.parent.getWorldQuaternion(parentWorldQ).invert();
        localQ.multiplyQuaternions(parentWorldQ, dstTargetWorldQ);
      } else {
        localQ.copy(dstTargetWorldQ);
      }
      localQ.normalize();

      const prev = prevQuats[bi];
      if (prev && localQ.dot(prev) < 0) {
        localQ.set(-localQ.x, -localQ.y, -localQ.z, -localQ.w);
      }
      prevQuats[bi] = localQ.clone();

      dNode.quaternion.copy(localQ);
      dNode.updateMatrixWorld(true);

      const dstArr = boneRotations[bi];
      dstArr[f * 4] = localQ.x;
      dstArr[f * 4 + 1] = localQ.y;
      dstArr[f * 4 + 2] = localQ.z;
      dstArr[f * 4 + 3] = localQ.w;
    }
  }

  return {
    name: clipName,
    times: sampleTimes,
    hipsCtrlIdx: dstHipsCtrlIdx,
    hipsCtrlPositions,
    boneIndices: BONE_MAP.map(([, dstName]) => dstIdxByName.get(dstName)),
    boneRotations,
  };
}

function minMaxVec3(arr) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < arr.length; i += 3) {
    for (let c = 0; c < 3; c++) {
      if (arr[i + c] < min[c]) min[c] = arr[i + c];
      if (arr[i + c] > max[c]) max[c] = arr[i + c];
    }
  }
  return { min, max };
}

async function main() {
  const dstBuf = fs.readFileSync(DST_RIG_PATH);
  const { json: dstJson } = parseGlb(dstBuf, DST_RIG_PATH);
  const dstTree = buildSkeletonTree(dstJson);

  const outNodes = dstJson.nodes.map((n) => {
    const clean = { name: n.name };
    if (n.children) clean.children = [...n.children];
    if (n.translation) clean.translation = [...n.translation];
    if (n.rotation) clean.rotation = [...n.rotation];
    if (n.scale) clean.scale = [...n.scale];
    return clean;
  });

  const rootOutIdx = outNodes.findIndex((n) => n.name === "Root");
  const outBufferViews = [];
  const outAccessors = [];
  const outAnimations = [];
  const binChunks = [];
  let binOffset = 0;

  function appendFloatAccessor(f32, type, includeMinMax = false) {
    const pad = (4 - (binOffset % 4)) % 4;
    if (pad > 0) {
      binChunks.push(Buffer.alloc(pad));
      binOffset += pad;
    }
    const raw = Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength);
    const bvIdx = outBufferViews.length;
    outBufferViews.push({ buffer: 0, byteOffset: binOffset, byteLength: raw.length });
    binChunks.push(raw);
    binOffset += raw.length;

    const comps = TYPE_COMPONENTS[type];
    const acc = {
      bufferView: bvIdx,
      componentType: 5126,
      count: f32.length / comps,
      type,
    };
    if (includeMinMax && type === "SCALAR") {
      acc.min = [f32[0]];
      acc.max = [f32[f32.length - 1]];
    } else if (includeMinMax && type === "VEC3") {
      const mm = minMaxVec3(f32);
      acc.min = mm.min;
      acc.max = mm.max;
    }
    const accIdx = outAccessors.length;
    outAccessors.push(acc);
    return accIdx;
  }

  for (const spec of CLIPS) {
    process.stdout.write(`Processando ${spec.name} (${spec.file})... `);
    const srcBuf = await fetchOrLoadClip(spec.file);
    const ret = retargetClip(srcBuf, dstTree, spec.name);

    const timeAccIdx = appendFloatAccessor(ret.times, "SCALAR", true);
    const outSamplers = [];
    const outChannels = [];

    // HipsCtrl translation
    const posAccIdx = appendFloatAccessor(ret.hipsCtrlPositions, "VEC3", true);
    outSamplers.push({ input: timeAccIdx, interpolation: "LINEAR", output: posAccIdx });
    outChannels.push({
      sampler: 0,
      target: { node: ret.hipsCtrlIdx, path: "translation" },
    });

    // Rotations dos 22 ossos mapeados
    for (let bi = 0; bi < ret.boneIndices.length; bi++) {
      const nodeIdx = ret.boneIndices[bi];
      if (nodeIdx === undefined) continue;
      const rotAccIdx = appendFloatAccessor(ret.boneRotations[bi], "VEC4", false);
      const samplerIdx = outSamplers.length;
      outSamplers.push({ input: timeAccIdx, interpolation: "LINEAR", output: rotAccIdx });
      outChannels.push({
        sampler: samplerIdx,
        target: { node: nodeIdx, path: "rotation" },
      });
    }

    outAnimations.push({
      name: ret.name,
      samplers: outSamplers,
      channels: outChannels,
    });
    console.log(`${ret.times.length} frames (${ret.times[ret.times.length - 1].toFixed(2)}s)`);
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
      generator: "maka-online build-cinevva-anims.mjs",
    },
    scene: 0,
    scenes: [{ nodes: [rootOutIdx >= 0 ? rootOutIdx : outNodes.length - 1] }],
    nodes: outNodes,
    animations: outAnimations,
    accessors: outAccessors,
    bufferViews: outBufferViews,
    buffers: [{ byteLength: finalBin.length }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(outJson), "utf8");
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jsonPad > 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + finalBin.length, 8);

  const jsonHdr = Buffer.alloc(8);
  jsonHdr.writeUInt32LE(jsonBuf.length, 0);
  jsonHdr.writeUInt32LE(0x4e4f534a, 4);

  const binHdr = Buffer.alloc(8);
  binHdr.writeUInt32LE(finalBin.length, 0);
  binHdr.writeUInt32LE(0x004e4942, 4);

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, Buffer.concat([header, jsonHdr, jsonBuf, binHdr, finalBin]));
  console.log(
    `OK: ${OUT_FILE} (${(fs.statSync(OUT_FILE).size / 1024).toFixed(1)} KB, ${outAnimations.length} clips)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
