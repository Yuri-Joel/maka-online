/**
 * "Ver através": tudo o que está entre a câmara e o jogador local (paredes, telhados, toldos, copas das árvores,
 * postes e fios) fica a ~25% numa trama pontilhada (dither), para o boneco nunca ficar escondido.
 * É o mesmo que lançar um raio câmara → jogador e esbater o que ele apanha, mas feito no shader.
 * Funciona com os materiais Lambert juntos (merged) do bairro, sem custo de draw calls.
 */
import * as THREE from "three";

export const seeThroughUniforms = {
  uPlayer: { value: new THREE.Vector3(0, -100, 0) },
  uRadius: { value: 2.1 },
};

export function applySeeThrough(material: THREE.Material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPlayer = seeThroughUniforms.uPlayer;
    shader.uniforms.uRadius = seeThroughUniforms.uRadius;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vMakaWorld;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvMakaWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vMakaWorld;\nuniform vec3 uPlayer;\nuniform float uRadius;",
      )
      .replace(
        "void main() {",
        `void main() {
  {
    vec3 target = uPlayer + vec3(0.0, 0.9, 0.0);
    vec3 seg = target - cameraPosition;
    float len2 = dot(seg, seg);
    float t = dot(vMakaWorld - cameraPosition, seg) / len2;
    // só o que está entre a câmara e o jogador (e acima da cintura dele, para o chão não abrir)
    if (t > 0.0 && t < 0.97 && vMakaWorld.y > 0.6) {
      float d = length(vMakaWorld - (cameraPosition + seg * t));
      if (d < uRadius) {
        // trama 2×2: no centro fica 1 em cada 4 píxeis (~25%); na borda vai enchendo até ficar opaco
        vec2 p = mod(floor(gl_FragCoord.xy), 2.0);
        float cell = p.x + p.y * 2.0; // 0..3
        float keep = mix(1.0, 4.0, smoothstep(uRadius * 0.6, uRadius, d));
        if (cell >= keep) discard;
      }
    }
  }`,
      );
  };
  // chave de cache própria, para o three não reutilizar o programa sem o buraco
  material.customProgramCacheKey = () => "maka-see-through";
}
