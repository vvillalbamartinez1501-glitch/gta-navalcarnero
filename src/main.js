import * as THREE from 'three';
import './style.css';
import { loadNavalcarneroMap } from './map/osmLoader.js';
import { buildNavalcarneroCity } from './world/cityBuilder.js';
import { createEnvironment } from './world/environment.js';
import { createCar } from './vehicle/car.js';
import { createVehiclePhysics } from './vehicle/physics.js';
import { createFollowCamera } from './vehicle/camera.js';
import { createCharacter } from './player/character.js';
import { createPlayerController } from './player/playerController.js';
import { createMinimap } from './ui/minimap.js';
import { createHUD } from './ui/hud.js';
import { createMapModal } from './ui/mapModal.js';
import { createSearchPanel } from './ui/searchPanel.js';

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
    2400
  );

  // Referencias que se inicializan tras cargar el mapa
  let cityAssets = null;
  let car = null;
  let physics = null;
  let character = null;
  let playerController = null;
  let followCamera = null;
  let minimap = null;
  let mapModal = null;
  let searchPanel = null;

  // Estado de juego: 'car' (conduciendo) o 'foot' (a pie) y marcador GPS
  let mode = 'car';
  let waypoint = null;

  const environment = createEnvironment(scene, renderer);

  function getActiveState() {
    return mode === 'foot' && playerController ? playerController.state : physics.state;
  }

  function syncModalLock() {
    const locked = Boolean(mapModal?.isOpen() || searchPanel?.isOpen());
    hud.setControlsLocked(locked);
  }

  function setWaypoint(wp) {
    waypoint = wp ? { x: wp.x, z: wp.z, name: wp.name || 'Destino' } : null;
  }

  function clearWaypoint() {
    waypoint = null;
  }

  function teleportActive(x, z, label = null) {
    if (!physics || !playerController || !followCamera) return;
    if (mode === 'foot') {
      playerController.teleportTo(x, z);
      character.updateVisuals(playerController.state, 0.016);
      followCamera.snapTo(playerController.state);
      environment.update(character.mesh.position);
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

  function toggleVehicleMode() {
    if (!physics || !playerController || !character || !followCamera) return;

    if (mode === 'car') {
      // Bajar del coche
      mode = 'foot';
      playerController.placeNearCar(physics.state);
      character.setVisible(true);
      character.updateVisuals(playerController.state, 0.016);
      followCamera.setMode('foot', physics.state);
    } else {
      // Subir al coche si está a menos de 4.8 metros
      if (!playerController.isNearCar(physics.state, 4.8)) return;
      mode = 'car';
      playerController.state.active = false;
      character.setVisible(false);
      followCamera.setMode('car', physics.state);
    }
  }

  const hud = createHUD({
    onTimeChange: (timeMode) => {
      environment.setTimeOfDay(timeMode, cityAssets, car);
    },
    onRespawn: () => {
      if (!physics || !followCamera) return;
      if (mode === 'foot') {
        mode = 'car';
        playerController.state.active = false;
        character.setVisible(false);
        followCamera.setMode('car', physics.state);
      }
      physics.respawn();
      followCamera.snapTo(physics.state);
    },
    onToggleVehicle: toggleVehicleMode,
    onToggleMap: () => {
      if (searchPanel?.isOpen()) searchPanel.close();
      mapModal?.toggle();
    },
    onToggleSearch: () => {
      if (mapModal?.isOpen()) mapModal.close();
      searchPanel?.toggle();
    },
    onClearWaypoint: clearWaypoint,
  });

  // Cerrar mapa completo con Escape
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (mapModal?.isOpen()) {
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
  character = createCharacter(scene);
  playerController = createPlayerController(cityAssets.collisionWorld);
  followCamera = createFollowCamera(camera, renderer.domElement);
  minimap = createMinimap(minimapCanvas, minimapNorth, mapData, cityAssets.landmarks);

  mapModal = createMapModal({
    mapData,
    landmarks: cityAssets.landmarks,
    getPlayerState: getActiveState,
    getCarState: () => physics.state,
    isOnFoot: () => mode === 'foot',
    getWaypoint: () => waypoint,
    onSetWaypoint: (wp) => setWaypoint(wp),
    onClearWaypoint: clearWaypoint,
    onTeleport: (x, z) => teleportActive(x, z, 'Teletransporte rápido'),
    onOpenChange: syncModalLock,
  });

  searchPanel = createSearchPanel({
    mapData,
    landmarks: cityAssets.landmarks,
    getPlayerState: getActiveState,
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
    teleportTo(x, z, heading = 0) {
      if (mode === 'foot') {
        playerController.teleportTo(x, z, heading);
        character.updateVisuals(playerController.state, 0.016);
        followCamera.snapTo(playerController.state);
        environment.update(character.mesh.position);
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
        isOnFoot: mode === 'foot',
      });
    },
    setTime(timeMode) {
      environment.setTimeOfDay(timeMode, cityAssets, car);
      hud.setActiveTimeButton(timeMode);
    },
  };

  // Aplicar iluminación inicial (Día) y posicionar coche y cámara
  environment.setTimeOfDay('day', cityAssets, car);
  car.updateVisuals(physics.state, 0.016);
  followCamera.snapTo(physics.state);
  environment.update(car.mesh.position);
  minimap.update(physics.state, { waypoint, carState: physics.state, isOnFoot: false });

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

    if (mode === 'foot') {
      // El coche frena suavemente y queda aparcado
      physics.update(parkedCarInput, dt);
      car.updateVisuals(physics.state, dt);

      // Movimiento a pie relativo a la cámara
      playerController.update(input, followCamera.getYaw(), physics.state, dt);
      character.updateVisuals(playerController.state, dt);
      followCamera.update(playerController.state, dt);
      environment.update(character.mesh.position);
    } else {
      physics.update(input, dt);
      car.updateVisuals(physics.state, dt);
      followCamera.update(physics.state, dt);
      environment.update(car.mesh.position);
    }

    const activeState = getActiveState();

    // Comprobar llegada automática al marcador de destino (Waypoint)
    if (waypoint && Math.hypot(waypoint.x - activeState.x, waypoint.z - activeState.z) < 12) {
      const arrivedName = waypoint.name || 'Destino';
      waypoint = null;
      hud.showToast('DESTINO ALCANZADO', arrivedName, 'Has llegado al punto marcado');
    }

    const nearCar = mode === 'foot' && playerController.isNearCar(physics.state, 4.8);

    minimap.update(activeState, {
      waypoint,
      carState: physics.state,
      isOnFoot: mode === 'foot',
    });
    hud.update(activeState, dt, {
      isOnFoot: mode === 'foot',
      nearCar,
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
