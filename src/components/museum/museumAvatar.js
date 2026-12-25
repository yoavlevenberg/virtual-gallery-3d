// museumAvatar.js — the visitor figure (the museum's "person").
// Framework-free. museumEngine.js builds it once and animates the limb pivots it returns,
// so the walk cycle (legL/legR/armL/armR .rotation.x) keeps working exactly as before.
import * as THREE from "three";

const PI = Math.PI;

/**
 * buildAvatar({ lin, shadowTex }) -> { avatar, shadow, legL, legR, armL, armR }
 *
 * Feet rest at y = 0, the figure faces -Z, and each limb group pivots at the hip
 * (y = 0.9) or the shoulder (y = 1.44) with its geometry hanging below the pivot.
 */
export function buildAvatar({ lin, shadowTex }) {
  // Lit by the environment map, like the rest of the furniture; colours go through the engine's `lin`.
  const lam = hex => new THREE.MeshStandardMaterial({ color: lin(hex), roughness: 0.8, envMapIntensity: 0.75 });
  const coatMat = lam(0x3a4148);
  const trimMat = lam(0x2c3136);
  const skinMat = lam(0xd9b796);
  const hairMat = lam(0x2a2622);
  const trouserMat = lam(0x23211f);
  const shoeMat = lam(0x1b1814);
  const collarMat = new THREE.MeshStandardMaterial({ color: lin(0xefe6d5), roughness: 0.8, envMapIntensity: 0.75, side: THREE.DoubleSide });
  const brassMat = lam(0xa8813f);

  const avatar = new THREE.Group();
  const add = o => { avatar.add(o); return o; };
  const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return add(m); };

  /* ---------- coat: one lathed silhouette (hem, waist, chest, shoulders) ---------- */
  const profile = [
    [0.020, 0.585], [0.232, 0.590], [0.226, 0.660], [0.212, 0.820],
    [0.182, 1.000], [0.206, 1.220], [0.198, 1.360], [0.152, 1.470],
    [0.086, 1.515], [0.012, 1.530],
  ];
  const torso = new THREE.Mesh(
    new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[0], p[1])), 28), coatMat);
  torso.scale.z = 0.74; // squash front-to-back so it reads as a body, not a barrel
  add(torso);

  const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.239, 0.05, 28), trimMat);
  hem.position.y = 0.615; hem.scale.z = 0.74; add(hem);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.138, 0.08, 22, 1, true), collarMat);
  collar.position.y = 1.468; add(collar);

  [[1.300, -0.155], [1.160, -0.150], [1.020, -0.143]]
    .forEach(([y, z]) => mesh(new THREE.SphereGeometry(0.017, 10, 8), brassMat, 0, y, z));

  /* ---------- legs ---------- */
  const HIP = 0.9;
  const leg = side => {
    const p = new THREE.Group();
    p.position.set(side * 0.115, HIP, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.062, 0.42, 14), trouserMat);
    thigh.position.y = -0.21; p.add(thigh);
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 12), trouserMat);
    knee.position.y = -0.42; p.add(knee);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.048, 0.41, 14), trouserMat);
    shin.position.y = -0.615; p.add(shin);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.07, 0.215), shoeMat);
    boot.position.set(0, -0.850, -0.038); p.add(boot);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.113, 0.03, 0.222), shoeMat);
    sole.position.set(0, -0.885, -0.038); p.add(sole);
    avatar.add(p); return p;
  };
  const legL = leg(-1), legR = leg(1);

  /* ---------- arms ---------- */
  const SHOULDER = 1.44;
  const arm = side => {
    const p = new THREE.Group();
    p.position.set(side * 0.245, SHOULDER, 0);
    p.rotation.z = side * 0.07; // a slight outward hang; the engine drives rotation.x
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.0555, 14, 12), coatMat); p.add(top);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.30, 12), coatMat);
    upper.position.y = -0.15; p.add(upper);
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), coatMat);
    elbow.position.y = -0.30; p.add(elbow);
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.040, 0.28, 12), coatMat);
    fore.position.y = -0.44; p.add(fore);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.028, 12), trimMat);
    cuff.position.y = -0.575; p.add(cuff);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), skinMat);
    hand.position.set(0, -0.622, -0.006); hand.scale.set(0.85, 1.15, 0.75); p.add(hand);
    avatar.add(p); return p;
  };
  const armL = arm(-1), armR = arm(1);

  [-1, 1].forEach(s => { // shoulder caps blend sleeve into coat
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 14), coatMat);
    cap.position.set(s * 0.175, 1.425, 0); cap.scale.set(1.25, 0.86, 0.8); add(cap);
  });

  /* ---------- neck, head, face ---------- */
  mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.14, 16), skinMat, 0, 1.545, 0);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.108, 26, 20), skinMat);
  head.position.y = 1.68; head.scale.set(0.97, 1.13, 1.02); add(head);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.05, 12), skinMat);
  nose.position.set(0, 1.660, -0.105); nose.rotation.x = -PI / 2; add(nose);

  [-1, 1].forEach(s => {
    mesh(new THREE.SphereGeometry(0.016, 10, 8), hairMat, s * 0.041, 1.692, -0.094);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.011, 0.014), hairMat);
    brow.position.set(s * 0.045, 1.712, -0.094); brow.rotation.z = -s * 0.1; add(brow);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), skinMat);
    ear.position.set(s * 0.1, 1.686, 0.004); ear.scale.set(0.5, 1.05, 0.8); add(ear);
  });

  // Hairline sits just above the brows; a back mass covers the nape, a bun sits on top of it.
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.114, 26, 20, 0, PI * 2, 0, PI * 0.44), hairMat);
  hair.position.y = 1.686; hair.rotation.x = 0.16; hair.scale.set(0.99, 1.14, 1.04); add(hair);

  const nape = new THREE.Mesh(new THREE.SphereGeometry(0.088, 20, 14), hairMat);
  nape.position.set(0, 1.665, 0.052); nape.scale.set(1.02, 1.18, 0.92); add(nape);

  const bun = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), hairMat);
  bun.position.set(0, 1.700, 0.125); bun.scale.set(1, 0.95, 0.85); add(bun);

  /* ---------- contact shadow (stays on the floor; the engine moves it) ---------- */
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -PI / 2; shadow.position.y = 0.012;

  return { avatar, shadow, legL, legR, armL, armR };
}