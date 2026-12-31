import * as THREE from 'three';

/**
 * Modelos 3D procedurales detallados para los monumentos más emblemáticos de Navalcarnero:
 *  1. Plaza de Segovia (soportales castellanos, monumento/fuente de Felipe IV y Mariana de Austria, bancos y farolas)
 *  2. Iglesia de Nuestra Señora de la Asunción (nave, cabecera, contrafuertes, torre campanario con chapitel de pizarra, bola y cruz)
 *  3. Ayuntamiento de Navalcarnero / Casa Consistorial (pórtico de arcos, balcón corrido, escudo, reloj y chapitel)
 *  4. Plaza de Toros Félix Colomo (ruedo de albero accesible, barrera roja, callejón, tendidos y muro exterior con arcos)
 */

function getPolyBounds(poly) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let cx = 0;
  let cz = 0;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
    cx += p.x;
    cz += p.z;
  }
  return {
    cx: cx / poly.length,
    cz: cz / poly.length,
    minX,
    maxX,
    minZ,
    maxZ,
    width: maxX - minX,
    depth: maxZ - minZ,
  };
}

function makeCirclePoly(cx, cz, radius, segments = 12) {
  const poly = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    poly.push({
      x: cx + Math.cos(a) * radius,
      z: cz + Math.sin(a) * radius,
    });
  }
  return poly;
}

function makeColliderFromPoly(id, polygon) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of polygon) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { id, minX, maxX, minZ, maxZ, polygon };
}

/**
 * 1. Plaza de Segovia: soportales castellanos perimetrales + monumento/fuente central + bancos y farolas.
 */
function buildPlazaDeSegovia(group, plazaArea, mats, extraColliders, emissiveTargets) {
  const bounds = plazaArea
    ? getPolyBounds(plazaArea.polygon)
    : { cx: -65.9, cz: 9.4, width: 58, depth: 62, minX: -95, maxX: -37, minZ: -22, maxZ: 40 };

  const cx = bounds.cx;
  const cz = bounds.cz;

  const plazaGroup = new THREE.Group();
  plazaGroup.name = 'Landmark_PlazaDeSegovia';
  plazaGroup.position.set(cx, 0, cz);

  // Pavimento ornamental central ligeramente elevado
  const centerDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(11.5, 11.8, 0.08, 32),
    mats.graniteLight
  );
  centerDisc.position.y = 0.06;
  centerDisc.receiveShadow = true;
  plazaGroup.add(centerDisc);

  // Monumento / Fuente conmemorativa de Felipe IV y Mariana de Austria
  const baseStep1 = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 0.38, 8), mats.granite);
  baseStep1.position.y = 0.24;
  baseStep1.castShadow = true;
  baseStep1.receiveShadow = true;
  plazaGroup.add(baseStep1);

  const basinRim = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.72, 8), mats.graniteLight);
  basinRim.position.y = 0.75;
  basinRim.castShadow = true;
  basinRim.receiveShadow = true;
  plazaGroup.add(basinRim);

  const waterMat = new THREE.MeshStandardMaterial({
    color: '#2e86ab',
    roughness: 0.14,
    metalness: 0.35,
  });
  const waterDisc = new THREE.Mesh(new THREE.CylinderGeometry(2.95, 2.95, 0.1, 16), waterMat);
  waterDisc.position.y = 1.08;
  plazaGroup.add(waterDisc);

  // Pedestal central y columna conmemorativa
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.1, 1.75), mats.granite);
  pedestal.position.y = 2.0;
  pedestal.castShadow = true;
  plazaGroup.add(pedestal);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 3.2, 12), mats.graniteLight);
  column.position.y = 4.6;
  column.castShadow = true;
  plazaGroup.add(column);

  // Corona / escudo en bronce
  const bronzePlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.52, 0.45, 10), mats.bronze);
  bronzePlinth.position.y = 6.35;
  bronzePlinth.castShadow = true;
  plazaGroup.add(bronzePlinth);

  const statueTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.35, 10), mats.bronze);
  statueTorso.position.y = 7.2;
  statueTorso.castShadow = true;
  plazaGroup.add(statueTorso);

  const statueHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), mats.bronze);
  statueHead.position.y = 8.05;
  statueHead.castShadow = true;
  plazaGroup.add(statueHead);

  // 4 farolas ornamentales + 4 bancos castellanos alrededor del monumento
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: '#fff6dd',
    emissive: new THREE.Color('#ffbe55'),
    emissiveIntensity: 0.15,
    roughness: 0.25,
  });
  emissiveTargets.lamps.push(lampBulbMat);

  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const lx = Math.cos(ang) * 7.8;
    const lz = Math.sin(ang) * 7.8;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 4.4, 8), mats.iron);
    pole.position.set(lx, 2.2, lz);
    pole.castShadow = true;
    plazaGroup.add(pole);

    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), lampBulbMat);
    lantern.position.set(lx, 4.55, lz);
    plazaGroup.add(lantern);

    // Banco de madera y piedra entre las farolas
    const bang = i * (Math.PI / 2);
    const bx = Math.cos(bang) * 8.5;
    const bz = Math.sin(bang) * 8.5;
    const bench = new THREE.Group();
    bench.position.set(bx, 0, bz);
    bench.rotation.y = -bang + Math.PI / 2;

    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 0.56), mats.wood);
    seat.position.y = 0.52;
    seat.castShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.1), mats.wood);
    back.position.set(0, 0.82, -0.24);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.5), mats.granite);
    legL.position.set(-0.88, 0.25, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.5), mats.granite);
    legR.position.set(0.88, 0.25, 0);
    bench.add(seat, back, legL, legR);
    plazaGroup.add(bench);
  }

  // Soportales castellanos perimetrales (pórticos con columnas de granito, vigas de madera y tejadillo)
  // Colocados en 3 tramos a lo largo de los bordes oeste, este y sur dejando amplios accesos para el coche
  const soportalRuns = [
    { x1: -22, z1: -16, x2: -22, z2: 14 }, // Borde Oeste
    { x1: 21, z1: -14, x2: 21, z2: 14 },   // Borde Este
    { x1: -14, z1: 22, x2: 14, z2: 22 },   // Borde Sur
  ];

  const colGeo = new THREE.CylinderGeometry(0.19, 0.23, 3.3, 8);
  const plinthGeo = new THREE.BoxGeometry(0.56, 0.42, 0.56);

  for (const run of soportalRuns) {
    const dx = run.x2 - run.x1;
    const dz = run.z2 - run.z1;
    const len = Math.hypot(dx, dz);
    const count = Math.max(3, Math.round(len / 4.2));
    const angle = Math.atan2(dx, dz);

    // Viga maestra de madera + tejadillo de teja sobre los pilares
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, len + 0.6), mats.wood);
    beam.position.set((run.x1 + run.x2) * 0.5, 3.65, (run.z1 + run.z2) * 0.5);
    beam.rotation.y = angle;
    beam.castShadow = true;
    plazaGroup.add(beam);

    const eave = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.26, len + 1.0), mats.roof);
    eave.position.set((run.x1 + run.x2) * 0.5, 4.02, (run.z1 + run.z2) * 0.5);
    eave.rotation.y = angle;
    eave.castShadow = true;
    plazaGroup.add(eave);

    for (let k = 0; k <= count; k++) {
      const t = k / count;
      const px = run.x1 + dx * t;
      const pz = run.z1 + dz * t;

      const plinth = new THREE.Mesh(plinthGeo, mats.granite);
      plinth.position.set(px, 0.21, pz);
      plinth.castShadow = true;
      plazaGroup.add(plinth);

      const col = new THREE.Mesh(colGeo, mats.graniteLight);
      col.position.set(px, 2.02, pz);
      col.castShadow = true;
      plazaGroup.add(col);
    }
  }

  group.add(plazaGroup);

  // Colisión únicamente en el pedestal de la fuente central (radio ~4.5m); toda la plaza queda libre para conducir
  extraColliders.push(
    makeColliderFromPoly(-90001, makeCirclePoly(cx, cz, 4.5, 10))
  );
}

