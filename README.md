# GTA Navalcarnero 3D

Juego web 3D estilo **GTA** ambientado en el mapa real de **Navalcarnero (Madrid, España)**, centrado en la **Plaza de Segovia** (`40.2877, -4.0135`) con un radio de ~1.2 km, construido con **Vite + Vanilla JavaScript + Three.js** y datos reales de **OpenStreetMap (Overpass API)**.

---

## Características principales

- **Cartografía real de Navalcarnero (OpenStreetMap):**
  - **1.395 edificios reales** levantados en 3D con `THREE.ExtrudeGeometry` usando alturas reales (`height` / `building:levels * 3.2`).
  - **807 tramos de calles y carreteras** con anchos diferenciados (`primary`, `secondary`, `residential`, `pedestrian`, etc.) y sin *z-fighting*.
  - **67 parques, zonas verdes y plazas** (incluida la Plaza de Segovia).
  - Sistema de carga en 3 niveles: archivo predescargado `public/navalcarnero.json` (carga instantánea en GitHub Pages), caché en `localStorage` y descarga directa desde **Overpass API** como respaldo.
- **Estética castellana procedural y rendimiento a 60 FPS:**
  - Texturas PBR generadas en `<canvas>` con fachadas típicas de Navalcarnero (ocre, blanco cálido, ladrillo visto, terracota y arena), balcones, ventanas iluminadas de noche y tejados de teja rojiza.
  - Ciclo **Día / Atardecer / Noche** con cielo procedural degradado, niebla exponencial (`FogExp2`), sombras suaves dinámicas, farolas instanciadas y faros del coche con haces de luz reales.
- **Conducción tipo GTA y colisiones reales:**
  - Coche deportivo estilizado con ruedas directrices que giran, balanceo de carrocería, faros delanteros y luces de freno.
  - Derrape suave con freno de mano (`Espacio`).
  - **Colisiones 2D por polígonos + AABB** con grid espacial O(1) generadas a partir de los edificios reales de OSM.
  - Cámara dinámica en tercera persona con seguimiento suave, zoom con rueda y órbita con ratón.
- **HUD minimalista y soporte móvil:**
  - Velocímetro en `km/h`, marcha e indicador de derrape.
  - Minimapa circular dinámico en `<canvas>` que rota con el rumbo del coche.
  - Indicador en vivo de la calle actual de Navalcarnero.
  - Controles táctiles automáticos en pantallas móviles.

---

## Controles

| Tecla / Acción | Función |
| :--- | :--- |
| `W` `A` `S` `D` o Flechas | Acelerar, frenar / marcha atrás y girar |
| `Espacio` | Freno de mano / derrape suave |
| `R` | Reaparecer en la Plaza de Segovia |
| `T` | Alternar entre Día, Atardecer y Noche |
| Rueda del ratón / Arrastrar | Zoom y giro manual de la cámara |

---

## Cómo probarlo en local

### Requisitos previos
- [Node.js](https://nodejs.org/) v18 o superior (`npm` incluido).

### Pasos
1. Instala las dependencias:
   ```bash
   npm install
   ```
2. Inicia el servidor de desarrollo:
   ```bash
   npm run dev
   ```
3. Abre en tu navegador la URL que muestre Vite (normalmente `http://localhost:5173`).

### Comandos útiles
- **Compilar para producción:**
  ```bash
  npm run build
  ```
- **Previsualizar el build de producción en local:**
  ```bash
  npm run preview
  ```
- **Actualizar los datos de OpenStreetMap de Navalcarnero** (opcional, ya vienen predescargados en `public/navalcarnero.json`):
  ```bash
  npm run fetch-map
  ```

---

## Cómo desplegarlo gratis en GitHub Pages

El proyecto ya incluye `base: './'` en `vite.config.js` y el workflow automático en `.github/workflows/deploy.yml`.

1. Crea un nuevo repositorio en GitHub (por ejemplo, `gta-navalcarnero`).
2. Inicializa Git y sube el código a la rama `main`:
   ```bash
   git init
   git add .
   git commit -m "Versión inicial de GTA Navalcarnero 3D"
   git branch -M main
   git remote add origin https://github.com/<tu-usuario>/<tu-repositorio>.git
   git push -u origin main
   ```
3. En tu repositorio de GitHub, ve a **Settings → Pages**.
4. En **Build and deployment → Source**, selecciona **GitHub Actions**.
5. En unos 1–2 minutos el workflow **Deploy GTA Navalcarnero to GitHub Pages** terminará y el juego quedará publicado en:
   `https://<tu-usuario>.github.io/<tu-repositorio>/`

---

## Estructura del proyecto

```text
gta-navalcarnero/
├── .github/workflows/deploy.yml   # Publicación automática en GitHub Pages
├── public/navalcarnero.json       # Datos reales de OSM de Navalcarnero (0.6 MB)
├── scripts/fetch-map.mjs          # Descarga/actualización desde Overpass API
├── src/
│   ├── map/
│   │   ├── geo.js                 # Proyección lat/lon -> metros locales (X, Z)
│   │   └── osmLoader.js           # Carga JSON local / localStorage / Overpass API
│   ├── world/
│   │   ├── textures.js            # Texturas PBR procedurales en Canvas
│   │   ├── cityBuilder.js         # ExtrudeGeometry edificios, calles, plazas y colisiones
│   │   └── environment.js         # Cielo, sombras dinámicas, niebla y Día/Tarde/Noche
│   ├── vehicle/
│   │   ├── car.js                 # Modelo 3D del coche (ruedas, faros, freno)
│   │   ├── physics.js             # Física GTA, derrape y colisiones 2D por polígonos
│   │   └── camera.js              # Cámara dinámica en tercera persona
│   ├── ui/
│   │   ├── hud.js                 # Velocímetro, selector horario, carga y táctil
│   │   └── minimap.js             # Minimapa circular rotatorio en Canvas
│   ├── main.js                    # Punto de entrada y bucle principal
│   └── style.css                  # Estilos del HUD minimalista y móvil
├── index.html
├── vite.config.js
└── package.json
```

Datos cartográficos © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright).
