import { animate, createTimeline, cubicBezier, spring, stagger, svg } from 'animejs';

export function prefersReducedMotion(explicitReduced: boolean): boolean {
  if (explicitReduced) return true;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

function resetTransforms(elements: ArrayLike<Element> | Element | null): void {
  if (!elements) return;
  const list = 'length' in elements ? Array.from(elements) : [elements];
  for (const el of list) {
    const htmlEl = el as HTMLElement;
    htmlEl.style.transform = '';
    htmlEl.style.opacity = '';
  }
}

/**
 * Unmasked spatial room & desk entrance using anime.js v5.
 * Zero CSS masks or clip-paths: layers glide openly through Z-space and Y-elevation.
 */
export function runRoomEntrance(root: HTMLElement | null, reduced: boolean): void {
  if (!root || prefersReducedMotion(reduced)) return;

  const tl = createTimeline({
    defaults: {
      ease: cubicBezier(0.16, 1, 0.3, 1),
      duration: 500,
    },
  });

  const lightRays = document.querySelectorAll('.room-light-ray');
  if (lightRays.length > 0) {
    tl.add(
      svg.createDrawable(lightRays),
      {
        draw: ['0 0', '0 1'],
        opacity: [0, 0.85],
        duration: 700,
        delay: stagger(90),
      },
      0
    );
  }

  const wallPlane = root.querySelector('.wall-timeline-plane');
  if (wallPlane) {
    tl.add(
      wallPlane,
      {
        opacity: [0, 1],
        translateY: [-22, 0],
        translateZ: [-64, 0],
        rotateX: [4, 0],
        duration: 460,
      },
      40
    );
  }

  const wallSlots = root.querySelectorAll('.wall-slot-node');
  if (wallSlots.length > 0) {
    tl.add(
      wallSlots,
      {
        opacity: [0, 1],
        translateY: [-16, 0],
        translateZ: [-42, 0],
        scale: [0.94, 1],
        delay: stagger(42),
        duration: 360,
      },
      110
    );
  }

  const spatialPlanes = root.querySelectorAll('.desk-spatial-plane');
  if (spatialPlanes.length > 0) {
    tl.add(
      spatialPlanes,
      {
        opacity: [0, 1],
        translateY: [28, 0],
        translateZ: [-72, 0],
        rotateX: [4.5, 0],
        delay: stagger(75),
        duration: 460,
      },
      140
    );
  }
}

/**
 * Subtle, bounded pointer parallax across the unmasked morning room backdrop layers.
 * Automatically disables on touch/reduced motion and stops immediately when idle.
 */
export function bindRoomParallax(stageEl: HTMLElement | null, reduced: boolean): () => void {
  if (!stageEl || typeof window === 'undefined') return () => {};
  const farLayer = document.querySelector('.room-parallax-far') as SVGGElement | null;
  const midLayer = document.querySelector('.room-parallax-mid') as SVGGElement | null;
  const deskLayer = document.querySelector('.room-parallax-desk') as SVGGElement | null;

  if (prefersReducedMotion(reduced)) {
    resetTransforms(farLayer);
    resetTransforms(midLayer);
    resetTransforms(deskLayer);
    return () => {};
  }

  let rafPending = false;
  let lastNx = 0;
  let lastNy = 0;

  const applyParallax = () => {
    rafPending = false;
    if (farLayer) {
      animate(farLayer, {
        translateX: lastNx * -5,
        translateY: lastNy * -3,
        duration: 280,
        ease: cubicBezier(0.16, 1, 0.3, 1),
      });
    }
    if (midLayer) {
      animate(midLayer, {
        translateX: lastNx * -9,
        translateY: lastNy * -5,
        duration: 240,
        ease: cubicBezier(0.16, 1, 0.3, 1),
      });
    }
    if (deskLayer) {
      animate(deskLayer, {
        translateX: lastNx * 7,
        translateY: lastNy * 4,
        duration: 220,
        ease: cubicBezier(0.16, 1, 0.3, 1),
      });
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    lastNx = Math.max(-1, Math.min(1, (e.clientX / window.innerWidth - 0.5) * 2));
    lastNy = Math.max(-1, Math.min(1, (e.clientY / window.innerHeight - 0.5) * 2));
    if (!rafPending) {
      rafPending = true;
      window.requestAnimationFrame(applyParallax);
    }
  };

  const onPointerLeave = () => {
    lastNx = 0;
    lastNy = 0;
    applyParallax();
  };

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', onPointerLeave);
  return () => {
    window.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerleave', onPointerLeave);
  };
}

/**
 * Multi-plane 3D hover choreography for correspondence thread cards (<= 140ms).
 * - Lifts the hovered card +10px in Y and +38px in Z with subtle 3D lean toward the desk
 * - Steps sibling cards cleanly back in depth (-22px Z) without hiding or clipping
 * - Elevates open wall slots (+20px Z) and spotlights the conflicting 16:00 wall slot
 * - Steps the assigned team owner row forward in the right rail
 */
export function hoverThreadCard(
  root: HTMLElement | null,
  hoveredEl: HTMLElement,
  threadId: string,
  assignedUserId: string | null,
  active: boolean,
  reduced: boolean
): void {
  if (prefersReducedMotion(reduced)) {
    resetTransforms(hoveredEl);
    return;
  }

  const allCards = root
    ? (Array.from(root.querySelectorAll('.thread-rail-card')) as HTMLElement[])
    : [];
  const hasAnyFocused = allCards.some((c) => c.dataset.focused === 'true');
  const isSelfFocused = hoveredEl.dataset.focused === 'true';

  // 1. Primary hovered card elevation & true 3D lean toward the center work surface
  animate(hoveredEl, {
    translateY: active ? -10 : isSelfFocused ? -5 : 0,
    translateZ: active ? 38 : isSelfFocused ? 28 : 0,
    rotateY: active ? 3.2 : isSelfFocused ? 2.2 : 0,
    rotateX: active ? 1.4 : isSelfFocused ? 0.6 : 0,
    scale: active ? 1.024 : isSelfFocused ? 1.018 : hasAnyFocused ? 0.976 : 1,
    opacity: active ? 1 : isSelfFocused || !hasAnyFocused ? 1 : 0.76,
    duration: active ? 130 : 170,
    ease: cubicBezier(0.16, 1, 0.3, 1),
  });

  if (!root) return;

  // 2. Sibling thread cards step calmly back in Z-depth without hiding or clipping
  const siblings = allCards.filter((c) => c.dataset.threadId !== threadId);
  for (const sib of siblings) {
    const isSibFocused = sib.dataset.focused === 'true';
    animate(sib, {
      translateY: active ? (isSibFocused ? -3 : 2) : isSibFocused ? -5 : 0,
      translateZ: active ? -22 : isSibFocused ? 28 : hasAnyFocused ? -20 : 0,
      rotateY: active ? -1.2 : isSibFocused ? 2.2 : 0,
      scale: active ? 0.974 : isSibFocused ? 1.018 : hasAnyFocused ? 0.976 : 1,
      opacity: active ? 0.74 : isSibFocused || !hasAnyFocused ? 1 : 0.76,
      duration: 140,
      ease: cubicBezier(0.16, 1, 0.3, 1),
    });
  }

  // 3. Connected wall open slots lift forward in preview, while 16:00 occupied slot tilts slightly
  const openWallSlots = root.querySelectorAll('.wall-slot-open');
  if (openWallSlots.length > 0) {
    animate(openWallSlots, {
      translateY: active ? -5 : hasAnyFocused ? -6 : 0,
      translateZ: active ? 20 : hasAnyFocused ? 24 : 0,
      scale: active ? 1.025 : hasAnyFocused ? 1.02 : 1,
      duration: 140,
      ease: cubicBezier(0.16, 1, 0.3, 1),
    });
  }

  const occupiedSlots = root.querySelectorAll('.wall-slot-occupied');
  if (occupiedSlots.length > 0) {
    animate(occupiedSlots, {
      translateZ: active ? 10 : hasAnyFocused ? 12 : 0,
      rotateX: active ? -3 : hasAnyFocused ? -2 : 0,
      duration: 140,
      ease: cubicBezier(0.16, 1, 0.3, 1),
    });
  }

  // 4. Assigned owner in the Team rail subtly steps forward
  if (assignedUserId) {
    const ownerRow = root.querySelector(
      `.team-workload-item[data-user-id="${assignedUserId}"]`
    ) as HTMLElement | null;
    if (ownerRow) {
      const isFocusedOwner = ownerRow.dataset.focusedOwner === 'true';
      animate(ownerRow, {
        translateX: active ? -6 : isFocusedOwner ? -6 : 0,
        translateZ: active ? 22 : isFocusedOwner ? 20 : 0,
        scale: active ? 1.022 : 1,
        opacity: active || isFocusedOwner || !hasAnyFocused ? 1 : 0.82,
        duration: 130,
        ease: cubicBezier(0.16, 1, 0.3, 1),
      });
    }
  }
}

/**
 * Crisp micro-elevation for active desk items (tasks, team rows, wall slots, action buttons).
 */
export function hoverDeskItem(el: HTMLElement, active: boolean, reduced: boolean): void {
  if (prefersReducedMotion(reduced)) {
    resetTransforms(el);
    return;
  }
  const isFocusedOwner = el.dataset.focusedOwner === 'true';
  animate(el, {
    translateY: active ? -4 : 0,
    translateZ: active ? 18 : isFocusedOwner ? 20 : 0,
    scale: active ? 1.016 : 1,
    duration: 115,
    ease: cubicBezier(0.16, 1, 0.3, 1),
  });
}

/**
 * Focus & thread-selection choreography (260-350ms, zero CSS masks):
 * - Tilts the horizontal wall timeline toward the desk and elevates open slots + occupied 16:00 context
 * - Locks the selected correspondence card forward (+28px Z) while receding siblings (-20px Z)
 * - Unfolds the focused thread plane with spring depth and cascades its conflict & message stack
 * - Reverses smoothly and brings the saved draft card forward on return
 */
export function runFocusUnfold(
  root: HTMLElement | null,
  focusedThreadId: string | null,
  assignedUserId: string | null,
  reduced: boolean
): void {
  if (!root) return;
  const hasFocusedThread = Boolean(focusedThreadId);
  const wallEl = root.querySelector('.wall-timeline-plane');
  const openWallSlots = root.querySelectorAll('.wall-slot-open');
  const occupiedSlots = root.querySelectorAll('.wall-slot-occupied');
  const centerEl = root.querySelector('.center-work-plane');
  const threadEl = root.querySelector('.focused-thread-plane');
  const returnTabEl = root.querySelector('.return-draft-tab');
  const proposalEl = root.querySelector('.proposal-editor-card');
  const railCards = Array.from(root.querySelectorAll('.thread-rail-card')) as HTMLElement[];
  const teamItems = Array.from(root.querySelectorAll('.team-workload-item')) as HTMLElement[];
  const taskItems = root.querySelectorAll('.desk-task-item');
  const cascadeItems = root.querySelectorAll('.thread-cascade-item, .thread-action-btn');

  if (prefersReducedMotion(reduced)) {
    resetTransforms(wallEl);
    resetTransforms(openWallSlots);
    resetTransforms(occupiedSlots);
    resetTransforms(centerEl);
    resetTransforms(threadEl);
    resetTransforms(returnTabEl);
    resetTransforms(proposalEl);
    resetTransforms(railCards);
    resetTransforms(teamItems);
    resetTransforms(taskItems);
    resetTransforms(cascadeItems);
    return;
  }

  const tl = createTimeline({
    defaults: {
      ease: cubicBezier(0.16, 1, 0.3, 1),
    },
  });

  // Wall timeline folds forward toward the desk when scheduling context is active
  if (wallEl) {
    tl.add(
      wallEl,
      {
        translateZ: hasFocusedThread ? 36 : 0,
        translateY: hasFocusedThread ? 6 : 0,
        rotateX: hasFocusedThread ? -3.2 : 0,
        scale: hasFocusedThread ? 1.018 : 1,
        duration: 320,
      },
      0
    );
  }

  if (openWallSlots.length > 0) {
    tl.add(
      openWallSlots,
      {
        translateY: hasFocusedThread ? -6 : 0,
        translateZ: hasFocusedThread ? 24 : 0,
        scale: hasFocusedThread ? 1.02 : 1,
        delay: stagger(40),
        duration: 280,
      },
      35
    );
  }

  if (occupiedSlots.length > 0) {
    tl.add(
      occupiedSlots,
      {
        translateZ: hasFocusedThread ? 12 : 0,
        rotateX: hasFocusedThread ? -2 : 0,
        duration: 280,
      },
      35
    );
  }

  // Left correspondence rail: lock selected card forward, recede siblings smoothly
  if (railCards.length > 0) {
    const selectedCard = railCards.find((c) => c.dataset.threadId === focusedThreadId);
    const otherCards = railCards.filter((c) => c.dataset.threadId !== focusedThreadId);

    if (selectedCard) {
      tl.add(
        selectedCard,
        {
          translateY: -5,
          translateZ: 28,
          rotateY: 2.2,
          rotateX: 0.6,
          scale: 1.018,
          opacity: 1,
          duration: 280,
        },
        0
      );
    }
    if (otherCards.length > 0) {
      tl.add(
        otherCards,
        {
          translateY: 0,
          translateZ: hasFocusedThread ? -20 : 0,
          rotateY: hasFocusedThread ? -1 : 0,
          rotateX: 0,
          scale: hasFocusedThread ? 0.976 : 1,
          opacity: hasFocusedThread ? 0.76 : 1,
          duration: 260,
        },
        0
      );
    }
  }

  // Center work surface depth shift
  if (centerEl) {
    tl.add(
      centerEl,
      {
        translateZ: hasFocusedThread ? 18 : 0,
        duration: 290,
      },
      0
    );
  }

  if (hasFocusedThread) {
    if (returnTabEl) {
      tl.add(
        returnTabEl,
        {
          opacity: [0, 1],
          translateY: [-14, 0],
          translateZ: [-24, 10],
          duration: 250,
        },
        20
      );
    }

    if (threadEl) {
      tl.add(
        threadEl,
        {
          opacity: [0.1, 1],
          translateY: [24, 0],
          translateZ: [-64, 24],
          rotateX: [7, 0],
          scale: [0.96, 1],
          duration: 350,
          ease: spring({ bounce: 0.2, duration: 380 }),
        },
        30
      );

      const msgNodes = threadEl.querySelectorAll('.thread-cascade-item');
      if (msgNodes.length > 0) {
        tl.add(
          msgNodes,
          {
            opacity: [0, 1],
            translateX: [-16, 0],
            translateZ: [-28, 8],
            delay: stagger(50),
            duration: 270,
          },
          105
        );
      }

      const slotBtns = threadEl.querySelectorAll('.thread-action-btn');
      if (slotBtns.length > 0) {
        tl.add(
          slotBtns,
          {
            opacity: [0, 1],
            scale: [0.9, 1],
            translateZ: [-14, 12],
            delay: stagger(60),
            duration: 280,
            ease: spring({ bounce: 0.28, duration: 340 }),
          },
          140
        );
      }
    }
  } else if (proposalEl) {
    // Returning to saved Launch proposal draft: glide warm-paper surface smoothly forward
    tl.add(
      proposalEl,
      {
        opacity: [0.45, 1],
        translateY: [16, 0],
        translateZ: [-36, 8],
        rotateX: [3, 0],
        scale: [0.978, 1],
        duration: 310,
      },
      30
    );
  }

  // Right rail team spotlight
  if (teamItems.length > 0) {
    for (const item of teamItems) {
      const isOwner = Boolean(hasFocusedThread && assignedUserId && item.dataset.userId === assignedUserId);
      tl.add(
        item,
        {
          translateX: isOwner ? -6 : 0,
          translateZ: isOwner ? 20 : 0,
          scale: isOwner ? 1.015 : 1,
          opacity: hasFocusedThread && !isOwner ? 0.82 : 1,
          duration: 250,
        },
        40
      );
    }
  }
}

/**
 * Unfolds Synthetic Intelligence plan & evidence cards openly in space.
 */
export function runProposalReveal(container: HTMLElement | null, reduced: boolean): void {
  if (!container || prefersReducedMotion(reduced)) return;
  const items = container.querySelectorAll('.proposal-unfold-item');
  if (items.length === 0) return;
  animate(items, {
    opacity: [0, 1],
    translateY: [18, 0],
    translateZ: [-36, 0],
    rotateX: [4, 0],
    delay: stagger(50),
    duration: 320,
    ease: cubicBezier(0.16, 1, 0.3, 1),
  });
}

/**
 * Zoom transition across Desk -> Team Workload -> Riverlight Agency.
 */
export function runZoomScaleShift(container: HTMLElement | null, reduced: boolean): void {
  if (!container || prefersReducedMotion(reduced)) return;
  animate(container, {
    opacity: [0.35, 1],
    scale: [0.97, 1],
    translateZ: [-40, 0],
    duration: 300,
    ease: cubicBezier(0.16, 1, 0.3, 1),
  });
}