/**
 * 2. Iglesia de Nuestra Señora de la Asunción:
 * Nave principal, naves laterales, cabecera poligonal, contrafuertes, cubierta a dos aguas
 * y torre campanario con cuerpo de campanas, chapitel de pizarra oscuro, bola y cruz.
 */
function buildIglesiaAsuncion(group, churchBuilding, mats, emissiveTargets) {
  const bounds = churchBuilding
    ? getPolyBounds(churchBuilding.polygon)
    : { cx: -86.2, cz: -81.7, width: 48, depth: 30 };

  const church = new THREE.Group();
  church.name = 'Landmark_IglesiaAsuncion';
  church.position.set(bounds.cx, 0, bounds.cz);

  const winMat = new THREE.MeshStandardMaterial({
    color: '#2c3d55',
    emissive: new THREE.Color('#ffbe5c'),
    emissiveIntensity: 0.0,
    roughness: 0.25,
  });
  emissiveTargets.windows.push(winMat);

  // Nave principal (orientada E-W, longitud ~36m, ancho ~14m, alto ~14.5m)
  const naveLen = 34;
  const naveW = 14.5;
  const naveH = 14.2;

  const nave = new THREE.Mesh(new THREE.BoxGeometry(naveLen, naveH, naveW), mats.stoneWarm);
  nave.position.set(0, naveH * 0.5, 0);
  nave.castShadow = true;
  nave.receiveShadow = true;
  church.add(nave);

  // Tejado a dos aguas de la nave principal (prisma triangular)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-naveW * 0.55, 0);
  roofShape.lineTo(naveW * 0.55, 0);
  roofShape.lineTo(0, 4.4);
  roofShape.closePath();

  const naveRoofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: naveLen + 1.2,
    bevelEnabled: false,
  });
  naveRoofGeo.rotateY(Math.PI / 2);
  naveRoofGeo.translate(-(naveLen + 1.2) * 0.5, naveH, 0);
  const naveRoof = new THREE.Mesh(naveRoofGeo, mats.roof);
  naveRoof.castShadow = true;
  naveRoof.receiveShadow = true;
  church.add(naveRoof);

  // Naves laterales más bajas con cubiertas inclinadas
  for (const side of [-1, 1]) {
    const aisle = new THREE.Mesh(new THREE.BoxGeometry(naveLen - 4, 8.8, 5.2), mats.brickWarm);
    aisle.position.set(0, 4.4, side * (naveW * 0.5 + 2.4));
    aisle.castShadow = true;
    aisle.receiveShadow = true;
    church.add(aisle);

    const aisleRoof = new THREE.Mesh(new THREE.BoxGeometry(naveLen - 3.4, 0.55, 5.8), mats.roof);
    aisleRoof.position.set(0, 9.15, side * (naveW * 0.5 + 2.5));
    aisleRoof.rotation.x = side * 0.22;
    aisleRoof.castShadow = true;
    church.add(aisleRoof);

    // Contrafuertes de sillería y ventanales de medio punto
    for (let i = -2; i <= 2; i++) {
      const bx = i * 6.8;
      const buttress = new THREE.Mesh(new THREE.BoxGeometry(1.4, 11.5, 1.5), mats.granite);
      buttress.position.set(bx, 5.75, side * (naveW * 0.5 + 4.9));
      buttress.castShadow = true;
      church.add(buttress);

      // Ventana alta del claristorio
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.2, 0.25), winMat);
      win.position.set(bx + 3.2, 11.6, side * (naveW * 0.5 + 0.06));
      church.add(win);
    }
  }

  // Cabecera poligonal (ábside al Este)
  const apse = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.4, 13.5, 6), mats.stoneWarm);
  apse.position.set(naveLen * 0.5 + 2.5, 6.75, 0);
  apse.castShadow = true;
  apse.receiveShadow = true;
  church.add(apse);

  const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(8.1, 4.6, 6), mats.roof);
  apseRoof.position.set(naveLen * 0.5 + 2.5, 15.8, 0);
  apseRoof.castShadow = true;
  church.add(apseRoof);

  // Portada principal (fachada Sur mirando hacia la Plaza de Segovia)
  const portalFrame = new THREE.Mesh(new THREE.BoxGeometry(5.6, 6.2, 1.2), mats.granite);
  portalFrame.position.set(-4, 3.1, naveW * 0.5 + 5.2);
  portalFrame.castShadow = true;
  church.add(portalFrame);

  const portalDoor = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.4, 1.35), mats.wood);
  portalDoor.position.set(-4, 2.2, naveW * 0.5 + 5.2);
  church.add(portalDoor);

  // TORRE CAMPANARIO (esquina suroeste, hito visible desde todo Navalcarnero)
  const tower = new THREE.Group();
  tower.position.set(-naveLen * 0.5 - 1.5, 0, naveW * 0.5 - 1.2);

  // Cuerpo inferior de piedra/ladrillo (0 -> 20m)
  const tBase = new THREE.Mesh(new THREE.BoxGeometry(8.6, 12, 8.6), mats.granite);
  tBase.position.y = 6;
  tBase.castShadow = true;
  tBase.receiveShadow = true;
  tower.add(tBase);

  const tMid = new THREE.Mesh(new THREE.BoxGeometry(8.1, 8.5, 8.1), mats.brickWarm);
  tMid.position.y = 16.25;
  tMid.castShadow = true;
  tMid.receiveShadow = true;
  tower.add(tMid);

  // Cornisas / impostas de piedra
  for (const cy of [12.0, 20.5, 26.8]) {
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(8.9, 0.55, 8.9), mats.graniteLight);
    cornice.position.y = cy;
    cornice.castShadow = true;
    tower.add(cornice);
  }

  // Cuerpo de campanas (20.5m -> 26.8m) con 4 pilares en esquina y vanos abiertos
  const belfryH = 6.2;
  const cornerOff = 3.2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.75, belfryH, 1.75), mats.graniteLight);
      pier.position.set(sx * cornerOff, 20.5 + belfryH * 0.5, sz * cornerOff);
      pier.castShadow = true;
      tower.add(pier);
    }
  }

  // Arcos superiores de los vanos + campanas de bronce
  for (let side = 0; side < 4; side++) {
    const archGroup = new THREE.Group();
    archGroup.rotation.y = (side * Math.PI) / 2;

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.2, 1.2), mats.graniteLight);
    lintel.position.set(0, 26.0, 3.35);
    archGroup.add(lintel);

    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.1, 10), mats.bronze);
    bell.position.set(0, 23.6, 2.75);
    archGroup.add(bell);

    tower.add(archGroup);
  }

  // Chapitel de pizarra oscuro estilo madrileño / austriaco
  const spireLower = new THREE.Mesh(new THREE.ConeGeometry(6.3, 4.4, 4), mats.slate);
  spireLower.rotation.y = Math.PI / 4;
  spireLower.position.y = 29.2;
  spireLower.castShadow = true;
  tower.add(spireLower);

  // Linterna octogonal sobre el chapitel
  const lanternBody = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.7, 2.4, 8), mats.graniteLight);
  lanternBody.position.y = 31.8;
  tower.add(lanternBody);

  const spireTop = new THREE.Mesh(new THREE.ConeGeometry(2.1, 6.2, 8), mats.slate);
  spireTop.position.y = 36.0;
  spireTop.castShadow = true;
  tower.add(spireTop);

  // Bola dorada y cruz de forja en la cúspide (~40.5m)
  const bola = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 12), mats.gold);
  bola.position.y = 39.4;
  tower.add(bola);

  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.3, 0.18), mats.iron);
  crossV.position.y = 40.9;
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.18, 0.18), mats.iron);
  crossH.position.y = 41.3;
  tower.add(crossV, crossH);

  church.add(tower);
  group.add(church);
}

