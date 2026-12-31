import * as THREE from 'three';
import {
  createPaintedWallTexture,
  createTileFloorTexture,
} from '../interiorTextures.js';
import { createRoomBuilder, disposeObject3D } from '../roomBuilder.js';
import {
  createCheckoutCounter,
  createIlluminatedFridge,
  createPottedPlant,
  createProduceCounter,
  createShoppingCart,
  createSupermarketGondola,
  createTrashBin,
  createVendingMachine,
  placeProp,
} from '../propLibrary.js';
import { createInteriorNpc } from '../interiorNpcFactory.js';

const SHOP_ITEMS = {
  produce: [
    { name: 'Tomates de la huerta', price: 2.4 },
    { name: 'Naranjas dulces (2 kg)', price: 3.1 },
    { name: 'Manzanas reineta', price: 2.2 },
  ],
  bakery: [
    { name: 'Barra de pan rústico', price: 1.15 },
    { name: 'Rosquillas de Navalcarnero', price: 4.5 },
    { name: 'Empanada recién horneada', price: 3.8 },
  ],
  grocery: [
    { name: 'Aceite de oliva virgen extra', price: 8.9 },
    { name: 'Galletas de chocolate', price: 2.35 },
    { name: 'Café molido natural', price: 3.6 },
  ],
  fridge: [
    { name: 'Leche fresca entera', price: 1.3 },
    { name: 'Zumo de naranja frío', price: 1.95 },
    { name: 'Queso semicurado', price: 4.25 },
  ],
};

