import * as THREE from 'three';
import './style.css';
import { loadNavalcarneroMap } from './map/osmLoader.js';
import { buildNavalcarneroCity } from './world/cityBuilder.js';
import { createEnvironment } from './world/environment.js';
import { createCar } from './vehicle/car.js';
import { createVehiclePhysics } from './vehicle/physics.js';
import { createFollowCamera } from './vehicle/camera.js';
import { createMinimap } from './ui/minimap.js';
import { createHUD } from './ui/hud.js';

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
  let followCamera = null;
  let minimap = null;

  const environment = createEnvironment(scene, renderer);

  const hud = createHUD({
    onTimeChange: (mode) => {
      environment.setTimeOfDay(mode, cityAssets, car);
    },
    onRespawn: () => {
      if (physics && followCamera) {
        physics.respawn();
        followCamera.snapTo(physics.state);
      }
    },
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

  // 3. Crear coche, física, colisiones, cámara y minimapa
  hud.setLoadingProgress('Preparando vehículo en la Plaza de Segovia...', 92);

  car = createCar(scene);
  physics = createVehiclePhysics(cityAssets.collisionWorld, cityAssets.plazaCenter);
  followCamera = createFollowCamera(camera, renderer.domElement);
  minimap = createMinimap(minimapCanvas, minimapNorth, mapData, cityAssets.landmarks);

  // Utilidad ligera de navegación a monumentos para inspección/pruebas
  window.__gtaNav = {
    landmarks: cityAssets.landmarks,
    teleportTo(x, z, heading = 0) {
      physics.state.x = x;
      physics.state.z = z;
      physics.state.vx = 0;
      physics.state.vz = 0;
      physics.state.heading = heading;
      car.updateVisuals(physics.state, 0.016);
      followCamera.snapTo(physics.state);
      environment.update(car.mesh.position);
      minimap.update(physics.state);
    },
    setTime(mode) {
      environment.setTimeOfDay(mode, cityAssets, car);
      hud.setActiveTimeButton(mode);
    },
  };

  // Aplicar iluminación inicial (Día) y posicionar coche y cámara
  environment.setTimeOfDay('day', cityAssets, car);
  car.updateVisuals(physics.state, 0.016);
  followCamera.snapTo(physics.state);
  environment.update(car.mesh.position);
  minimap.update(physics.state);

  hud.setLoadingProgress(
    '¡Listo para conducir por Navalcarnero!',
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

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);

    const input = hud.getInput();
    physics.update(input, dt);
    car.updateVisuals(physics.state, dt);
    followCamera.update(physics.state, dt);
    environment.update(car.mesh.position);
    minimap.update(physics.state);
    hud.update(physics.state, dt);

    renderer.render(scene, camera);
  }

  animate();
}

bootstrap();