/**
 * 3. Ayuntamiento de Navalcarnero (Casa Consistorial):
 * Fachada simétrica de ladrillo y estuco, pórtico de arcos, balcón corrido,
 * escudo central, reloj y tejado con buhardillas y chapitel.
 */
function buildAyuntamiento(group, aytoBuilding, mats, emissiveTargets) {
  const bounds = aytoBuilding
    ? getPolyBounds(aytoBuilding.polygon)
    : { cx: -138.3, cz: -352.9, width: 42, depth: 24 };

  const ayto = new THREE.Group();
  ayto.name = 'Landmark_Ayuntamiento';
  ayto.position.set(bounds.cx, 0, bounds.cz);

  const winMat = new THREE.MeshStandardMaterial({
    color: '#203042',
    emissive: new THREE.Color('#ffd078'),
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });
  emissiveTargets.windows.push(winMat);

  const w = Math.min(44, Math.max(26, bounds.width * 0.58));
  const d = Math.min(22, Math.max(15, bounds.depth * 0.34));
  const h = 11.4;

  // Cuerpo principal simétrico
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.stuccoCream);
  mainBody.position.y = h * 0.5;
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  ayto.add(mainBody);

  // Zócalo y esquinas en ladrillo visto
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 3.8, d + 0.3), mats.brickWarm);
  plinth.position.y = 1.9;
  plinth.castShadow = true;
  ayto.add(plinth);

  // Pórtico de arcos en planta baja (fachada frontal +Z)
  const porticoZ = d * 0.5 + 1.6;
  const numPiers = 7;
  const span = w * 0.78;
  for (let i = 0; i < numPiers; i++) {
    const px = -span * 0.5 + (i * span) / (numPiers - 1);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.65, 3.8, 0.7), mats.granite);
    pier.position.set(px, 1.9, porticoZ);
    pier.castShadow = true;
    ayto.add(pier);
  }
  const porticoHeader = new THREE.Mesh(new THREE.BoxGeometry(span + 1.2, 0.8, 2.6), mats.graniteLight);
  porticoHeader.position.set(0, 4.1, d * 0.5 + 0.8);
  porticoHeader.castShadow = true;
  ayto.add(porticoHeader);

  // Balcón corrido en planta primera con barandilla de forja
  const balconySlab = new THREE.Mesh(new THREE.BoxGeometry(span + 1.4, 0.25, 1.6), mats.graniteLight);
  balconySlab.position.set(0, 4.6, porticoZ);
  ayto.add(balconySlab);

  const balconyRail = new THREE.Mesh(new THREE.BoxGeometry(span + 1.3, 0.95, 0.12), mats.iron);
  balconyRail.position.set(0, 5.15, porticoZ + 0.7);
  ayto.add(balconyRail);

  // Ventanales simétricos en 2 plantas
  for (let i = -3; i <= 3; i++) {
    const wx = i * (w * 0.12);
    for (const wy of [6.4, 9.4]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.1, 0.25), winMat);
      win.position.set(wx, wy, d * 0.5 + 0.18);
      ayto.add(win);
    }
  }

  // Frontón central con escudo y reloj iluminado
  const pediment = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 1.4), mats.brickWarm);
  pediment.position.set(0, h + 1.4, d * 0.5 - 0.4);
  pediment.castShadow = true;
  ayto.add(pediment);

  const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.8, 0.3, 6), mats.gold);
  shield.rotation.x = Math.PI / 2;
  shield.position.set(0, h - 0.4, d * 0.5 + 0.35);
  ayto.add(shield);

  const clockFaceMat = new THREE.MeshStandardMaterial({
    color: '#fffef5',
    emissive: new THREE.Color('#fff2cc'),
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });
  emissiveTargets.lamps.push(clockFaceMat);

  const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.22, 20), clockFaceMat);
  clockFace.rotation.x = Math.PI / 2;
  clockFace.position.set(0, h + 1.65, d * 0.5 + 0.35);
  ayto.add(clockFace);

  // Tejado inclinado a cuatro aguas + buhardillas + chapitel central de pizarra
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.68, 3.8, 4), mats.roof);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.0, 1.0, d / w);
  roof.position.y = h + 1.9;
  roof.castShadow = true;
  ayto.add(roof);

  for (const bx of [-w * 0.26, w * 0.26]) {
    const dormer = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 2.2), mats.stuccoCream);
    dormer.position.set(bx, h + 1.2, d * 0.34);
    ayto.add(dormer);
  }

  const turret = new THREE.Mesh(new THREE.ConeGeometry(2.2, 5.2, 4), mats.slate);
  turret.rotation.y = Math.PI / 4;
  turret.position.set(0, h + 5.6, 0);
  turret.castShadow = true;
  ayto.add(turret);

  const turretFinial = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), mats.gold);
  turretFinial.position.set(0, h + 8.3, 0);
  ayto.add(turretFinial);

  group.add(ayto);
}

