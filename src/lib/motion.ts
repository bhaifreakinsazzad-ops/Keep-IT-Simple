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
      duration: 460,
    },
  });

  const lightRays = root.querySelectorAll('.room-light-ray');
  if (lightRays.length > 0) {
    tl.add(
      svg.createDrawable(lightRays),
      {
        draw: ['0 0', '0 1'],
        opacity: [0, 0.72],
        duration: 620,
        delay: stagger(70),
      },
      0
    );
  }

  const wallSlots = root.querySelectorAll('.wall-slot-node');
  if (wallSlots.length > 0) {
    tl.add(
      wallSlots,
      {
        opacity: [0, 1],
        translateY: [-14, 0],
        translateZ: [-36, 0],
        scale: [0.96, 1],
        delay: stagger(38),
        duration: 340,
      },
      80
    );
  }

  const spatialPlanes = root.querySelectorAll('.desk-spatial-plane');
  if (spatialPlanes.length > 0) {
    tl.add(
      spatialPlanes,
      {
        opacity: [0, 1],
        translateY: [20, 0],
        translateZ: [-48, 0],
        rotateX: [3, 0],
        delay: stagger(65),
        duration: 420,
      },
      120
    );
  }
}

/**
 * Multi-plane hover choreography for correspondence thread cards (<= 140ms).
 * Lifts the hovered card +8px in Y and +22px in Z, tilts subtly toward the desk,
 * steps sibling cards calmly back in depth, and nudges connected wall slots & owner row.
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

  // 1. Primary hovered card elevation & subtle 3D lean toward the work surface
  animate(hoveredEl, {
    translateY: active ? -8 : isSelfFocused ? -4 : 0,
    translateZ: active ? 22 : isSelfFocused ? 18 : 0,
    rotateY: active ? 1.8 : isSelfFocused ? 1.5 : 0,
    scale: active ? 1.016 : isSelfFocused ? 1.015 : hasAnyFocused ? 0.985 : 1,
    opacity: active ? 1 : isSelfFocused || !hasAnyFocused ? 1 : 0.78,
    duration: active ? 130 : 160,
    ease: cubicBezier(0.16, 1, 0.3, 1),
  });

  if (!root) return;

  // 2. Sibling thread cards step calmly back in Z-depth without hiding or clipping
  const siblings = allCards.filter((c) => c.dataset.threadId !== threadId);
  for (const sib of siblings) {
    const isSibFocused = sib.dataset.focused === 'true';
    animate(sib, {
      translateY: active ? (isSibFocused ? -2 : 0) : isSibFocused ? -4 : 0,
      translateZ: active ? -12 : isSibFocused ? 18 : hasAnyFocused ? -14 : 0,
      rotateY: active ? 0 : isSibFocused ? 1.5 : 0,
      scale: active ? 0.986 : isSibFocused ? 1.015 : hasAnyFocused ? 0.985 : 1,
      opacity: active ? 0.82 : isSibFocused || !hasAnyFocused ? 1 : 0.78,
      duration: 140,
      ease: cubicBezier(0.16, 1, 0.3, 1),
    });
  }

  // 3. Connected wall open slots give a subtle spatial preview nod
  const openWallSlots = root.querySelectorAll('.wall-slot-open');
  if (openWallSlots.length > 0) {
    animate(openWallSlots, {
      translateY: active ? -3 : hasAnyFocused ? -5 : 0,
      translateZ: active ? 12 : hasAnyFocused ? 16 : 0,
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
        translateX: active ? -4 : isFocusedOwner ? -4 : 0,
        translateZ: active ? 14 : isFocusedOwner ? 14 : 0,
        scale: active ? 1.015 : 1,
        opacity: active || isFocusedOwner || !hasAnyFocused ? 1 : 0.84,
        duration: 130,
        ease: cubicBezier(0.16, 1, 0.3, 1),
      });
    }
  }
}

/**
 * Crisp micro-elevation for active desk items (tasks, team rows, wall slots, proposal card).
 */
