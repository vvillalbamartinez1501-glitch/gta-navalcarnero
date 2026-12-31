import * as THREE from 'three';
import { createSignTexture } from './interiorTextures.js';

/**
 * Calcula un AABB 2D en coordenadas de mundo para una caja centrada en (x, z)
 * con semiejes (halfX, halfZ) rotada alrededor de Y.
 */
export function computeRotatedAABB(x, z, halfX, halfZ, rotationY = 0, padding = 0) {
  const cos = Math.abs(Math.cos(rotationY));
  const sin = Math.abs(Math.sin(rotationY));
  const ex = halfX * cos + halfZ * sin + padding;
  const ez = halfX * sin + halfZ * cos + padding;
  return {
    minX: x - ex,
    maxX: x + ex,
    minZ: z - ez,
    maxZ: z + ez,
  };
}

/**
 * Libera recursivamente geometrías, materiales y texturas de un Object3D.
 */
export function disposeObject3D(root) {
  if (!root) return;
  const disposedGeometries = new Set();
  const disposedMaterials = new Set();
  const disposedTextures = new Set();

  const textureKeys = [
    'map',
    'emissiveMap',
    'roughnessMap',
    'metalnessMap',
    'bumpMap',
    'normalMap',
    'alphaMap',
  ];

  root.traverse((obj) => {
    if (obj.geometry && !disposedGeometries.has(obj.geometry)) {
      obj.geometry.dispose();
      disposedGeometries.add(obj.geometry);
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || disposedMaterials.has(mat)) continue;
        for (const key of textureKeys) {
          const tex = mat[key];
          if (tex && !disposedTextures.has(tex)) {
            tex.dispose();
            disposedTextures.add(tex);
          }
        }
        mat.dispose();
        disposedMaterials.add(mat);
      }
    }
  });
}

/**
 * Constructor modular de habitaciones multipieza con registro automático de colisiones 2D.
 */
