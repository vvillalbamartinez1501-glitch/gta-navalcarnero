import * as THREE from 'three';

/**
 * Crea un coche deportivo estilizado tipo GTA compuesto por primitivas de Three.js,
 * orientado hacia -Z (adelante), con ruedas delanteras directrices, giro de rodadura,
 * faros delanteros (con haces SpotLight de noche) y luces de freno dinámicas.
 */
export function createCar(scene) {
  const root = new THREE.Group();
  root.name = 'PlayerCar';

  // Grupo visual para inclinación de carrocería (pitch/roll al acelerar/girar)
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  // Materiales
  const paintMat = new THREE.MeshStandardMaterial({
    color: '#d93829', // Rojo deportivo clásico
    roughness: 0.26,
    metalness: 0.55,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: '#1b1e24',
    roughness: 0.65,
    metalness: 0.25,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: '#141c29',
    roughness: 0.12,
    metalness: 0.85,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#d6dce5',
    roughness: 0.2,
    metalness: 0.9,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fffbe6',
    emissive: new THREE.Color('#fff1bd'),
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#991111',
    emissive: new THREE.Color('#ff1e1e'),
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });

  // Chasis inferior
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.54, 4.35), paintMat);
  lowerBody.position.set(0, 0.56, 0);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  bodyTilt.add(lowerBody);

  // Parachoques delantero y trasero
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.26, 0.28), trimMat);
  frontBumper.position.set(0, 0.36, -2.14);
  frontBumper.castShadow = true;
  bodyTilt.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.28, 0.26), trimMat);
  rearBumper.position.set(0, 0.37, 2.13);
  rearBumper.castShadow = true;
  bodyTilt.add(rearBumper);

  // Parrilla delantera
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.2, 0.08), trimMat);
  grille.position.set(0, 0.54, -2.18);
  bodyTilt.add(grille);

  // Cabina / techo
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.54, 2.05), paintMat);
  cabin.position.set(0, 1.06, 0.12);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  bodyTilt.add(cabin);

  // Parabrisas delantero y luna trasera inclinados
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.46, 0.08), glassMat);
  frontGlass.position.set(0, 1.02, -0.9);
  frontGlass.rotation.x = 0.38;
  bodyTilt.add(frontGlass);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.44, 0.08), glassMat);
  rearGlass.position.set(0, 1.02, 1.16);
  rearGlass.rotation.x = -0.4;
  bodyTilt.add(rearGlass);

  // Ventanillas laterales
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.38, 1.55), glassMat);
  sideGlass.position.set(0, 1.06, 0.12);
  bodyTilt.add(sideGlass);

  // Alerón trasero deportivo
  const spoilerWing = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.07, 0.28), trimMat);
  spoilerWing.position.set(0, 0.96, 1.98);
  spoilerWing.castShadow = true;
  bodyTilt.add(spoilerWing);

  const pillarGeo = new THREE.BoxGeometry(0.08, 0.16, 0.14);
  const spL = new THREE.Mesh(pillarGeo, trimMat);
  spL.position.set(-0.62, 0.86, 1.98);
  const spR = new THREE.Mesh(pillarGeo, trimMat);
  spR.position.set(0.62, 0.86, 1.98);
  bodyTilt.add(spL, spR);

  // Retrovisores
  const mirrorGeo = new THREE.BoxGeometry(0.2, 0.12, 0.14);
  const mirrorL = new THREE.Mesh(mirrorGeo, paintMat);
  mirrorL.position.set(-0.98, 0.88, -0.58);
  const mirrorR = new THREE.Mesh(mirrorGeo, paintMat);
  mirrorR.position.set(0.98, 0.88, -0.58);
  bodyTilt.add(mirrorL, mirrorR);

  // Faros delanteros
  const headGeo = new THREE.BoxGeometry(0.38, 0.16, 0.08);
  const headL = new THREE.Mesh(headGeo, headlightMat);
  headL.position.set(-0.66, 0.62, -2.16);
  const headR = new THREE.Mesh(headGeo, headlightMat);
  headR.position.set(0.66, 0.62, -2.16);
  bodyTilt.add(headL, headR);

  // Haces de luz de los faros (activos al atardecer y de noche)
  const spotLeft = new THREE.SpotLight('#fff0cc', 0, 48, Math.PI / 5.2, 0.55, 1.4);
  spotLeft.position.set(-0.65, 0.68, -2.1);
  const spotLeftTarget = new THREE.Object3D();
  spotLeftTarget.position.set(-0.8, 0.0, -18);
  root.add(spotLeft, spotLeftTarget);
  spotLeft.target = spotLeftTarget;

  const spotRight = new THREE.SpotLight('#fff0cc', 0, 48, Math.PI / 5.2, 0.55, 1.4);
  spotRight.position.set(0.65, 0.68, -2.1);
  const spotRightTarget = new THREE.Object3D();
  spotRightTarget.position.set(0.8, 0.0, -18);
  root.add(spotRight, spotRightTarget);
  spotRight.target = spotRightTarget;

  // Luces traseras y de freno
  const tailGeo = new THREE.BoxGeometry(0.44, 0.16, 0.08);
  const tailL = new THREE.Mesh(tailGeo, taillightMat);
  tailL.position.set(-0.64, 0.64, 2.16);
  const tailR = new THREE.Mesh(tailGeo, taillightMat);
  tailR.position.set(0.64, 0.64, 2.16);
  bodyTilt.add(tailL, tailR);

  // Tubos de escape
  const exhaustGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.2, 8);
  exhaustGeo.rotateX(Math.PI / 2);
  const exL = new THREE.Mesh(exhaustGeo, chromeMat);
  exL.position.set(-0.55, 0.3, 2.22);
  const exR = new THREE.Mesh(exhaustGeo, chromeMat);
  exR.position.set(0.55, 0.3, 2.22);
  bodyTilt.add(exL, exR);

  // Ruedas (pivotes delanteros para dirección + mallas para rotación de rodadura)
  const tireMat = new THREE.MeshStandardMaterial({ color: '#18191d', roughness: 0.88, metalness: 0.05 });
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 16);
  tireGeo.rotateZ(Math.PI / 2);

  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.275, 10);
  rimGeo.rotateZ(Math.PI / 2);

  const spokeGeo = new THREE.BoxGeometry(0.285, 0.34, 0.06);

  const wheelConfigs = [
    { x: -0.94, z: -1.32, front: true },
    { x: 0.94, z: -1.32, front: true },
    { x: -0.94, z: 1.32, front: false },
    { x: 0.94, z: 1.32, front: false },
  ];

  const frontPivots = [];
  const wheelSpinners = [];

  for (const cfg of wheelConfigs) {
    const pivot = new THREE.Group();
    pivot.position.set(cfg.x, 0.36, cfg.z);

    const spinner = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, chromeMat);
    const spoke1 = new THREE.Mesh(spokeGeo, trimMat);
    const spoke2 = new THREE.Mesh(spokeGeo, trimMat);
    spoke2.rotation.x = Math.PI / 2;

    spinner.add(tire, rim, spoke1, spoke2);
    pivot.add(spinner);
    root.add(pivot);

    if (cfg.front) frontPivots.push(pivot);
    wheelSpinners.push(spinner);
  }

  scene.add(root);

  let headlightsActive = false;

  function setHeadlights(on) {
    headlightsActive = on;
    headlightMat.emissiveIntensity = on ? 2.6 : 0.35;
    spotLeft.intensity = on ? 32 : 0;
    spotRight.intensity = on ? 32 : 0;
  }

  function updateVisuals(state, dt) {
    root.position.set(state.x, 0.08, state.z);
    root.rotation.y = state.heading;

    // Dirección visual de las ruedas delanteras
    const steerVisual = state.steerAngle * 0.58;
    for (const p of frontPivots) {
      p.rotation.y = steerVisual;
    }

    // Rodadura de las 4 ruedas
    const spinDelta = (state.forwardSpeed / 0.36) * dt;
    for (const w of wheelSpinners) {
      w.rotation.x -= spinDelta;
    }

    // Balanceo sutil de la carrocería (roll y pitch)
    const targetRoll = THREE.MathUtils.clamp(-state.steerAngle * (state.forwardSpeed / 22) * 0.09, -0.09, 0.09);
    const targetPitch = THREE.MathUtils.clamp(-state.accelInput * 0.035, -0.04, 0.04);
    bodyTilt.rotation.z = THREE.MathUtils.lerp(bodyTilt.rotation.z, targetRoll, Math.min(1, dt * 8));
    bodyTilt.rotation.x = THREE.MathUtils.lerp(bodyTilt.rotation.x, targetPitch, Math.min(1, dt * 8));

    // Luces de freno más brillantes al frenar o usar freno de mano
    const baseTail = headlightsActive ? 0.9 : 0.3;
    taillightMat.emissiveIntensity = state.braking ? 3.2 : baseTail;
  }

  return {
    mesh: root,
    setHeadlights,
    updateVisuals,
  };
}
