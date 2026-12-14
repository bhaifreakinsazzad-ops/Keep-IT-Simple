import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Check, LockKeyhole } from 'lucide-react';
import type { AvailabilitySlot, Language } from '../shared/types.ts';
import { formatTimeDhaka } from '../lib/i18n.ts';

interface DialProps {
  slots: AvailabilitySlot[];
  selected: number;
  lang: Language;
  quiet: boolean;
  onPick: (index: number) => void;
}

const tau = Math.PI * 2;
const angle = (i: number, count: number) => 2 * Math.PI / 3 - i * tau / count;
const shortTime = (iso: string, lang: Language) => formatTimeDhaka(iso, lang).replace(/[^0-9০-৯:]/g, '');

// The hour plates are raised, bevelled solids. DOM controls share the same
// polar coordinates, so the schedule stays usable without a graphics context.
export function TimeDial({ slots, selected, lang, quiet, onPick }: DialProps) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [gpu, setGpu] = useState(false);
  const selectedIndex = useRef(selected);
  const redraw = useRef<() => void>(() => {});
  const pick = useRef(onPick);
  const pattern = slots.map(slot => slot.available ? '1' : '0').join('');
  const bn = lang === 'bn';

  useEffect(() => {
    pick.current = onPick;
    selectedIndex.current = selected;
    redraw.current();
  }, [selected, onPick]);

  useEffect(() => {
    const host = root.current;
    const el = canvas.current;
    if (!host || !el || !pattern.length || pattern.length > 6) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: el, alpha: true, antialias: true, powerPreference: 'low-power' });
    } catch {
      setGpu(false);
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1.15, 1.15, 1.15, -1.15, .1, 10);
    camera.position.z = 4;
    const dial = new THREE.Group();
    scene.add(dial);
    const sun = new THREE.DirectionalLight(0xfff2d7, 2.1);
    sun.position.set(-4, 5, 6);
    const edge = new THREE.DirectionalLight(0xafffff, 1.8);
    edge.position.set(4, -3, 2);
    scene.add(sun, edge, new THREE.HemisphereLight(0xe9ffff, 0xffddbc, 1.25));

    const metal = new THREE.MeshStandardMaterial({ color: 0xd0a674, metalness: .4, roughness: .31 });
    const ink = new THREE.MeshStandardMaterial({ color: 0x123333, roughness: .35, metalness: .28 });
    const tick = new THREE.MeshBasicMaterial({ color: 0xbde9db });
    const bright = new THREE.MeshBasicMaterial({ color: 0xffe1aa });
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, z: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.z = z;
      dial.add(mesh);
      return mesh;
    };
    const rim = (r: number, width: number, z: number, mat: THREE.Material) =>
      add(new THREE.TorusGeometry(r, width, 10, 160), mat, z);
    const disc = new THREE.CylinderGeometry(1, 1, .084, 160).rotateX(Math.PI / 2);
    add(disc, ink, -.055);
    rim(.996, .014, -.008, metal);
    rim(.968, .002, .008, bright);
    rim(.902, .003, .009, metal);
    const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(.004, 1, .004), tick, 120);
    const marker = new THREE.Object3D();
    for (let i = 0; i < 120; i++) {
      const a = i * tau / 120;
      marker.position.set(Math.sin(a) * .935, Math.cos(a) * .935, .008);
      marker.rotation.z = -a;
      marker.scale.y = i % 10 === 0 ? .047 : i % 5 === 0 ? .03 : .013;
      marker.updateMatrix();
      ticks.setMatrixAt(i, marker.matrix);
    }
    dial.add(ticks);
    const half = Math.PI / pattern.length - .023;
    const arc = new THREE.Shape();
    arc.absarc(0, 0, .88, -half, half, false);
    arc.absarc(0, 0, .49, half, -half, true);
    arc.closePath();
    const plate = new THREE.ExtrudeGeometry(arc, {
      depth: .044, bevelThickness: .014, bevelSize: .009, bevelSegments: 4, curveSegments: 40,
    });
    // Window reflections on an enamel dial, in local space across each bevel.
    const position = plate.getAttribute('position');
    const finish = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
    for (let i = 0; i < position.count; i++) {
      const radius = Math.hypot(position.getX(i), position.getY(i));
      const light = radius < .51 ? .72 : radius > .878 ? 1.13 : 1;
      finish.setXYZ(i, light, light, light);
    }
    plate.setAttribute('color', finish);
    const plates = Array.from(pattern, (status, i) => {
      const face = new THREE.MeshStandardMaterial({ color: status === '0' ? 0xf5c180 : 0xe8fef9,
        roughness: .22, metalness: .08, vertexColors: true });
      const mesh = add(plate, face, .008);
      mesh.rotation.z = angle(i, pattern.length);
      mesh.userData.slot = i;
      return { mesh, face };
    });
    add(new THREE.CylinderGeometry(.453, .47, .11, 128).rotateX(Math.PI / 2), ink, .066);
    rim(.456, .009, .122, metal);
    rim(.428, .002, .124, tick);
    // A shallow crystal cover catches light without obscuring the HTML labels.
    const crystal = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `
        varying vec2 local;
        varying vec3 n;
        void main(){
          n = normalize(normalMatrix * normal);
          local = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec2 local;
        varying vec3 n;
        void main(){
          float r = length(local);
          float axis = local.x - local.y*.65 + n.x*.75;
          float band = smoothstep(-.76,-.69,axis) * (1.-smoothstep(-.46,-.44,axis));
          float light = .18 * band + .14 * exp(-abs(axis+.39)*120.);
          light += .33 * pow(r, 14.) * smoothstep(.0, .65, abs(axis));
          gl_FragColor = vec4(.94,1.,.98,light);
        }`,
    });
    add(new THREE.SphereGeometry(.995, 80, 40, 0, tau, 0, Math.PI/2).rotateX(Math.PI/2).scale(1,1,.096), crystal, .174);
    const hand = new THREE.Group();
    dial.add(hand);
    const pin = new THREE.Mesh(new THREE.SphereGeometry(.021, 16, 12), bright);
    pin.position.set(.459, 0, .159);
    hand.add(pin);
    const pointer = new THREE.Mesh(new THREE.BoxGeometry(.061, .009, .012), bright);
    pointer.position.set(.502, 0, .161);
    hand.add(pointer);
    hand.rotation.z = angle(selectedIndex.current, pattern.length);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let hovered = -1;
    let tilt = 0;
    let previous = 0;
    let lost = false;
    const draw = (now: number) => {
      frame = 0;
      if (document.hidden || lost) return;
      const still = quiet || reduced.matches;
      const dt = Math.min(50, now - previous);
      previous = now;
      const mix = still ? 1 : 1 - Math.exp(-dt / 54);
      let moving = false;
      const approach = (from: number, to: number) => {
        if (still || Math.abs(to - from) < .001) return to;
        moving = true;
        return THREE.MathUtils.lerp(from, to, mix);
      };
      const current = selectedIndex.current;
      hand.visible = current >= 0;
      const delta = angle(current, pattern.length) - hand.rotation.z;
      hand.rotation.z = approach(hand.rotation.z, hand.rotation.z + Math.atan2(Math.sin(delta), Math.cos(delta)));
      dial.rotation.y = approach(dial.rotation.y, still ? 0 : tilt);
      dial.rotation.x = still ? 0 : -.21;
      plates.forEach(({ mesh, face }, i) => {
        const active = i === current;
        const over = hovered === i && pattern[i] === '1';
        mesh.position.z = approach(mesh.position.z, active ? .099 : over ? .065 : .006);
        face.color.setHex(active ? 0x006354 : pattern[i] === '0' ? 0xf5c180 : over ? 0xaff3df : 0xe8fef9);
      });
      renderer.render(scene, camera);
      if (moving) schedule();
    };
    function schedule() {
      if (!frame && !lost && !document.hidden) frame = requestAnimationFrame(draw);
    }
    redraw.current = schedule;
    const resize = () => {
      const side = Math.max(1, Math.min(1250, Math.round(host.clientWidth * Math.min(devicePixelRatio, 2))));
      renderer.setSize(side, side, false);
      schedule();
    };
    const ray = new THREE.Raycaster();
    const hit = (e: MouseEvent) => {
      const bounds = el.getBoundingClientRect();
      const pos = new THREE.Vector2((e.clientX - bounds.left) / bounds.width * 2 - 1,
        1 - (e.clientY - bounds.top) / bounds.height * 2);
      ray.setFromCamera(pos, camera);
      return ray.intersectObjects(plates.map(p => p.mesh), false)[0]?.object.userData.slot ?? -1;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      hovered = hit(e);
      tilt = THREE.MathUtils.clamp((e.clientX - el.getBoundingClientRect().left) / host.clientWidth - .5, -.5, .5) * .17;
      el.style.cursor = pattern[hovered] === '1' ? 'pointer' : 'default';
      schedule();
    };
    const leave = () => { hovered = -1; tilt = 0; schedule(); };
    const click = (e: MouseEvent) => {
      const i = hit(e);
      if (pattern[i] === '1') pick.current(i);
    };
    const onLost = (e: Event) => { e.preventDefault(); lost = true; setGpu(false); };
    const onRestored = () => { lost = false; setGpu(true); resize(); };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    el.addEventListener('webglcontextlost', onLost);
    el.addEventListener('webglcontextrestored', onRestored);
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerleave', leave);
    el.addEventListener('click', click);
    reduced.addEventListener('change', schedule);
    document.addEventListener('visibilitychange', schedule);
    resize();
    setGpu(true);
    return () => {
      redraw.current = () => {};
      cancelAnimationFrame(frame);
      observer.disconnect();
      el.removeEventListener('webglcontextlost', onLost);
      el.removeEventListener('webglcontextrestored', onRestored);
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerleave', leave);
      el.removeEventListener('click', click);
      reduced.removeEventListener('change', schedule);
      document.removeEventListener('visibilitychange', schedule);
      const materials = new Set<THREE.Material>();
      const geometries = new Set<THREE.BufferGeometry>();
      scene.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
          geometries.add(obj.geometry);
          materials.add(obj.material);
        }
      });
      ticks.dispose();
      geometries.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
      renderer.dispose();
    };
  }, [pattern, quiet]);

  const slot = slots[selected];
  return (
    <div ref={root} className="time-wheel" role="group" aria-label={bn ? 'সময় বাছুন' : 'Choose a time'}
      data-renderer={gpu && pattern.length <= 6 ? 'three' : 'list'}>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="time-face" aria-live="polite" aria-atomic="true">
        <span>{bn ? 'ঢাকা' : 'DHAKA'}</span>
        <strong>{slot ? shortTime(slot.startsAt,lang) : '—'}</strong>
        <small>{slot ? (bn ? formatTimeDhaka(slot.startsAt, lang).split(' ')[0] + ' · ৩০ মিনিট' : formatTimeDhaka(slot.startsAt, lang).split(' ')[1] + ' · 30 min') : (bn ? 'খালি নেই' : 'Full')}</small>
      </div>
      {slots.map((item,i) => {
        const a = angle(i, slots.length);
        const selectedHere = i === selected;
        return <button key={item.startsAt} type="button" disabled={!item.available}
          aria-label={formatTimeDhaka(item.startsAt,lang) + (item.available ? '' : bn ? ' ব্যস্ত' : ' occupied')}
          aria-pressed={selectedHere} onClick={() => onPick(i)}
          style={{ left: 50 + 29.7 * Math.cos(a) + '%', top: 50 - 29.2 * Math.sin(a) + '%' }}>
          <b>{shortTime(item.startsAt,lang)}</b>
          {!item.available ? <LockKeyhole size={14}/> : selectedHere ? <Check size={16}/> : <i/>}
        </button>;
      })}
    </div>
  );
}
