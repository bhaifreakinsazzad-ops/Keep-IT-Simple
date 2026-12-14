import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ArrowLeft, ChevronDown, ChevronUp, Compass, RotateCw, Sun } from 'lucide-react';
import type { DeskPayload, Language, ThreadSummary } from '../shared/types.ts';
import { formatTimeDhaka } from '../lib/i18n.ts';

interface ThreeStudioViewProps {
  lang: Language;
  desk: DeskPayload;
  onSelectThreadToDesk: (thread: ThreadSummary) => void;
  onReturnToDesk: () => void;
}

interface PickableMeta {
  id: string;
  kind: 'thread' | 'slot' | 'desk_tablet' | 'lamp';
  title: string;
  subtitle: string;
  thread?: ThreadSummary;
  baseY: number;
}

function makeWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#B8895A';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 90; i++) {
      const y = (i / 90) * 256;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(92, 58, 28, 0.22)' : 'rgba(218, 178, 132, 0.16)';
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y + Math.sin(i) * 4, 170, y - Math.cos(i) * 4, 256, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBrassTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 128, 128);
    grad.addColorStop(0, '#D4B06A');
    grad.addColorStop(0.5, '#BA9148');
    grad.addColorStop(1, '#E0C382');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 2) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, y, 128, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTerraceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#E4DDD0';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(20, 35, 40, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 0; y <= 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLabelTexture(title: string, subtitle: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FBF8F1';
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 14, 256);
    ctx.strokeStyle = 'rgba(20, 35, 40, 0.16)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 508, 252);

    ctx.fillStyle = '#142328';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(title.slice(0, 26), 36, 92);

    ctx.fillStyle = '#46575D';
    ctx.font = '24px system-ui, sans-serif';
    ctx.fillText(subtitle.slice(0, 36), 36, 148);

    ctx.fillStyle = accentHex;
    ctx.font = 'bold 20px monospace';
    ctx.fillText('KEEP IT SIMPLE · LIVE RECORD', 36, 208);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

type CameraPreset = 'overview' | 'desk' | 'wall' | 'skyline';

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [4.8, 3.3, 6.2], target: [0, 0.9, -0.4] },
  desk: { pos: [0.4, 2.55, 3.2], target: [0, 0.85, 0.2] },
  wall: { pos: [0.1, 2.25, 4.4], target: [0, 2.05, -2.4] },
  skyline: { pos: [-4.4, 2.8, 4.6], target: [0, 1.4, -3.5] },
};

