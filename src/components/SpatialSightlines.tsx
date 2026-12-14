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
      const stageRect = stageEl.getBoundingClientRect();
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

      // Connect to occupied 16:00 wall slot (amber warning ray)
      const occupiedEl = stageEl.querySelector('.wall-slot-occupied') as HTMLElement | null;
      if (occupiedEl) {
        const r = occupiedEl.getBoundingClientRect();
        const endX = r.left - stageRect.left + r.width * 0.5;
        const endY = r.bottom - stageRect.top - 2;
        const ctrl1X = startX + (endX - startX) * 0.35;
        const ctrl1Y = startY - 70;
        const ctrl2X = endX - 30;
        const ctrl2Y = endY + 55;
        conflictPath = `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${ctrl1X.toFixed(1)} ${ctrl1Y.toFixed(1)}, ${ctrl2X.toFixed(1)} ${ctrl2Y.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`;
        anchors.push({ x: endX, y: endY, tone: 'amber' });
      }

      // Connect to open 16:30 / 17:00 slots (teal solution rays)
      const openEls = Array.from(stageEl.querySelectorAll('.wall-slot-open')) as HTMLElement[];
      for (const slotEl of openEls.slice(0, 2)) {
        const r = slotEl.getBoundingClientRect();
        const endX = r.left - stageRect.left + r.width * 0.5;
        const endY = r.bottom - stageRect.top - 2;
        const ctrl1X = startX + (endX - startX) * 0.38;
        const ctrl1Y = startY - 58;
        const ctrl2X = endX - 24;
        const ctrl2Y = endY + 46;
        openPaths.push(
          `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${ctrl1X.toFixed(1)} ${ctrl1Y.toFixed(1)}, ${ctrl2X.toFixed(1)} ${ctrl2Y.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`
        );
        anchors.push({ x: endX, y: endY, tone: 'teal' });
      }

      // Connect across desk to assigned team owner in right rail
      if (activeAssignedUserId) {
        const ownerEl = stageEl.querySelector(
          `.team-workload-item[data-user-id="${activeAssignedUserId}"]`
        ) as HTMLElement | null;
        if (ownerEl) {
          const r = ownerEl.getBoundingClientRect();
          const endX = r.left - stageRect.left + 4;
          const endY = r.top - stageRect.top + r.height * 0.5;
          const midX = (startX + endX) * 0.5;
          const arcY = Math.min(startY, endY) - 28;
          ownerPath = `M ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${midX.toFixed(1)} ${arcY.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`;
          anchors.push({ x: endX, y: endY, tone: 'teal' });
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
    window.addEventListener('resize', compute);
    return () => {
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