/**
 * 4. Plaza de Toros Félix Colomo:
 * Coso circular con ruedo de albero amarillo accesible, barrera roja, callejón,
 * tendidos escalonados y muro exterior blanco/ocre con puertas y arcos superiores.
 */
function buildPlazaDeToros(group, bullringBuilding, mats, extraColliders) {
  const bounds = bullringBuilding
    ? getPolyBounds(bullringBuilding.polygon)
    : { cx: 590.5, cz: -222.4, width: 108, depth: 102 };

  const outerR = Math.min(bounds.width, bounds.depth) * 0.49; // ~50m
  const arenaR = outerR * 0.52; // ~26m ruedo de albero
  const callejonR = arenaR + 2.4;

  const coso = new THREE.Group();
  coso.name = 'Landmark_PlazaDeToros';
  coso.position.set(bounds.cx, 0, bounds.cz);

  // Ruedo de albero amarillo (elevado ligeramente sobre el suelo)
  const alberoMat = new THREE.MeshStandardMaterial({
    color: '#e0b762',
    roughness: 0.94,
    metalness: 0.0,
  });
  const ruedo = new THREE.Mesh(new THREE.CylinderGeometry(arenaR, arenaR, 0.14, 48), alberoMat);
  ruedo.position.y = 0.09;
  ruedo.receiveShadow = true;
  coso.add(ruedo);

  // Círculos concéntricos blancos de picadores
  const chalkMat = new THREE.MeshStandardMaterial({ color: '#f8f5ec', roughness: 0.9 });
  const ring1 = new THREE.Mesh(new THREE.RingGeometry(arenaR - 7.5, arenaR - 7.15, 48), chalkMat);
  ring1.rotation.x = -Math.PI / 2;
  ring1.position.y = 0.175;
  coso.add(ring1);

  // Suelo del callejón
  const callejonMat = new THREE.MeshStandardMaterial({ color: '#c49b57', roughness: 0.92 });
  const callejon = new THREE.Mesh(new THREE.RingGeometry(arenaR, callejonR, 48), callejonMat);
  callejon.rotation.x = -Math.PI / 2;
  callejon.position.y = 0.15;
  callejon.receiveShadow = true;
  coso.add(callejon);

  // Puerta abierta al Oeste (ángulo PI) para que el coche pueda entrar al ruedo
  const gateHalfAngle = 0.16; // ~18 grados de apertura libre
  const arcStart = Math.PI + gateHalfAngle;
  const arcLen = Math.PI * 2 - gateHalfAngle * 2;

  // Barrera roja (abierta en la entrada)
  const barreraMat = new THREE.MeshStandardMaterial({ color: '#a81c1c', roughness: 0.65 });
  const barrera = new THREE.Mesh(
    new THREE.CylinderGeometry(arenaR + 0.15, arenaR + 0.15, 1.45, 44, 1, true, arcStart, arcLen),
    barreraMat
  );
  barrera.material.side = THREE.DoubleSide;
  barrera.position.y = 0.78;
  barrera.castShadow = true;
  coso.add(barrera);

  // Tendidos escalonados (6 anillos ascendentes desde callejón hasta muro exterior)
  const tiers = 6;
  const tierDepth = (outerR - 2.2 - callejonR) / tiers;
  for (let t = 0; t < tiers; t++) {
    const rIn = callejonR + t * tierDepth;
    const rOut = rIn + tierDepth + 0.25;
    const h = 1.6 + t * 1.15;

    const ringShape = new THREE.Shape();
    ringShape.absarc(0, 0, rOut, arcStart, arcStart + arcLen, false);
    ringShape.absarc(0, 0, rIn, arcStart + arcLen, arcStart, true);
    ringShape.closePath();

    const tierGeo = new THREE.ExtrudeGeometry(ringShape, {
      depth: h,
      bevelEnabled: false,
      curveSegments: 36,
    });
    tierGeo.rotateX(-Math.PI / 2);
    const tierMesh = new THREE.Mesh(tierGeo, t % 2 === 0 ? mats.graniteLight : mats.stuccoOchre);
    tierMesh.castShadow = true;
    tierMesh.receiveShadow = true;
    coso.add(tierMesh);
  }

  // Muro exterior blanco/ocre con galería superior y cubierta de teja
  const wallH = 10.6;
  const wallShape = new THREE.Shape();
  wallShape.absarc(0, 0, outerR, arcStart, arcStart + arcLen, false);
  wallShape.absarc(0, 0, outerR - 2.4, arcStart + arcLen, arcStart, true);
  wallShape.closePath();

  const wallGeo = new THREE.ExtrudeGeometry(wallShape, {
    depth: wallH,
    bevelEnabled: false,
    curveSegments: 44,
  });
  wallGeo.rotateX(-Math.PI / 2);
  const wallMesh = new THREE.Mesh(wallGeo, mats.stuccoCream);
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  coso.add(wallMesh);

  // Anillo de remate de teja rojiza sobre el coso
  const roofRingShape = new THREE.Shape();
  roofRingShape.absarc(0, 0, outerR + 0.9, arcStart, arcStart + arcLen, false);
  roofRingShape.absarc(0, 0, outerR - 5.2, arcStart + arcLen, arcStart, true);
  roofRingShape.closePath();

  const roofRingGeo = new THREE.ExtrudeGeometry(roofRingShape, {
    depth: 1.1,
    bevelEnabled: false,
    curveSegments: 44,
  });
  roofRingGeo.rotateX(-Math.PI / 2);
  roofRingGeo.translate(0, wallH, 0);
  const roofRingMesh = new THREE.Mesh(roofRingGeo, mats.roof);
  roofRingMesh.castShadow = true;
  coso.add(roofRingMesh);

  // Pilastras y arcos decorativos alrededor de la fachada exterior
  const numArches = 28;
  for (let i = 0; i < numArches; i++) {
    const ang = (i / numArches) * Math.PI * 2;
    // Dejar libre la zona de la Puerta Grande (ángulo PI en coordenadas XZ)
    const diffGate = Math.abs(Math.atan2(Math.sin(ang - Math.PI), Math.cos(ang - Math.PI)));
    if (diffGate < gateHalfAngle + 0.08) continue;

    const px = Math.cos(ang) * (outerR + 0.12);
    const pz = -Math.sin(ang) * (outerR + 0.12);
    const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.9, wallH, 0.7), mats.brickWarm);
    pilaster.position.set(px, wallH * 0.5, pz);
    pilaster.rotation.y = ang + Math.PI / 2;
    coso.add(pilaster);
  }

  // Arco monumental de la Puerta Grande sobre el acceso abierto (Oeste)
  const gateBridge = new THREE.Mesh(new THREE.BoxGeometry(3.6, 4.2, 16.5), mats.brickWarm);
  gateBridge.position.set(-outerR + 1.2, wallH - 1.6, 0);
  gateBridge.castShadow = true;
  coso.add(gateBridge);

  group.add(coso);

  // Colisiones en anillo segmentado (dejando libre el interior del ruedo y la Puerta Grande al Oeste!)
  const colSegments = 16;
  const rInnerCol = arenaR + 0.3;
  const rOuterCol = outerR + 0.3;
  for (let i = 0; i < colSegments; i++) {
    const a0 = arcStart + (i / colSegments) * arcLen;
    const a1 = arcStart + ((i + 1) / colSegments) * arcLen;
    // Nota: Shape absarc usa (cos(a), sin(a)) -> tras rotateX(-PI/2) el mundo es (cos(a), -sin(a))
    const quad = [
      { x: bounds.cx + Math.cos(a0) * rInnerCol, z: bounds.cz - Math.sin(a0) * rInnerCol },
      { x: bounds.cx + Math.cos(a0) * rOuterCol, z: bounds.cz - Math.sin(a0) * rOuterCol },
      { x: bounds.cx + Math.cos(a1) * rOuterCol, z: bounds.cz - Math.sin(a1) * rOuterCol },
      { x: bounds.cx + Math.cos(a1) * rInnerCol, z: bounds.cz - Math.sin(a1) * rInnerCol },
    ];
    extraColliders.push(makeColliderFromPoly(-91000 - i, quad));
  }
}

