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
  onResume: () => void;
  onSelectTime: (iso: string) => void;
  quiet: boolean;
}

interface PickableMeta {
  id: string;
  kind: 'thread' | 'slot' | 'desk_tablet' | 'lamp';
  title: string;
  subtitle: string;
  thread?: ThreadSummary;
  startsAt?: string;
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

function makeLabelTexture(title: string, subtitle: string, accentHex: string, schedule = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const base = ctx.createLinearGradient(0,0,495,256);
    const busy = accentHex === '#8A460C';
    base.addColorStop(0, schedule ? busy ? '#663812' : '#103632' : '#fffef9');
    base.addColorStop(1, schedule ? busy ? '#995818' : '#006457' : '#e0eee8');
    ctx.beginPath();
    ctx.roundRect(2, 2, 508, 252, 32);
    ctx.fillStyle = base;
    ctx.fill();
    ctx.strokeStyle = schedule ? '#e4ffe885' : '#ffffff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = schedule ? '#c5fff1' : accentHex;
    ctx.font = '600 24px system-ui';
    if (!schedule) ctx.fillText('Keep IT Simple', 36, 50);
    ctx.fillStyle = schedule ? '#ffffff' : '#112e29';
    ctx.font = schedule ? '600 59px system-ui' : '600 42px system-ui';
    ctx.fillText(title, 36, schedule ? 111 : 114, 440);
    ctx.fillStyle = schedule ? '#fff8e6' : '#31534c';
    ctx.font = schedule ? '38px system-ui' : '31px system-ui';
    if (schedule) {
      ctx.fillText(subtitle, 36, 194, 440);
    } else {
      let line = '';
      let row = 0;
      for (const word of subtitle.split(' ')) {
        if (line && ctx.measureText(line + word).width > 430) {
          if (row) { line = line.trim() + '…'; break; }
          ctx.fillText(line, 36, 169, 440);
          line = '';
          row++;
        }
        line += word + ' ';
      }
      ctx.fillText(line, 36, 169 + row * 46, 440);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

type CameraPreset = 'overview' | 'desk' | 'wall' | 'skyline';

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [0.55, 2.15, 4.15], target: [0, 1.38, -0.45] },
  desk: { pos: [0.4, 2.55, 3.2], target: [0, 0.85, 0.2] },
  wall: { pos: [0.1, 2.25, 4.4], target: [0, 2.05, -2.4] },
  skyline: { pos: [-4.4, 2.8, 4.6], target: [0, 1.4, -3.5] },
};

export function ThreeStudioView({
  lang,
  desk,
  onSelectThreadToDesk,
  onReturnToDesk,
  onSelectTime,
  onResume,
  quiet,
}: ThreeStudioViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('overview');
  const [sunWarmth, setSunWarmth] = useState(0.55);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(true);
  const [selectedItem, setSelectedItem] = useState<PickableMeta | null>(null);
  const [rendererError, setRendererError] = useState<string | null>(null);

  const invalidate = useRef<() => void>(() => {});
  const [systemQuiet, setSystemQuiet] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const still = quiet || systemQuiet;
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setSystemQuiet(media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const presetRef = useRef<CameraPreset>('overview');
  const targetTransitionRef = useRef(false);
  const sunWarmthRef = useRef(0.55);
  const autoOrbitRef = useRef(false);


  useEffect(() => {
    sunWarmthRef.current = sunWarmth;
    invalidate.current();
  }, [sunWarmth]);

  useEffect(() => {
    autoOrbitRef.current = autoOrbit;
    invalidate.current();
  }, [autoOrbit]);

  useEffect(() => {
    const container = mountRef.current;
    targetTransitionRef.current = true;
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
    renderer.toneMappingExposure = .79;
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
    scene.environmentIntensity = .32;
    roomEnv.dispose();
    disposables.push(envTarget, pmrem);

    const camera = new THREE.PerspectiveCamera(44, container.clientWidth / container.clientHeight, 0.1, 80);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.addEventListener('start', () => { targetTransitionRef.current = false; });
    controls.enableDamping = !still;
    controls.enablePan = false;
    controls.minPolarAngle = .55;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.2;
    controls.maxDistance = 8;
    controls.maxAzimuthAngle = .85;
    controls.minAzimuthAngle = -.85;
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

    const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x855c44, roughness: 0.56, metalness: 0.04 });
    const brassMat = new THREE.MeshStandardMaterial({ map: brassTex, roughness: 0.28, metalness: 0.85 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#3f5a55',
      roughness: 0.14,
      metalness: 0.05,
      transmission: 0,
      transparent: true,
      opacity: 0.86,
      thickness: 0.2,
    });
    const ceramicMat = new THREE.MeshStandardMaterial({ color: '#efe3cc', roughness: 0.35, metalness: 0.02 });
    const darkInkMat = new THREE.MeshStandardMaterial({ color: '#142328', roughness: 0.45, metalness: 0.12 });
    const brandTealMat = new THREE.MeshStandardMaterial({
      color: desk.office.brandColor || '#006456',
      roughness: 0.38,
      metalness: 0.08,
    });
    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, color: 0x544131, roughness: 0.82, metalness: 0.02 });
    disposables.push(woodMat, brassMat, glassMat, ceramicMat, darkInkMat, brandTealMat, floorMat);

