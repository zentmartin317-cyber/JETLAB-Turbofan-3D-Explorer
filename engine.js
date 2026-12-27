import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/*
 * JetLab 3D engine scene.
 * Axis convention: X = engine longitudinal axis, Y = vertical, Z = lateral.
 * The scene is a generic, direct-drive, two-spool high-bypass turbofan teaching model.
 * It is not a dimensionally accurate CAD model or a CFD/thermodynamic solver.
 */
export class EngineScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.groups = new Map();
    this.parts = new Map();
    this.rotors = { fan: null, lp: [], hp: [] };
    this.flowParticles = [];
    this.flowEnabled = true;
    this.combustionEnabled = true;
    this.performanceMode = false;
    this.selectedId = null;
    this.explode = 0;
    this.power = 0;
    this.targetPower = 0;
    this.requestedThrottle = 0.68;
    this.currentView = 'assembled';
    this.shellOpacity = 0.18;
    this.cameraTween = null;
    this.hiddenByUI = new Set();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07111d);
    this.scene.fog = new THREE.Fog(0x07111d, 15, 34);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    this.camera.position.set(-7.6, 5.2, 10.2);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.localClippingEnabled = true;
    this.renderer.domElement.className = 'engine-canvas';
    this.renderer.domElement.setAttribute('aria-label', 'Interaktives 3D-Turbofanmodell');
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.enablePan = true;
    this.controls.minDistance = 5.2;
    this.controls.maxDistance = 25;
    this.controls.target.set(0, 0, 0);
    this.controls.maxPolarAngle = Math.PI * 0.94;
    this.controls.update();

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.clock = new THREE.Clock();
    this.root = new THREE.Group();
    this.root.name = 'Turbofan assembly';
    this.scene.add(this.root);

    this.setupLighting();
    this.setupEnvironment();
    this.buildEngine();
    this.buildAirflow();
    this.createClippingPlanes();
    this.bindCanvasEvents();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.renderer.setAnimationLoop(() => this.animate());
  }

  setupLighting() {
    this.scene.add(new THREE.HemisphereLight(0x9dbde5, 0x18202d, 1.5));
    const key = new THREE.DirectionalLight(0xe4f0ff, 3.2);
    key.position.set(-4, 8, 8);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x398bff, 2.2);
    rim.position.set(6, 2, -7);
    this.scene.add(rim);
    const warm = new THREE.PointLight(0xff6a24, 1.2, 13);
    warm.position.set(1.25, 0, 0);
    this.scene.add(warm);
    this.flameLight = warm;
  }

  setupEnvironment() {
    const grid = new THREE.GridHelper(22, 44, 0x1e3d5c, 0x14283b);
    grid.position.y = -2.65;
    grid.material.transparent = true;
    grid.material.opacity = 0.42;
    this.scene.add(grid);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshStandardMaterial({ color: 0x08121d, roughness: 0.95, metalness: 0.05 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.68;
    this.scene.add(floor);
    const axis = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(-5.4, -2.4, 0), 10.5, 0x315e86, 0.16, 0.09);
    this.scene.add(axis);
  }

  material(color, metalness = 0.65, roughness = 0.32, extra = {}) {
    return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  }

  addPart(id, explodeVector = [0, 0, 0]) {
    const group = new THREE.Group();
    group.name = id;
    group.userData.partId = id;
    group.userData.explodeVector = new THREE.Vector3(...explodeVector);
    group.userData.originalPosition = group.position.clone();
    group.userData.selectedMeshes = [];
    this.root.add(group);
    this.groups.set(id, group);
    this.parts.set(id, group);
    return group;
  }

  addMesh(parent, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.rotation.set(...rotation);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.partId = parent.userData.partId;
    if (material.emissive) mesh.userData.baseEmissive = material.emissive.clone();
    parent.add(mesh);
    parent.userData.selectedMeshes.push(mesh);
    return mesh;
  }

  addCylinderX(parent, x, length, radius, mat, radiusBack = radius, segments = 48, open = true) {
    const geometry = new THREE.CylinderGeometry(radius, radiusBack, length, segments, 1, open);
    geometry.rotateZ(Math.PI / 2);
    return this.addMesh(parent, geometry, mat, [x, 0, 0]);
  }

  addRingX(parent, x, radius, tube, mat) {
    const geometry = new THREE.TorusGeometry(radius, tube, 10, 64);
    geometry.rotateY(Math.PI / 2);
    return this.addMesh(parent, geometry, mat, [x, 0, 0]);
  }

  makeBladeGeometry(innerR, outerR, chord, thickness, sweep = 0.12) {
    const shape = new THREE.Shape();
    shape.moveTo(-chord * 0.48, innerR);
    shape.bezierCurveTo(-chord * 0.18, innerR + (outerR - innerR) * 0.25, chord * 0.12, innerR + (outerR - innerR) * 0.68, sweep, outerR);
    shape.lineTo(chord * 0.48 + sweep, outerR);
    shape.bezierCurveTo(chord * 0.26, innerR + (outerR - innerR) * 0.62, -chord * 0.18, innerR + (outerR - innerR) * 0.22, -chord * 0.48, innerR);
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: Math.min(0.025, thickness * 0.3),
      bevelThickness: Math.min(0.025, thickness * 0.3),
      curveSegments: 7
    });
    geometry.translate(0, 0, -thickness / 2);
    geometry.computeVertexNormals();
    return geometry;
  }

  addBladeRow(parent, { x, inner, outer, count, chord, thickness = 0.045, color = 0x9db0c5, sweep = 0.1, stagger = 0 }) {
    const geom = this.makeBladeGeometry(inner, outer, chord, thickness, sweep);
    const mat = this.material(color, 0.8, 0.25);
    // One InstancedMesh per blade row keeps hundreds of blades to a small draw-call count.
    const row = new THREE.InstancedMesh(geom, mat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      dummy.position.set(x, 0, 0);
      dummy.rotation.set((i / count) * Math.PI * 2 + stagger, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      row.setMatrixAt(i, dummy.matrix);
    }
    row.instanceMatrix.needsUpdate = true;
    row.computeBoundingSphere();
    row.castShadow = true;
    row.userData.partId = parent.userData.partId;
    if (mat.emissive) row.userData.baseEmissive = mat.emissive.clone();
    parent.add(row);
    parent.userData.selectedMeshes.push(row);
  }

  addStageHub(parent, x, radius, length, color = 0x6d8297) {
    const mat = this.material(color, 0.86, 0.26);
    const g = new THREE.CylinderGeometry(radius, radius * 0.97, length, 32, 1, false);
    g.rotateZ(Math.PI / 2);
    this.addMesh(parent, g, mat, [x, 0, 0]);
  }

  buildEngine() {
    const darkMetal = this.material(0x25384a, 0.78, 0.32);
    const steel = this.material(0x9aabba, 0.86, 0.25);
    const titanium = this.material(0x657f98, 0.88, 0.24);
    const darkCase = this.material(0x29435a, 0.78, 0.4, { transparent: true, opacity: this.shellOpacity, side: THREE.DoubleSide, depthWrite: false });
    this.caseMaterial = darkCase;
    const innerCase = this.material(0x3e617b, 0.7, 0.36, { transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });

    // Inlet lip and fan containment structure.
    const inlet = this.addPart('inlet', [-1.25, 0, 0]);
    this.addRingX(inlet, -4.72, 2.06, 0.12, steel);
    this.addRingX(inlet, -4.48, 1.96, 0.055, titanium);
    const inletCone = new THREE.ConeGeometry(0.28, 0.52, 48, 1);
    inletCone.rotateZ(Math.PI / 2);
    this.addMesh(inlet, inletCone, darkMetal, [-4.78, 0, 0]);

    const fanCase = this.addPart('fan-case', [-0.95, 0, 0]);
    this.addCylinderX(fanCase, -4.1, 0.82, 2.08, darkCase, 2.08, 64, true);
    this.addRingX(fanCase, -4.52, 2.08, 0.075, steel);
    this.addRingX(fanCase, -3.68, 2.08, 0.075, steel);

    // Large fan rotor: this rotates with the low-pressure spool.
    const fan = this.addPart('fan', [-1.7, 0, 0]);
    this.addStageHub(fan, -4.02, 0.42, 0.7, 0x506b82);
    const spinner = new THREE.ConeGeometry(0.46, 0.93, 48, 1);
    spinner.rotateZ(Math.PI / 2);
    this.addMesh(fan, spinner, steel, [-4.53, 0, 0]);
    this.addRingX(fan, -3.74, 0.46, 0.06, titanium);
    this.addBladeRow(fan, { x: -4.02, inner: 0.44, outer: 1.68, count: 28, chord: 0.54, thickness: 0.085, color: 0xa9bbcf, sweep: 0.20 });
    this.rotors.fan = fan;
    this.rotors.lp.push(fan);

    // Bypass annulus and inner core fairing.
    const bypass = this.addPart('bypass', [0, 1.35, 0]);
    this.addRingX(bypass, -3.35, 1.98, 0.045, new THREE.MeshStandardMaterial({ color: 0x5ca9d8, metalness: 0.22, roughness: 0.48, transparent: true, opacity: 0.75 }));
    this.addRingX(bypass, 3.85, 1.92, 0.045, new THREE.MeshStandardMaterial({ color: 0x5ca9d8, metalness: 0.22, roughness: 0.48, transparent: true, opacity: 0.75 }));
    const bypassInnerWall = this.material(0x31536d, 0.54, 0.45, { transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
    this.addCylinderX(bypass, 0.05, 7.25, 1.32, bypassInnerWall, 1.20, 64, true);

    // LPC: 3 rotor rows and 3 stationary rows.
    const lpcRotor = this.addPart('lpc-rotor', [-1.15, 0, 0]);
    const lpcStat = this.addPart('lpc-stator', [-0.95, 0, 0]);
    const lpcXs = [-3.23, -2.84, -2.45];
    lpcXs.forEach((x, i) => {
      const outer = 1.02 - i * 0.045;
      this.addStageHub(lpcRotor, x, 0.31 + i * 0.035, 0.2, 0x738ba1);
      this.addBladeRow(lpcRotor, { x, inner: 0.34 + i * 0.04, outer, count: 22, chord: 0.27, thickness: 0.035, color: 0x93a9bc, sweep: 0.08 });
      this.addBladeRow(lpcStat, { x: x + 0.19, inner: 0.35 + i * 0.04, outer: outer - 0.015, count: 22, chord: 0.22, thickness: 0.03, color: 0x58728a, sweep: -0.035, stagger: Math.PI / 22 });
    });
    this.rotors.lp.push(lpcRotor);

    // HPC: several compact stages on the high-pressure spool.
    const hpcRotor = this.addPart('hpc-rotor', [-0.6, 0, 0]);
    const hpcStat = this.addPart('hpc-stator', [-0.45, 0, 0]);
    const hpcXs = [-1.78, -1.43, -1.08, -0.73, -0.38];
    hpcXs.forEach((x, i) => {
      const outer = 0.87 - i * 0.055;
      const inner = 0.27 + i * 0.018;
      this.addStageHub(hpcRotor, x, inner * 0.92, 0.17, 0x74899d);
      this.addBladeRow(hpcRotor, { x, inner, outer, count: 24, chord: 0.22 - i * 0.012, thickness: 0.026, color: 0xb0c0d0, sweep: 0.055 });
      this.addBladeRow(hpcStat, { x: x + 0.17, inner: inner + 0.01, outer: outer - 0.02, count: 24, chord: 0.18 - i * 0.01, thickness: 0.022, color: 0x566e84, sweep: -0.025, stagger: Math.PI / 24 });
    });
    this.rotors.hp.push(hpcRotor);

    // Combustor: annular liner, dome and fuel injectors.
    const combustor = this.addPart('combustor', [0.65, 0.85, 0]);
    const linerMat = this.material(0x6f4a36, 0.72, 0.42, { side: THREE.DoubleSide });
    this.addCylinderX(combustor, 0.48, 0.92, 0.86, linerMat, 0.83, 48, true);
    this.addCylinderX(combustor, 0.48, 0.92, 0.54, linerMat, 0.57, 48, true);
    this.addRingX(combustor, 0.02, 0.82, 0.065, steel);
    this.addRingX(combustor, 0.95, 0.81, 0.065, steel);
    // Small perforation pattern symbolises primary, dilution and liner-cooling air ports.
    const portGeometry = new THREE.SphereGeometry(0.038, 8, 6);
    const portMaterial = this.material(0x172432, 0.4, 0.55);
    const ports = new THREE.InstancedMesh(portGeometry, portMaterial, 48);
    const portDummy = new THREE.Object3D();
    let portIndex = 0;
    [0.16, 0.39, 0.62, 0.84].forEach((x, band) => {
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2 + (band % 2) * 0.12;
        portDummy.position.set(x, Math.cos(angle) * 0.866, Math.sin(angle) * 0.866);
        portDummy.scale.set(0.62, 0.72, 0.42);
        portDummy.rotation.set(0, 0, 0);
        portDummy.updateMatrix();
        ports.setMatrixAt(portIndex++, portDummy.matrix);
      }
    });
    ports.instanceMatrix.needsUpdate = true;
    ports.userData.partId = 'combustor';
    combustor.add(ports);

    const injectors = this.addPart('fuel-nozzles', [0.2, 0.55, 0.25]);
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      const g = new THREE.CylinderGeometry(0.022, 0.04, 0.28, 10);
      const m = this.material(0xe0ab5a, 0.72, 0.28);
      const nozzle = this.addMesh(injectors, g, m, [0.0, Math.cos(a) * 0.89, Math.sin(a) * 0.89], [0, 0, Math.PI / 2]);
      nozzle.lookAt(0.3, Math.cos(a) * 0.58, Math.sin(a) * 0.58);
    }

    const flame = this.addPart('flame', [0.3, 0, 0]);
    this.flameMeshes = [];
    for (let i = 0; i < 7; i++) {
      const g = new THREE.SphereGeometry(0.26 + (i % 3) * 0.055, 14, 12);
      const m = new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff6a28 : 0xffc15c, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending });
      const mesh = this.addMesh(flame, g, m, [0.36 + i * 0.13, (Math.random() - 0.5) * 0.42, (Math.random() - 0.5) * 0.42]);
      mesh.scale.set(1.35, 0.68 + Math.random() * 0.35, 0.68 + Math.random() * 0.35);
      this.flameMeshes.push(mesh);
    }

    // HPT nozzle guide vanes and rotor.
    const hptStat = this.addPart('hpt-stator', [0.85, 0, 0]);
    const hptRotor = this.addPart('hpt-rotor', [1.12, 0, 0]);
    [1.38, 1.69].forEach((x, i) => {
      this.addBladeRow(hptStat, { x, inner: 0.24, outer: 0.78 - i * 0.035, count: 30, chord: 0.20, thickness: 0.032, color: 0x9b6a4d, sweep: -0.04, stagger: Math.PI / 30 });
      this.addStageHub(hptRotor, x + 0.15, 0.23, 0.16, 0x6f777f);
      this.addBladeRow(hptRotor, { x: x + 0.15, inner: 0.25, outer: 0.76 - i * 0.035, count: 30, chord: 0.19, thickness: 0.035, color: 0xd49a62, sweep: 0.08 });
    });
    this.rotors.hp.push(hptRotor);

    // LPT: 4 rows with larger annulus and long blades.
    const lptStat = this.addPart('lpt-stator', [1.45, 0, 0]);
    const lptRotor = this.addPart('lpt-rotor', [1.85, 0, 0]);
    [2.28, 2.66, 3.04, 3.42].forEach((x, i) => {
      const outer = 0.82 + i * 0.055;
      const inner = 0.22 + i * 0.012;
      this.addBladeRow(lptStat, { x, inner, outer: outer - 0.02, count: 32, chord: 0.22, thickness: 0.032, color: 0x7d8d9c, sweep: -0.035, stagger: Math.PI / 32 });
      this.addStageHub(lptRotor, x + 0.17, inner * 0.96, 0.18, 0x778697);
      this.addBladeRow(lptRotor, { x: x + 0.17, inner: inner + 0.01, outer, count: 32, chord: 0.23, thickness: 0.035, color: 0xa8b5c2, sweep: 0.095 });
    });
    this.rotors.lp.push(lptRotor);

    // Concentric two-spool shafts: LP outer shaft and HP inner shaft.
    const lpShaft = this.addPart('lp-shaft', [0, -1.0, 0]);
    const lpShaftMat = this.material(0x5e88b3, 0.9, 0.22);
    this.addCylinderX(lpShaft, 0.12, 7.25, 0.145, lpShaftMat, 0.145, 32, false);
    this.rotors.lp.push(lpShaft);

    const hpShaft = this.addPart('hp-shaft', [0, -0.58, 0]);
    const hpShaftMat = this.material(0xb7c4d2, 0.92, 0.2);
    this.addCylinderX(hpShaft, 0.66, 3.72, 0.09, hpShaftMat, 0.09, 28, false);
    this.rotors.hp.push(hpShaft);

    // Bearing stations and representative support housings.
    const bearings = this.addPart('bearings', [0, -1.45, 0]);
    [-3.1, -0.72, 2.62, 3.72].forEach((x, i) => {
      this.addRingX(bearings, x, i < 2 ? 0.28 : 0.34, 0.09, i % 2 ? steel : titanium);
      this.addRingX(bearings, x, 0.18, 0.035, darkMetal);
      const support = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.58), darkMetal);
      support.position.set(x, -0.05, 0);
      bearings.add(support);
      support.userData.partId = 'bearings';
    });

    // Core and nacelle casings deliberately use translucent materials for study access.
    const coreCase = this.addPart('core-case', [0, 0, 1.55]);
    this.addCylinderX(coreCase, 0.35, 7.0, 1.11, innerCase, 1.04, 64, true);
    [-3.15, -1.95, 1.1, 2.1, 3.8].forEach((x, i) => this.addRingX(coreCase, x, i < 2 ? 1.03 : 0.98, 0.035, titanium));

    const nacelle = this.addPart('nacelle', [0, 2.0, 0]);
    this.addCylinderX(nacelle, 0.0, 8.75, 2.19, darkCase, 2.03, 80, true);
    this.addRingX(nacelle, -4.36, 2.18, 0.055, steel);
    this.addRingX(nacelle, 4.36, 2.03, 0.055, steel);

    // Rear core exhaust duct and nozzle.
    const nozzle = this.addPart('nozzle', [2.45, 0, 0]);
    const nozzleMat = this.material(0x8c9aaa, 0.83, 0.34, { side: THREE.DoubleSide });
    this.addCylinderX(nozzle, 4.08, 1.1, 0.87, nozzleMat, 0.96, 48, true);
    this.addCylinderX(nozzle, 4.72, 0.48, 0.95, this.material(0x596f83, 0.8, 0.3, { side: THREE.DoubleSide }), 0.84, 48, true);
    this.addRingX(nozzle, 5.0, 0.84, 0.055, steel);

    // External supporting structures, lubrication and bleed-air lines.
    const mount = this.addPart('mount', [0, 2.5, 0]);
    const mountMat = this.material(0x4a6179, 0.78, 0.35);
    this.addMesh(mount, new THREE.BoxGeometry(1.1, 0.76, 0.78), mountMat, [0.15, 2.26, 0]);
    this.addMesh(mount, new THREE.BoxGeometry(0.44, 0.85, 0.48), steel, [0.15, 2.9, 0]);
    this.addMesh(mount, new THREE.BoxGeometry(1.55, 0.16, 0.9), darkMetal, [0.15, 3.34, 0]);

    const gearbox = this.addPart('gearbox', [-0.2, -2.0, 0.3]);
    const boxMat = this.material(0x465d72, 0.74, 0.34);
    this.addMesh(gearbox, new THREE.BoxGeometry(1.1, 0.56, 0.8), boxMat, [-0.68, -1.73, 0.58]);
    this.addMesh(gearbox, new THREE.CylinderGeometry(0.18, 0.18, 0.18, 24), steel, [-0.25, -1.73, 1.0], [Math.PI / 2, 0, 0]);
    this.addMesh(gearbox, new THREE.CylinderGeometry(0.12, 0.12, 0.18, 24), steel, [-1.1, -1.73, 1.0], [Math.PI / 2, 0, 0]);

    const lube = this.addPart('lube', [-0.15, -1.55, 0.65]);
    this.addTube(lube, [[-3.1, -0.48, 0.78], [-2.4, -0.58, 0.86], [-1.4, -0.62, 0.84], [-0.65, -0.82, 0.76], [0.4, -0.83, 0.72], [2.4, -0.6, 0.72]], 0.035, 0xc49b51);
    this.addTube(lube, [[-0.8, -0.9, 0.8], [-0.35, -1.12, 0.92], [-0.1, -1.7, 0.85], [-0.55, -2.05, 0.65]], 0.045, 0xd2a65f);

    const bleed = this.addPart('bleed', [-0.1, 1.3, -0.15]);
    this.addTube(bleed, [[-2.7, 0.86, -0.72], [-2.1, 1.2, -0.7], [-1.1, 1.25, -0.72], [0.2, 1.05, -0.62], [1.9, 0.92, -0.6]], 0.032, 0x54a8d7);
    this.addTube(bleed, [[1.45, 0.88, -0.55], [2.0, 1.12, -0.5], [2.7, 1.13, -0.46]], 0.027, 0x4f9bc9);

    // Mark all descendants with their selectable assembly id.
    for (const [id, group] of this.groups) {
      group.traverse(object => {
        if (object.isMesh && object.userData.partId == null) object.userData.partId = id;
        if (object.isMesh && object.material?.emissive && object.userData.baseEmissive == null) object.userData.baseEmissive = object.material.emissive.clone();
      });
    }
  }

  addTube(parent, points, radius, color) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const geom = new THREE.TubeGeometry(curve, 60, radius, 8, false);
    const mat = this.material(color, 0.68, 0.3, { emissive: new THREE.Color(color), emissiveIntensity: 0.12 });
    return this.addMesh(parent, geom, mat);
  }

  buildAirflow() {
    this.flowRoot = new THREE.Group();
    this.flowRoot.name = 'Airflow visualization';
    this.root.add(this.flowRoot);
    const bypassLineMat = new THREE.MeshBasicMaterial({ color: 0x65bdf2, transparent: true, opacity: 0.25 });
    const coreLineMat = new THREE.MeshBasicMaterial({ color: 0x2d8de0, transparent: true, opacity: 0.24 });
    const bypassCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-5.25, 1.78, 0), new THREE.Vector3(-3.9, 1.84, 0), new THREE.Vector3(-2, 1.8, 0), new THREE.Vector3(0, 1.73, 0), new THREE.Vector3(2.0, 1.68, 0), new THREE.Vector3(5.35, 1.7, 0)
    ]);
    const coreCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-5.15, 0.84, 0), new THREE.Vector3(-3.4, 0.79, 0), new THREE.Vector3(-1.6, 0.68, 0), new THREE.Vector3(0.4, 0.60, 0), new THREE.Vector3(2.3, 0.63, 0), new THREE.Vector3(5.15, 0.79, 0)
    ]);
    this.flowRoot.add(new THREE.Mesh(new THREE.TubeGeometry(bypassCurve, 120, 0.015, 6, false), bypassLineMat));
    this.flowRoot.add(new THREE.Mesh(new THREE.TubeGeometry(coreCurve, 120, 0.016, 6, false), coreLineMat));

    this.particleGeometry = new THREE.SphereGeometry(0.045, 8, 7);
    const count = this.performanceMode ? 30 : 58;
    for (let i = 0; i < count; i++) this.makeFlowParticle(i, count, i % 2 === 0 ? 'bypass' : 'core');
  }

  makeFlowParticle(index, count, stream) {
    const color = stream === 'bypass' ? 0x69c7ff : 0x328ee8;
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 });
    const mesh = new THREE.Mesh(this.particleGeometry, material);
    mesh.userData.flow = true;
    this.flowRoot.add(mesh);
    this.flowParticles.push({ mesh, stream, phase: (index / count + (stream === 'core' ? 0.12 : 0)) % 1, angle: Math.random() * Math.PI * 2, seed: Math.random() * 10 });
  }

  createClippingPlanes() {
    this.cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
    this.sectionPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
  }

  setView(mode) {
    this.currentView = mode;
    if (mode === 'cutaway') {
      this.renderer.clippingPlanes = [this.cutPlane];
      this.setCasingOpacity(Math.max(this.shellOpacity, 0.12));
      this.callbacks.onHint?.('Längsschnitt: Die dem Betrachter zugewandte Gehäusehälfte ist ausgeblendet.');
    } else if (mode === 'cross') {
      this.renderer.clippingPlanes = [this.sectionPlane];
      this.setCasingOpacity(Math.max(this.shellOpacity, 0.12));
      this.callbacks.onHint?.('Querschnitt: Eine Hälfte entlang der Triebwerksachse ist für den Blick in den Kern entfernt.');
    } else {
      this.renderer.clippingPlanes = [];
      this.setCasingOpacity(mode === 'schematic' ? 0.08 : this.shellOpacity);
      if (mode === 'schematic') this.callbacks.onHint?.('Technische Darstellung: Gehäuse zurückgenommen, Kernbaugruppen im Vordergrund.');
    }
    if (mode === 'schematic') {
      // Presentation-only simplification; do not overwrite the user's own visibility choices.
      ['gearbox','lube','bleed','mount'].forEach(id => { this.groups.get(id).visible = false; });
    } else {
      ['gearbox','lube','bleed','mount'].forEach(id => { this.groups.get(id).visible = !this.hiddenByUI.has(id); });
    }
  }

  setCasingOpacity(value) {
    this.shellOpacity = THREE.MathUtils.clamp(Number(value), 0.03, 0.82);
    const group = this.groups.get('nacelle');
    group?.traverse(obj => {
      if (obj.isMesh && obj.material === this.caseMaterial) {
        obj.material.opacity = this.currentView === 'schematic' ? 0.06 : this.shellOpacity;
      }
    });
  }

  setExplode(value) {
    this.explode = THREE.MathUtils.clamp(Number(value), 0, 1);
  }

  setGroupVisible(id, visible) {
    const group = this.groups.get(id);
    if (!group) return;
    group.visible = Boolean(visible);
    if (visible) this.hiddenByUI.delete(id); else this.hiddenByUI.add(id);
  }

  setFlowEnabled(enabled) {
    this.flowEnabled = Boolean(enabled);
    this.flowRoot.visible = this.flowEnabled;
  }

  setCombustionEnabled(enabled) {
    this.combustionEnabled = Boolean(enabled);
    if (!enabled) this.flameMeshes?.forEach(mesh => { mesh.material.opacity = 0; });
  }

  setThrottle(value) {
    this.requestedThrottle = THREE.MathUtils.clamp(Number(value), 0, 1);
    if (this.isRunning) this.targetPower = this.requestedThrottle;
  }

  setRunning(running) {
    this.isRunning = Boolean(running);
    this.targetPower = this.isRunning ? this.requestedThrottle : 0;
  }

  getPower() { return this.power; }

  setPerformanceMode(enabled) {
    this.performanceMode = Boolean(enabled);
    this.renderer.setPixelRatio(this.performanceMode ? 1 : Math.min(window.devicePixelRatio || 1, 1.7));
    // Keep alternating flow particles visible in low-power mode to reduce overdraw.
    this.flowParticles.forEach((particle, index) => { particle.mesh.visible = !this.performanceMode || index % 2 === 0; });
    this.flowRoot.visible = this.flowEnabled;
  }

  setCameraPreset(preset) {
    const views = {
      iso: { position: [-7.6, 5.2, 10.2], target: [0, 0, 0] },
      side: { position: [0, 2.0, 14.5], target: [0, 0, 0] },
      front: { position: [-12.5, 0.8, 0.5], target: [-0.7, 0, 0] },
      rear: { position: [12.5, 0.8, 0.5], target: [0.4, 0, 0] },
      top: { position: [0, 14.5, 1.0], target: [0, 0, 0] },
      underside: { position: [0, -12.5, 3.5], target: [0, 0, 0] }
    };
    const view = views[preset] || views.iso;
    this.cameraTween = {
      fromPosition: this.camera.position.clone(),
      toPosition: new THREE.Vector3(...view.position),
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(...view.target),
      elapsed: 0,
      duration: 0.7
    };
  }

  resetView() {
    this.setCameraPreset('iso');
    this.setExplode(0);
    this.setView('assembled');
  }

  focusPart(id) {
    const group = this.groups.get(id);
    if (!group) return;
    const box = new THREE.Box3().setFromObject(group);
    const center = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? 1 : box.getSize(new THREE.Vector3()).length();
    const direction = this.camera.position.clone().sub(this.controls.target).normalize();
    const distance = THREE.MathUtils.clamp(size * 1.35, 3.8, 10.5);
    this.cameraTween = {
      fromPosition: this.camera.position.clone(),
      toPosition: center.clone().add(direction.multiplyScalar(distance)),
      fromTarget: this.controls.target.clone(),
      toTarget: center,
      elapsed: 0,
      duration: 0.55
    };
  }

  setSelected(id) {
    if (this.selectedId && this.groups.has(this.selectedId)) this.highlight(this.groups.get(this.selectedId), false);
    this.selectedId = id;
    if (id && this.groups.has(id)) this.highlight(this.groups.get(id), true);
  }

  highlight(group, active) {
    group.traverse(object => {
      if (!object.isMesh || !object.material) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach(mat => {
        if (!mat.emissive) return;
        if (!object.userData.baseEmissive) object.userData.baseEmissive = mat.emissive.clone();
        mat.emissive.copy(active ? new THREE.Color(0x1b83d4) : object.userData.baseEmissive);
        mat.emissiveIntensity = active ? 0.52 : 0.1;
      });
    });
  }

  bindCanvasEvents() {
    const canvas = this.renderer.domElement;
    let pointerDown = null;
    canvas.addEventListener('pointerdown', event => { pointerDown = { x: event.clientX, y: event.clientY, id: event.pointerId }; });
    canvas.addEventListener('pointerup', event => {
      if (!pointerDown) return;
      const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
      if (moved < 5) this.pick(event.clientX, event.clientY, false);
      pointerDown = null;
    });
    canvas.addEventListener('dblclick', event => {
      const id = this.pick(event.clientX, event.clientY, true);
      if (id) this.focusPart(id);
    });
    canvas.addEventListener('pointermove', event => {
      if (pointerDown && Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) > 5) return;
      const id = this.pick(event.clientX, event.clientY, false, true);
      this.container.style.cursor = id ? 'pointer' : 'grab';
    });
    canvas.addEventListener('pointerleave', () => this.callbacks.onHover?.(null));
    canvas.addEventListener('contextmenu', event => event.preventDefault());
  }

  pick(clientX, clientY, focus = false, hover = false) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const objects = [...this.groups.values()].filter(g => g.visible);
    const hits = this.raycaster.intersectObjects(objects, true);
    let id = null;
    for (const hit of hits) {
      let node = hit.object;
      while (node && !node.userData.partId) node = node.parent;
      if (node?.userData.partId && this.groups.get(node.userData.partId)?.visible) { id = node.userData.partId; break; }
    }
    if (hover) {
      this.callbacks.onHover?.(id ? { id, x: clientX, y: clientY } : null);
      return id;
    }
    if (id) {
      this.setSelected(id);
      this.callbacks.onSelect?.(id);
      if (focus) this.focusPart(id);
    }
    return id;
  }

  animate() {
    const dt = Math.min(this.clock.getDelta(), 0.04);
    this.power = THREE.MathUtils.damp(this.power, this.targetPower, 1.15, dt);
    const lpRate = this.power * 5.2;
    const hpRate = this.power * 9.0;
    this.rotors.lp.forEach(group => { if (group?.visible) group.rotation.x += lpRate * dt; });
    this.rotors.hp.forEach(group => { if (group?.visible) group.rotation.x -= hpRate * dt; });

    // Exploded view: each assembly moves along a deliberate vector from its fitted location.
    const eased = this.explode;
    for (const group of this.groups.values()) {
      const vector = group.userData.explodeVector;
      group.position.copy(vector).multiplyScalar(eased);
    }

    // Combustion animation is tied to simulated power, not a thermochemical calculation.
    const flamePower = this.combustionEnabled && this.isRunning ? this.power : 0;
    this.flameMeshes?.forEach((mesh, i) => {
      const pulse = 0.78 + 0.22 * Math.sin(performance.now() * 0.007 + i * 1.7);
      mesh.material.opacity = flamePower * 0.72 * pulse;
      mesh.scale.x = 1.15 + flamePower * 0.9 + pulse * 0.12;
      mesh.rotation.y = Math.sin(performance.now() * 0.002 + i) * 0.3;
    });
    this.flameLight.intensity = 0.25 + flamePower * 2.6;

    // Particles follow separate bypass and core paths from inlet to exhaust.
    if (this.flowEnabled) {
      const speed = 0.09 + this.power * 0.31;
      this.flowParticles.forEach(p => {
        p.phase = (p.phase + dt * speed) % 1;
        const x = -5.15 + p.phase * 10.35;
        const angle = p.angle + p.phase * 0.45;
        let radius;
        if (p.stream === 'bypass') {
          radius = 1.74 + Math.sin(p.seed + p.phase * 8) * 0.045;
          p.mesh.material.color.setHex(0x75caff);
        } else {
          radius = x < -1.4 ? 0.82 : x < 0.65 ? 0.66 : x < 2.25 ? 0.62 : 0.74;
          if (x < -1.4) p.mesh.material.color.setHex(0x328de2);
          else if (x < 0.7) p.mesh.material.color.setHex(0xff9a47);
          else if (x < 2.7) p.mesh.material.color.setHex(0xff573b);
          else p.mesh.material.color.setHex(0xffc34d);
        }
        p.mesh.position.set(x, Math.cos(angle) * radius, Math.sin(angle) * radius);
        p.mesh.scale.setScalar(this.performanceMode ? 0.78 : 1);
      });
    }

    if (this.cameraTween) {
      const t = this.cameraTween;
      t.elapsed += dt;
      const p = THREE.MathUtils.clamp(t.elapsed / t.duration, 0, 1);
      const smooth = p * p * (3 - 2 * p);
      this.camera.position.lerpVectors(t.fromPosition, t.toPosition, smooth);
      this.controls.target.lerpVectors(t.fromTarget, t.toTarget, smooth);
      if (p >= 1) this.cameraTween = null;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  dispose() {
    this.resizeObserver?.disconnect();
    this.renderer.setAnimationLoop(null);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