function makeRectPoly(cx, cz, halfW, halfD) {
  return [
    { x: cx - halfW, z: cz - halfD },
    { x: cx + halfW, z: cz - halfD },
    { x: cx + halfW, z: cz + halfD },
    { x: cx - halfW, z: cz + halfD },
  ];
}

function getCatastroRefcat(id) {
  if (typeof id !== 'string') return null;
  const m = id.match(/^catb?_([A-Z0-9]+)/i);
  return m ? m[1] : null;
}

/**
 * Encuentra todos los edificios/partes que pertenecen al mismo monumento (por refcat o huella cercana)
 * para evitar duplicados visuales y colisiones superpuestas con los modelos 3D detallados.
 */
function collectMonumentFootprintIds(buildings, anchorBuilding, center, radiusX, radiusZ) {
  const ids = new Set();
  const anchorRef = anchorBuilding ? getCatastroRefcat(anchorBuilding.id) : null;
  if (anchorBuilding) ids.add(anchorBuilding.id);

  for (const b of buildings || []) {
    if (!Array.isArray(b.polygon) || b.polygon.length < 3) continue;
    const ref = getCatastroRefcat(b.id);
    if (anchorRef && ref && ref === anchorRef) {
      ids.add(b.id);
      continue;
    }
    const info = getPolyBounds(b.polygon);
    if (Math.abs(info.cx - center.x) <= radiusX && Math.abs(info.cz - center.z) <= radiusZ) {
      ids.add(b.id);
    }
  }
  return ids;
}

