import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Acumula geometrias estáticas com cor por vértice e funde-as num único BufferGeometry
 * para manter os draw calls muito abaixo do orçamento (< 40).
 */
export class StaticGeoBuilder {
  private parts: THREE.BufferGeometry[] = [];
  private tmpColor = new THREE.Color();
  private tmpMat = new THREE.Matrix4();
  private tmpQuat = new THREE.Quaternion();
  private tmpPos = new THREE.Vector3();
  private tmpScale = new THREE.Vector3(1, 1, 1);

  addBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    hex: string,
    rotY = 0,
    rotX = 0,
    rotZ = 0,
  ) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    this.pushTransformed(g, x, y, z, hex, rotX, rotY, rotZ);
  }

  addCylinder(
    x: number,
    y: number,
    z: number,
    rt: number,
    rb: number,
    h: number,
    segs: number,
    hex: string,
    rotX = 0,
    rotY = 0,
    rotZ = 0,
  ) {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs).toNonIndexed();
    this.pushTransformed(g, x, y, z, hex, rotX, rotY, rotZ);
  }

  addCone(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    segs: number,
    hex: string,
    rotX = 0,
    rotY = 0,
    rotZ = 0,
  ) {
    const g = new THREE.ConeGeometry(r, h, segs).toNonIndexed();
    this.pushTransformed(g, x, y, z, hex, rotX, rotY, rotZ);
  }

  private pushTransformed(
    g: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    hex: string,
    rotX: number,
    rotY: number,
    rotZ: number,
  ) {
    this.tmpPos.set(x, y, z);
    this.tmpQuat.setFromEuler(new THREE.Euler(rotX, rotY, rotZ));
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    g.applyMatrix4(this.tmpMat);

    const count = g.getAttribute("position").count;
    this.tmpColor.set(hex);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = this.tmpColor.r;
      colors[i * 3 + 1] = this.tmpColor.g;
      colors[i * 3 + 2] = this.tmpColor.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.deleteAttribute("uv");
    this.parts.push(g);
  }

  build(): THREE.BufferGeometry | null {
    if (this.parts.length === 0) return null;
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    return merged;
  }
}