export function createSupermarketInterior(options = {}) {
  const group = new THREE.Group();
  group.name = 'Interior_Supermarket';
  const colliders = [];
  const builder = createRoomBuilder({ group, colliders });

  const width = 20;
  const depth = 18;
  const height = 3.8;

  // Suelo brillante de supermercado y paredes limpias con zócalo verde comercial
  const floorTex = createTileFloorTexture({
    baseColor: '#f1f5f9',
    altColor: '#e2e8f0',
    groutColor: '#cbd5e1',
    grid: 4,
    speckle: false,
    checker: true,
    repeatX: 10,
    repeatY: 9,
  });
  const wallTex = createPaintedWallTexture({
    topColor: '#f8fafc',
    bottomColor: '#dcfce7',
    stripeColor: '#16a34a',
    baseboardColor: '#1e293b',
    wainscotRatio: 0.28,
    repeatX: 5,
    repeatY: 1,
  });

  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.38, metalness: 0.05 });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.82 });

  builder.addFloor({ x: 0, z: 0, width, depth, material: floorMat });
  builder.addCeiling({ x: 0, z: 0, width, depth, height });

  // Muros exteriores con salida en zona sur-izquierda (x = -5.5, z = +9)
  builder.addOuterWalls({
    width,
    depth,
    height,
    material: wallMat,
    exitDoor: { side: 'south', offset: -5.5, width: 2.6 },
  });
  builder.addExitPortal({ x: -5.5, z: 9, width: 2.6, label: 'SALIDA' });

  // Iluminación fría y uniforme de gran superficie
  builder.addLighting({
    ambientColor: '#ffffff',
    ambientIntensity: 0.68,
    hemiSky: '#f8fafc',
    hemiGround: '#cbd5e1',
    hemiIntensity: 0.55,
    points: [
      { x: -5.5, y: 3.5, z: 5.5, color: '#f0f9ff', intensity: 1.5, distance: 14 },
      { x: 4.5, y: 3.5, z: 5.5, color: '#f0f9ff', intensity: 1.5, distance: 14 },
      { x: -5.0, y: 3.5, z: -1.5, color: '#ffffff', intensity: 1.5, distance: 14 },
      { x: 5.0, y: 3.5, z: -1.5, color: '#ffffff', intensity: 1.5, distance: 14 },
      { x: 0, y: 3.5, z: -7.0, color: '#e0f2fe', intensity: 1.6, distance: 14 },
    ],
  });

  for (const fx of [-6, 0, 6]) {
    for (const fz of [-5.5, 0, 5.5]) {
      builder.addCeilingFixture({ x: fx, z: fz, y: height - 0.04, width: 1.8, depth: 0.35 });
    }
  }

  // Carteles de secciones
  builder.addWallSign({
    x: -5.2,
    y: 2.85,
    z: -8.84,
    title: 'BEBIDAS Y LÁCTEOS',
    subtitle: 'FRÍO CONSTANTE',
    width: 3.2,
    height: 0.68,
    bgColor: '#0284c7',
    accentColor: '#38bdf8',
  });
  builder.addWallSign({
    x: 1.4,
    y: 2.85,
    z: -8.84,
    title: 'FRUTERÍA FRESCA',
    subtitle: 'PRODUCTO LOCAL DE LA HUERTA',
    width: 3.0,
    height: 0.68,
    bgColor: '#15803d',
    accentColor: '#86efac',
  });
  builder.addWallSign({
    x: 6.0,
    y: 2.85,
    z: -8.84,
    title: 'PANADERÍA ARTESANAL',
    subtitle: 'HORNEADO CADA MAÑANA',
    width: 3.0,
    height: 0.68,
    bgColor: '#b45309',
    accentColor: '#fde047',
  });

  // --- ENTRADA: CARRITOS Y MÁQUINA EXPENDEDORA ---
  placeProp(createShoppingCart(), { x: -8.5, z: 7.4, rotationY: 0.1, group, colliders });
  placeProp(createShoppingCart(), { x: -8.5, z: 6.2, rotationY: 0.05, group, colliders });
  placeProp(createShoppingCart(), { x: -8.5, z: 5.0, rotationY: -0.05, group, colliders });
  placeProp(createVendingMachine({ color: '#dc2626' }), {
    x: -9.35,
    z: 2.2,
    rotationY: Math.PI / 2,
    group,
    colliders,
  });
  placeProp(createTrashBin({ color: '#16a34a' }), { x: -3.2, z: 8.2, group, colliders });
  placeProp(createPottedPlant({ height: 1.1 }), { x: -7.8, z: 8.2, group, colliders });

  // --- 3 FILAS DE GÓNDOLAS (crean 4 pasillos amplios) ---
  const gondolaConfigs = [
    { x: -5.4, z: -1.4, theme: 'grocery', seed: 1 },
    { x: 0.0, z: -1.4, theme: 'grocery', seed: 4 },
    { x: 5.4, z: -1.4, theme: 'drinks', seed: 8 },
  ];
  for (const g of gondolaConfigs) {
    placeProp(
      createSupermarketGondola({ length: 6.2, height: 1.85, theme: g.theme, seed: g.seed }),
      { x: g.x, z: g.z, rotationY: Math.PI / 2, group, colliders }
    );
  }

  // --- PARED TRASERA: NEVERAS, FRUTERÍA Y PANADERÍA ---
  placeProp(createIlluminatedFridge({ width: 2.5, theme: 'drinks' }), {
    x: -6.8,
    z: -8.35,
    rotationY: 0,
    group,
    colliders,
  });
  placeProp(createIlluminatedFridge({ width: 2.5, theme: 'drinks' }), {
    x: -3.9,
    z: -8.35,
    rotationY: 0,
    group,
    colliders,
  });
  placeProp(createProduceCounter({ width: 2.8, type: 'produce' }), {
    x: 1.4,
    z: -8.25,
    rotationY: 0,
    group,
    colliders,
  });
  placeProp(createProduceCounter({ width: 2.8, type: 'bakery' }), {
    x: 5.8,
    z: -8.25,
    rotationY: 0,
    group,
    colliders,
  });

  // --- ZONA FRONTAL: 3 CAJAS REGISTRADORAS ---
  const checkoutXs = [0.4, 4.1, 7.6];
  for (const cx of checkoutXs) {
    placeProp(createCheckoutCounter(), {
      x: cx,
      z: 5.6,
      rotationY: Math.PI / 2,
      group,
      colliders,
    });
  }

  // --- NPCs ---
  const npcs = [
    createInteriorNpc({
      id: 'market_cashier',
      name: 'Marta (Cajera)',
      role: 'cashier',
      position: { x: 4.95, y: 0, z: 5.6 },
      rotationY: -Math.PI / 2,
      dialogues: [
        '¡Hola! Cuando termines de llenar la cesta, pásate por mi caja y te cobro en un segundo.',
        '¿Tienes tarjeta de socio del barrio? ¡Hoy los bollos de panadería vuelan!',
      ],
      seed: 3,
    }),
    createInteriorNpc({
      id: 'market_stocker',
      name: 'David (Reponedor)',
      role: 'stocker',
      position: { x: -2.7, y: 0, z: -2.2 },
      rotationY: Math.PI / 2,
      patrolWaypoints: [
        { x: -2.7, z: -4.2 },
        { x: -2.7, z: 1.8 },
      ],
      walkSpeed: 0.95,
      dialogues: ['Estoy reponiendo el pasillo de despensa. ¡El aceite bueno está recién traído!'],
      seed: 6,
    }),
    createInteriorNpc({
      id: 'market_shopper_1',
      name: 'Carmen (Clienta)',
      role: 'citizen',
      position: { x: 2.7, y: 0, z: -4.0 },
      patrolWaypoints: [
        { x: 2.7, z: -5.2 },
        { x: 2.7, z: 2.0 },
        { x: 7.8, z: 2.0 },
        { x: 7.8, z: -5.2 },
      ],
      walkSpeed: 1.05,
      customColors: { top: '#be185d', pants: '#1f2937' },
      dialogues: ['Qué buena pinta tienen hoy las naranjas de la frutería.'],
      seed: 10,
    }),
    createInteriorNpc({
      id: 'market_shopper_2',
      name: 'Javier (Cliente)',
      role: 'citizen',
      position: { x: -7.8, y: 0, z: -5.8 },
      patrolWaypoints: [
        { x: -7.8, z: -6.2 },
        { x: -1.8, z: -6.2 },
      ],
      walkSpeed: 0.9,
      customColors: { top: '#0f766e', pants: '#334155' },
      dialogues: ['Siempre vengo solo a por pan y salgo con la cesta hasta arriba...'],
      seed: 14,
    }),
  ];

  for (const npc of npcs) {
    group.add(npc.mesh);
  }

  // --- ESTADO TEMPORAL DE CESTA EN MEMORIA ---
  const basket = [];
  let pickCounter = 0;

  function addItemFromCategory(catKey, sectionName) {
    const list = SHOP_ITEMS[catKey];
    const item = list[pickCounter % list.length];
    pickCounter++;
    basket.push(item);
    const total = basket.reduce((acc, it) => acc + it.price, 0);
    return {
      title: sectionName,
      message: `Añades "${item.name}" (${item.price.toFixed(2)} €) a tu cesta. Llevas ${basket.length} producto(s) · Subtotal: ${total.toFixed(2)} €.`,
      action: 'basket_add',
    };
  }

  // --- INTERACTUABLES ---
  const interactables = [
    {
      id: 'market_pick_grocery',
      label: 'Coger producto de la estantería',
      position: { x: 0.9, y: 1.1, z: -1.4 },
      radius: 2.0,
      type: 'shop',
      onInteract: () => addItemFromCategory('grocery', 'Pasillo de Despensa'),
    },
    {
      id: 'market_pick_fridge',
      label: 'Coger bebida fría de la nevera',
      position: { x: -5.3, y: 1.2, z: -7.4 },
      radius: 2.1,
      type: 'shop',
      onInteract: () => addItemFromCategory('fridge', 'Neveras de Frío'),
    },
    {
      id: 'market_pick_produce',
      label: 'Coger fruta fresca',
      position: { x: 1.4, y: 1.0, z: -7.2 },
      radius: 2.0,
      type: 'shop',
      onInteract: () => addItemFromCategory('produce', 'Frutería'),
    },
    {
      id: 'market_pick_bakery',
      label: 'Coger pan o rosquillas',
      position: { x: 5.8, y: 1.0, z: -7.2 },
      radius: 2.0,
      type: 'shop',
      onInteract: () => addItemFromCategory('bakery', 'Panadería Artesanal'),
    },
    {
      id: 'market_checkout',
      label: 'Pasar por caja y pagar',
      position: { x: 3.3, y: 1.1, z: 5.6 },
      radius: 2.3,
      type: 'checkout',
      onInteract() {
        if (basket.length === 0) {
          return {
            title: 'Caja 2 · Marta',
            message: '"¡Ey! Traes la cesta vacía. Date una vuelta por la frutería o la panadería, que hoy las rosquillas están recién hechas."',
          };
        }
        const count = basket.length;
        const total = basket.reduce((acc, it) => acc + it.price, 0);
        const names = basket.slice(0, 3).map((i) => i.name).join(', ');
        basket.length = 0;
        return {
          title: '¡Compra pagada! · Caja 2',
          message: `Bip, bip... Marta pasa tus ${count} artículo(s) (${names}${count > 3 ? '...' : ''}). Total: ${total.toFixed(2)} € (¡invita la casa en modo GTA!). "¿Necesitas bolsa? ¡Que tengas buen día por Navalcarnero!"`,
          action: 'checkout_paid',
        };
      },
    },
    {
      id: 'market_vending',
      label: 'Usar máquina expendedora',
      position: { x: -8.6, y: 1.1, z: 2.2 },
      radius: 1.8,
      type: 'vending',
      onInteract() {
        const snacks = [
          'un refresco helado de limón',
          'una botella de agua mineral bien fría',
          'una bolsa de patatas fritas artesanales',
        ];
        const chosen = snacks[pickCounter % snacks.length];
        pickCounter++;
        return {
          title: 'Máquina Expendedora',
          message: `¡Clonk! Recoges ${chosen} de la bandeja. Energía recargada para seguir recorriendo Navalcarnero.`,
          action: 'vending_used',
        };
      },
    },
  ];

  function update(dt, playerPos) {
    for (const npc of npcs) {
      npc.update(dt, playerPos);
    }
  }

  function dispose() {
    disposeObject3D(group);
  }

  return {
    id: 'supermarket',
    title: options.title || 'Supermercado de Navalcarnero',
    group,
    spawnPoint: { x: -5.5, y: 0, z: 7.4, rotationY: 0 },
    exitZone: { x: -5.5, z: 8.4, radius: 1.8, label: 'Salir a la calle' },
    colliders,
    npcs,
    interactables,
    backgroundColor: 0xe2e8f0,
    update,
    dispose,
  };
}
