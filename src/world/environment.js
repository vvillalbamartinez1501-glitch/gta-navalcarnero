import * as THREE from 'three';

const TIME_PRESETS = {
  day: {
    label: 'Día',
    skyTop: new THREE.Color('#2c6fcb'),
    skyHorizon: new THREE.Color('#c8e2f8'),
    skyBottom: new THREE.Color('#d8cdb8'),
    fogColor: new THREE.Color('#c9dff2'),
    fogDensity: 0.00145,
    sunColor: new THREE.Color('#fff5e0'),
    sunIntensity: 2.35,
    sunOffset: new THREE.Vector3(90, 140, 65),
    hemiSky: new THREE.Color('#b8dcff'),
    hemiGround: new THREE.Color('#8a7459'),
    hemiIntensity: 0.85,
    windowEmissive: 0.0,
    lampEmissive: 0.1,
    headlightsOn: false,
    exposure: 1.08,
  },
  sunset: {
    label: 'Atardecer',
    skyTop: new THREE.Color('#2d2957'),
    skyHorizon: new THREE.Color('#f28d52'),
    skyBottom: new THREE.Color('#5a3936'),
    fogColor: new THREE.Color('#d8885e'),
    fogDensity: 0.00185,
    sunColor: new THREE.Color('#ff8c47'),
    sunIntensity: 2.0,
    sunOffset: new THREE.Vector3(-140, 42, 75),
    hemiSky: new THREE.Color('#ff9d6c'),
    hemiGround: new THREE.Color('#4a3430'),
    hemiIntensity: 0.65,
    windowEmissive: 0.75,
    lampEmissive: 1.6,
    headlightsOn: true,
    exposure: 1.02,
  },
  night: {
    label: 'Noche',
    skyTop: new THREE.Color('#060914'),
    skyHorizon: new THREE.Color('#131c33'),
    skyBottom: new THREE.Color('#0b0e18'),
    fogColor: new THREE.Color('#10182b'),
    fogDensity: 0.0024,
    sunColor: new THREE.Color('#7ca2e6'),
    sunIntensity: 0.65,
    sunOffset: new THREE.Vector3(-75, 120, -60),
    hemiSky: new THREE.Color('#263961'),
    hemiGround: new THREE.Color('#121520'),
    hemiIntensity: 0.45,
    windowEmissive: 1.45,
    lampEmissive: 3.2,
    headlightsOn: true,
    exposure: 0.95,
  },
};

/**
 * Crea el cielo con degradado procedural, iluminación con sombras suaves, niebla FogExp2
 * y el controlador de ciclo Día / Atardecer / Noche.
 */
export function createEnvironment(scene, renderer) {
  // Cielo con shader de degradado suave
  const skyGeo = new THREE.SphereGeometry(2600, 32, 20);
  const skyUniforms = {
    topColor: { value: TIME_PRESETS.day.skyTop.clone() },
    horizonColor: { value: TIME_PRESETS.day.skyHorizon.clone() },
    bottomColor: { value: TIME_PRESETS.day.skyBottom.clone() },
  };

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition).y;
        vec3 col = h >= 0.0
          ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(horizonColor, bottomColor, clamp(-h * 4.0, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  // Niebla exponencial para rendimiento y profundidad
  const fog = new THREE.FogExp2(TIME_PRESETS.day.fogColor.getHex(), TIME_PRESETS.day.fogDensity);
  scene.fog = fog;

  // Luz hemisférica
  const hemiLight = new THREE.HemisphereLight(
    TIME_PRESETS.day.hemiSky,
    TIME_PRESETS.day.hemiGround,
    TIME_PRESETS.day.hemiIntensity
  );
  scene.add(hemiLight);

  // Sol / Luna direccional con sombras suaves dinámicas que siguen al jugador
  const sunLight = new THREE.DirectionalLight(TIME_PRESETS.day.sunColor, TIME_PRESETS.day.sunIntensity);
  sunLight.position.copy(TIME_PRESETS.day.sunOffset);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 420;
  const d = 105;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.04;
  scene.add(sunLight);
  scene.add(sunLight.target);

  let currentMode = 'day';
  let currentSunOffset = TIME_PRESETS.day.sunOffset.clone();

  function setTimeOfDay(mode, cityAssets = null, car = null, scooter = null) {
    const preset = TIME_PRESETS[mode] || TIME_PRESETS.day;
    currentMode = mode;

    skyUniforms.topColor.value.copy(preset.skyTop);
    skyUniforms.horizonColor.value.copy(preset.skyHorizon);
    skyUniforms.bottomColor.value.copy(preset.skyBottom);

    fog.color.copy(preset.fogColor);
    fog.density = preset.fogDensity;

    sunLight.color.copy(preset.sunColor);
    sunLight.intensity = preset.sunIntensity;
    currentSunOffset.copy(preset.sunOffset);

    hemiLight.color.copy(preset.hemiSky);
    hemiLight.groundColor.copy(preset.hemiGround);
    hemiLight.intensity = preset.hemiIntensity;

    renderer.toneMappingExposure = preset.exposure;

    if (cityAssets) {
      for (const mat of cityAssets.facadeMaterials) {
        mat.emissiveIntensity = preset.windowEmissive;
      }
      if (cityAssets.lampBulbMaterials) {
        for (const lmat of cityAssets.lampBulbMaterials) {
          lmat.emissiveIntensity = preset.lampEmissive;
        }
      } else if (cityAssets.lampBulbMaterial) {
        cityAssets.lampBulbMaterial.emissiveIntensity = preset.lampEmissive;
      }
    }

    if (car) {
      car.setHeadlights(preset.headlightsOn);
    }
    if (scooter) {
      scooter.setHeadlights(preset.headlightsOn);
    }
  }

  function update(targetPosition) {
    // Mantener el cielo centrado en el coche y el frustum de sombras siguiendo al jugador
    skyDome.position.set(targetPosition.x, 0, targetPosition.z);

    // Cuantizar la posición de las sombras a múltiplos de 1m para evitar parpadeos
    const sx = Math.round(targetPosition.x);
    const sz = Math.round(targetPosition.z);
    sunLight.target.position.set(sx, 0, sz);
    sunLight.position.set(
      sx + currentSunOffset.x,
      currentSunOffset.y,
      sz + currentSunOffset.z
    );
  }

  function cycleTimeOfDay(cityAssets, car) {
    const order = ['day', 'sunset', 'night'];
    const next = order[(order.indexOf(currentMode) + 1) % order.length];
    setTimeOfDay(next, cityAssets, car);
    return next;
  }

  return {
    setTimeOfDay,
    cycleTimeOfDay,
    update,
    getMode: () => currentMode,
  };
}