export function ThreeStudioView({
  lang,
  desk,
  onSelectThreadToDesk,
  onReturnToDesk,
}: ThreeStudioViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('overview');
  const [sunWarmth, setSunWarmth] = useState(0.55);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [selectedItem, setSelectedItem] = useState<PickableMeta | null>(null);
  const [rendererError, setRendererError] = useState<string | null>(null);

  const presetRef = useRef<CameraPreset>('overview');
  const targetTransitionRef = useRef(false);
  const sunWarmthRef = useRef(0.55);
  const autoOrbitRef = useRef(false);

  useEffect(() => {
    presetRef.current = preset;
    targetTransitionRef.current = true;
  }, [preset]);

  useEffect(() => {
    sunWarmthRef.current = sunWarmth;
  }, [sunWarmth]);

  useEffect(() => {
    autoOrbitRef.current = autoOrbit;
  }, [autoOrbit]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const disposables: Array<{ dispose: () => void }> = [];
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch (err) {
      setRendererError(err instanceof Error ? err.message : 'WebGL context unavailable.');
      return;
    }

    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererString = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /swiftshader|llvmpipe|softpipe/i.test(rendererString);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (!isSoftwareGl) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#EFE9DC');
    scene.fog = new THREE.Fog('#EFE9DC', 14, 42);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    disposables.push(envTarget, pmrem);

    const camera = new THREE.PerspectiveCamera(44, container.clientWidth / container.clientHeight, 0.1, 80);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.2;
    controls.maxDistance = 14;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(...CAMERA_PRESETS.overview.target);
    disposables.push(controls);

    // Three-point architectural morning lighting
    const hemiLight = new THREE.HemisphereLight('#DCEFF4', '#C6B7A0', 0.72);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#FFF1DA', 2.4);
    sunLight.position.set(5.5, 7.2, 4.4);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 1;
      sunLight.shadow.camera.far = 22;
      sunLight.shadow.camera.left = -6;
      sunLight.shadow.camera.right = 6;
      sunLight.shadow.camera.top = 6;
      sunLight.shadow.camera.bottom = -6;
      sunLight.shadow.bias = -0.0005;
    }
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#B9E0E6', 0.85);
    rimLight.position.set(-5, 4, -4);
    scene.add(rimLight);

    // Materials & procedural textures
    const woodTex = makeWoodTexture();
    const brassTex = makeBrassTexture();
    const floorTex = makeTerraceTexture();
    disposables.push(woodTex, brassTex, floorTex);

    const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.56, metalness: 0.04 });
    const brassMat = new THREE.MeshStandardMaterial({ map: brassTex, roughness: 0.28, metalness: 0.85 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#D5EEF2',
      roughness: 0.14,
      metalness: 0.05,
      transmission: 0.45,
      transparent: true,
      opacity: 0.86,
      thickness: 0.2,
    });
    const ceramicMat = new THREE.MeshStandardMaterial({ color: '#FBF8F1', roughness: 0.35, metalness: 0.02 });
    const darkInkMat = new THREE.MeshStandardMaterial({ color: '#142328', roughness: 0.45, metalness: 0.12 });
    const brandTealMat = new THREE.MeshStandardMaterial({
      color: desk.office.brandColor || '#006456',
      roughness: 0.38,
      metalness: 0.08,
    });
    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.82, metalness: 0.02 });
    disposables.push(woodMat, brassMat, glassMat, ceramicMat, darkInkMat, brandTealMat, floorMat);

    // Room Floor & Architectural Back Wall
    const floorGeo = new THREE.PlaneGeometry(36, 36);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);
    disposables.push(floorGeo);

    // Architectural Window Frame & Horizon Skyline (Group 1)
    const roomGroup = new THREE.Group();
    const backWallLeftGeo = new THREE.BoxGeometry(3.4, 4.4, 0.25);
    const backWallLeft = new THREE.Mesh(backWallLeftGeo, ceramicMat);
    backWallLeft.position.set(-4.3, 2.2, -3.2);
    backWallLeft.receiveShadow = true;
    roomGroup.add(backWallLeft);

    const backWallRight = new THREE.Mesh(backWallLeftGeo, ceramicMat);
    backWallRight.position.set(4.3, 2.2, -3.2);
    backWallRight.receiveShadow = true;
    roomGroup.add(backWallRight);

    const sillGeo = new THREE.BoxGeometry(5.6, 0.22, 0.45);
    const sill = new THREE.Mesh(sillGeo, woodMat);
    sill.position.set(0, 0.9, -3.15);
    roomGroup.add(sill);

    const lintel = new THREE.Mesh(sillGeo, darkInkMat);
    lintel.position.set(0, 3.8, -3.15);
    roomGroup.add(lintel);

    const mullionGeo = new THREE.BoxGeometry(0.08, 2.9, 0.12);
    for (const mx of [-1.4, 0, 1.4]) {
      const m = new THREE.Mesh(mullionGeo, darkInkMat);
      m.position.set(mx, 2.35, -3.15);
      roomGroup.add(m);
    }

    // Distant Dhaka skyline silhouettes beyond the window
    const skylineMat = new THREE.MeshStandardMaterial({ color: '#99B7BC', roughness: 0.85, metalness: 0.05 });
    disposables.push(backWallLeftGeo, sillGeo, mullionGeo, skylineMat);
    const towerSpecs = [
      [-6.5, 2.4, -10.5, 1.8, 4.8],
      [-3.8, 1.8, -12, 1.4, 3.6],
      [-1.1, 2.9, -13.5, 1.6, 5.8],
      [2.2, 2.1, -11.8, 1.9, 4.2],
      [5.4, 2.6, -12.6, 1.5, 5.2],
    ];
    for (const [x, y, z, w, h] of towerSpecs) {
      const tGeo = new THREE.BoxGeometry(w, h, w * 0.9);
      const tMesh = new THREE.Mesh(tGeo, skylineMat);
      tMesh.position.set(x, y, z);
      roomGroup.add(tMesh);
      disposables.push(tGeo);
    }
    scene.add(roomGroup);

    // Executive Glass & Oak Desk Assembly (Group 2: 10 sub-parts)
    const deskGroup = new THREE.Group();
    const topGlassGeo = new THREE.BoxGeometry(4.2, 0.08, 2.1);
    const topGlass = new THREE.Mesh(topGlassGeo, glassMat);
    topGlass.position.set(0, 0.88, 0.15);
    topGlass.castShadow = true;
    topGlass.receiveShadow = true;
    deskGroup.add(topGlass);

    const apronGeo = new THREE.BoxGeometry(4.0, 0.09, 1.9);
    const apron = new THREE.Mesh(apronGeo, woodMat);
    apron.position.set(0, 0.79, 0.15);
    apron.castShadow = true;
    deskGroup.add(apron);

    const legGeo = new THREE.CylinderGeometry(0.055, 0.038, 0.78, 16);
    const collarGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.09, 16);
    for (const [lx, lz] of [
      [-1.82, -0.68],
      [1.82, -0.68],
      [-1.82, 0.98],
      [1.82, 0.98],
    ]) {
      const leg = new THREE.Mesh(legGeo, woodMat);
      leg.position.set(lx, 0.39, lz);
      leg.castShadow = true;
      deskGroup.add(leg);
      const collar = new THREE.Mesh(collarGeo, brassMat);
      collar.position.set(lx, 0.045, lz);
      deskGroup.add(collar);
    }

    // Center Proposal Tablet on Desk
    const tabletFrameGeo = new THREE.BoxGeometry(1.18, 0.04, 0.82);
    const tabletFrame = new THREE.Mesh(tabletFrameGeo, darkInkMat);
    tabletFrame.position.set(0, 0.94, 0.28);
    tabletFrame.rotation.x = 0.05;
    tabletFrame.castShadow = true;
    const tabletTex = makeLabelTexture(
      desk.deskState.docTitle || 'Launch Proposal',
      `${desk.office.name} · ${desk.threads.length} active threads`,
      desk.office.brandColor || '#006456'
    );
    const tabletScreenGeo = new THREE.PlaneGeometry(1.1, 0.74);
    const tabletScreenMat = new THREE.MeshStandardMaterial({ map: tabletTex, roughness: 0.42 });
    const tabletScreen = new THREE.Mesh(tabletScreenGeo, tabletScreenMat);
    tabletScreen.rotation.x = -Math.PI / 2 + 0.05;
    tabletScreen.position.set(0, 0.962, 0.28);
    tabletScreen.userData.pickable = {
      id: 'desk-tablet',
      kind: 'desk_tablet',
      title: desk.deskState.docTitle,
      subtitle: `${desk.office.name} Draft Surface`,
      baseY: 0.962,
    } satisfies PickableMeta;
    deskGroup.add(tabletFrame, tabletScreen);

    // Ceramic Espresso Cup & Brass Pen Tray
    const cupGeo = new THREE.CylinderGeometry(0.075, 0.058, 0.12, 20);
    const cup = new THREE.Mesh(cupGeo, ceramicMat);
    cup.position.set(1.36, 0.98, 0.42);
    cup.castShadow = true;
    const trayGeo = new THREE.BoxGeometry(0.42, 0.025, 0.14);
    const tray = new THREE.Mesh(trayGeo, brassMat);
    tray.position.set(0.95, 0.935, 0.56);
    deskGroup.add(cup, tray);

    scene.add(deskGroup);
    disposables.push(topGlassGeo, apronGeo, legGeo, collarGeo, tabletFrameGeo, tabletScreenGeo, tabletTex, tabletScreenMat, cupGeo, trayGeo);

    // Brass Articulated Desk Lamp (Group 3: 5 parts)
    const lampGroup = new THREE.Group();
    lampGroup.position.set(-1.52, 0.92, -0.35);
    const baseGeo = new THREE.CylinderGeometry(0.16, 0.18, 0.04, 24);
    const stem1Geo = new THREE.CylinderGeometry(0.022, 0.022, 0.55, 12);
    const stem2Geo = new THREE.CylinderGeometry(0.018, 0.018, 0.42, 12);
    const shadeGeo = new THREE.ConeGeometry(0.18, 0.24, 24, 1, true);
    const bulbGeo = new THREE.SphereGeometry(0.05, 14, 14);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#FFE5B4',
      emissive: '#FFC978',
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    const base = new THREE.Mesh(baseGeo, brassMat);
    const stem1 = new THREE.Mesh(stem1Geo, brassMat);
    stem1.position.set(0, 0.27, 0);
    stem1.rotation.z = -0.18;
    const stem2 = new THREE.Mesh(stem2Geo, brassMat);
    stem2.position.set(0.16, 0.62, 0);
    stem2.rotation.z = -0.82;
    const shadeMatDouble = new THREE.MeshStandardMaterial({
      map: brassTex,
      roughness: 0.28,
      metalness: 0.85,
      side: THREE.DoubleSide,
    });
    const shade = new THREE.Mesh(shadeGeo, shadeMatDouble);
    shade.position.set(0.32, 0.68, 0);
    shade.rotation.z = -0.45;
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(0.34, 0.63, 0);
    const lampLight = new THREE.PointLight('#FFD79B', 1.4, 4.5, 1.8);
    lampLight.position.set(0.36, 0.56, 0);
    lampGroup.add(base, stem1, stem2, shade, bulb, lampLight);
    scene.add(lampGroup);
    disposables.push(baseGeo, stem1Geo, stem2Geo, shadeGeo, bulbGeo, bulbMat, shadeMatDouble);

    // Interactive Floating Wall Schedule & Customer Thread Slabs (Pickable!)
    const pickableMeshes: THREE.Mesh[] = [tabletScreen];
    const cardGeo = new THREE.BoxGeometry(0.92, 0.5, 0.04);
    disposables.push(cardGeo);

    // Thursday Wall Schedule Slabs
    desk.availabilityThursday.slice(0, 4).forEach((slot, idx) => {
      const tex = makeLabelTexture(
        formatTimeDhaka(slot.startsAt, lang),
        slot.available ? 'Open 30m Window' : 'Occupied (Protected)',
        slot.available ? '#006456' : '#8A460C'
      );
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.36 });
      const mesh = new THREE.Mesh(cardGeo, mat);
      const bx = -1.65 + idx * 1.1;
      const by = 2.05;
      mesh.position.set(bx, by, -2.42);
      mesh.castShadow = true;
      mesh.userData.pickable = {
        id: `slot-${slot.startsAt}`,
        kind: 'slot',
        title: formatTimeDhaka(slot.startsAt, lang),
        subtitle: slot.available ? 'Thursday open slot (available to offer)' : 'Occupied calendar block',
        baseY: by,
      } satisfies PickableMeta;
      scene.add(mesh);
      pickableMeshes.push(mesh);
      disposables.push(tex, mat);
    });

    // Floating Left-Rail Thread Cards orbiting left edge of glass desk
    desk.threads.slice(0, 4).forEach((th, idx) => {
      const tex = makeLabelTexture(
        th.contact.name,
        th.lastMessagePreview,
        th.status === 'booked' ? '#006456' : '#8A460C'
      );
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.38 });
      const mesh = new THREE.Mesh(cardGeo, mat);
      const bx = -2.25;
      const by = 1.24 + idx * 0.14;
      const bz = -0.35 + idx * 0.56;
      mesh.position.set(bx, by, bz);
      mesh.rotation.y = 0.45;
      mesh.rotation.x = -0.2;
      mesh.castShadow = true;
      mesh.userData.pickable = {
        id: th.id,
        kind: 'thread',
        title: th.contact.name,
        subtitle: th.lastMessagePreview,
        thread: th,
        baseY: by,
      } satisfies PickableMeta;
      scene.add(mesh);
      pickableMeshes.push(mesh);
      disposables.push(tex, mat);
    });

    // Raycaster & pointer interaction
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(-99, -99);
    let hoveredMesh: THREE.Mesh | null = null;
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickableMeshes, false);
      hoveredMesh = hits.length > 0 ? (hits[0].object as THREE.Mesh) : null;
      renderer.domElement.style.cursor = hoveredMesh ? 'pointer' : 'grab';
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickableMeshes, false);
      if (hits.length > 0) {
        const meta = hits[0].object.userData.pickable as PickableMeta | undefined;
        if (meta) setSelectedItem(meta);
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Frame-rate independent animation loop
    const clock = new THREE.Clock();
    const desiredCamPos = new THREE.Vector3(...CAMERA_PRESETS.overview.pos);
    const desiredTarget = new THREE.Vector3(...CAMERA_PRESETS.overview.target);
    let rafId = 0;

    const tick = () => {
      rafId = window.requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.05);
      const damping = 1 - Math.exp(-8 * dt);

      // Smooth preset camera glide
      if (targetTransitionRef.current) {
        const spec = CAMERA_PRESETS[presetRef.current];
        desiredCamPos.set(...spec.pos);
        desiredTarget.set(...spec.target);
        camera.position.lerp(desiredCamPos, damping);
        controls.target.lerp(desiredTarget, damping);
        if (camera.position.distanceTo(desiredCamPos) < 0.03) {
          targetTransitionRef.current = false;
        }
      }

      controls.autoRotate = autoOrbitRef.current;
      controls.autoRotateSpeed = 0.65;
      controls.update();

      // Sunlight warmth interpolation
      const warmth = sunWarmthRef.current;
      sunLight.intensity = 1.6 + warmth * 1.4;
      sunLight.position.x = 3.5 + warmth * 4.0;
      sunLight.color.setHSL(0.095 - warmth * 0.025, 0.55, 0.88);
      lampLight.intensity = 2.0 - warmth * 0.9;

      // Hover elevation with exponential damping
      for (const mesh of pickableMeshes) {
        const meta = mesh.userData.pickable as PickableMeta | undefined;
        if (!meta) continue;
        const targetY = meta.baseY + (mesh === hoveredMesh ? 0.14 : 0);
        mesh.position.y += (targetY - mesh.position.y) * (1 - Math.exp(-12 * dt));
      }

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      for (const d of disposables) {
        try {
          d.dispose();
        } catch {
          // ignore
        }
      }
      renderer.dispose();
    };
  }, [desk, lang]);

  return (
    <div className="relative h-[calc(100vh-140px)] min-h-[540px] w-full overflow-hidden rounded-2xl border border-[#142328]/18 bg-[#EFE9DC] shadow-sm">
      {rendererError ? (
        <div className="flex h-full items-center justify-center p-8 text-center">
          <div className="max-w-md rounded-xl border border-[#8A460C]/35 bg-[#FBF8F1] p-6">
            <h2 className="font-display text-lg font-semibold text-[#142328]">WebGL Context Unavailable</h2>
            <p className="mt-2 text-sm text-[#46575D]">{rendererError}</p>
            <button
              type="button"
              onClick={onReturnToDesk}
              className="mt-4 rounded-lg bg-[#006456] px-4 py-2 text-xs font-semibold text-white"
            >
              Return to Spatial Desk
            </button>
          </div>
        </div>
      ) : (
        <div ref={mountRef} className="h-full w-full" aria-label="Interactive Three.js 3D Office Studio" />
      )}

      {/* Minimal Top-Left Back Button (opaque paper surface, no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2">
        <button
          type="button"
          onClick={onReturnToDesk}
          className="pointer-events-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#142328]/20 bg-[#FBF8F1] px-3 py-1.5 text-xs font-semibold text-[#142328] shadow-sm hover:bg-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{lang === 'bn' ? 'ডেস্কে ফিরুন' : 'Back to Desk'}</span>
        </button>
        <div className="rounded-lg border border-[#142328]/16 bg-[#FBF8F1] px-3 py-1.5 text-xs font-semibold text-[#142328] shadow-sm">
          {desk.office.name} · 3D Architectural Studio
        </div>
      </div>

      {/* Selected Node Inspector Card */}
      {selectedItem && (
        <div className="absolute right-4 top-4 w-72 rounded-xl border border-[#142328]/18 bg-[#FBF8F1] p-4 shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#006456]">
                {selectedItem.kind}
              </p>
              <h3 className="font-display text-sm font-semibold text-[#142328]">{selectedItem.title}</h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedItem(null)}
              className="rounded px-1.5 py-0.5 text-xs text-[#46575D] hover:bg-[#142328]/5"
            >
              Close
            </button>
          </div>
          <p className="mt-1.5 text-xs text-[#46575D]">{selectedItem.subtitle}</p>
          {selectedItem.thread && (
            <button
              type="button"
              onClick={() => onSelectThreadToDesk(selectedItem.thread!)}
              className="mt-3 w-full rounded-lg bg-[#006456] px-3 py-2 text-xs font-semibold text-white hover:bg-[#004f44]"
            >
              Open Thread on Desk
            </button>
          )}
        </div>
      )}

      {/* Single Compact Collapsible Bottom Dock (<= 14% height, solid surface, zero backdrop-blur) */}
      <div className="absolute inset-x-4 bottom-4 mx-auto max-w-3xl rounded-xl border border-[#142328]/18 bg-[#FBF8F1] px-4 py-2.5 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <Compass className="h-4 w-4 text-[#006456]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#142328]">Camera:</span>
            {(['overview', 'desk', 'wall', 'skyline'] as CameraPreset[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                  preset === key
                    ? 'bg-[#006456] text-white'
                    : 'border border-[#142328]/14 bg-[#F5F1E8] text-[#142328] hover:bg-white'
                }`}
              >
                {key}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            aria-label="Toggle studio controls"
            className="inline-flex items-center gap-1 rounded-md border border-[#142328]/14 bg-[#F5F1E8] px-2.5 py-1 text-xs font-medium text-[#142328]"
          >
            {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>Controls</span>
          </button>
        </div>

        {!dockCollapsed && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-4 border-t border-[#142328]/10 pt-2.5 text-xs">
            <label className="flex flex-1 items-center gap-2 text-[#46575D]">
              <Sun className="h-3.5 w-3.5 text-[#8A460C]" aria-hidden="true" />
              <span className="whitespace-nowrap font-medium text-[#142328]">Morning Sun</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={sunWarmth}
                onChange={(e) => setSunWarmth(Number(e.target.value))}
                className="w-full max-w-[180px] accent-[#006456]"
              />
            </label>

            <button
              type="button"
              onClick={() => setAutoOrbit((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium ${
                autoOrbit
                  ? 'border-[#006456] bg-[#006456] text-white'
                  : 'border-[#142328]/14 bg-[#F5F1E8] text-[#142328]'
              }`}
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{autoOrbit ? 'Orbiting' : 'Auto-Orbit'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