export function createRoomBuilder({ group = new THREE.Group(), colliders = [] } = {}) {
  function addCollider(minX, maxX, minZ, maxZ) {
    colliders.push({
      minX: Math.min(minX, maxX),
      maxX: Math.max(minX, maxX),
      minZ: Math.min(minZ, maxZ),
      maxZ: Math.max(minZ, maxZ),
    });
  }

  function addPropCollider(x, z, halfX, halfZ, rotationY = 0, padding = 0.04) {
    colliders.push(computeRotatedAABB(x, z, halfX, halfZ, rotationY, padding));
  }

  /**
   * Añade un suelo rectangular centrado en (x, z).
   */
  function addFloor({ x = 0, z = 0, width, depth, material, y = 0 }) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  /**
   * Añade un techo opcional con placas de iluminación opcionales.
   */
  function addCeiling({ x = 0, z = 0, width, depth, height = 3.6, material }) {
    const ceilMat =
      material ||
      new THREE.MeshStandardMaterial({
        color: '#f3f4f6',
        roughness: 0.92,
      });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), ceilMat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, height, z);
    group.add(mesh);
    return mesh;
  }

  /**
   * Añade una luminaria decorativa de techo (panel LED o lámpara cálida).
   */
  function addCeilingFixture({ x, z, y = 3.55, width = 1.4, depth = 0.35, color = '#fffbeb', warm = false }) {
    const fixture = new THREE.Group();
    fixture.position.set(x, y, z);

    const frameMat = new THREE.MeshStandardMaterial({ color: '#d1d5db', roughness: 0.5, metalness: 0.3 });
    const glowMat = new THREE.MeshStandardMaterial({
      color,
      emissive: new THREE.Color(warm ? '#fde68a' : '#e0f2fe'),
      emissiveIntensity: 0.85,
      roughness: 0.3,
    });

    const housing = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.06, depth + 0.08), frameMat);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(width, 0.03, depth), glowMat);
    panel.position.y = -0.025;
    fixture.add(housing, panel);
    group.add(fixture);
    return fixture;
  }

  /**
   * Añade un muro entre (x1, z1) y (x2, z2) con soporte para vanos/puertas y ventanas interiores.
   * doors: [{ offset, width, height = 2.35, frameColor = '#5b4636' }]
   *   offset es la distancia desde el inicio (x1, z1) hasta el centro de la puerta.
   */
  function addWall({
    x1,
    z1,
    x2,
    z2,
    height = 3.6,
    thickness = 0.24,
    material,
    doors = [],
    collide = true,
  }) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const length = Math.hypot(dx, dz);
    if (length < 0.01) return null;

    const angle = Math.atan2(dz, dx);
    const dirX = dx / length;
    const dirZ = dz / length;

    const wallGroup = new THREE.Group();
    group.add(wallGroup);

    // Ordenar puertas a lo largo del muro
    const sortedDoors = [...doors]
      .map((d) => ({
        start: Math.max(0, d.offset - d.width / 2),
        end: Math.min(length, d.offset + d.width / 2),
        width: d.width,
        height: Math.min(height - 0.15, d.height ?? 2.35),
        frameColor: d.frameColor ?? '#5a4636',
      }))
      .sort((a, b) => a.start - b.start);

    const segments = [];
    let cursor = 0;

    for (const door of sortedDoors) {
      if (door.start > cursor + 0.02) {
        segments.push({ start: cursor, end: door.start });
      }
      // Dintel superior sobre la puerta
      const lintelH = height - door.height;
      if (lintelH > 0.04) {
        const mid = (door.start + door.end) / 2;
        const segLen = door.end - door.start;
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(segLen, lintelH, thickness), material);
        lintel.position.set(x1 + dirX * mid, door.height + lintelH / 2, z1 + dirZ * mid);
        lintel.rotation.y = -angle;
        lintel.castShadow = true;
        lintel.receiveShadow = true;
        wallGroup.add(lintel);
      }

      // Marco de puerta decorativo
      const frameMat = new THREE.MeshStandardMaterial({ color: door.frameColor, roughness: 0.65 });
      const jambGeo = new THREE.BoxGeometry(0.08, door.height, thickness + 0.05);
      const leftJamb = new THREE.Mesh(jambGeo, frameMat);
      leftJamb.position.set(x1 + dirX * (door.start + 0.04), door.height / 2, z1 + dirZ * (door.start + 0.04));
      leftJamb.rotation.y = -angle;

      const rightJamb = new THREE.Mesh(jambGeo, frameMat);
      rightJamb.position.set(x1 + dirX * (door.end - 0.04), door.height / 2, z1 + dirZ * (door.end - 0.04));
      rightJamb.rotation.y = -angle;

      const topBar = new THREE.Mesh(
        new THREE.BoxGeometry(door.width + 0.04, 0.08, thickness + 0.05),
        frameMat
      );
      const midDoor = (door.start + door.end) / 2;
      topBar.position.set(x1 + dirX * midDoor, door.height - 0.02, z1 + dirZ * midDoor);
      topBar.rotation.y = -angle;

      wallGroup.add(leftJamb, rightJamb, topBar);
      cursor = Math.max(cursor, door.end);
    }

    if (cursor < length - 0.02) {
      segments.push({ start: cursor, end: length });
    }

    // Construir segmentos sólidos y sus colisiones
    for (const seg of segments) {
      const segLen = seg.end - seg.start;
      const mid = (seg.start + seg.end) / 2;
      const cx = x1 + dirX * mid;
      const cz = z1 + dirZ * mid;

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(segLen, height, thickness), material);
      mesh.position.set(cx, height / 2, cz);
      mesh.rotation.y = -angle;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      wallGroup.add(mesh);

      if (collide) {
        addPropCollider(cx, cz, segLen / 2, thickness / 2, -angle, 0.02);
      }
    }

    return wallGroup;
  }

  /**
   * Construye el perímetro rectangular de un local (4 muros exteriores).
   * exitSide: 'south' (+Z) | 'north' (-Z) | 'east' (+X) | 'west' (-X)
   */
  function addOuterWalls({
    width,
    depth,
    height = 3.6,
    thickness = 0.28,
    material,
    centerX = 0,
    centerZ = 0,
    exitDoor = null, // { side: 'south', offset: 0, width: 2.2 }
  }) {
    const minX = centerX - width / 2;
    const maxX = centerX + width / 2;
    const minZ = centerZ - depth / 2;
    const maxZ = centerZ + depth / 2;

    const northDoors = [];
    const southDoors = [];
    const westDoors = [];
    const eastDoors = [];

    // Nota: en muros exteriores dejamos el hueco visual si hay puerta, pero el colisionador
    // cierra detrás de la puerta para que el jugador no salga al vacío.
    if (exitDoor) {
      const w = exitDoor.width ?? 2.2;
      if (exitDoor.side === 'south') {
        southDoors.push({ offset: width / 2 + (exitDoor.offset ?? 0), width: w, height: 2.5 });
        addCollider(
          centerX + (exitDoor.offset ?? 0) - w / 2 - 0.1,
          centerX + (exitDoor.offset ?? 0) + w / 2 + 0.1,
          maxZ + 0.05,
          maxZ + 0.45
        );
      } else if (exitDoor.side === 'north') {
        northDoors.push({ offset: width / 2 + (exitDoor.offset ?? 0), width: w, height: 2.5 });
        addCollider(
          centerX + (exitDoor.offset ?? 0) - w / 2 - 0.1,
          centerX + (exitDoor.offset ?? 0) + w / 2 + 0.1,
          minZ - 0.45,
          minZ - 0.05
        );
      } else if (exitDoor.side === 'west') {
        westDoors.push({ offset: depth / 2 + (exitDoor.offset ?? 0), width: w, height: 2.5 });
        addCollider(
          minX - 0.45,
          minX - 0.05,
          centerZ + (exitDoor.offset ?? 0) - w / 2 - 0.1,
          centerZ + (exitDoor.offset ?? 0) + w / 2 + 0.1
        );
      } else if (exitDoor.side === 'east') {
        eastDoors.push({ offset: depth / 2 + (exitDoor.offset ?? 0), width: w, height: 2.5 });
        addCollider(
          maxX + 0.05,
          maxX + 0.45,
          centerZ + (exitDoor.offset ?? 0) - w / 2 - 0.1,
          centerZ + (exitDoor.offset ?? 0) + w / 2 + 0.1
        );
      }
    }

    addWall({ x1: minX, z1: minZ, x2: maxX, z2: minZ, height, thickness, material, doors: northDoors });
    addWall({ x1: minX, z1: maxZ, x2: maxX, z2: maxZ, height, thickness, material, doors: southDoors });
    addWall({ x1: minX, z1: minZ, x2: minX, z2: maxZ, height, thickness, material, doors: westDoors });
    addWall({ x1: maxX, z1: minZ, x2: maxX, z2: maxZ, height, thickness, material, doors: eastDoors });
  }

  /**
   * Añade iluminación interior equilibrada (ambiente + hemisférica + puntos de luz cálida/fría).
   */
  function addLighting({
    ambientColor = '#ffffff',
    ambientIntensity = 0.55,
    hemiSky = '#f8fafc',
    hemiGround = '#94a3b8',
    hemiIntensity = 0.55,
    points = [],
  } = {}) {
    const ambient = new THREE.AmbientLight(ambientColor, ambientIntensity);
    group.add(ambient);

    const hemi = new THREE.HemisphereLight(hemiSky, hemiGround, hemiIntensity);
    hemi.position.set(0, 6, 0);
    group.add(hemi);

    const createdPoints = [];
    for (const pt of points) {
      const light = new THREE.PointLight(
        pt.color ?? '#fff7ed',
        pt.intensity ?? 1.4,
        pt.distance ?? 14,
        pt.decay ?? 1.4
      );
      light.position.set(pt.x, pt.y ?? 3.2, pt.z);
      group.add(light);
      createdPoints.push(light);
    }

    return { ambient, hemi, points: createdPoints };
  }

  /**
   * Añade puerta de salida acristalada, felpudo y letrero luminoso "SALIDA".
   */
  function addExitPortal({ x = 0, z = 7, rotationY = 0, width = 2.2, label = 'SALIDA' } = {}) {
    const portal = new THREE.Group();
    portal.position.set(x, 0, z);
    portal.rotation.y = rotationY;

    // Puertas acristaladas cerradas hacia la calle
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      roughness: 0.15,
      metalness: 0.25,
      transparent: true,
      opacity: 0.45,
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.4 });

    const leafW = width / 2 - 0.06;
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, 2.35, 0.05), glassMat);
      leaf.position.set(side * (width / 4), 1.18, 0.06);
      portal.add(leaf);

      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.08), frameMat);
      handle.position.set(side * 0.12, 1.05, 0.01);
      portal.add(handle);
    }

    // Felpudo interior
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.2, 0.025, 1.05),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.95 })
    );
    matMesh.position.set(0, 0.013, -0.75);
    portal.add(matMesh);

    // Letrero luminoso verde SALIDA
    const exitTex = createSignTexture({
      title: label,
      bgColor: '#15803d',
      textColor: '#ffffff',
      accentColor: '#4ade80',
      borderColor: '#dcfce7',
      width: 256,
      height: 96,
    });
    const signMat = new THREE.MeshStandardMaterial({
      map: exitTex,
      emissive: new THREE.Color('#22c55e'),
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.32, 0.08), signMat);
    sign.position.set(0, 2.75, -0.14);
    portal.add(sign);

    group.add(portal);
    return portal;
  }

  /**
   * Añade un cartel plano colgado en la pared.
   */
  function addWallSign({
    x,
    y = 2.15,
    z,
    rotationY = 0,
    width = 1.6,
    height = 0.65,
    title,
    subtitle = '',
    bgColor = '#1e3a5f',
    textColor = '#f8fafc',
    accentColor = '#f59e0b',
  }) {
    const tex = createSignTexture({ title, subtitle, bgColor, textColor, accentColor });
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, 0.04),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 })
    );
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotationY;
    group.add(mesh);
    return mesh;
  }

  return {
    group,
    colliders,
    addCollider,
    addPropCollider,
    addFloor,
    addCeiling,
    addCeilingFixture,
    addWall,
    addOuterWalls,
    addLighting,
    addExitPortal,
    addWallSign,
  };
}
