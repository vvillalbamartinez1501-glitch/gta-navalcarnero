import * as THREE from 'three';

/**
 * Personaje 3D estilizado tipo GTA (cabeza, torso, brazos y piernas articuladas)
 * con animación procedural de caminar, correr, reposo y salto.
 * Orientado hacia -Z cuando heading = 0 (misma convención que el coche).
 */
export function createCharacter(scene) {
  const root = new THREE.Group();
  root.name = 'PlayerCharacter';

  // Grupo de cuerpo que sube/baja ligeramente con la zancada o salto
  const bodyRig = new THREE.Group();
  root.add(bodyRig);

  // Materiales estilizados
  const skinMat = new THREE.MeshStandardMaterial({
    color: '#e8be9e',
    roughness: 0.72,
    metalness: 0.04,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: '#231b16',
    roughness: 0.85,
  });
  const jacketMat = new THREE.MeshStandardMaterial({
    color: '#1e3a5f', // Chaqueta azul marino urbana
    roughness: 0.65,
    metalness: 0.08,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    roughness: 0.7,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: '#27303f', // Vaqueros oscuros
    roughness: 0.82,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.55,
  });
  const shadesMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.15,
    metalness: 0.7,
  });

  // --- Torso (cadera a hombros: y = 0.84 a 1.44) ---
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.86, 0);
  bodyRig.add(torsoGroup);

  const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.25), jacketMat);
  torsoMesh.position.set(0, 0.28, 0);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  // Camiseta interior visible en el pecho (-Z es el frente)
  const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.02), shirtMat);
  shirtFront.position.set(0, 0.28, -0.125);
  torsoGroup.add(shirtFront);

  // Cuello
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.1, 10), skinMat);
  neck.position.set(0, 0.59, 0);
  neck.castShadow = true;
  torsoGroup.add(neck);

  // --- Cabeza ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.64, 0);
  torsoGroup.add(headGroup);

  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.26), skinMat);
  headMesh.position.set(0, 0.14, 0);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Pelo superior y nuca
  const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.28), hairMat);
  hairTop.position.set(0, 0.27, 0.01);
  hairTop.castShadow = true;
  headGroup.add(hairTop);

  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.18, 0.08), hairMat);
  hairBack.position.set(0, 0.18, 0.11);
  headGroup.add(hairBack);

  // Gafas de sol estilo GTA en la cara (-Z)
  const shades = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.04), shadesMat);
  shades.position.set(0, 0.16, -0.125);
  headGroup.add(shades);

  // --- Brazos (pivote en los hombros) ---
  function createArm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.3, 0.52, 0);

    const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.32, 0.14), jacketMat);
    upperArm.position.set(0, -0.15, 0);
    upperArm.castShadow = true;
    pivot.add(upperArm);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.11), skinMat);
    forearm.position.set(0, -0.41, 0);
    forearm.castShadow = true;
    pivot.add(forearm);

    return pivot;
  }

  const leftArm = createArm(-1);
  const rightArm = createArm(1);
  torsoGroup.add(leftArm, rightArm);

  // --- Piernas (pivote en las caderas) ---
  function createLeg(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.13, 0.86, 0);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.44, 0.18), pantsMat);
    thigh.position.set(0, -0.22, 0);
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    pivot.add(thigh);

    const shinPivot = new THREE.Group();
    shinPivot.position.set(0, -0.43, 0);
    pivot.add(shinPivot);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.36, 0.155), pantsMat);
    shin.position.set(0, -0.18, 0);
    shin.castShadow = true;
    shinPivot.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.26), shoeMat);
    shoe.position.set(0, -0.38, -0.04);
    shoe.castShadow = true;
    shinPivot.add(shoe);

    return { pivot, shinPivot };
  }

  const leftLeg = createLeg(-1);
  const rightLeg = createLeg(1);
  bodyRig.add(leftLeg.pivot, rightLeg.pivot);

  // Sombra de contacto sutil bajo los pies
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.36, 16),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.03;
  root.add(shadowDisc);

  root.visible = false;
  scene.add(root);

  let walkPhase = 0;
  let idleTime = 0;

  function setVisible(visible) {
    root.visible = visible;
  }

  function updateVisuals(state, dt) {
    const step = Math.min(dt, 0.05);
    root.position.set(state.x, 0, state.z);
    root.rotation.y = state.heading;

    const speed = state.speed || 0;
    const isMoving = speed > 0.25;
    const isRunning = Boolean(state.running && isMoving);
    const airborne = !state.grounded;

    // Pose específica sobre el patinete eléctrico (pies sobre la tabla, manos en el manillar)
    if (state.onScooter) {
      shadowDisc.visible = false;
      const steer = THREE.MathUtils.clamp(state.steerAngle || 0, -1, 1);
      const speedNorm = Math.min(1, speed / 15);
      const leanRoll = steer * speedNorm * 0.14;
      const boostLean = state.boosting ? -0.14 : state.braking ? 0.08 : -0.05;

      bodyRig.position.y = (state.y || 0) + 0.19;
      bodyRig.position.z = THREE.MathUtils.lerp(bodyRig.position.z, 0.11, Math.min(1, step * 14));
      bodyRig.rotation.z = THREE.MathUtils.lerp(bodyRig.rotation.z, leanRoll, Math.min(1, step * 10));

      torsoGroup.rotation.x = THREE.MathUtils.lerp(torsoGroup.rotation.x, boostLean, Math.min(1, step * 10));
      torsoGroup.rotation.y = THREE.MathUtils.lerp(torsoGroup.rotation.y, -steer * 0.12, Math.min(1, step * 10));

      // Postura escalonada estable sobre la plataforma
      leftLeg.pivot.rotation.x = THREE.MathUtils.lerp(leftLeg.pivot.rotation.x, 0.18, Math.min(1, step * 12));
      rightLeg.pivot.rotation.x = THREE.MathUtils.lerp(rightLeg.pivot.rotation.x, -0.15, Math.min(1, step * 12));
      leftLeg.shinPivot.rotation.x = THREE.MathUtils.lerp(leftLeg.shinPivot.rotation.x, -0.18, Math.min(1, step * 12));
      rightLeg.shinPivot.rotation.x = THREE.MathUtils.lerp(rightLeg.shinPivot.rotation.x, -0.12, Math.min(1, step * 12));

      // Brazos extendidos hacia adelante sujetando los puños del manillar
      const armBaseX = state.boosting ? 0.88 : 0.78;
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, armBaseX - steer * 0.14, Math.min(1, step * 14));
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, armBaseX + steer * 0.14, Math.min(1, step * 14));
      leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, -0.05, Math.min(1, step * 12));
      rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, 0.05, Math.min(1, step * 12));
      return;
    }

    shadowDisc.visible = true;
    bodyRig.position.z = THREE.MathUtils.lerp(bodyRig.position.z, 0, Math.min(1, step * 14));
    bodyRig.rotation.z = THREE.MathUtils.lerp(bodyRig.rotation.z, 0, Math.min(1, step * 12));

    // Sombra de contacto se atenúa al saltar
    shadowDisc.scale.setScalar(Math.max(0.55, 1 - state.y * 0.25));
    shadowDisc.material.opacity = Math.max(0.1, 0.28 - state.y * 0.12);

    if (airborne) {
      // Pose de salto ligera
      bodyRig.position.y = state.y;
      torsoGroup.rotation.x = THREE.MathUtils.lerp(torsoGroup.rotation.x, -0.1, step * 10);
      leftLeg.pivot.rotation.x = THREE.MathUtils.lerp(leftLeg.pivot.rotation.x, 0.35, step * 10);
      rightLeg.pivot.rotation.x = THREE.MathUtils.lerp(rightLeg.pivot.rotation.x, -0.25, step * 10);
      leftLeg.shinPivot.rotation.x = THREE.MathUtils.lerp(leftLeg.shinPivot.rotation.x, -0.45, step * 10);
      rightLeg.shinPivot.rotation.x = THREE.MathUtils.lerp(rightLeg.shinPivot.rotation.x, -0.2, step * 10);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -0.45, step * 10);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, 0.35, step * 10);
      return;
    }

    if (isMoving) {
      const freq = isRunning ? 12.5 : 8.5;
      walkPhase += step * freq * Math.min(1.3, 0.5 + speed * 0.12);
      const swing = Math.sin(walkPhase);
      const amp = isRunning ? 0.85 : 0.52;

      // Balanceo opuesto de piernas y brazos
      leftLeg.pivot.rotation.x = swing * amp;
      rightLeg.pivot.rotation.x = -swing * amp;

      // Flexión de rodilla en fase trasera
      leftLeg.shinPivot.rotation.x = Math.min(0, -Math.cos(walkPhase) * amp * 0.75);
      rightLeg.shinPivot.rotation.x = Math.min(0, Math.cos(walkPhase) * amp * 0.75);

      leftArm.rotation.x = -swing * amp * 0.85;
      rightArm.rotation.x = swing * amp * 0.85;
      leftArm.rotation.z = 0.06;
      rightArm.rotation.z = -0.06;

      // Rebote vertical suave + ligera inclinación al correr
      const bob = Math.abs(Math.sin(walkPhase)) * (isRunning ? 0.075 : 0.04);
      bodyRig.position.y = state.y + bob;
      torsoGroup.rotation.x = THREE.MathUtils.lerp(
        torsoGroup.rotation.x,
        isRunning ? -0.14 : -0.04,
        step * 10
      );
      torsoGroup.rotation.y = swing * (isRunning ? 0.09 : 0.045);
    } else {
      // Animación sutil de reposo (respiración)
      idleTime += step * 2.2;
      const breath = Math.sin(idleTime) * 0.012;
      bodyRig.position.y = THREE.MathUtils.lerp(bodyRig.position.y, state.y + breath, step * 8);
      torsoGroup.rotation.x = THREE.MathUtils.lerp(torsoGroup.rotation.x, 0, step * 8);
      torsoGroup.rotation.y = THREE.MathUtils.lerp(torsoGroup.rotation.y, 0, step * 8);

      leftLeg.pivot.rotation.x = THREE.MathUtils.lerp(leftLeg.pivot.rotation.x, 0, step * 10);
      rightLeg.pivot.rotation.x = THREE.MathUtils.lerp(rightLeg.pivot.rotation.x, 0, step * 10);
      leftLeg.shinPivot.rotation.x = THREE.MathUtils.lerp(leftLeg.shinPivot.rotation.x, 0, step * 10);
      rightLeg.shinPivot.rotation.x = THREE.MathUtils.lerp(rightLeg.shinPivot.rotation.x, 0, step * 10);

      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, 0, step * 10);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, 0, step * 10);
      leftArm.rotation.z = 0.05 + breath * 0.8;
      rightArm.rotation.z = -0.05 - breath * 0.8;
    }
  }

  function dispose() {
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
    setVisible,
    updateVisuals,
    dispose,
  };
}
