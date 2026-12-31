import * as THREE from 'three';
import './style.css';
import { loadNavalcarneroMap } from './map/osmLoader.js';
import { buildNavalcarneroCity } from './world/cityBuilder.js';
import { createEnvironment } from './world/environment.js';
import { createCar } from './vehicle/car.js';
import { createVehiclePhysics } from './vehicle/physics.js';
import { createScooter } from './vehicle/scooter.js';
import { createScooterPhysics } from './vehicle/scooterPhysics.js';
import { createFollowCamera } from './vehicle/camera.js';
import { createCharacter } from './player/character.js';
import { createPlayerController } from './player/playerController.js';
import { createMinimap } from './ui/minimap.js';
import { createHUD } from './ui/hud.js';
import { createMapModal } from './ui/mapModal.js';
import { createSearchPanel } from './ui/searchPanel.js';
import { INTERACTIVE_LOCATIONS, resolveLocationPosition } from './world/locationsConfig.js';
import { createInteractionSystem } from './world/interactions.js';
import { createNPCSystem } from './world/npcs.js';
import { createInteriorManager } from './world/interiors.js';

async function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const minimapCanvas = document.getElementById('minimap-canvas');
  const minimapNorth = document.getElementById('minimap-north');

  // Configurar renderizador WebGL
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  // Escena y cámara
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    60,
    window.innerWidth / window.innerHeight,
    0.3,
    2800
  );

  // Referencias que se inicializan tras cargar el mapa
  let cityAssets = null;
  let car = null;
  let physics = null;
  let scooter = null;
  let scooterPhysics = null;
  let character = null;
  let playerController = null;
  let followCamera = null;
  let minimap = null;
  let mapModal = null;
  let searchPanel = null;
  let interactionSystem = null;
  let npcSystem = null;
  let interiorManager = null;

  // Estado de juego: 'car' (coche), 'scooter' (patinete eléctrico) o 'foot' (a pie) y marcador GPS
  let mode = 'car';
  let waypoint = null;

  const environment = createEnvironment(scene, renderer);

  function getExteriorState() {
    if (mode === 'foot' && playerController) return playerController.state;
    if (mode === 'scooter' && scooterPhysics) return scooterPhysics.state;
    return physics.state;
  }

  function getActiveState() {
    if (interiorManager?.isInside()) return interiorManager.getPlayerState();
    return getExteriorState();
  }

  function isInteractiveOverlayOpen() {
    return Boolean(mapModal?.isOpen() || searchPanel?.isOpen() || hud.isDialogueOpen());
  }

  function syncModalLock() {
    const modalOpen = Boolean(mapModal?.isOpen() || searchPanel?.isOpen());
    hud.setControlsLocked(modalOpen);
    followCamera?.setUiBlocked(modalOpen || hud.isDialogueOpen());
  }

  function setWaypoint(wp) {
    waypoint = wp ? { x: wp.x, z: wp.z, name: wp.name || 'Destino' } : null;
  }

  function clearWaypoint() {
    waypoint = null;
  }

  function teleportActive(x, z, label = null) {
    if (!physics || !playerController || !followCamera) return;
    if (interiorManager?.isInside()) {
      interiorManager.exit({ playerController, followCamera, immediate: true });
    }
    hud.closeDialogue();
    if (mode === 'foot') {
      playerController.teleportTo(x, z);
      character.updateVisuals(playerController.state, 0.016);
      followCamera.snapTo(playerController.state);
      environment.update(character.mesh.position);
    } else if (mode === 'scooter' && scooterPhysics && scooter) {
      scooterPhysics.placeAt(x, z, scooterPhysics.state.heading);
      scooterPhysics.state.mounted = true;
      scooter.updateVisuals(scooterPhysics.state, 0.016);
      character.setVisible(true);
      character.updateVisuals(scooterPhysics.state, 0.016);
      followCamera.snapTo(scooterPhysics.state);
      environment.update(scooter.mesh.position);
    } else {
      const safe = playerController.findSafePoint(x, z, 2.2);
      physics.state.x = safe.x;
      physics.state.z = safe.z;
      physics.state.vx = 0;
      physics.state.vz = 0;
      car.updateVisuals(physics.state, 0.016);
      followCamera.snapTo(physics.state);
      environment.update(car.mesh.position);
    }
    if (label) {
      hud.showToast('TELETRANSPORTE', label, 'Has llegado a tu destino');
    }
  }

  function dismountScooterToFoot() {
    if (mode !== 'scooter' || !scooterPhysics || !playerController || !character || !followCamera) return;
    const pt = scooterPhysics.getDismountPoint();
    scooterPhysics.state.mounted = false;
    scooterPhysics.state.vx = 0;
    scooterPhysics.state.vz = 0;
    scooterPhysics.state.speed = 0;
    scooterPhysics.state.speedKmh = 0;
    scooterPhysics.state.boosting = false;
    mode = 'foot';
    playerController.teleportTo(pt.x, pt.z, scooterPhysics.state.heading);
    playerController.state.active = true;
    character.setVisible(true);
    character.updateVisuals(playerController.state, 0.016);
    scooter?.updateVisuals(scooterPhysics.state, 0.016);
    followCamera.setMode('foot', playerController.state);
  }

  function toggleVehicleMode() {
    if (!physics || !playerController || !character || !followCamera) return;
    if (interiorManager?.isInside() || interiorManager?.isTransitioning()) return;
    if (isInteractiveOverlayOpen()) return;
    hud.closeDialogue();

    if (mode === 'car') {
      // Bajar del coche
      mode = 'foot';
      playerController.placeNearCar(physics.state);
      character.setVisible(true);
      character.updateVisuals(playerController.state, 0.016);
      followCamera.setMode('foot', physics.state);
    } else if (mode === 'scooter') {
      // Si está cerca del coche, pasar directamente al coche; si no, bajar a pie
      if (scooterPhysics && scooterPhysics.distanceTo(physics.state) <= 4.8) {
        scooterPhysics.state.mounted = false;
        mode = 'car';
        playerController.state.active = false;
        character.setVisible(false);
        followCamera.setMode('car', physics.state);
      } else {
        dismountScooterToFoot();
      }
    } else {
      // Subir al coche si está a menos de 4.8 metros
      if (!playerController.isNearCar(physics.state, 4.8)) return;
      mode = 'car';
      playerController.state.active = false;
      character.setVisible(false);
      followCamera.setMode('car', physics.state);
    }
  }

  function toggleScooterMode() {
    if (!physics || !scooter || !scooterPhysics || !playerController || !character || !followCamera) return;
    if (interiorManager?.isInside() || interiorManager?.isTransitioning()) return;
    if (isInteractiveOverlayOpen()) return;
    hud.closeDialogue();

    if (mode === 'scooter') {
      dismountScooterToFoot();
      return;
    }

    if (mode === 'car') {
      // Salir del coche directamente al patinete junto a la puerta
      playerController.placeNearCar(physics.state);
      scooterPhysics.placeAt(playerController.state.x, playerController.state.z, physics.state.heading);
      scooterPhysics.state.mounted = true;
      mode = 'scooter';
      playerController.state.active = false;
      character.setVisible(true);
      scooter.updateVisuals(scooterPhysics.state, 0.016);
      character.updateVisuals(scooterPhysics.state, 0.016);
      followCamera.setMode('scooter', scooterPhysics.state);
      return;
    }

    // Modo 'foot': subir si está cerca, o invocarlo cómodamente en la posición actual
    const nearParked = scooterPhysics.isNear(playerController.state, 4.2);
    if (!nearParked) {
      scooterPhysics.placeAt(
        playerController.state.x,
        playerController.state.z,
        playerController.state.heading
      );
    }
    scooterPhysics.state.mounted = true;
    mode = 'scooter';
    playerController.state.active = false;
    character.setVisible(true);
    scooter.updateVisuals(scooterPhysics.state, 0.016);
    character.updateVisuals(scooterPhysics.state, 0.016);
    followCamera.setMode('scooter', scooterPhysics.state);
  }

  const hud = createHUD({
    onTimeChange: (timeMode) => {
      environment.setTimeOfDay(timeMode, cityAssets, car, scooter);
    },
    onRespawn: () => {
      if (!physics || !followCamera) return;
      if (interiorManager?.isInside()) {
        interiorManager.exit({ playerController, followCamera, immediate: true });
      }
      hud.closeDialogue();
      if (mode !== 'car') {
        if (scooterPhysics) scooterPhysics.state.mounted = false;
        mode = 'car';
        playerController.state.active = false;
        character.setVisible(false);
        followCamera.setMode('car', physics.state);
      }
      physics.respawn();
      scooterPhysics?.placeNearCar(physics.state);
      scooter?.updateVisuals(scooterPhysics.state, 0.016);
      followCamera.snapTo(physics.state);
    },
    onToggleVehicle: toggleVehicleMode,
    onToggleScooter: toggleScooterMode,
    onInteract: () => {
      if (interiorManager?.isTransitioning()) return;
      if (interiorManager?.isInside()) {
        if (interiorManager.isNearExit()) {
          interiorManager.exit({ playerController, followCamera });
          return;
        }
        const item = interiorManager.getActiveInteractable?.();
        if (item?.onInteract) {
          const result = item.onInteract();
          if (result && (result.message || result.lines)) {
            hud.openDialogue({
              speaker: result.title || item.label || 'Interior',
              role: interiorManager.getCurrentLocation()?.title || 'Navalcarnero',
              lines: result.lines || [result.message],
            });
          }
        }
        return;
      }
      interactionSystem?.triggerActive();
    },
    onToggleMap: () => {
      if (searchPanel?.isOpen()) searchPanel.close();
      mapModal?.toggle();
    },
    onToggleSearch: () => {
      if (mapModal?.isOpen()) mapModal.close();
      searchPanel?.toggle();
    },
    onClearWaypoint: clearWaypoint,
    onDialogueChange: syncModalLock,
  });

  // Cerrar mapa completo, buscador o diálogo con Escape
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (hud.isDialogueOpen()) {
        e.preventDefault();
        hud.closeDialogue();
      } else if (mapModal?.isOpen()) {
        e.preventDefault();
        mapModal.close();
      } else if (searchPanel?.isOpen()) {
        e.preventDefault();
        searchPanel.close();
      }
    }
  });

  // 1. Cargar datos reales de OpenStreetMap de Navalcarnero
  let mapData;
  try {
    mapData = await loadNavalcarneroMap((msg, pct) => {
      hud.setLoadingProgress(msg, pct);
    });
  } catch (err) {
    console.error('Error al cargar el mapa de Navalcarnero:', err);
    hud.setLoadingProgress(
      'Error cargando OpenStreetMap. Recarga la página o revisa tu conexión.',
      100
    );
    return;
  }

  // 2. Construir la ciudad 3D
  hud.setLoadingProgress(
    'Generando edificios, calles y plazas de Navalcarnero...',
    72,
    `${mapData.buildings.length} edificios · ${mapData.roads.length} tramos de calle · ${mapData.areas.length} parques/plazas`
  );

  // Permitir un frame de pintado antes de la construcción síncrona de geometría
  await new Promise((resolve) => requestAnimationFrame(resolve));

  cityAssets = buildNavalcarneroCity(scene, mapData);
  hud.setMapData(mapData, cityAssets.landmarks);

  // 3. Crear coche, personaje, física, colisiones, cámara, minimapa, mapa completo y buscador
  hud.setLoadingProgress('Preparando vehículo en la Plaza de Segovia...', 92);

  car = createCar(scene);
  physics = createVehiclePhysics(cityAssets.collisionWorld, cityAssets.plazaCenter);
  scooter = createScooter(scene);
  scooterPhysics = createScooterPhysics(cityAssets.collisionWorld);
  scooterPhysics.placeNearCar(physics.state);
  character = createCharacter(scene);
  playerController = createPlayerController(cityAssets.collisionWorld);
  followCamera = createFollowCamera(camera, renderer.domElement, {
    isUiBlocked: isInteractiveOverlayOpen,
  });
  minimap = createMinimap(minimapCanvas, minimapNorth, mapData, cityAssets.landmarks);

  // 3b. Sistemas de interacciones, interiores y NPCs/peatones
  interactionSystem = createInteractionSystem(scene);
  interiorManager = createInteriorManager({
    exteriorScene: scene,
    character,
    onStateChange: (nextState, loc) => {
      const inside = nextState === 'interior';
      cityAssets.cityGroup.visible = !inside;
      scooter?.setVisible(!inside);
      npcSystem?.setVisible(!inside);
      interactionSystem?.setVisible(!inside);
      hud.setInteriorMode(inside, loc?.title || 'Interior');
      hud.setInteractionPrompt(null);
      if (inside && loc) {
        hud.showToast('INTERIOR', loc.title, loc.subtitle || 'Pulsa [E] en la puerta para salir');
      }
    },
  });

  for (const loc of INTERACTIVE_LOCATIONS) {
    const pos = resolveLocationPosition(
      loc,
      cityAssets.landmarks,
      playerController.findSafePoint,
      mapData.buildings
    );
    const resolvedTitle = pos.matchedBuildingName || loc.title;
    const resolvedLabel = pos.matchedBuildingName
      ? `Entrar en ${pos.matchedBuildingName}`
      : loc.label;
    const resolvedLoc = { ...loc, title: resolvedTitle, label: resolvedLabel };

    interactionSystem.registerZone({
      id: resolvedLoc.id,
      type: resolvedLoc.type,
      x: pos.x,
      z: pos.z,
      radius: resolvedLoc.radius,
      label: resolvedLoc.label,
      data: resolvedLoc,
      onInteract: () => {
        if (resolvedLoc.type === 'interior') {
          if (mode === 'scooter') {
            dismountScooterToFoot();
          }
          interiorManager.enter(resolvedLoc, {
            playerState: playerController.state,
            followCamera,
          });
        } else if (resolvedLoc.type === 'info') {
          hud.openDialogue({
            speaker: resolvedLoc.title,
            role: resolvedLoc.role || 'Información local',
            lines: resolvedLoc.dialogue,
          });
        }
      },
    });
  }

  npcSystem = createNPCSystem({
    scene,
    mapData,
    collisionWorld: cityAssets.collisionWorld,
    landmarks: cityAssets.landmarks,
    plazaCenter: cityAssets.plazaCenter,
    findSafePoint: playerController.findSafePoint,
    interactionSystem,
    onStartDialogue: (payload) => hud.openDialogue(payload),
  });

  mapModal = createMapModal({
    mapData,
    landmarks: cityAssets.landmarks,
    getPlayerState: getExteriorState,
    getCarState: () => physics.state,
    getScooterState: () => scooterPhysics.state,
    isOnFoot: () => mode !== 'car',
    getWaypoint: () => waypoint,
    onSetWaypoint: (wp) => setWaypoint(wp),
    onClearWaypoint: clearWaypoint,
    onTeleport: (x, z) => teleportActive(x, z, 'Teletransporte rápido'),
    onOpenChange: syncModalLock,
  });

  searchPanel = createSearchPanel({
    mapData,
    landmarks: cityAssets.landmarks,
    getPlayerState: getExteriorState,
    onSetWaypoint: (wp) => {
      setWaypoint(wp);
      hud.showToast('RUTA GPS', wp.name, 'Marcado en el minimapa y mapa completo');
    },
    onTeleport: (x, z, name) => teleportActive(x, z, name),
    onOpenChange: syncModalLock,
  });

  // Utilidad ligera de navegación a monumentos para inspección/pruebas
  window.__gtaNav = {
    landmarks: cityAssets.landmarks,
    getMode: () => mode,
    toggleVehicle: toggleVehicleMode,
    toggleScooter: toggleScooterMode,
    teleportTo(x, z, heading = 0) {
      if (mode === 'foot') {
        playerController.teleportTo(x, z, heading);
        character.updateVisuals(playerController.state, 0.016);
        followCamera.snapTo(playerController.state);
        environment.update(character.mesh.position);
      } else if (mode === 'scooter') {
        scooterPhysics.placeAt(x, z, heading);
        scooterPhysics.state.mounted = true;
        scooter.updateVisuals(scooterPhysics.state, 0.016);
        character.updateVisuals(scooterPhysics.state, 0.016);
        followCamera.snapTo(scooterPhysics.state);
        environment.update(scooter.mesh.position);
      } else {
        physics.state.x = x;
        physics.state.z = z;
        physics.state.vx = 0;
        physics.state.vz = 0;
        physics.state.heading = heading;
        car.updateVisuals(physics.state, 0.016);
        followCamera.snapTo(physics.state);
        environment.update(car.mesh.position);
      }
      minimap.update(getActiveState(), {
        waypoint,
        carState: physics.state,
        scooterState: scooterPhysics.state,
        mode,
        isOnFoot: mode === 'foot',
      });
    },
    setTime(timeMode) {
      environment.setTimeOfDay(timeMode, cityAssets, car, scooter);
      hud.setActiveTimeButton(timeMode);
    },
  };

  // Aplicar iluminación inicial (Día) y posicionar coche, patinete y cámara
  environment.setTimeOfDay('day', cityAssets, car, scooter);
  car.updateVisuals(physics.state, 0.016);
  scooter.updateVisuals(scooterPhysics.state, 0.016);
  followCamera.snapTo(physics.state);
  environment.update(car.mesh.position);
  minimap.update(physics.state, {
    waypoint,
    carState: physics.state,
    scooterState: scooterPhysics.state,
    mode,
    isOnFoot: false,
  });

  hud.setLoadingProgress(
    '¡Listo para explorar Navalcarnero!',
    100,
    `${cityAssets.stats.buildings} edificios 3D · ${cityAssets.stats.roads} calles · ${cityAssets.stats.lamps} farolas`
  );

  setTimeout(() => hud.hideLoading(), 350);

  // Redimensionado responsive
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Bucle principal de simulación y renderizado
  const clock = new THREE.Clock();
  const parkedCarInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: true,
  };

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);

    const input = hud.getInput();

    // --- Modo Interior (escena exterior pausada y oculta) ---
    if (interiorManager?.isInside()) {
      interiorManager.update(input, followCamera, dt);
      const interiorState = interiorManager.getPlayerState();
      const activeInteriorItem = interiorManager.getActiveInteractable?.();
      if (interiorManager.isNearExit()) {
        hud.setInteractionPrompt({
          label: interiorManager.getExitLabel?.() || 'Salir al exterior',
          type: 'interior',
        });
      } else if (activeInteriorItem) {
        hud.setInteractionPrompt({
          label: activeInteriorItem.label || 'Interactuar',
          type: activeInteriorItem.type === 'npc' ? 'npc' : 'info',
        });
      } else {
        hud.setInteractionPrompt(null);
      }
      hud.update(interiorState, dt, {
        isOnFoot: true,
        nearCar: false,
        waypoint: null,
      });
      if (mapModal.isOpen()) {
        mapModal.render();
      }
      renderer.render(interiorManager.scene, camera);
      return;
    }

    // --- Modo Exterior ---
    if (mode === 'foot') {
      // El coche y el patinete frenan suavemente y quedan aparcados
      physics.update(parkedCarInput, dt);
      car.updateVisuals(physics.state, dt);
      scooterPhysics.updateParked(physics.state, dt);
      scooter.updateVisuals(scooterPhysics.state, dt);

      // Movimiento a pie relativo a la cámara
      playerController.update(input, followCamera.getYaw(), physics.state, dt);
      character.updateVisuals(playerController.state, dt);
      followCamera.update(playerController.state, dt);
      environment.update(character.mesh.position);
    } else if (mode === 'scooter') {
      // El coche queda aparcado mientras conducimos el patinete eléctrico
      physics.update(parkedCarInput, dt);
      car.updateVisuals(physics.state, dt);

      scooterPhysics.update(input, followCamera.getYaw(), physics.state, dt);
      scooter.updateVisuals(scooterPhysics.state, dt);
      character.updateVisuals(scooterPhysics.state, dt);
      followCamera.update(scooterPhysics.state, dt);
      environment.update(scooter.mesh.position);
    } else {
      physics.update(input, dt);
      car.updateVisuals(physics.state, dt);
      scooterPhysics.updateParked(physics.state, dt);
      scooter.updateVisuals(scooterPhysics.state, dt);
      followCamera.update(physics.state, dt);
      environment.update(car.mesh.position);
    }

    const activeState = getActiveState();

    // Actualizar NPCs/peatones y zonas interactivas
    npcSystem?.update(dt, activeState, physics.state, mode !== 'car');
    const activeZone = interactionSystem?.update(activeState, dt, {
      isOnFoot: mode === 'foot' || mode === 'scooter',
      disabled: Boolean(interiorManager?.isTransitioning() || hud.isDialogueOpen()),
    });
    hud.setInteractionPrompt(activeZone ? { label: activeZone.label, type: activeZone.type } : null);

    // Comprobar llegada automática al marcador de destino (Waypoint)
    if (waypoint && Math.hypot(waypoint.x - activeState.x, waypoint.z - activeState.z) < 12) {
      const arrivedName = waypoint.name || 'Destino';
      waypoint = null;
      hud.showToast('DESTINO ALCANZADO', arrivedName, 'Has llegado al punto marcado');
    }

    const nearCar =
      mode === 'foot'
        ? playerController.isNearCar(physics.state, 4.8)
        : mode === 'scooter'
          ? scooterPhysics.distanceTo(physics.state) <= 4.8
          : false;
    const nearScooter = mode === 'foot' && scooterPhysics.isNear(playerController.state, 4.2);

    minimap.update(activeState, {
      waypoint,
      carState: physics.state,
      scooterState: scooterPhysics.state,
      mode,
      isOnFoot: mode === 'foot',
    });
    hud.update(activeState, dt, {
      mode,
      isOnFoot: mode === 'foot',
      nearCar,
      nearScooter,
      waypoint,
    });

    if (mapModal.isOpen()) {
      mapModal.render();
    }

    renderer.render(scene, camera);
  }

  animate();
}

bootstrap();
