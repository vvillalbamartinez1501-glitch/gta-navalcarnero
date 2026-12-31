import * as THREE from 'three';

/**
 * Crea un patinete eléctrico urbano ligero en Three.js orientado hacia -Z (adelante),
 * con plataforma antideslizante, mástil y manillar giratorios, ruedas delantera y trasera
 * con rodadura, luz frontal LED (con SpotLight suave de noche/tarde), luz de freno trasera,
 * pata de cabra plegable y balanceo suave al girar o frenar.
 */
export function createScooter(scene) {
  const root = new THREE.Group();
  root.name = 'PlayerScooter';

  // Grupo interno para salto vertical (y) y balanceo (roll/pitch)
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  // Materiales
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#1e2430',
    roughness: 0.38,
    metalness: 0.65,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: '#10b981', // Verde eléctrico urbano
    roughness: 0.3,
    metalness: 0.45,
  });

  const gripMat = new THREE.MeshStandardMaterial({
    color: '#111318',
    roughness: 0.92,
    metalness: 0.05,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.22,
    metalness: 0.85,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#17191e',
    roughness: 0.88,
    metalness: 0.05,
  });

  const ledStripMat = new THREE.MeshStandardMaterial({
    color: '#34d399',
    emissive: new THREE.Color('#10b981'),
    emissiveIntensity: 0.8,
    roughness: 0.2,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    emissive: new THREE.Color('#e0f7ff'),
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#991b1b',
    emissive: new THREE.Color('#ff2424'),
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });

  const dashMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    emissive: new THREE.Color('#38bdf8'),
    emissiveIntensity: 0.65,
    roughness: 0.2,
  });

  // --- Plataforma (deck) ---
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.86), frameMat);
  deck.position.set(0, 0.16, 0.06);
  deck.castShadow = true;
  deck.receiveShadow = true;
  bodyTilt.add(deck);

  // Superficie antideslizante superior
  const gripPad = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.012, 0.68), gripMat);
  gripPad.position.set(0, 0.193, 0.08);
  gripPad.receiveShadow = true;
  bodyTilt.add(gripPad);

  // Tiras laterales LED sutiles
  const ledGeo = new THREE.BoxGeometry(0.012, 0.018, 0.66);
  const ledL = new THREE.Mesh(ledGeo, ledStripMat);
  ledL.position.set(-0.132, 0.155, 0.06);
  const ledR = new THREE.Mesh(ledGeo, ledStripMat);
  ledR.position.set(0.132, 0.155, 0.06);
  bodyTilt.add(ledL, ledR);

  // Cuello de unión plataforma -> mástil delantero
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.2), frameMat);
  neck.position.set(0, 0.2, -0.35);
  neck.rotation.x = 0.45;
  neck.castShadow = true;
  bodyTilt.add(neck);

  // --- Guardabarros trasero y luz de freno ---
  const rearFender = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.22), frameMat);
  rearFender.position.set(0, 0.275, 0.46);
  rearFender.rotation.x = -0.25;
  rearFender.castShadow = true;
  bodyTilt.add(rearFender);

  const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.028, 0.022), taillightMat);
  taillight.position.set(0, 0.245, 0.56);
  bodyTilt.add(taillight);

  // --- Pata de cabra (visible cuando está aparcado) ---
  const kickstandPivot = new THREE.Group();
  kickstandPivot.position.set(-0.11, 0.14, 0.22);
  const kickstandMesh = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.17, 0.018), chromeMat);
  kickstandMesh.position.set(0, -0.085, 0);
  kickstandPivot.add(kickstandMesh);
  bodyTilt.add(kickstandPivot);

  // --- Ruedas compartidas (radio 0.13 m) ---
  const wheelRadius = 0.13;
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.062, 16);
  tireGeo.rotateZ(Math.PI / 2);

  const hubGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.068, 12);
  hubGeo.rotateZ(Math.PI / 2);

  const spokeGeo = new THREE.BoxGeometry(0.072, 0.13, 0.018);

  function createWheelSpinner() {
    const spinner = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const hub = new THREE.Mesh(hubGeo, accentMat);
    const spoke = new THREE.Mesh(spokeGeo, chromeMat);
    spinner.add(tire, hub, spoke);
    return spinner;
  }

  // Rueda trasera
  const rearWheelSpinner = createWheelSpinner();
  rearWheelSpinner.position.set(0, wheelRadius, 0.44);
  bodyTilt.add(rearWheelSpinner);

  // Horquilla trasera
  const rearForkGeo = new THREE.BoxGeometry(0.022, 0.045, 0.18);
  const rearForkL = new THREE.Mesh(rearForkGeo, frameMat);
  rearForkL.position.set(-0.055, 0.14, 0.44);
  const rearForkR = new THREE.Mesh(rearForkGeo, frameMat);
  rearForkR.position.set(0.055, 0.14, 0.44);
  bodyTilt.add(rearForkL, rearForkR);

  // --- Conjunto delantero directriz (horquilla + rueda delantera + mástil + manillar + faro) ---
  const steeringPivot = new THREE.Group();
  steeringPivot.position.set(0, 0.18, -0.4);
  bodyTilt.add(steeringPivot);

  // Horquilla delantera
  const frontForkGeo = new THREE.BoxGeometry(0.022, 0.19, 0.036);
  const frontForkL = new THREE.Mesh(frontForkGeo, frameMat);
  frontForkL.position.set(-0.048, -0.02, 0);
  const frontForkR = new THREE.Mesh(frontForkGeo, frameMat);
  frontForkR.position.set(0.048, -0.02, 0);
  steeringPivot.add(frontForkL, frontForkR);

  // Rueda delantera (gira con steeringPivot y rueda con forwardSpeed)
  const frontWheelSpinner = createWheelSpinner();
  frontWheelSpinner.position.set(0, wheelRadius - 0.18, 0);
  steeringPivot.add(frontWheelSpinner);

  // Guardabarros delantero
  const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.022, 0.14), accentMat);
  frontFender.position.set(0, 0.095, -0.01);
  steeringPivot.add(frontFender);

  // Mástil ligeramente inclinado hacia el conductor (+Z)
  const stemGroup = new THREE.Group();
  stemGroup.position.set(0, 0.06, 0);
  stemGroup.rotation.x = -0.15;
  steeringPivot.add(stemGroup);

  const stemTube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.9, 10), frameMat);
  stemTube.position.set(0, 0.45, 0);
  stemTube.castShadow = true;
  stemGroup.add(stemTube);

  // Abrazadera de plegado con acento verde
  const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.06, 10), accentMat);
  clamp.position.set(0, 0.09, 0);
  stemGroup.add(clamp);

  // Manillar horizontal
  const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.54, 10), chromeMat);
  handleBar.rotation.z = Math.PI / 2;
  handleBar.position.set(0, 0.89, 0);
  handleBar.castShadow = true;
  stemGroup.add(handleBar);

  // Puños de goma izquierda/derecha
  const gripGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.125, 10);
  gripGeo.rotateZ(Math.PI / 2);
  const gripL = new THREE.Mesh(gripGeo, gripMat);
  gripL.position.set(-0.22, 0.89, 0);
  const gripR = new THREE.Mesh(gripGeo, gripMat);
  gripR.position.set(0.22, 0.89, 0);
  stemGroup.add(gripL, gripR);

  // Mini pantalla digital central en el manillar
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.024, 0.05), dashMat);
  dash.position.set(0, 0.915, 0.005);
  stemGroup.add(dash);

  // Faro LED frontal en el mástil
  const headlightMesh = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.042, 0.048), headlightMat);
  headlightMesh.position.set(0, 0.82, -0.042);
  stemGroup.add(headlightMesh);

  // Haz de luz frontal suave (activo al atardecer y de noche)
  const frontSpot = new THREE.SpotLight('#e6f7ff', 0, 24, Math.PI / 5, 0.65, 1.5);
  frontSpot.position.set(0, 0.82, -0.06);
  const frontSpotTarget = new THREE.Object3D();
  frontSpotTarget.position.set(0, -0.5, -10);
  stemGroup.add(frontSpot, frontSpotTarget);
  frontSpot.target = frontSpotTarget;

  // Sombra de contacto sutil bajo la plataforma
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 16),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.scale.set(0.65, 1.35, 1);
  shadowDisc.position.set(0, 0.025, 0.04);
  root.add(shadowDisc);

  scene.add(root);

  let headlightsActive = false;
  let disposed = false;

  function setHeadlights(on) {
    headlightsActive = Boolean(on);
    headlightMat.emissiveIntensity = headlightsActive ? 2.4 : 0.45;
    ledStripMat.emissiveIntensity = headlightsActive ? 1.8 : 0.75;
    frontSpot.intensity = headlightsActive ? 14 : 0;
  }

  function setVisible(visible) {
    root.visible = Boolean(visible);
  }

  function updateVisuals(state, dt) {
    if (disposed || !state) return;
    const step = Math.min(dt, 0.05);

    root.position.set(state.x, 0, state.z);
    root.rotation.y = state.heading;

    const yOffset = state.y || 0;
    bodyTilt.position.y = yOffset;

    // Sombra de contacto se atenúa al saltar
    const shadowScale = Math.max(0.55, 1 - yOffset * 0.28);
    shadowDisc.scale.set(0.65 * shadowScale, 1.35 * shadowScale, 1);
    shadowDisc.material.opacity = Math.max(0.08, 0.28 - yOffset * 0.12);

    // Giro de horquilla y manillar
    const targetSteer = THREE.MathUtils.clamp((state.steerAngle || 0) * 0.52, -0.55, 0.55);
    steeringPivot.rotation.y = THREE.MathUtils.lerp(
      steeringPivot.rotation.y,
      targetSteer,
      Math.min(1, step * 14)
    );

    // Rodadura de ruedas según velocidad
    const spinDelta = ((state.forwardSpeed || 0) / wheelRadius) * step;
    frontWheelSpinner.rotation.x -= spinDelta;
    rearWheelSpinner.rotation.x -= spinDelta;

    // Inclinación lateral (roll) al girar y cabeceo (pitch) al frenar/acelerar
    const speedNorm = Math.min(1, Math.abs(state.forwardSpeed || 0) / 14);
    const parkedLean = state.mounted ? 0 : 0.14;
    const targetRoll = state.mounted
      ? THREE.MathUtils.clamp((state.steerAngle || 0) * speedNorm * 0.16, -0.18, 0.18)
      : parkedLean;
    const targetPitch = state.mounted
      ? state.braking
        ? 0.065
        : state.boosting
          ? -0.045
          : THREE.MathUtils.clamp(-(state.accelInput || 0) * 0.028, -0.04, 0.04)
      : 0;

    bodyTilt.rotation.z = THREE.MathUtils.lerp(bodyTilt.rotation.z, targetRoll, Math.min(1, step * 10));
    bodyTilt.rotation.x = THREE.MathUtils.lerp(bodyTilt.rotation.x, targetPitch, Math.min(1, step * 10));

    // Pata de cabra desplegada cuando está aparcado y recogida al montar
    const targetKickstandZ = state.mounted ? 0 : -0.35;
    const targetKickstandX = state.mounted ? 1.35 : 0.18;
    kickstandPivot.rotation.z = THREE.MathUtils.lerp(
      kickstandPivot.rotation.z,
      targetKickstandZ,
      Math.min(1, step * 12)
    );
    kickstandPivot.rotation.x = THREE.MathUtils.lerp(
      kickstandPivot.rotation.x,
      targetKickstandX,
      Math.min(1, step * 12)
    );

    // Luz de freno trasera más intensa al frenar
    const baseTail = headlightsActive ? 0.95 : 0.35;
    taillightMat.emissiveIntensity = state.braking ? 3.2 : baseTail;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    const geometries = new Set();
    const materials = new Set();
    root.traverse((obj) => {
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material) {
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => materials.add(m));
        } else {
          materials.add(obj.material);
        }
      }
    });
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    scene.remove(root);
  }

  return {
    mesh: root,
    setHeadlights,
    setVisible,
    updateVisuals,
    dispose,
  };
}