export function hoverDeskItem(el: HTMLElement, active: boolean, reduced: boolean): void {
  if (prefersReducedMotion(reduced)) {
    resetTransforms(el);
    return;
  }
  const isFocusedOwner = el.dataset.focusedOwner === 'true';
  animate(el, {
    translateY: active ? -3 : 0,
    translateZ: active ? 12 : isFocusedOwner ? 14 : 0,
    scale: active ? 1.012 : 1,
    duration: 115,
    ease: cubicBezier(0.16, 1, 0.3, 1),
  });
}

/**
 * Focus & thread-selection choreography (260-350ms, zero CSS masks):
 * - Unfolds the focused thread plane and cascades its conflict & message stack in depth
 * - Tilts the horizontal wall timeline toward the desk and elevates open slots
 * - Locks the selected correspondence card forward while dimming siblings subtly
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

  // Wall timeline folds softly forward when scheduling context is needed
  if (wallEl) {
    tl.add(
      wallEl,
      {
        translateZ: hasFocusedThread ? 28 : 0,
        translateY: hasFocusedThread ? 4 : 0,
        rotateX: hasFocusedThread ? -1.4 : 0,
        scale: hasFocusedThread ? 1.015 : 1,
        duration: 310,
      },
      0
    );
  }

  if (openWallSlots.length > 0) {
    tl.add(
      openWallSlots,
      {
        translateY: hasFocusedThread ? -5 : 0,
        translateZ: hasFocusedThread ? 16 : 0,
        delay: stagger(35),
        duration: 280,
      },
      40
    );
  }

  // Left correspondence rail: lock selected card forward, step others gently back
  if (railCards.length > 0) {
    const selectedCard = railCards.find((c) => c.dataset.threadId === focusedThreadId);
    const otherCards = railCards.filter((c) => c.dataset.threadId !== focusedThreadId);

    if (selectedCard) {
      tl.add(
        selectedCard,
        {
          translateY: -4,
          translateZ: 18,
          rotateY: 1.5,
          scale: 1.015,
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
          translateZ: hasFocusedThread ? -14 : 0,
          rotateY: 0,
          scale: hasFocusedThread ? 0.985 : 1,
          opacity: hasFocusedThread ? 0.78 : 1,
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
        translateZ: hasFocusedThread ? 10 : 0,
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
          translateY: [-10, 0],
          translateZ: [-14, 6],
          duration: 240,
        },
        20
      );
    }

    if (threadEl) {
      tl.add(
        threadEl,
        {
          opacity: [0.15, 1],
          translateY: [18, 0],
          translateZ: [-36, 14],
          rotateX: [3.5, 0],
          scale: [0.98, 1],
          duration: 330,
          ease: spring({ bounce: 0.18, duration: 360 }),
        },
        30
      );

      const msgNodes = threadEl.querySelectorAll('.thread-cascade-item');
      if (msgNodes.length > 0) {
        tl.add(
          msgNodes,
          {
            opacity: [0, 1],
            translateX: [-12, 0],
            translateZ: [-18, 0],
            delay: stagger(45),
            duration: 260,
          },
          110
        );
      }

      const slotBtns = threadEl.querySelectorAll('.thread-action-btn');
      if (slotBtns.length > 0) {
        tl.add(
          slotBtns,
          {
            opacity: [0, 1],
            scale: [0.92, 1],
            translateZ: [-10, 8],
            delay: stagger(55),
            duration: 260,
            ease: spring({ bounce: 0.24, duration: 320 }),
          },
          140
        );
      }
    }
  } else if (proposalEl) {
    // Returning to saved Launch proposal draft: glide paper surface smoothly forward
    tl.add(
      proposalEl,
      {
        opacity: [0.55, 1],
        translateY: [10, 0],
        translateZ: [-20, 4],
        scale: [0.985, 1],
        duration: 290,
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
          translateX: isOwner ? -4 : 0,
          translateZ: isOwner ? 14 : 0,
          opacity: hasFocusedThread && !isOwner ? 0.84 : 1,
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
    translateY: [14, 0],
    translateZ: [-24, 0],
    rotateX: [2.5, 0],
    delay: stagger(45),
    duration: 300,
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
    translateZ: [-35, 0],
    duration: 300,
    ease: cubicBezier(0.16, 1, 0.3, 1),
  });
}
