import * as THREE from 'three';

/**
 * Sistema genérico y desacoplado de zonas interactivas en el mundo 3D.
 *
 * Cada zona registrada tiene:
 *  - id: string único
 *  - type: "interior" | "npc" | "info"
 *  - x, z: coordenadas en el mundo
 *  - radius: radio de activación en metros
 *  - label: texto del botón/prompt contextual (ej. "Entrar en Ayuntamiento")
 *  - data: carga útil opcional (diálogo, interiorType, etc.)
 *  - onInteract: callback ejecutado al pulsar [E] o el botón del HUD
 *  - showMarker: boolean (por defecto true)
 *  - allowInVehicle: boolean (por defecto false)
 */

const TYPE_COLORS = {
  interior: 0xf59e0b, // Ámbar dorado
  npc: 0x38bdf8, // Azul cielo
  info: 0x34d399, // Verde esmeralda
};

export function createInteractionSystem(scene) {
  const markerGroup = new THREE.Group();
  markerGroup.name = 'InteractionMarkers';
  scene.add(markerGroup);

  // Geometrías compartidas para todos los marcadores (óptimo para 60 FPS)
  const outerRingGeo = new THREE.RingGeometry(0.72, 0.92, 28);
  outerRingGeo.rotateX(-Math.PI / 2);

  const innerDiscGeo = new THREE.CircleGeometry(0.72, 24);
  innerDiscGeo.rotateX(-Math.PI / 2);

  const beaconGeo = new THREE.OctahedronGeometry(0.2, 0);

  const zones = new Map();
  let activeZone = null;
  let elapsed = 0;

  function createZoneMarker(type) {
    const color = TYPE_COLORS[type] ?? TYPE_COLORS.info;
    const group = new THREE.Group();

    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(outerRingGeo, ringMat);
    ring.position.y = 0.08;
    group.add(ring);

    const discMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const disc = new THREE.Mesh(innerDiscGeo, discMat);
    disc.position.y = 0.07;
    group.add(disc);

    // Baliza flotante discreta (para puertas y placas; los NPCs tienen su propio indicador sobre la cabeza)
    let beacon = null;
    if (type !== 'npc') {
      const beaconMat = new THREE.MeshStandardMaterial({
        color,
        emissive: new THREE.Color(color),
        emissiveIntensity: 0.7,
        roughness: 0.25,
        metalness: 0.2,
      });
      beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.y = 1.45;
      group.add(beacon);
    }

    return { group, ring, disc, beacon, ringMat, discMat };
  }

  function registerZone(config) {
    if (!config || !config.id) return null;
    if (zones.has(config.id)) {
      unregisterZone(config.id);
    }

    const type = config.type || 'info';
    const showMarker = config.showMarker !== false;
    const marker = showMarker ? createZoneMarker(type) : null;

    if (marker) {
      marker.group.position.set(config.x, 0, config.z);
      markerGroup.add(marker.group);
    }

    const zone = {
      id: config.id,
      type,
      x: config.x,
      z: config.z,
      radius: config.radius ?? 3.4,
      label: config.label || 'Interactuar',
      allowInVehicle: Boolean(config.allowInVehicle),
      data: config.data || null,
      onInteract: config.onInteract || null,
      marker,
    };

    zones.set(zone.id, zone);
    return zone;
  }

  function unregisterZone(id) {
    const zone = zones.get(id);
    if (!zone) return;
    if (zone.marker) {
      markerGroup.remove(zone.marker.group);
      zone.marker.ringMat?.dispose();
      zone.marker.discMat?.dispose();
      zone.marker.beacon?.material?.dispose();
    }
    if (activeZone?.id === id) {
      activeZone = null;
    }
    zones.delete(id);
  }

  function updateZonePosition(id, x, z) {
    const zone = zones.get(id);
    if (!zone) return;
    zone.x = x;
    zone.z = z;
    if (zone.marker) {
      zone.marker.group.position.set(x, 0, z);
    }
  }

  function setVisible(visible) {
    markerGroup.visible = visible;
    if (!visible) {
      activeZone = null;
    }
  }

  /**
   * Actualiza animaciones de marcadores y calcula la zona interactiva más cercana
   * dentro de su radio de activación.
   */
  function update(playerState, dt, { isOnFoot = true, disabled = false } = {}) {
    elapsed += Math.min(dt, 0.05);

    if (disabled || !playerState || !markerGroup.visible) {
      activeZone = null;
      return null;
    }

    let nearest = null;
    let nearestDist = Infinity;

    for (const zone of zones.values()) {
      const dx = playerState.x - zone.x;
      const dz = playerState.z - zone.z;
      const dist = Math.hypot(dx, dz);

      const eligible = isOnFoot || zone.allowInVehicle;
      const isInside = eligible && dist <= zone.radius;

      if (isInside && dist < nearestDist) {
        nearestDist = dist;
        nearest = zone;
      }

      // Animar marcador solo si está a distancia razonable (< 95 m)
      if (zone.marker) {
        const visibleInRange = dist < 95;
        zone.marker.group.visible = visibleInRange;
        if (visibleInRange) {
          const pulse = 1 + Math.sin(elapsed * 3.2 + zone.x * 0.1) * 0.07;
          const highlightScale = isInside ? 1.18 : 1.0;
          zone.marker.ring.scale.setScalar(pulse * highlightScale);
          zone.marker.discMat.opacity = isInside ? 0.34 : 0.15;
          zone.marker.ringMat.opacity = isInside ? 1.0 : 0.72;

          if (zone.marker.beacon) {
            zone.marker.beacon.position.y = 1.45 + Math.sin(elapsed * 2.6 + zone.z * 0.1) * 0.14;
            zone.marker.beacon.rotation.y = elapsed * 1.4;
          }
        }
      }
    }

    activeZone = nearest;
    return activeZone;
  }

  function triggerActive() {
    if (!activeZone) return false;
    activeZone.onInteract?.(activeZone);
    return true;
  }

  function getActiveZone() {
    return activeZone;
  }

  function getZones() {
    return Array.from(zones.values());
  }

  return {
    registerZone,
    unregisterZone,
    updateZonePosition,
    setVisible,
    update,
    triggerActive,
    getActiveZone,
    getZones,
  };
}