/**
 * Construye todos los monumentos emblemáticos de Navalcarnero y devuelve:
 *  - `replacedBuildingIds`: IDs de edificios/partes sustituidos por modelos 3D detallados (evita duplicados y z-fighting)
 *  - `skipColliderBuildingIds`: IDs cuya colisión original se reemplaza por colisiones exactas del monumento
 *  - `extraColliders`: colisiones limpias de los monumentos (pedestal Plaza de Segovia, Iglesia, Ayuntamiento, anillo hueco Plaza de Toros)
 *  - `emissiveTargets`: materiales de ventanas/farolas para el ciclo Día/Atardecer/Noche
 *  - `landmarks`: registro normalizado de hitos para el minimapa y el HUD
 */
export function buildLandmarks(scene, mapData, roofMaterial) {
  const landmarkGroup = new THREE.Group();
  landmarkGroup.name = 'NavalcarneroLandmarks';

  const mats = {
    granite: new THREE.MeshStandardMaterial({ color: '#8a857c', roughness: 0.88, metalness: 0.05 }),
    graniteLight: new THREE.MeshStandardMaterial({ color: '#b8b1a3', roughness: 0.84, metalness: 0.04 }),
    stoneWarm: new THREE.MeshStandardMaterial({ color: '#d8c7a9', roughness: 0.86, metalness: 0.03 }),
    stuccoCream: new THREE.MeshStandardMaterial({ color: '#eee5d5', roughness: 0.82, metalness: 0.02 }),
    stuccoOchre: new THREE.MeshStandardMaterial({ color: '#d9a45b', roughness: 0.84, metalness: 0.03 }),
    brickWarm: new THREE.MeshStandardMaterial({ color: '#b45c40', roughness: 0.9, metalness: 0.04 }),
    wood: new THREE.MeshStandardMaterial({ color: '#5c3c24', roughness: 0.85, metalness: 0.04 }),
    iron: new THREE.MeshStandardMaterial({ color: '#242830', roughness: 0.55, metalness: 0.7 }),
    bronze: new THREE.MeshStandardMaterial({ color: '#6b5333', roughness: 0.42, metalness: 0.78 }),
    gold: new THREE.MeshStandardMaterial({ color: '#d8a83c', roughness: 0.3, metalness: 0.85 }),
    slate: new THREE.MeshStandardMaterial({ color: '#272f3d', roughness: 0.6, metalness: 0.25 }),
    roof: roofMaterial,
  };

  const replacedBuildingIds = new Set();
  const skipColliderBuildingIds = new Set();
  const extraColliders = [];
  const emissiveTargets = { windows: [], lamps: [] };
  const buildings = mapData.buildings || [];

  // Localizar elementos en mapData
  const plazaArea = (mapData.areas || []).find((a) => a.name && /plaza de segovia/i.test(a.name));
  const plazaBounds = plazaArea ? getPolyBounds(plazaArea.polygon) : { cx: -65.9, cz: 9.4 };

  // 1. Plaza de Segovia (evitar cualquier resto residual sobre la fuente central)
  for (const b of buildings) {
    if (!Array.isArray(b.polygon) || b.polygon.length < 3) continue;
    const info = getPolyBounds(b.polygon);
    if (Math.hypot(info.cx - plazaBounds.cx, info.cz - plazaBounds.cz) < 8) {
      replacedBuildingIds.add(b.id);
      skipColliderBuildingIds.add(b.id);
    }
  }
  buildPlazaDeSegovia(landmarkGroup, plazaArea, mats, extraColliders, emissiveTargets);

  // 2. Iglesia de Nuestra Señora de la Asunción (iglesia más cercana a Plaza de Segovia)
  let churchBuilding = null;
  let bestChurchDist = Infinity;
  for (const b of buildings) {
    if (b.type === 'church' || (b.name && /asunci[oó]n/i.test(b.name))) {
      const info = getPolyBounds(b.polygon);
      const d = Math.hypot(info.cx - plazaBounds.cx, info.cz - plazaBounds.cz);
      if (d < bestChurchDist && d < 260) {
        bestChurchDist = d;
        churchBuilding = b;
      }
    }
  }
  const churchBounds = churchBuilding
    ? getPolyBounds(churchBuilding.polygon)
    : { cx: -86.2, cz: -81.7, width: 48, depth: 30 };

  const churchIds = collectMonumentFootprintIds(
    buildings,
    churchBuilding,
    { x: churchBounds.cx, z: churchBounds.cz },
    24,
    17
  );
  for (const id of churchIds) {
    replacedBuildingIds.add(id);
    skipColliderBuildingIds.add(id);
  }
  buildIglesiaAsuncion(landmarkGroup, churchBuilding, mats, emissiveTargets);
  extraColliders.push(
    makeColliderFromPoly(-90101, makeRectPoly(churchBounds.cx, churchBounds.cz, 21.5, 13.5))
  );

  // 3. Ayuntamiento de Navalcarnero
  const aytoBuilding = buildings.find((b) => b.name && /ayuntamiento/i.test(b.name));
  const aytoBounds = aytoBuilding
    ? getPolyBounds(aytoBuilding.polygon)
    : { cx: -138.3, cz: -352.9, width: 42, depth: 24 };

  const aytoIds = collectMonumentFootprintIds(
    buildings,
    aytoBuilding,
    { x: aytoBounds.cx, z: aytoBounds.cz },
    22,
    14
  );
  for (const id of aytoIds) {
    replacedBuildingIds.add(id);
    skipColliderBuildingIds.add(id);
  }
  buildAyuntamiento(landmarkGroup, aytoBuilding, mats, emissiveTargets);
  const aytoW = Math.min(44, Math.max(26, aytoBounds.width * 0.58));
  const aytoD = Math.min(22, Math.max(15, aytoBounds.depth * 0.34));
  extraColliders.push(
    makeColliderFromPoly(-90102, makeRectPoly(aytoBounds.cx, aytoBounds.cz, aytoW * 0.5 + 0.4, aytoD * 0.5 + 1.8))
  );

  // 4. Plaza de Toros Félix Colomo
  const bullringBuilding = buildings.find(
    (b) =>
      b.type === 'stadium' ||
      (b.name && /f[eé]lix colomo|plaza de tor/i.test(b.name))
  );
  const bullringBounds = bullringBuilding
    ? getPolyBounds(bullringBuilding.polygon)
    : { cx: 590.5, cz: -222.4, width: 108, depth: 102 };

  const bullringIds = collectMonumentFootprintIds(
    buildings,
    bullringBuilding,
    { x: bullringBounds.cx, z: bullringBounds.cz },
    56,
    56
  );
  for (const id of bullringIds) {
    replacedBuildingIds.add(id);
    skipColliderBuildingIds.add(id);
  }
  buildPlazaDeToros(landmarkGroup, bullringBuilding, mats, extraColliders);

  scene.add(landmarkGroup);

  // Registro de monumentos para minimapa y HUD
  const landmarks =
    Array.isArray(mapData.landmarks) && mapData.landmarks.length > 0
      ? mapData.landmarks
      : [
          {
            id: 'plaza-segovia',
            name: 'Plaza de Segovia',
            subtitle: 'Corazón histórico de Navalcarnero',
            x: Number(plazaBounds.cx.toFixed(1)),
            z: Number(plazaBounds.cz.toFixed(1)),
            radius: 42,
          },
          {
            id: 'iglesia-asuncion',
            name: 'Iglesia de Ntra. Sra. de la Asunción',
            subtitle: 'Torre campanario y nave del s. XVI',
            x: Number(churchBounds.cx.toFixed(1)),
            z: Number(churchBounds.cz.toFixed(1)),
            radius: 45,
          },
          {
            id: 'ayuntamiento',
            name: 'Ayuntamiento de Navalcarnero',
            subtitle: 'Casa Consistorial',
            x: Number(aytoBounds.cx.toFixed(1)),
            z: Number(aytoBounds.cz.toFixed(1)),
            radius: 46,
          },
          {
            id: 'plaza-toros',
            name: 'Plaza de Toros Félix Colomo',
            subtitle: 'Coso taurino de Navalcarnero',
            x: Number(bullringBounds.cx.toFixed(1)),
            z: Number(bullringBounds.cz.toFixed(1)),
            radius: 68,
          },
        ];

  return {
    landmarkGroup,
    replacedBuildingIds,
    skipColliderBuildingIds,
    extraColliders,
    emissiveTargets,
    landmarks,
    plazaCenter: { x: plazaBounds.cx, z: plazaBounds.cz },
  };
}
