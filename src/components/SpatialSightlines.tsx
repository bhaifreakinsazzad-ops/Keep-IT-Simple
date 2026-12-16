import { useEffect, useRef, useState } from 'react';
import { animate, cubicBezier, svg } from 'animejs';

interface SpatialSightlinesProps {
  stageEl: HTMLElement | null;
  activeThreadId: string | null;
  activeAssignedUserId: string | null;
  reducedMotion: boolean;
}

interface SightlinePaths {
  width: number;
  height: number;
  openPaths: string[];
  conflictPath: string | null;
  ownerPath: string | null;
  anchors: Array<{ x: number; y: number; tone: 'teal' | 'amber' }>;
}

export function SpatialSightlines({
  stageEl,
  activeThreadId,
  activeAssignedUserId,
  reducedMotion,
}: SpatialSightlinesProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [paths, setPaths] = useState<SightlinePaths | null>(null);

  useEffect(() => {
    if (!stageEl || !activeThreadId || reducedMotion) {
      setPaths(null);
      return;
    }

    const compute = () => {
      const scene = stageEl.querySelector('.kis-scene');
      const work = stageEl.querySelector('.center-work-plane')?.getBoundingClientRect();
      const wall = stageEl.querySelector('.wall-timeline-plane')?.getBoundingClientRect();
      if (!scene || !work || !wall || !wall.width || window.innerWidth < 1024) {
        setPaths(null);
        return;
      }
      const stageRect = scene.getBoundingClientRect();
      const cardEl = stageEl.querySelector(
        `.thread-rail-card[data-thread-id="${activeThreadId}"]`
      ) as HTMLElement | null;
      if (!cardEl || stageRect.width < 960) {
        setPaths(null);
        return;
      }

      const cardRect = cardEl.getBoundingClientRect();
      const startX = cardRect.right - stageRect.left - 4;
      const startY = cardRect.top - stageRect.top + cardRect.height * 0.45;

      const anchors: SightlinePaths['anchors'] = [{ x: startX, y: startY, tone: 'teal' }];
      const openPaths: string[] = [];
      let conflictPath: string | null = null;
      let ownerPath: string | null = null;

      // Keep connections in the gutters so no line crosses the message or draft.
      const gap = (work.top - wall.bottom) / 2;
      const lane = work.top - stageRect.top - gap;
      const left = work.left - stageRect.left - gap;
      const right = work.right - stageRect.left + gap;
      const route = (x: number, y: number, offset: number) => {
        const top = lane + offset;
        return `M ${startX} ${startY} H ${left - 6} q 6 0 6 -6 V ${top + 6} q 0 -6 6 -6 H ${x - 6} Q ${x} ${top} ${x} ${top - 6} V ${y}`;
      };
      const slots = Array.from(stageEl.querySelectorAll('.wall-slot-node'));
      const busy = slots.findIndex(slot => slot.classList.contains('wall-slot-occupied'));
      const options = slots.slice(busy + 1).filter(slot => slot.classList.contains('wall-slot-open'));
      const selected = options.find(slot => slot.getAttribute('aria-pressed') === 'true');
      const targets = selected ? [selected] : options.slice(0, 2);
      if (busy >= 0) targets.unshift(slots[busy]);
      for (const slot of targets) {
        const rect = slot.getBoundingClientRect();
        const x = rect.left + rect.width / 2 - stageRect.left;
        const y = rect.bottom - stageRect.top;
        const occupied = slot === slots[busy];
        if (occupied) conflictPath = route(x, y, -4);
        else openPaths.push(route(x, y, 0));
        anchors.push({ x, y, tone: occupied ? 'amber' : 'teal' });
      }
      if (activeAssignedUserId) {
        const owner = stageEl.querySelector(
          `.team-workload-item[data-user-id="${activeAssignedUserId}"]`
        )?.getBoundingClientRect();
        if (owner) {
          const x = owner.left - stageRect.left;
          const y = owner.top - stageRect.top + owner.height / 2;
          ownerPath = `M ${startX} ${startY} H ${left - 6} q 6 0 6 -6 V ${lane + 10} q 0 -6 6 -6 H ${right - 6} q 6 0 6 6 V ${y - 6} q 0 6 6 6 H ${x}`;
          anchors.push({ x, y, tone: 'teal' });
        }
      }

      setPaths({
        width: stageRect.width,
        height: stageRect.height,
        openPaths,
        conflictPath,
        ownerPath,
        anchors,
      });
    };

    const rafId = window.requestAnimationFrame(compute);
    const settleId = window.setTimeout(compute, 220);
    const observer = new ResizeObserver(compute);
    observer.observe(stageEl);
    const timeline = stageEl.querySelector('.wall-timeline-plane');
    if (timeline) observer.observe(timeline);
    const selection = new MutationObserver(compute);
    if (timeline) selection.observe(timeline, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
    window.addEventListener('resize', compute);
    return () => {
      observer.disconnect();
      selection.disconnect();
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleId);
      window.removeEventListener('resize', compute);
    };
  }, [stageEl, activeThreadId, activeAssignedUserId, reducedMotion]);

  // Animate newly computed sightlines using anime.js v5 svg.createDrawable (zero CSS masks)
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || !paths || reducedMotion) return;

    const rayNodes = svgEl.querySelectorAll('.sightline-ray');
    if (rayNodes.length > 0) {
      animate(svg.createDrawable(rayNodes), {
        draw: ['0 0', '0 1'],
        opacity: [0, 0.72],
        duration: 280,
        ease: cubicBezier(0.16, 1, 0.3, 1),
      });
    }

    const dotNodes = svgEl.querySelectorAll('.sightline-anchor');
    if (dotNodes.length > 0) {
      animate(dotNodes, {
        scale: [0.3, 1],
        opacity: [0, 0.9],
        duration: 240,
        ease: cubicBezier(0.16, 1, 0.3, 1),
      });
    }
  }, [paths, reducedMotion]);

  if (!paths || reducedMotion) return null;

  return (
    <svg
      ref={svgRef}
      aria-hidden="true"
      width={paths.width}
      height={paths.height}
      viewBox={`0 0 ${paths.width} ${paths.height}`}
      className="pointer-events-none absolute inset-0 z-20 hidden overflow-visible lg:block"
      fill="none"
    >
      {paths.conflictPath && (
        <path
          d={paths.conflictPath}
          className="sightline-ray"
          stroke="#8A460C"
          strokeWidth="1.75"
          strokeDasharray="5 5"
          strokeLinecap="round"
        />
      )}

      {paths.openPaths.map((d, idx) => (
        <path
          key={`open-${idx}`}
          d={d}
          className="sightline-ray"
          stroke="#006456"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      ))}

      {paths.ownerPath && (
        <path
          d={paths.ownerPath}
          className="sightline-ray"
          stroke="#006456"
          strokeOpacity="0.45"
          strokeWidth="1.35"
          strokeDasharray="3 4"
          strokeLinecap="round"
        />
      )}

      {paths.anchors.map((pt, idx) => (
        <circle
          key={`pt-${idx}`}
          cx={pt.x}
          cy={pt.y}
          r={idx === 0 ? 4.5 : 3.75}
          fill={pt.tone === 'amber' ? '#8A460C' : '#006456'}
          stroke="#FBF8F1"
          strokeWidth="1.5"
          className="sightline-anchor"
        />
      ))}
    </svg>
  );
}