    // Room Floor & Architectural Back Wall
    const floorGeo = new THREE.PlaneGeometry(36, 36);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);
    disposables.push(floorGeo);

    // Keep the local city view behind the desk and add real architectural depth.
    const view = new THREE.TextureLoader().load('/office-morning.webp', () => invalidate.current());
    view.colorSpace = THREE.SRGBColorSpace;
    const viewMat = new THREE.MeshBasicMaterial({ map: view, toneMapped: false });
    const viewGeo = new THREE.PlaneGeometry(13.6, 8.51);
    const windowView = new THREE.Mesh(viewGeo, viewMat);
    windowView.position.set(0, 1.8, -3.5);
    scene.add(windowView);
    const panel = new THREE.BoxGeometry(.14, 6.8, 14);
    const rib = new THREE.BoxGeometry(.12, 6.8, .075);
    const shelf = new THREE.BoxGeometry(13.8, .15, .7);
    for (const side of [-1,1]) {
      const wall = new THREE.Mesh(panel, woodMat);
      wall.position.set(side * 5.8, 3.4, 3.5);
      scene.add(wall);
      for (let n = 0; n < 54; n++) {
        const slat = new THREE.Mesh(rib, darkInkMat);
        slat.position.set(side * 5.68, 3.4, -3.46 + n * .18);
        scene.add(slat);
      }
    }
    const sill = new THREE.Mesh(shelf, woodMat);
    sill.position.set(0, .41, -3.22);
    scene.add(sill);
    disposables.push(view, viewMat, viewGeo, panel, rib, shelf);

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

    const matGeo = new THREE.BoxGeometry(2.02, .016, 1.28);
    const pad = new THREE.Mesh(matGeo, brandTealMat);
    pad.position.set(0,.93,.25);
    deskGroup.add(pad);
    disposables.push(matGeo);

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
    const tabletScreenMat = new THREE.MeshBasicMaterial({ map: tabletTex, toneMapped: false });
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
    const coffeeGeo = new THREE.CircleGeometry(.067, 40);
    const handleGeo = new THREE.TorusGeometry(.044, .009, 8, 24);
    const coasterGeo = new THREE.CylinderGeometry(.128, .125, .012, 40);
    const coffee = new THREE.Mesh(coffeeGeo, darkInkMat);
    const handle = new THREE.Mesh(handleGeo, ceramicMat);
    const coaster = new THREE.Mesh(coasterGeo, woodMat);
    coffee.rotation.x = -Math.PI/2;
    coffee.position.set(1.36, 1.0525, .42);
    handle.position.set(1.43, 1, .42);
    coaster.position.set(1.36, .926, .42);
    cup.position.y += .012;
    const penGeo = new THREE.CylinderGeometry(.014,.014,.34,12);
    const pen = new THREE.Mesh(penGeo, darkInkMat);
    pen.position.set(.95,.966,.56);
    pen.rotation.z = Math.PI / 2;
    deskGroup.add(cup, tray, handle, coaster, coffee, pen);
    disposables.push(coffeeGeo, handleGeo, coasterGeo, penGeo);

    scene.add(deskGroup);
    disposables.push(topGlassGeo, apronGeo, legGeo, collarGeo, tabletFrameGeo, tabletScreenGeo, tabletTex, tabletScreenMat, cupGeo, trayGeo);

    // Brass Articulated Desk Lamp (Group 3: 5 parts)
    const lampGroup = new THREE.Group();
    lampGroup.position.set(1.56, 0.92, -0.48);
    lampGroup.rotation.y = Math.PI;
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
    const cardGeo = new THREE.PlaneGeometry(1.05, .52);
    disposables.push(cardGeo);

    // Thursday Wall Schedule Slabs
    desk.availabilityThursday.forEach((slot, idx) => {
      const tex = makeLabelTexture(
        formatTimeDhaka(slot.startsAt, lang),
        slot.available ? (lang === 'bn' ? 'খালি · ৩০ মিনিট' : 'Available · 30 min') : (lang === 'bn' ? 'ব্যস্ত' : 'Occupied'),
        slot.available ? '#006456' : '#8A460C', true
      );
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, alphaTest: .5, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(cardGeo, mat);
      const bx = (idx - (desk.availabilityThursday.length - 1) / 2) * 1.1;
      const by = 2.67;
      mesh.position.set(bx, by, -2.42);
      mesh.castShadow = true;
      mesh.userData.pickable = {
        id: `slot-${slot.startsAt}`,
        kind: 'slot',
        startsAt: slot.available ? slot.startsAt : undefined,
        title: formatTimeDhaka(slot.startsAt, lang),
        subtitle: slot.available ? (lang === 'bn' ? 'বৃহস্পতিবার · খালি' : 'Thursday · Available') : (lang === 'bn' ? 'ব্যস্ত' : 'Occupied'),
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
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, alphaTest: .5, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(cardGeo, mat);
      const bx = -1.68 + Math.floor(idx / 2) * 1.14;
      const by = 1.91 - (idx % 2) * .58;
      const bz = -.32;
      mesh.position.set(bx, by, bz);
      mesh.rotation.y = 0.26;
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

    const onLeave = () => { hoveredMesh = null; schedule(); };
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
    renderer.domElement.addEventListener('pointerleave', onLeave);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.fov = Math.min(92, Math.max(44, THREE.MathUtils.radToDeg(2 * Math.atan(.58 / camera.aspect))));
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Frame-rate independent animation loop
    let lastFrame = performance.now();
    const desiredCamPos = new THREE.Vector3(...CAMERA_PRESETS.overview.pos);
    const desiredTarget = new THREE.Vector3(...CAMERA_PRESETS.overview.target);
    let rafId = 0;
    function schedule() {
      if (!rafId && !document.hidden) rafId = window.requestAnimationFrame(tick);
    }
    invalidate.current = schedule;
    controls.addEventListener('change', schedule);
    document.addEventListener('visibilitychange', schedule);
    renderer.domElement.addEventListener('pointermove', schedule);
    const resize = new ResizeObserver(() => { onResize(); schedule(); });
    resize.observe(container);

    const tick = () => {
      rafId = 0;
      if (document.hidden) return;
      const now = performance.now();
      const dt = Math.min((now - lastFrame) / 1000, .05);
      lastFrame = now;
      const damping = still ? 1 : 1 - Math.exp(-8 * dt);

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

      controls.autoRotate = !still && autoOrbitRef.current;
      controls.autoRotateSpeed = 0.65;
      controls.update(dt);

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
        const targetY = meta.baseY + (mesh === hoveredMesh ? 0.04 : 0);
        mesh.position.y += (targetY - mesh.position.y) * (still ? 1 : 1 - Math.exp(-12 * dt));
        if (Math.abs(mesh.position.y - targetY) > .001) schedule();
      }

      renderer.render(scene, camera);
      if (targetTransitionRef.current || controls.autoRotate) schedule();
    };
    tick();

    return () => {
      invalidate.current = () => {};
      resize.disconnect();
      controls.removeEventListener('change', schedule);
      document.removeEventListener('visibilitychange', schedule);
      renderer.domElement.removeEventListener('pointermove', schedule);
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerleave', onLeave);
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
  }, [desk, lang, still]);

  return (
    <div className="studio-explore relative h-[calc(100dvh-65px)] min-h-[540px] w-full overflow-hidden rounded-2xl border border-[#142328]/18 bg-[#EFE9DC] shadow-sm">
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
          <span>{lang === 'bn' ? 'মিটিং রুম' : 'Meeting room'}</span>
        </button>
        <div className="rounded-lg border border-[#142328]/16 bg-[#FBF8F1] px-3 py-1.5 text-xs font-semibold text-[#142328] shadow-sm">
          {desk.office.name} · {lang === 'bn' ? 'অফিস' : 'Office'}
        </div>
      </div>

      {/* Selected Node Inspector Card */}
      {selectedItem && (
        <div className="absolute right-4 top-16 w-[min(18rem,calc(100%-32px))] rounded-xl border border-[#142328]/18 bg-[#FBF8F1] p-4 shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#006456]">
                {lang === 'bn'
                  ? { thread: 'বার্তা', slot: 'সময়', desk_tablet: 'খসড়া', lamp: 'আলো' }[selectedItem.kind]
                  : { thread: 'Conversation', slot: 'Time', desk_tablet: 'Draft', lamp: 'Lamp' }[selectedItem.kind]}
              </p>
              <h3 className="font-display text-sm font-semibold text-[#142328]">{selectedItem.title}</h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedItem(null)}
              className="rounded px-1.5 py-0.5 text-xs text-[#46575D] hover:bg-[#142328]/5"
            >
              {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
            </button>
          </div>
          <p className="mt-1.5 text-xs text-[#46575D]">{selectedItem.subtitle}</p>
          {selectedItem.kind === 'desk_tablet' && (
            <button type="button" className="mt-3 min-h-11 w-full rounded-xl bg-[#006456] text-white" onClick={onResume}>
              {lang === 'bn' ? 'খসড়ায় ফিরুন' : 'Resume draft'}
            </button>
          )}
          {selectedItem.startsAt && (
            <button type="button" className="mt-3 min-h-11 w-full rounded-xl bg-[#006456] text-white"
              onClick={() => onSelectTime(selectedItem.startsAt!)}>
              {lang === 'bn' ? 'সময় বাছুন' : 'Select time'}
            </button>
          )}
          {selectedItem.thread && (
            <button
              type="button"
              onClick={() => onSelectThreadToDesk(selectedItem.thread!)}
              className="mt-3 w-full rounded-lg bg-[#006456] px-3 py-2 text-xs font-semibold text-white hover:bg-[#004f44]"
            >
              {lang === 'bn' ? 'কথোপকথন খুলুন' : 'Open conversation'}
            </button>
          )}
        </div>
      )}

      {/* Single Compact Collapsible Bottom Dock (<= 14% height, solid surface, zero backdrop-blur) */}
      <div className="absolute inset-x-4 bottom-4 mx-auto max-w-3xl rounded-xl border border-[#142328]/18 bg-[#FBF8F1] px-4 py-2.5 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <Compass className="h-4 w-4 text-[#006456]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#142328]">{lang === 'bn' ? 'ক্যামেরা' : 'Camera'}</span>
            {(['overview', 'desk', 'wall', 'skyline'] as CameraPreset[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={preset === key}
                onClick={() => {
                  setPreset(key);
                  presetRef.current = key;
                  targetTransitionRef.current = true;
                  invalidate.current();
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                  preset === key
                    ? 'bg-[#006456] text-white'
                    : 'border border-[#142328]/14 bg-[#F5F1E8] text-[#142328] hover:bg-white'
                }`}
              >
                {lang === 'bn' ? {overview:'অফিস', desk:'ডেস্ক', wall:'সময়', skyline:'শহর'}[key] : key}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            aria-label={lang === 'bn' ? 'কন্ট্রোল' : 'Toggle studio controls'} aria-expanded={!dockCollapsed}
            className="inline-flex items-center gap-1 rounded-md border border-[#142328]/14 bg-[#F5F1E8] px-2.5 py-1 text-xs font-medium text-[#142328]"
          >
            {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>{lang === 'bn' ? 'কন্ট্রোল' : 'Controls'}</span>
          </button>
        </div>

        {!dockCollapsed && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-4 border-t border-[#142328]/10 pt-2.5 text-xs">
            <label className="flex flex-1 items-center gap-2 text-[#46575D]">
              <Sun className="h-3.5 w-3.5 text-[#8A460C]" aria-hidden="true" />
              <span className="whitespace-nowrap font-medium text-[#142328]">{lang === 'bn' ? 'সকালের আলো' : 'Morning Sun'}</span>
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
              disabled={still}
              onClick={() => setAutoOrbit((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium ${
                autoOrbit
                  ? 'border-[#006456] bg-[#006456] text-white'
                  : 'border-[#142328]/14 bg-[#F5F1E8] text-[#142328]'
              }`}
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? (autoOrbit && !still ? 'থামান' : 'ঘোরান') : autoOrbit && !still ? 'Orbiting' : 'Auto-Orbit'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
