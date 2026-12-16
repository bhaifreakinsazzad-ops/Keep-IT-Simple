import { animate, createTimeline, cubicBezier, spring, stagger, svg, type JSAnimation } from 'animejs';

export function prefersReducedMotion(explicitReduced: boolean): boolean {
  if (explicitReduced) return true;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

const activeCardTweens = new WeakMap<Element, JSAnimation>();

function runSpring(el: Element, params: Parameters<typeof animate>[1]): JSAnimation {
  const prev = activeCardTweens.get(el);
  if (prev) {
    prev.cancel();
  }
  const anim = animate(el, params);
  activeCardTweens.set(el, anim);
  return anim;
}

function resetTransforms(elements: ArrayLike<Element> | Element | null): void {
  if (!elements) return;
  const list = 'length' in elements ? Array.from(elements) : [elements];
  for (const el of list) {
    const prev = activeCardTweens.get(el);
    if (prev) {
      prev.cancel();
      activeCardTweens.delete(el);
    }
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
  const room = document.querySelector<HTMLElement>('.kis-room');
  const farLayer = room ?? document.querySelector<SVGGElement>('.room-parallax-far');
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
    if (room) return;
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
 * Tactile spring compression on pointer-down before releasing into focus/selection.
 */
export function pressThreadCard(el: HTMLElement, reduced: boolean): void {
  if (prefersReducedMotion(reduced)) return;
  runSpring(el, {
    translateY: -3,
    translateZ: 14,
    scale: 0.985,
    rotateX: -1.2,
    ease: spring({ mass: 0.55, stiffness: 520, damping: 24 }),
  });
}

/**
 * Multi-plane 3D spring physics choreography for correspondence thread cards.
 * - Cancels prior per-element animations so rapid sweeping feels fluid and snappy
 * - Lifts hovered/focused card with tuned underdamped spring physics (+12px Y, +44px Z, +4.2deg Y)
 * - Springs inner card layers (header, status dot, CTA button) slightly forward in micro-Z parallax
 * - Steps sibling cards smoothly back in Z-space (-24px Z) without hiding or clipping
 * - Springs connected Thursday wall slots and assigned owner rows in unison
 */
export function hoverThreadCard(
  root: HTMLElement | null,
  hoveredEl: HTMLElement,
  threadId: string,
  assignedUserId: string | null,
  active: boolean,
  reduced: boolean
): void {
  const innerHeader = hoveredEl.querySelector('.thread-card-header') as HTMLElement | null;
  const innerCta = hoveredEl.querySelector('.thread-card-cta') as HTMLElement | null;

  if (prefersReducedMotion(reduced)) {
    resetTransforms(hoveredEl);
    resetTransforms(innerHeader);
    resetTransforms(innerCta);
    return;
  }

  const allCards = root
    ? (Array.from(root.querySelectorAll('.thread-rail-card')) as HTMLElement[])
    : [];
  const hasAnyFocused = allCards.some((c) => c.dataset.focused === 'true');
  const isSelfFocused = hoveredEl.dataset.focused === 'true';

  // 1. Primary card spring physics — crisp energetic lift on enter, poised settle on leave
  runSpring(hoveredEl, {
    translateY: active ? -5 : isSelfFocused ? -2 : 0,
    translateZ: active ? 44 : isSelfFocused ? 30 : 0,
    rotateY: active ? 2 : isSelfFocused ? 1 : 0,
    rotateX: active ? 1.8 : isSelfFocused ? 0.8 : 0,
    scale: active ? 1.012 : isSelfFocused ? 1.005 : hasAnyFocused ? 0.974 : 1,
    opacity: active ? 1 : isSelfFocused || !hasAnyFocused ? 1 : 0.78,
    ease: active
      ? spring({ mass: 0.72, stiffness: 360, damping: 22, velocity: 1.5 })
      : spring({ mass: 0.9, stiffness: 280, damping: 25 }),
  });

  // Inner layered Z-parallax inside the card (no clipping)
  if (innerHeader) {
    runSpring(innerHeader, {
      translateZ: active ? 10 : isSelfFocused ? 6 : 0,
      translateY: active ? -1.5 : 0,
      ease: spring({ mass: 0.65, stiffness: 390, damping: 22 }),
    });
  }
  if (innerCta) {
    runSpring(innerCta, {
      translateZ: active ? 16 : isSelfFocused ? 10 : 0,
      scale: active ? 1.04 : 1,
      ease: spring({ mass: 0.6, stiffness: 420, damping: 21 }),
    });
  }

  if (!root) return;

  // 2. Sibling thread cards step smoothly back in Z-depth with weighted spring damping
  const siblings = allCards.filter((c) => c.dataset.threadId !== threadId);
  for (const sib of siblings) {
    const isSibFocused = sib.dataset.focused === 'true';
    const sibHeader = sib.querySelector('.thread-card-header') as HTMLElement | null;
    const sibCta = sib.querySelector('.thread-card-cta') as HTMLElement | null;

    runSpring(sib, {
      translateY: active ? (isSibFocused ? -3 : 2) : isSibFocused ? -6 : 0,
      translateZ: active ? -24 : isSibFocused ? 30 : hasAnyFocused ? -20 : 0,
      rotateY: active ? -1.5 : isSibFocused ? 2.4 : 0,
      rotateX: 0,
      scale: active ? 0.972 : isSibFocused ? 1.02 : hasAnyFocused ? 0.974 : 1,
      opacity: active ? 0.74 : isSibFocused || !hasAnyFocused ? 1 : 0.78,
      ease: spring({ mass: 0.88, stiffness: 260, damping: 25 }),
    });
    if (sibHeader) {
      runSpring(sibHeader, {
        translateZ: isSibFocused ? 6 : 0,
        translateY: 0,
        ease: spring({ mass: 0.8, stiffness: 280, damping: 24 }),
      });
    }
    if (sibCta) {
      runSpring(sibCta, {
        translateZ: isSibFocused ? 10 : 0,
        scale: 1,
        ease: spring({ mass: 0.8, stiffness: 280, damping: 24 }),
      });
    }
  }

  // 3. Connected wall open slots spring forward in preview, while 16:00 occupied slot tilts slightly
  const openWallSlots = Array.from(root.querySelectorAll('.wall-slot-open'));
  openWallSlots.forEach((slotEl, idx) => {
    runSpring(slotEl, {
      translateY: active ? -6 : hasAnyFocused ? -6 : 0,
      translateZ: active ? 22 : hasAnyFocused ? 24 : 0,
      scale: active ? 1.03 : hasAnyFocused ? 1.02 : 1,
      delay: active ? idx * 24 : 0,
      ease: spring({ mass: 0.75, stiffness: 330, damping: 22 }),
    });
  });

  const occupiedSlots = Array.from(root.querySelectorAll('.wall-slot-occupied'));
  for (const occEl of occupiedSlots) {
    runSpring(occEl, {
      translateZ: active ? 10 : hasAnyFocused ? 12 : 0,
      rotateX: active ? -3.2 : hasAnyFocused ? -2 : 0,
      ease: spring({ mass: 0.85, stiffness: 290, damping: 24 }),
    });
  }

  // 4. Assigned owner in the Team rail subtly springs toward center desk
  if (assignedUserId) {
    const ownerRow = root.querySelector(
      `.team-workload-item[data-user-id="${assignedUserId}"]`
    ) as HTMLElement | null;
    if (ownerRow) {
      const isFocusedOwner = ownerRow.dataset.focusedOwner === 'true';
      runSpring(ownerRow, {
        translateX: active ? -7 : isFocusedOwner ? -6 : 0,
        translateZ: active ? 24 : isFocusedOwner ? 20 : 0,
        scale: active ? 1.028 : isFocusedOwner ? 1.015 : 1,
        opacity: active || isFocusedOwner || !hasAnyFocused ? 1 : 0.82,
        ease: spring({ mass: 0.7, stiffness: 350, damping: 22 }),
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
  runSpring(el, {
    translateY: active ? -4 : 0,
    translateZ: active ? 18 : isFocusedOwner ? 20 : 0,
    scale: active ? 1.018 : isFocusedOwner ? 1.015 : 1,
    ease: spring({ mass: 0.65, stiffness: 380, damping: 23 }),
  });
}

/**
 * Focus & thread-selection spring choreography (zero CSS masks):
 * - Folds horizontal wall timeline forward toward the desk with spring energy
 * - Locks the selected correspondence card forward (+30px Z) with underdamped spring recoil while receding siblings
 * - Unfolds the focused thread plane with spring bounce and cascades its conflict & message stack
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

  const cardSpring = spring({ mass: 0.78, stiffness: 330, damping: 22 });
  const settleSpring = spring({ mass: 0.88, stiffness: 270, damping: 25 });

  const tl = createTimeline({
    defaults: {
      ease: cardSpring,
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
        ease: settleSpring,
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
        delay: stagger(35),
      },
      30
    );
  }

  if (occupiedSlots.length > 0) {
    tl.add(
      occupiedSlots,
      {
        translateZ: hasFocusedThread ? 12 : 0,
        rotateX: hasFocusedThread ? -2 : 0,
        ease: settleSpring,
      },
      30
    );
  }

  // Left correspondence rail: lock selected card forward with crisp spring, recede siblings
  if (railCards.length > 0) {
    const selectedCard = railCards.find((c) => c.dataset.threadId === focusedThreadId);
    const otherCards = railCards.filter((c) => c.dataset.threadId !== focusedThreadId);

    if (selectedCard) {
      const selHeader = selectedCard.querySelector('.thread-card-header');
      const selCta = selectedCard.querySelector('.thread-card-cta');
      tl.add(
        selectedCard,
        {
          translateY: -6,
          translateZ: 30,
          rotateY: 2.4,
          rotateX: 0.8,
          scale: 1.02,
          opacity: 1,
          ease: spring({ mass: 0.72, stiffness: 360, damping: 21, velocity: 1.2 }),
        },
        0
      );
      if (selHeader) {
        tl.add(selHeader, { translateZ: 6, translateY: -1, ease: cardSpring }, 20);
      }
      if (selCta) {
        tl.add(selCta, { translateZ: 10, scale: 1.02, ease: cardSpring }, 30);
      }
    }
    if (otherCards.length > 0) {
      tl.add(
        otherCards,
        {
          translateY: 0,
          translateZ: hasFocusedThread ? -20 : 0,
          rotateY: hasFocusedThread ? -1.1 : 0,
          rotateX: 0,
          scale: hasFocusedThread ? 0.974 : 1,
          opacity: hasFocusedThread ? 0.78 : 1,
          ease: settleSpring,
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
        ease: settleSpring,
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
          ease: cardSpring,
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
          ease: spring({ bounce: 0.24, duration: 390 }),
        },
        25
      );

      const msgNodes = threadEl.querySelectorAll('.thread-cascade-item');
      if (msgNodes.length > 0) {
        tl.add(
          msgNodes,
          {
            opacity: [0, 1],
            translateX: [-16, 0],
            translateZ: [-28, 8],
            delay: stagger(45),
            ease: cardSpring,
          },
          95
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
            delay: stagger(55),
            ease: spring({ bounce: 0.3, duration: 340 }),
          },
          130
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
        ease: cardSpring,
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
          ease: isOwner ? cardSpring : settleSpring,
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
