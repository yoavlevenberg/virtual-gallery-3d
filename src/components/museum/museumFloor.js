// museumFloor.js — the polish on the wooden floor: the room is drawn once more from below the
// floor into a small picture, and the floor shows a soft, blurred part of it.
import * as THREE from "three";

export function createPolish(renderer) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const u = { tMirror: { value: target.texture }, mMirror: { value: new THREE.Matrix4() }, kMirror: { value: 1 } };
  const cam = new THREE.PerspectiveCamera(), dir = new THREE.Vector3(), up = new THREE.Vector3();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  return {
    polish(mat) {
      mat.onBeforeCompile = s => {
        Object.assign(s.uniforms, u);
        s.vertexShader = s.vertexShader
          .replace("#include <common>", "#include <common>\nuniform mat4 mMirror; varying vec4 vMir; varying vec3 vFloor;")
          .replace("#include <project_vertex>", "#include <project_vertex>\nvec4 wFloor = modelMatrix * vec4(transformed, 1.0); vFloor = wFloor.xyz; vMir = mMirror * wFloor;");
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform sampler2D tMirror; uniform float kMirror; varying vec4 vMir; varying vec3 vFloor;")
          .replace("#include <opaque_fragment>", `
            if (kMirror > 0.0) {
              vec2 mUv = vMir.xy / vMir.w;
              float grain = diffuseColor.g * 0.5;
              vec3 mCol = texture2D(tMirror, mUv, 2.0).rgb * 0.34;
              mCol += texture2D(tMirror, mUv + vec2(0.0, 0.012), 2.8).rgb * 0.22 + texture2D(tMirror, mUv - vec2(0.0, 0.012), 2.8).rgb * 0.22;
              mCol += texture2D(tMirror, mUv + vec2(0.008, 0.0), 2.8).rgb * 0.11 + texture2D(tMirror, mUv - vec2(0.008, 0.0), 2.8).rgb * 0.11;
              float graze = 1.0 - clamp(normalize(cameraPosition - vFloor).y, 0.0, 1.0);
              outgoingLight += mCol * kMirror * (0.035 + 0.3 * pow(graze, 3.0)) * (0.75 + grain);
            }
            #include <opaque_fragment>`);
      };
      return mat;
    },
    setSize(w, h) { target.setSize(Math.max(4, Math.round(w)), Math.max(4, Math.round(h))); },
    setOn(v) { u.kMirror.value = v ? 1 : 0; },
    get on() { return u.kMirror.value > 0; },
    /** Draw what the floor reflects. `floors` are hidden meanwhile: they cannot read the picture they are in. */
    render(scene, camera, floors) {
      camera.updateMatrixWorld();
      camera.getWorldDirection(dir); up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      cam.position.copy(camera.position); cam.position.y *= -1;
      dir.y *= -1; up.y *= -1; cam.up.copy(up);
      cam.lookAt(dir.add(cam.position)); cam.updateMatrixWorld();
      cam.projectionMatrix.copy(camera.projectionMatrix); cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      u.mMirror.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      const seen = floors.map(f => f.visible); floors.forEach(f => { f.visible = false; });
      renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null);
      floors.forEach((f, i) => { f.visible = seen[i]; });
    },
    dispose() { target.dispose(); },
  };
}
