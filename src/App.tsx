import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  ArrowLeft, ArrowUp, ChevronRight, SlidersHorizontal, Users, Sun, PanelLeft, Maximize2, Minimize2,
  Box,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Cloud,
  Inbox,
  Layers,
  List,
  RotateCcw,
  Search,
  Sparkles,
  UserCheck,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AvailabilitySlot,
  DeskPayload,
  Language,
  Offer,
  ProposalPlan,
  ThreadSummary,
} from './shared/types.ts';
import {
  ApiError,
  cancelBookingApi,
  completeOnboardingStepApi,
  createOfferApi,
  createOfficeApi,
  fetchDesk,
  fetchSession,
  generateProposalApi,
  resetDemoApi,
  respondSimulatorOfferApi,
  saveDeskStateApi,
  spawnCompetingOfferApi,
  toggleMemberApi,
  toggleRuleApi,
  toggleTaskApi,
  type SessionData,
} from './lib/api.ts';
import { subscribeCloudAuth } from './lib/firebase.ts';
import { formatMoney, formatTimeDhaka, t } from './lib/i18n.ts';
import {
  bindRoomParallax,
  hoverDeskItem,
  hoverThreadCard,
  pressThreadCard,
  runFocusUnfold,
  runRoomEntrance,
} from './lib/motion.ts';
import {
  isSoundEnabled,
  playBookingConfirmedSound,
  playBookingConflictSound,
  playOfferSentSound,
  playThreadHoverSound,
  playThreadReturnSound,
  playThreadSelectSound,
  setSoundEnabled,
} from './lib/audioFeedback.ts';
import { AgencyPortfolioView } from './components/AgencyPortfolioView.tsx';
import { CleanOfficeOnboarding } from './components/CleanOfficeOnboarding.tsx';
import { CommandPaletteModal } from './components/CommandPaletteModal.tsx';
import { DemoSimulatorDrawer } from './components/DemoSimulatorDrawer.tsx';
import { MorningRoomBackdrop } from './components/MorningRoomBackdrop.tsx';
import { OfferReviewSurface } from './components/OfferReviewSurface.tsx';
import { ProposalDeskEditor } from './components/ProposalDeskEditor.tsx';
import { PublicFormView } from './components/PublicFormView.tsx';
import { PublicOfferView } from './components/PublicOfferView.tsx';
import { SpatialSightlines } from './components/SpatialSightlines.tsx';
import { StandardListView, type ListTab } from './components/StandardListView.tsx';
import { WallTimeline } from './components/WallTimeline.tsx';

const MeetingRoom = lazy(() => import('./components/MeetingRoom.tsx')
  .then(module => ({ default: module.MeetingRoom })));
const GeminiCapabilitiesHub = lazy(() => import('./components/GeminiCapabilitiesHub.tsx')
  .then(module => ({ default: module.GeminiCapabilitiesHub })));

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F5F1E8] p-6 text-[#142328]">
          <div className="max-w-lg rounded-2xl border border-[#8A460C]/40 bg-[#FBF8F1] p-6 shadow-sm">
            <h1 className="font-display text-xl font-bold text-[#8A460C]">Workspace Recovery</h1>
            <p className="mt-2 break-words text-sm text-[#46575D]">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="mt-4 rounded-xl bg-[#006456] px-4 py-2 text-xs font-semibold text-white"
            >
              Restore Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function parseRoute(pathname: string): {
  kind: 'public_form' | 'public_offer' | 'agency' | 'office';
  token?: string;
  officeSlug?: string;
  tab?: 'desk' | ListTab;
} {
  if (pathname.startsWith('/f/')) {
    return { kind: 'public_form', token: pathname.slice(3).split('/')[0] };
  }
  if (pathname.startsWith('/offer/')) {
    return { kind: 'public_offer', token: pathname.slice(7).split('/')[0] };
  }
  if (pathname === '/agency') {
    return { kind: 'agency' };
  }
  const m = pathname.match(/^\/office\/([^/]+)\/?([^/]*)?/);
  if (m) {
    const slug = m[1];
    const sub = (m[2] || 'desk') as 'desk' | ListTab;
    return { kind: 'office', officeSlug: slug, tab: sub };
  }
  return { kind: 'office', officeSlug: 'orchid', tab: 'desk' };
}

export default function App() {
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (route.kind === 'public_form' && route.token) {
    return <PublicFormView token={route.token} />;
  }
  if (route.kind === 'public_offer' && route.token) {
    return <PublicOfferView token={route.token} />;
  }

  return (
    <AppErrorBoundary>
      <WorkspaceShell initialRoute={route} />
    </AppErrorBoundary>
  );
}

function WorkspaceShell({
  initialRoute,
}: {
  initialRoute: ReturnType<typeof parseRoute>;
}) {
  const [lang, setLang] = useState<Language>('en');
  const [actorId, setActorId] = useState<string>(() => localStorage.getItem('kis_actor') || 'user-orchid-mgr');
  const [officeSlug, setOfficeSlug] = useState<string>(initialRoute.officeSlug || 'orchid');
  const [viewMode, setViewMode] = useState<'spatial' | 'list'>(
    initialRoute.tab && initialRoute.tab !== 'desk' ? 'list' : 'spatial'
  );
  const [listTab, setListTab] = useState<ListTab>(
    initialRoute.tab && initialRoute.tab !== 'desk' ? initialRoute.tab : 'inbox'
  );
  const [zoomLevel, setZoomLevel] = useState<'desk' | 'team' | 'agency' | 'studio3d' | 'ailab'>(
    initialRoute.kind === 'agency' ? 'agency' : 'desk'
  );
  const [aiLabInitialTab, setAiLabInitialTab] = useState<'chat' | 'decisions' | 'docs' | 'voice' | 'media' | 'cloud'>('chat');
  const [cloudUser, setCloudUser] = useState<FirebaseUser | null>(null);

  const [session, setSession] = useState<SessionData | null>(null);
  const [desk, setDesk] = useState<DeskPayload | null>(null);
  const [accessDeniedMsg, setAccessDeniedMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Interactive spatial focus state
  const [focusedThreadId, setFocusedThreadId] = useState<string | null>(null);
  const [hoveredThread, setHoveredThread] = useState<{ id: string; assignedUserId: string | null } | null>(null);
  const [manualStart, setManualStart] = useState<string | null>(null);
  const [activePlan, setActivePlan] = useState<ProposalPlan | null>(null);
  const [instructionInput, setInstructionInput] = useState('');
  const [planningBusy, setPlanningBusy] = useState(false);
  const [sendingOffer, setSendingOffer] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Isolated Demo Controls & Drawers
  const [simOpen, setSimOpen] = useState(false);
  const [simBusy, setSimBusy] = useState(false);
  const [simFeedback, setSimFeedback] = useState<string | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [mobileSlotsOpen, setMobileSlotsOpen] = useState(false);
  const [mobileTeamOpen, setMobileTeamOpen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => localStorage.getItem('kis_quiet_motion') === 'true');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 1023px)');
    const leaveFocus = () => { if (mobile.matches) setFocusMode(false); };
    mobile.addEventListener('change', leaveFocus);
    return () => mobile.removeEventListener('change', leaveFocus);
  }, []);
  const [pane, setPane] = useState<'mail' | 'work' | 'people'>('work');
  const [showPrompts, setShowPrompts] = useState(false);
  const [draftStatus, setDraftStatus] = useState<'ready' | 'saving' | 'saved' | 'error'>('ready');
  const latestWrite = useRef(0);
  const planningRequest = useRef(0);
  const toolsButton = useRef<HTMLButtonElement>(null);
  const surface = useRef<HTMLElement>(null);
  const focusWork = () => {
    setPane('work');
    requestAnimationFrame(() => {
      surface.current?.focus({preventScroll:true});
      if (window.innerWidth < 1024) surface.current?.scrollIntoView({block:'start'});
    });
  };
  useEffect(() => {
    setPane('work');
    setFocusMode(false);
    setToolsOpen(false);
    setShowPrompts(false);
    latestWrite.current++;
    planningRequest.current++;
    setPlanningBusy(false);
    setDraftStatus('ready');
  }, [actorId, officeSlug]);
  useEffect(() => {
    localStorage.setItem('kis_quiet_motion', String(reducedMotion));
  }, [reducedMotion]);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => isSoundEnabled());
  const [disconnectedMode, setDisconnectedMode] = useState(false);
  const [uncertainOutbox, setUncertainOutbox] = useState<{
    threadId: string;
    startsAt: string;
    replyBody: string;
    conditionalHandoffUserId: string | null;
    approvalDigest: string;
    proposalId: string;
    idempotencyKey: string;
  } | null>(null);
  const [creatingOffice, setCreatingOffice] = useState(false);
  const [officeCreateError, setOfficeCreateError] = useState<string | null>(null);
  const [restoreSignal, setRestoreSignal] = useState(1);

  const roomStageRef = useRef<HTMLDivElement | null>(null);
  const draftSaveTimerRef = useRef<number | null>(null);
  const hasAnimatedRoomRef = useRef(false);

  const navigateUrl = useCallback((url: string) => {
    if (window.location.pathname !== url) {
      window.history.pushState({}, '', url);
    }
  }, []);

  const loadWorkspace = useCallback(
    async (targetActor: string, targetOffice: string) => {
      setLoading(true);
      setAccessDeniedMsg(null);
      try {
        const sess = await fetchSession(targetActor);
        setSession(sess);

        try {
          const deskData = await fetchDesk(targetOffice, targetActor);
          setDesk(deskData);
          setFocusedThreadId(deskData.deskState.selectedThreadId);
        } catch (err) {
          if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
            setAccessDeniedMsg(
              `${err.message} (${err.code}). Strict server tenant isolation blocked cross-office access.`
            );
            setDesk(null);
          } else {
            throw err;
          }
        }
      } catch (err) {
        setToastMsg(err instanceof Error ? err.message : 'Unable to load workspace');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    loadWorkspace(actorId, officeSlug);
  }, [actorId, officeSlug, loadWorkspace]);

  useEffect(() => {
    return subscribeCloudAuth(setCloudUser);
  }, []);

  // Run anime.js room entrance once desk mounts
  useEffect(() => {
    if (desk && !hasAnimatedRoomRef.current && zoomLevel === 'desk' && viewMode === 'spatial') {
      hasAnimatedRoomRef.current = true;
      runRoomEntrance(roomStageRef.current, reducedMotion);
    }
  }, [desk, zoomLevel, viewMode, reducedMotion]);

  const focusedAssignedUserId =
    desk?.threads.find((th) => th.id === focusedThreadId)?.assignedUserId ?? null;

  // Run anime.js focus unfolding when thread focus changes
  useEffect(() => {
    if (zoomLevel === 'desk' && viewMode === 'spatial') {
      runFocusUnfold(roomStageRef.current, focusedThreadId, focusedAssignedUserId, reducedMotion);
    }
  }, [focusedThreadId, focusedAssignedUserId, zoomLevel, viewMode, reducedMotion]);

  // Subtle bounded room parallax (desktop pointer only, disabled in Reduced Motion)
  useEffect(() => {
    if (zoomLevel !== 'desk' || viewMode !== 'spatial') return;
    return bindRoomParallax(roomStageRef.current, reducedMotion);
  }, [zoomLevel, viewMode, reducedMotion]);

  // Keyboard shortcuts: Cmd/Ctrl+K for search, Escape to close foremost layer and return to draft
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        if (cmdOpen) {
          setCmdOpen(false);
        } else if (simOpen) {
          setSimOpen(false);
        } else if (mobileSlotsOpen) {
          setMobileSlotsOpen(false);
        } else if (mobileTeamOpen) {
          setMobileTeamOpen(false);
        } else if (toolsOpen) {
          setToolsOpen(false);
          toolsButton.current?.focus();
        } else if (showPrompts) {
          setShowPrompts(false);
        } else if (zoomLevel === 'studio3d' && !activePlan) {
          setZoomLevel('desk');
          setViewMode('spatial');
          navigateUrl(`/office/${officeSlug}/desk`);
        } else if (focusMode && zoomLevel === 'desk') {
          setFocusMode(false);
        } else if (activePlan) {
          setActivePlan(null);
        } else if (focusedThreadId) {
          handleReturnToDraft();
        } else if (zoomLevel !== 'desk') {
          setZoomLevel('desk');
          navigateUrl(`/office/${officeSlug}/desk`);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cmdOpen, simOpen, mobileSlotsOpen, activePlan, focusedThreadId, zoomLevel, officeSlug, navigateUrl, toolsOpen, mobileTeamOpen, showPrompts, focusMode, desk, actorId]);

  // Debounced draft & selection persistence
  const handleDraftChange = useCallback(
    (next: { content: string; selectionStart: number; selectionEnd: number; scrollTop: number }) => {
      if (!desk || desk.membership.role === 'viewer') return;
      setDesk((prev) =>
        prev
          ? {
              ...prev,
              deskState: {
                ...prev.deskState,
                content: next.content,
                selectionStart: next.selectionStart,
                selectionEnd: next.selectionEnd,
                scrollTop: next.scrollTop,
              },
            }
          : prev
      );

      const revision = ++latestWrite.current;
      setDraftStatus('saving');
      if (draftSaveTimerRef.current) window.clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = window.setTimeout(async () => {
        try {
          await saveDeskStateApi(desk.office.slug, actorId, next);
          if (latestWrite.current === revision) setDraftStatus('saved');
        } catch {
          if (latestWrite.current === revision) setDraftStatus('error');
        }
      }, 280);
    },
    [desk, actorId, focusedThreadId]
  );

  const handleSelectThread = useCallback(
    (th: ThreadSummary) => {
      planningRequest.current++;
      setPlanningBusy(false);
      playThreadSelectSound();
      focusWork();
      setFocusedThreadId(th.id);
      setActivePlan(null);
      setOfferError(null);
      if (desk && desk.membership.role !== 'viewer') {
        saveDeskStateApi(desk.office.slug, actorId, { selectedThreadId: th.id }).catch(() => {});
      }
    },
    [desk, actorId]
  );

  const handleReturnToDraft = useCallback(() => {
    planningRequest.current++;
    setPlanningBusy(false);
    playThreadReturnSound();
    focusWork();
    setFocusedThreadId(null);
    setActivePlan(null);
    setOfferError(null);
    setRestoreSignal((n) => n + 1);
    if (desk && desk.membership.role !== 'viewer') {
      saveDeskStateApi(desk.office.slug, actorId, { selectedThreadId: null }).catch(() => {});
    }
  }, [desk, actorId]);

  const handleRunInstruction = async (rawText?: string, targetId = focusedThreadId, requestedStart?: string) => {
    if (!desk) return;
    const text = (rawText ?? instructionInput).trim();
    if (!text) return;
    const request = ++planningRequest.current;
    setPlanningBusy(true);
    setOfferError(null);
    try {
      const plan = await generateProposalApi(desk.office.slug, actorId, {
        instruction: text,
        threadId: targetId,
        locale: /[\u0980-\u09FF]/.test(text) ? 'bn' : lang,
      });
      if (request !== planningRequest.current) return;
      setManualStart(requestedStart ?? null);
      setActivePlan(plan);
      focusWork();
      if (plan.threadId && plan.intent === 'propose_meeting_with_handoff') {
        setFocusedThreadId(plan.threadId);
      }
      setZoomLevel(current => current === 'studio3d' ? current : 'desk');
      setViewMode('spatial');
    } catch (err) {
      if (request === planningRequest.current) {
        setToastMsg(err instanceof Error ? err.message : 'Unable to interpret instruction');
      }
    } finally {
      if (request === planningRequest.current) setPlanningBusy(false);
    }
  };

  const handleManualProposeSlot = async (slot: AvailabilitySlot, thread?: ThreadSummary) => {
    if (!desk || planningBusy || sendingOffer) return;
    if (activePlan?.intent === 'propose_meeting_with_handoff' && (!thread || thread.id === activePlan.threadId)) {
      setManualStart(slot.startsAt);
      setOfferError(null);
      focusWork();
      return;
    }
    const targetThread = thread || desk.threads.find((th) => th.id === focusedThreadId) || desk.threads[0];
    if (!targetThread) {
      setToastMsg(lang === 'bn' ? 'আগে একটি বার্তা খুলুন।' : 'Open a conversation to propose a time.');
      return;
    }
    const time = formatTimeDhaka(slot.startsAt, lang);
    const cmd = lang === 'bn' ? `${time} প্রস্তাব করো।` : `Propose ${time}.`;
    setFocusedThreadId(targetThread.id);
    await handleRunInstruction(cmd, targetThread.id, slot.startsAt);
  };

  const handleSendOffer = async (payload: {
    threadId: string;
    startsAt: string;
    replyBody: string;
    conditionalHandoffUserId: string | null;
    approvalDigest: string;
    proposalId: string;
  }) => {
    if (!desk) return;
    const idemKey = `offer-${desk.office.slug}-${Date.now()}`;

    if (disconnectedMode) {
      setUncertainOutbox({ ...payload, idempotencyKey: idemKey });
      setOfferError(
        lang === 'bn'
          ? 'নেটওয়ার্ক বিচ্ছিন্ন — প্রস্তাবটি স্থগিত অবস্থায় রাখা হয়েছে। পুনরায় সংযোগ করে যাচাই করুন।'
          : 'Disconnected during send — draft preserved as Pending / Uncertain. Reconnect and reconcile before retry.'
      );
      return;
    }

    setSendingOffer(true);
    setOfferError(null);
    try {
      await createOfferApi(desk.office.slug, actorId, idemKey, payload);
      playOfferSentSound();
      setActivePlan(null);
      setUncertainOutbox(null);
      await loadWorkspace(actorId, desk.office.slug);
      setToastMsg(
        lang === 'bn'
          ? 'প্রস্তাবটি ডেমো ইনবক্সে পাঠানো হয়েছে। গ্রাহকের সম্মতির আগে কোনো বুকিং বা দায়িত্ব হস্তান্তর হয়নি।'
          : 'Offer sent to Demo Inbox. Booking and handoff are pending customer acceptance.'
      );
      setSimOpen(true);
    } catch (err) {
      playBookingConflictSound();
      setOfferError(err instanceof Error ? err.message : 'Unable to send offer.');
    } finally {
      setSendingOffer(false);
    }
  };

  const handleReconcileReconnect = async () => {
    setDisconnectedMode(false);
    if (!uncertainOutbox || !desk) return;
    setSendingOffer(true);
    try {
      await createOfferApi(desk.office.slug, actorId, uncertainOutbox.idempotencyKey, {
        threadId: uncertainOutbox.threadId,
        startsAt: uncertainOutbox.startsAt,
        replyBody: uncertainOutbox.replyBody,
        conditionalHandoffUserId: uncertainOutbox.conditionalHandoffUserId,
        approvalDigest: uncertainOutbox.approvalDigest,
        proposalId: uncertainOutbox.proposalId,
      });
      playOfferSentSound();
      setUncertainOutbox(null);
      setOfferError(null);
      setActivePlan(null);
      await loadWorkspace(actorId, desk.office.slug);
      setToastMsg('Reconciled & delivered safely to Demo Inbox with original Idempotency-Key.');
    } catch (err) {
      playBookingConflictSound();
      setOfferError(err instanceof Error ? err.message : 'Reconciliation failed.');
    } finally {
      setSendingOffer(false);
    }
  };

  const handleSimRespond = async (
    offer: Offer,
    choice: 'accept' | 'decline' | 'suggest' | 'expire',
    suggestedText?: string
  ) => {
    if (!desk) return;
    setSimBusy(true);
    setSimFeedback(null);
    try {
      const res = await respondSimulatorOfferApi(
        desk.office.slug,
        offer.id,
        actorId,
        `sim-${offer.id}-${choice}-${offer.version}`,
        { choice, expectedVersion: offer.version, suggestedText }
      );
      if (res.outcome === 'confirmed') {
        playBookingConfirmedSound();
        setSimFeedback(
          res.exceptionNote
            ? `Confirmed! ${res.exceptionNote}`
            : `Confirmed booking ${res.bookingId}! Assigned prep task to ${res.assigneeName || 'assignee'}.`
        );
      } else if (res.outcome === 'declined') {
        playBookingConflictSound();
        setSimFeedback('Customer declined. Opportunity remains open with zero task assigned.');
      } else if (res.outcome === 'needs_review') {
        playOfferSentSound();
        setSimFeedback('Ambiguous alternate time received — thread flagged for human review (not booked).');
      } else if (res.outcome === 'expired') {
        playBookingConflictSound();
        setSimFeedback('Offer link expired cleanly; no booking or handoff created.');
      }
      await loadWorkspace(actorId, desk.office.slug);
    } catch (err) {
      playBookingConflictSound();
      if (err instanceof ApiError && err.status === 409) {
        setSimFeedback(`Conflict (409): ${err.message}`);
        await loadWorkspace(actorId, desk.office.slug);
      } else {
        setSimFeedback(err instanceof Error ? err.message : 'Action failed.');
      }
    } finally {
      setSimBusy(false);
    }
  };

  const handleReplayThreeTimes = async (offer: Offer) => {
    if (!desk) return;
    setSimBusy(true);
    setSimFeedback(null);
    try {
      const fixedKey = `replay-3x-${offer.id}-v${offer.version}`;
      const results = await Promise.all([
        respondSimulatorOfferApi(desk.office.slug, offer.id, actorId, fixedKey, {
          choice: 'accept',
          expectedVersion: offer.version,
        }),
        respondSimulatorOfferApi(desk.office.slug, offer.id, actorId, fixedKey, {
          choice: 'accept',
          expectedVersion: offer.version,
        }),
        respondSimulatorOfferApi(desk.office.slug, offer.id, actorId, fixedKey, {
          choice: 'accept',
          expectedVersion: offer.version,
        }),
      ]);
      playBookingConfirmedSound();
      const bookingIds = new Set(results.map((r) => r.bookingId));
      setSimFeedback(
        `Replayed acceptance 3x with Idempotency-Key: exactly ${bookingIds.size} booking committed (${results[0].bookingId}), zero duplicates.`
      );
      await loadWorkspace(actorId, desk.office.slug);
    } catch (err) {
      playBookingConflictSound();
      setSimFeedback(err instanceof Error ? err.message : 'Replay check failed.');
    } finally {
      setSimBusy(false);
    }
  };

  const handleTestCompetingRace = async (offer: Offer) => {
    if (!desk) return;
    setSimBusy(true);
    setSimFeedback(null);
    try {
      const comp = await spawnCompetingOfferApi(desk.office.slug, actorId, offer.startsAt);
      const r1 = respondSimulatorOfferApi(desk.office.slug, offer.id, actorId, `race-a-${Date.now()}`, {
        choice: 'accept',
        expectedVersion: offer.version,
      });
      const r2 = respondSimulatorOfferApi(desk.office.slug, comp.offerId, actorId, `race-b-${Date.now()}`, {
        choice: 'accept',
        expectedVersion: 1,
      });
      const settled = await Promise.allSettled([r1, r2]);
      const wins = settled.filter((s) => s.status === 'fulfilled').length;
      const conflicts = settled.filter((s) => s.status === 'rejected').length;
      setSimFeedback(
        `Concurrent race for ${formatTimeDhaka(offer.startsAt, lang)}: ${wins} winner committed, ${conflicts} competing offer blocked with 409 SLOT_CONFLICT + fresh availability.`
      );
      await loadWorkspace(actorId, desk.office.slug);
    } catch (err) {
      setSimFeedback(err instanceof Error ? err.message : 'Competing race test failed.');
    } finally {
      setSimBusy(false);
    }
  };

  const handleSwitchActor = (newActorId: string) => {
    localStorage.setItem('kis_actor', newActorId);
    setActorId(newActorId);
    setActivePlan(null);
    setFocusedThreadId(null);
    setAccessDeniedMsg(null);
    // If Kamal (Harbor only), stay on current URL first OR let user see Harbor / test Orchid boundary!
    if (newActorId === 'user-harbor-op' && officeSlug === 'orchid') {
      // Show explicit tenant boundary or let them click Switch to Harbor
    }
  };

  const handleSwitchOffice = (slug: string) => {
    hasAnimatedRoomRef.current = false;
    setOfficeSlug(slug);
    setZoomLevel('desk');
    setActivePlan(null);
    setFocusedThreadId(null);
    navigateUrl(`/office/${slug}/desk`);
  };

  const handleResetDemo = async () => {
    await resetDemoApi();
    setFocusedThreadId(null);
    setActivePlan(null);
    setUncertainOutbox(null);
    setDisconnectedMode(false);
    setSimFeedback(null);
    setOfficeSlug('orchid');
    localStorage.setItem('kis_actor', 'user-orchid-mgr');
    setActorId('user-orchid-mgr');
    navigateUrl('/office/orchid/desk');
    await loadWorkspace('user-orchid-mgr', 'orchid');
    setRestoreSignal((n) => n + 1);
    setToastMsg('Demo reset to Wednesday 2030-01-09 09:00 Asia/Dhaka.');
  };

  const focusedThread = desk?.threads.find((th) => th.id === focusedThreadId) || null;
  const canWrite = desk ? desk.membership.role !== 'viewer' : false;
  const canManage = desk ? desk.membership.role === 'manager' || desk.membership.role === 'agency_admin' : false;
  const canCreateOffice = Boolean(
    session?.memberships.some((m) => m.role === 'agency_admin' || m.role === 'manager')
  );
  const pendingOffersCount = desk?.offers.filter((o) => o.status === 'pending').length ?? 0;
  const offerReview = desk && activePlan && (
    <OfferReviewSurface
      key={activePlan.id}
      manualStart={manualStart}
      onSelectStart={setManualStart}
      lang={lang}
      plan={activePlan}
      availability={desk.availabilityThursday}
      teamWorkload={desk.teamWorkload}
      canWrite={canWrite}
      reducedMotion={reducedMotion}
      sending={sendingOffer}
      errorMsg={offerError}
      onSelectThreadFromPlan={(tid) => {
        const match = desk.threads.find((th) => th.id === tid);
        if (match) handleSelectThread(match);
      }}
      onSendOffer={handleSendOffer}
      onClose={() => setActivePlan(null)}
    />
  );
  const spatial = zoomLevel === 'desk' && viewMode === 'spatial';
  const bn = lang === 'bn';
  const replyCount = desk?.threads.filter(item => item.needsReply).length ?? 0;
  const hour = Number(desk?.demoClockIso.slice(11, 13) || 9);
  const greeting = hour < 12 ? (bn ? 'শুভ সকাল' : 'Good morning') :
    hour < 17 ? (bn ? 'শুভ অপরাহ্ণ' : 'Good afternoon') : (bn ? 'শুভ সন্ধ্যা' : 'Good evening');

  return (
    <div lang={lang} className="kis-office relative min-h-screen bg-[#F5F1E8] text-[#142328]" data-motion={reducedMotion ? 'quiet' : 'full'} data-room={spatial} data-studio={zoomLevel === 'studio3d'}>
      <MorningRoomBackdrop brandColor={desk?.office.brandColor || '#006456'} />
      {spatial && <div className="kis-room" aria-hidden="true" />}

      {/* Top 64px Identity & Workspace Navigation Bar */}
      <header className="kis-top relative z-20">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 md:px-6">
          {/* Zone 1: Brand + Agency & Active Office */}
          <div className="kis-identity flex min-w-0 items-center gap-3">
            <span className="kis-logo" role="img" aria-label="Keep IT Simple"><Layers size={21} aria-hidden="true" /></span>
            <span className="kis-wordmark font-display">{t(lang, 'brandName')}</span>
            <span className="hidden text-[#142328]/30 sm:inline" aria-hidden="true">/</span>

            {session?.agency && (
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setZoomLevel('agency');
                    navigateUrl('/agency');
                  }}
                  className="hidden text-sm font-medium text-[#46575D] hover:text-[#142328] sm:inline whitespace-nowrap shrink-0"
                >
                  {session.agency.name}
                </button>
                <span className="hidden text-[#142328]/30 sm:inline" aria-hidden="true">/</span>
                <label htmlFor="office-switcher" className="sr-only">
                  Switch active office
                </label>
                <select
                  id="office-switcher"
                  value={officeSlug}
                  onChange={(e) => handleSwitchOffice(e.target.value)}
                  className="min-h-[38px] max-w-[170px] truncate rounded-lg border border-[#142328]/18 bg-[#FBF8F1] px-2.5 text-sm font-semibold text-[#142328]"
                >
                  {session.agency.offices.map((o) => (
                    <option key={o.id} value={o.slug}>
                      {o.monogram} · {o.name}
                    </option>
                  ))}
                  {!session.agency.offices.some((o) => o.slug === officeSlug) && (
                    <option value={officeSlug}>{officeSlug} (Restricted)</option>
                  )}
                </select>
              </div>
            )}
          </div>

          {/* Zone 2: Clean single-line navigation links */}
          <nav aria-label="Scale and search" className="hidden items-center gap-6 text-sm font-medium md:flex">
            <button
              type="button"
              onClick={() => {
                setZoomLevel('desk');
                navigateUrl(`/office/${officeSlug}/${viewMode === 'list' ? listTab : 'desk'}`);
              }}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                zoomLevel === 'desk' ? 'text-[#006456] underline underline-offset-4' : 'text-[#46575D] hover:text-[#142328]'
              }`}
            >
              {t(lang, 'deskZoom')}
            </button>
            <button
              type="button"
              onClick={() => setZoomLevel('team')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                zoomLevel === 'team' ? 'text-[#006456] underline underline-offset-4' : 'text-[#46575D] hover:text-[#142328]'
              }`}
            >
              {t(lang, 'teamZoom')}
            </button>
            {(session?.agency?.offices.length ?? 0) > 1 && (
              <button
                type="button"
                onClick={() => {
                  setZoomLevel('agency');
                  navigateUrl('/agency');
                }}
                className={`transition-colors whitespace-nowrap shrink-0 ${
                  zoomLevel === 'agency' ? 'text-[#006456] underline underline-offset-4' : 'text-[#46575D] hover:text-[#142328]'
                }`}
              >
                {t(lang, 'agencyZoom')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setZoomLevel('studio3d')}
              className={`inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                zoomLevel === 'studio3d' ? 'text-[#006456] underline underline-offset-4' : 'text-[#46575D] hover:text-[#142328]'
              }`}
            >
              <Box className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{bn ? '৩ডি অফিস' : '3D Office'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAiLabInitialTab('chat');
                setZoomLevel('ailab');
              }}
              className={`inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                zoomLevel === 'ailab' ? 'text-[#006456] underline underline-offset-4' : 'text-[#46575D] hover:text-[#142328]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>AI & Media Lab</span>
            </button>
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="inline-flex items-center gap-1.5 text-[#46575D] hover:text-[#142328] whitespace-nowrap shrink-0"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>⌘ / Ctrl K</span>
            </button>
          </nav>

          {/* Zone 3: Primary actions — Cloud Sync badge + Language toggle */}
          <div className="kis-tools flex items-center gap-2 shrink-0">
            <button type="button" className="kis-menu" aria-label={bn ? 'মেনু' : 'Navigation'} onClick={() => setMobileTeamOpen(true)}><PanelLeft size={18} /></button>
            <button type="button" ref={toolsButton} aria-label={bn ? "ডেমো সেটিংস" : "Demo settings"} className="kis-tools-toggle" aria-expanded={toolsOpen} aria-controls="desk-tools" onClick={() => setToolsOpen(v => !v)}>
              <SlidersHorizontal size={16} /><span>{bn ? 'ডেমো' : 'Demo'}</span>
              {pendingOffersCount > 0 && <strong>{pendingOffersCount}</strong>}
            </button>
            <button
              type="button"
              onClick={() => {
                setAiLabInitialTab('cloud');
                setZoomLevel('ailab');
              }}
              title={cloudUser ? `Signed in: ${cloudUser.email || cloudUser.displayName}` : 'Cloud Sync'}
              className={`hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                cloudUser
                  ? 'border-[#006456]/40 bg-[#E2F1EE] text-[#006456]'
                  : 'border-[#142328]/18 bg-[#FBF8F1] text-[#46575D] hover:text-[#142328]'
              }`}
            >
              <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{cloudUser ? 'Cloud Synced' : 'Cloud'}</span>
            </button>
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'bn' : 'en'))}
              className="min-h-[40px] rounded-lg bg-[#142328] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#006456] whitespace-nowrap shrink-0"
            >
              {lang === 'en' ? 'বাংলা' : 'English'}
            </button>
            <span className="kis-profile" title={session?.actor.name}>{session?.actor.avatarInitials}</span>
          </div>
        </div>
      </header>

      {/* Isolated Demo Toolbar (clearly separated from customer records) */}
      <div hidden={!toolsOpen} id="desk-tools" className="kis-options relative z-20 px-4 py-2 md:px-6">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <label htmlFor="persona-switcher" className="font-semibold text-[#46575D]">
                Role:
              </label>
              <select
                id="persona-switcher"
                value={actorId}
                onChange={(e) => handleSwitchActor(e.target.value)}
                className="min-h-[34px] rounded-md border border-[#142328]/18 bg-[#FBF8F1] px-2 text-xs font-medium text-[#142328]"
              >
                {(session?.allDemoUsers || []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.title})
                  </option>
                ))}
              </select>
            </div>

            <span className="hidden text-[#142328]/25 sm:inline" aria-hidden="true">|</span>
            <span className="font-mono-tabular flex items-center gap-1.5 text-[#142328]">
              <Clock className="h-3.5 w-3.5 text-[#006456]" aria-hidden="true" />
              {lang === 'bn'
                ? 'বুধ ৯ জানু ২০৩০ · সকাল ০৯:০০ (ঢাকা)'
                : `${desk?.demoClockIso.slice(0, 10) || '2030-01-09'} · ${desk?.demoClockIso.slice(11, 16) || '09:00'} Asia/Dhaka`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSimOpen(true)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#8A460C]/35 bg-[#FBF8F1] px-2.5 py-1 font-semibold text-[#8A460C] hover:bg-[#F7ECDF] whitespace-nowrap shrink-0"
            >
              <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t(lang, 'simInboxBtn')}</span>
              {pendingOffersCount > 0 && (
                <span className="font-mono-tabular font-bold">({pendingOffersCount})</span>
              )}
            </button>

            <button
              type="button"
              aria-pressed={soundEnabled}
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                setSoundEnabledState(next);
              }}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-md border px-2.5 py-1 font-medium whitespace-nowrap shrink-0 ${
                soundEnabled
                  ? 'border-[#142328]/16 bg-[#FBF8F1] text-[#142328] hover:bg-white'
                  : 'border-[#8A460C]/35 bg-[#F7ECDF] text-[#8A460C]'
              }`}
              title="Toggle subtle Web Audio feedback"
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-[#006456]" aria-hidden="true" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Sound: {soundEnabled ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              aria-pressed={reducedMotion}
              onClick={() => setReducedMotion((v) => !v)}
              className={`min-h-[34px] rounded-md border px-2.5 py-1 font-medium whitespace-nowrap shrink-0 ${
                reducedMotion
                  ? 'border-[#006456] bg-[#006456] text-white'
                  : 'border-[#142328]/16 bg-[#FBF8F1] text-[#142328]'
              }`}
            >
              {t(lang, 'reducedMotion')}: {reducedMotion ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              aria-pressed={disconnectedMode}
              onClick={() => {
                if (disconnectedMode) {
                  handleReconcileReconnect();
                } else {
                  setDisconnectedMode(true);
                }
              }}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-md border px-2.5 py-1 font-medium whitespace-nowrap shrink-0 ${
                disconnectedMode
                  ? 'border-[#8A460C] bg-[#8A460C] text-white'
                  : 'border-[#142328]/16 bg-[#FBF8F1] text-[#142328]'
              }`}
            >
              <WifiOff className="h-3 w-3" aria-hidden="true" />
              <span>{disconnectedMode ? 'Reconnect & Reconcile' : t(lang, 'disconnectedMode')}</span>
            </button>

            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#142328]/16 bg-[#FBF8F1] px-2.5 py-1 font-medium text-[#142328] hover:bg-white whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>{t(lang, 'resetDemo')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Stage */}
      <main
        ref={roomStageRef}
        className="spatial-stage relative z-10 mx-auto max-w-[1440px] px-4 pb-32 pt-4 md:px-6"
      >
        {/* Toast feedback */}
        {toastMsg && (
          <div
            role="status"
            className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-[#006456]/35 bg-[#E2F1EE] px-4 py-2.5 text-sm font-medium text-[#006456]"
          >
            <span>{toastMsg}</span>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              aria-label="Dismiss notification"
              className="rounded p-1 hover:bg-[#006456]/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Disconnected / Uncertain Pending Banner */}
        {uncertainOutbox && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#8A460C]/40 bg-[#F7ECDF] px-4 py-3 text-sm text-[#8A460C]">
            <span>
              Pending / Uncertain send held locally (draft preserved). Reconnect to reconcile with Idempotency-Key{' '}
              <span className="font-mono-tabular">{uncertainOutbox.idempotencyKey}</span>.
            </span>
            <button
              type="button"
              onClick={handleReconcileReconnect}
              className="min-h-[36px] rounded-lg bg-[#8A460C] px-3 py-1.5 text-xs font-semibold text-white"
            >
              Reconnect & Reconcile
            </button>
          </div>
        )}

        {/* Access Boundary View (e.g. Harbor operator attempting /office/orchid/desk) */}
        {accessDeniedMsg ? (
          <div className="mx-auto mt-8 max-w-xl rounded-xl border border-[#8A460C]/40 bg-[#FBF8F1] p-6">
            <h1 className="font-display text-xl font-semibold text-[#8A460C]">Office Access Restricted</h1>
            <p className="mt-2 text-sm text-[#142328]">{accessDeniedMsg}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {session?.memberships[0] && (
                <button
                  type="button"
                  onClick={() => handleSwitchOffice(session.memberships[0].officeSlug)}
                  className="min-h-[40px] rounded-lg bg-[#006456] px-4 py-2 text-xs font-semibold text-white"
                >
                  Open Permitted Office ({session.memberships[0].officeName})
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSwitchActor('user-orchid-mgr')}
                className="min-h-[40px] rounded-lg border border-[#142328]/20 bg-[#F5F1E8] px-4 py-2 text-xs font-medium text-[#142328]"
              >
                Switch back to Orchid Manager
              </button>
            </div>
          </div>
        ) : loading && !desk ? (
          <div className="py-20 text-center text-sm text-[#46575D]">Opening workspace…</div>
        ) : desk && zoomLevel === 'studio3d' ? (
          <Suspense fallback={<p className="py-20 text-center" role="status">{bn ? 'খুলছে…' : 'Opening…'}</p>}>
            <MeetingRoom
              key={desk.office.id + ':' + actorId}
              lang={lang}
              desk={desk}
              active={focusedThread}
              review={offerReview}
              quiet={reducedMotion}
              busy={planningBusy || sendingOffer}
              onReview={handleManualProposeSlot}
              onThread={handleSelectThread}
              onDemoInbox={() => setSimOpen(true)}
              onDraft={() => {
                handleReturnToDraft();
                setZoomLevel('desk');
                setViewMode('spatial');
                navigateUrl(`/office/${desk.office.slug}/desk`);
              }}
              onDesk={() => {
                setZoomLevel('desk');
                setViewMode('spatial');
                navigateUrl(`/office/${desk.office.slug}/desk`);
              }}
            />
          </Suspense>
        ) : desk && zoomLevel === 'ailab' ? (
          <Suspense fallback={<p className="py-20 text-center" role="status">{bn ? 'খুলছে…' : 'Opening…'}</p>}>
            <GeminiCapabilitiesHub
              lang={lang}
              desk={desk}
              actorId={actorId}
              cloudUser={cloudUser}
              initialTab={aiLabInitialTab}
              onSelectThreadToDesk={(th) => {
                setZoomLevel('desk');
                setViewMode('spatial');
                handleSelectThread(th);
              }}
              onRestoreCloudDraft={(docTitle, content) => {
                setDesk((prev) =>
                  prev
                    ? {
                        ...prev,
                        deskState: {
                          ...prev.deskState,
                          docTitle,
                          content,
                        },
                      }
                    : prev
                );
                saveDeskStateApi(desk.office.slug, actorId, { docTitle, content }).catch(() => {});
                setZoomLevel('desk');
                setViewMode('spatial');
                setToastMsg(`Loaded "${docTitle}" from Cloud Firestore onto desk.`);
              }}
              onReturnToDesk={() => {
                setZoomLevel('desk');
                navigateUrl(`/office/${desk.office.slug}/desk`);
              }}
            />
          </Suspense>
        ) : desk && (zoomLevel === 'team' || zoomLevel === 'agency') ? (
          <AgencyPortfolioView
            mode={zoomLevel}
            lang={lang}
            activeOffice={desk.office}
            teamWorkload={desk.teamWorkload}
            agency={session?.agency || null}
            canCreateOffice={canCreateOffice}
            canManageTeam={canManage}
            reducedMotion={reducedMotion}
            creating={creatingOffice}
            errorMsg={officeCreateError}
            onSelectOffice={handleSwitchOffice}
            onToggleMemberActive={async (uid, active) => {
              await toggleMemberApi(desk.office.slug, uid, active, actorId);
              await loadWorkspace(actorId, desk.office.slug);
            }}
            onCreateOffice={async (payload) => {
              if (!session?.agency) return;
              setCreatingOffice(true);
              setOfficeCreateError(null);
              try {
                const res = await createOfficeApi(session.agency.id, actorId, payload);
                setToastMsg(`Created clean office "${res.office.name}" with inquiry form /f/${res.formToken}`);
                handleSwitchOffice(res.office.slug);
              } catch (err) {
                setOfficeCreateError(err instanceof Error ? err.message : 'Unable to create office.');
              } finally {
                setCreatingOffice(false);
              }
            }}
            onReturnToDesk={() => {
              setZoomLevel('desk');
              navigateUrl(`/office/${desk.office.slug}/desk`);
            }}
          />
        ) : desk && viewMode === 'list' ? (
          <StandardListView
            lang={lang}
            desk={desk}
            activeTab={listTab}
            canWrite={canWrite}
            saveStatus={draftStatus}
            restoreSignal={restoreSignal}
            onChangeTab={(tab) => {
              setListTab(tab);
              navigateUrl(`/office/${desk.office.slug}/${tab}`);
            }}
            onSelectThread={(th) => {
              setViewMode('spatial');
              handleSelectThread(th);
              navigateUrl(`/office/${desk.office.slug}/desk`);
            }}
            onProposeSlot={(slot, th) => {
              setViewMode('spatial');
              handleManualProposeSlot(slot, th);
              navigateUrl(`/office/${desk.office.slug}/desk`);
            }}
            onChangeDraft={handleDraftChange}
            onToggleTask={async (taskId, status) => {
              await toggleTaskApi(desk.office.slug, taskId, status, actorId);
              await loadWorkspace(actorId, desk.office.slug);
            }}
            onToggleRule={async (ruleId, status) => {
              await toggleRuleApi(desk.office.slug, ruleId, status, actorId);
              await loadWorkspace(actorId, desk.office.slug);
            }}
            onCancelBooking={async (bookingId) => {
              await cancelBookingApi(desk.office.slug, bookingId, actorId, 'Cancelled from calendar');
              await loadWorkspace(actorId, desk.office.slug);
            }}
          />
        ) : desk ? (
          <div className="kis-scene spatial-plane" data-pane={pane} data-focus={focusMode}>
            <div className="kis-welcome">
              <div>
                <h1>{greeting}, {session?.actor.name.split(' ')[0]}</h1>
                <p><Sun size={16} aria-hidden="true" />{bn ? 'বুধ, ৯ জানুয়ারি' : 'Wed, Jan 9'} <span>·</span> {formatTimeDhaka(desk.demoClockIso,lang)} {bn ? 'ঢাকা' : 'Dhaka'} <span>·</span> {bn ? 'ডেমো' : 'Demo'}</p>
              </div>
              <div className="kis-scene-actions">
                <button type="button" onClick={() => setSimOpen(true)}>
                  <Inbox size={17} />{bn ? 'ডেমো ইনবক্স' : 'Demo inbox'}{pendingOffersCount > 0 && <b>{pendingOffersCount}</b>}
                </button>
                <button type="button" className="kis-focus" aria-pressed={focusMode} onClick={() => { setFocusMode(v=>!v); setPane('work'); }}>
                  {focusMode ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}
                  {focusMode ? (bn ? 'অফিসে ফিরুন' : 'Full desk') : (bn ? 'ফোকাস' : 'Focus')}
                </button>
              </div>
            </div>
            {/* Unmasked anime.js SVG sightlines linking hovered/focused threads to wall slots and team owners */}
            <SpatialSightlines
              stageEl={roomStageRef.current}
              activeThreadId={hoveredThread?.id ?? focusedThreadId}
              activeAssignedUserId={
                hoveredThread ? hoveredThread.assignedUserId : focusedAssignedUserId
              }
              reducedMotion={reducedMotion}
            />

            {/* Horizontal Wall Timeline behind the desk */}
            <WallTimeline
              lang={lang}
              timezone={desk.office.timezone}
              intervals={desk.intervals}
              thursdaySlots={desk.availabilityThursday}
              highlightedStartIso={activePlan ? manualStart ?? activePlan.suggestedStartsAt : null}
              canWrite={canWrite}
              reducedMotion={reducedMotion}
              onSelectOpenSlot={(slot) => handleManualProposeSlot(slot)}
              onOpenMobileSheet={() => setMobileSlotsOpen(true)}
            />

            <div className="kis-tabs" role="group" aria-label={bn ? 'ডেস্ক' : 'Workspace panels'}>
              <button type="button" aria-pressed={pane === 'mail'} onClick={()=>setPane('mail')}><Inbox size={16}/>{bn ? 'বার্তা' : 'Inbox'} ({replyCount})</button>
              <button type="button" aria-pressed={pane === 'work'} onClick={()=>setPane('work')}><Layers size={16}/>{bn ? 'ডেস্ক' : 'Desk'}</button>
              <button type="button" aria-pressed={pane === 'people'} onClick={()=>setPane('people')}><Users size={16}/>{bn ? 'টিম' : 'Team'}</button>
            </div>
            <div className="kis-panels spatial-plane">
              {/* LEFT (~21% -> 3 cols): Incoming Correspondence */}
              <aside
                aria-label={t(lang, 'incomingRail')}
                className="desk-spatial-plane spatial-plane desk-glass-plane flex flex-col overflow-visible rounded-2xl border border-[#142328]/16 p-4"
              >
                <div className="flex items-center justify-between border-b border-[#142328]/10 pb-2.5">
                  <h2 className="kis-rail-title"><Inbox size={18}/>{bn ? 'আগত বার্তা' : 'Inbox'}</h2>
                  <span className="kis-count">{desk.threads.length}</span>
                </div>

                {desk.threads.length === 0 ? (
                  <p className="py-6 text-xs text-[#46575D]">
                    {lang === 'bn'
                      ? 'এই পরিচ্ছন্ন অফিসে এখনো কোনো বার্তা নেই।'
                      : 'No incoming customer threads in this clean office yet.'}
                  </p>
                ) : (
                  <div className="spatial-plane mt-3 space-y-3">
                    {desk.threads.map((th) => {
                      const isFocused = focusedThreadId === th.id;
                      return (
                    <button
                      type="button"
                      aria-pressed={isFocused}
                      onClick={() => isFocused ? handleReturnToDraft() : handleSelectThread(th)}
                          key={th.id}
                          data-thread-id={th.id}
                          data-focused={isFocused ? 'true' : 'false'}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('text/thread-id', th.id)}
                          onMouseEnter={(e) => {
                            setHoveredThread({ id: th.id, assignedUserId: th.assignedUserId });
                            playThreadHoverSound();
                            hoverThreadCard(
                              roomStageRef.current,
                              e.currentTarget,
                              th.id,
                              th.assignedUserId,
                              true,
                              reducedMotion
                            );
                          }}
                          onMouseLeave={(e) => {
                            setHoveredThread((prev) => (prev?.id === th.id ? null : prev));
                            hoverThreadCard(
                              roomStageRef.current,
                              e.currentTarget,
                              th.id,
                              th.assignedUserId,
                              false,
                              reducedMotion
                            );
                          }}
                          onFocus={(e) => {
                            setHoveredThread({ id: th.id, assignedUserId: th.assignedUserId });
                            playThreadHoverSound();
                            hoverThreadCard(
                              roomStageRef.current,
                              e.currentTarget,
                              th.id,
                              th.assignedUserId,
                              true,
                              reducedMotion
                            );
                          }}
                          onPointerDown={(e) => pressThreadCard(e.currentTarget, reducedMotion)}
                          onBlur={(e) => {
                            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                            setHoveredThread((prev) => (prev?.id === th.id ? null : prev));
                            hoverThreadCard(
                              roomStageRef.current,
                              e.currentTarget,
                              th.id,
                              th.assignedUserId,
                              false,
                              reducedMotion
                            );
                          }}
                          className={`thread-rail-card thread-card-surface spatial-plane relative cursor-pointer rounded-xl border p-3.5 ${
                            isFocused
                              ? 'border-[#006456] bg-[#C9E9ED]/65 ring-1 ring-[#006456]/25'
                              : th.needsReply
                                ? 'border-[#8A460C]/40 bg-[#FBF8F1]'
                                : 'border-[#142328]/14 bg-[#F5F1E8]/90'
                          }`}
                        >
                      <span className="thread-card-header kis-sender">
                        <span className="kis-initial" aria-hidden="true">{th.contact.name.slice(0,1)}</span>
                        <strong>{th.contact.name}</strong>
                        <time dateTime={th.lastMessageAt}>{formatTimeDhaka(th.lastMessageAt,lang)}</time>
                      </span>
                      <span className="kis-preview">{th.lastMessagePreview}</span>
                      <span className="kis-message-foot">
                        <span data-urgent={th.needsReply || th.status === 'needs_review'}>
                          {th.status === 'booked' ? t(lang,'confirmedStatus') :
                            th.status === 'pending_offer' ? (bn ? 'অপেক্ষায়' : 'Offer pending') :
                            th.status === 'needs_review' ? (bn ? 'পর্যালোচনা' : 'Review') :
                            th.status === 'closed' ? (bn ? 'বন্ধ' : 'Closed') :
                            th.needsReply ? (bn ? 'উত্তর বাকি' : 'Needs reply') : (bn ? 'চলছে' : 'Open')}
                        </span>
                        <span className="thread-card-cta">{isFocused ? (bn ? 'ফিরুন' : 'Return') : (bn ? 'খুলুন' : 'Open')} <ChevronRight size={14}/></span>
                      </span>
                    </button>
                      );
                    })}
                  </div>
                )}
              </aside>

              {/* CENTER (~50% -> expands to 6-9 cols): Active Work Surface */}
              <section ref={surface} tabIndex={-1}
                aria-label={t(lang, 'workSurface')}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const droppedId = e.dataTransfer.getData('text/thread-id');
                  const match = desk.threads.find((th) => th.id === droppedId);
                  if (match) handleSelectThread(match);
                }}
                className="center-work-plane desk-spatial-plane spatial-plane flex flex-col space-y-4"
              >
                {/* Collapsed return tab when focused on a customer request or plan */}
                {(focusedThread || activePlan) && (
                  <div className="return-draft-tab spatial-plane flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#142328]/14 bg-[#C9E9ED]/45 px-4 py-2.5">
                    <button
                      type="button"
                      onClick={handleReturnToDraft}
                      onMouseEnter={(e) => hoverDeskItem(e.currentTarget, true, reducedMotion)}
                      onMouseLeave={(e) => hoverDeskItem(e.currentTarget, false, reducedMotion)}
                      className="spatial-plane inline-flex min-h-[36px] items-center gap-2 text-sm font-semibold text-[#142328] hover:text-[#006456]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {t(lang, 'returnToDraft')}: “{desk.deskState.docTitle}”
                      </span>
                    </button>
                    <span className="font-mono-tabular text-xs text-[#46575D]">
                      Esc
                    </span>
                  </div>
                )}

                {/* Synthetic Intelligence Plan / Offer Review */}
                {offerReview}

                {/* Focused Customer Request & Prior Thread */}
                {focusedThread && !activePlan && (
                  <div className="focused-thread-plane spatial-plane paper-sheet-card rounded-2xl border border-[#006456]/35 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#142328]/10 pb-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-xl font-semibold text-[#142328]">
                            {focusedThread.contact.name}
                          </h2>
                          <span className="text-[#142328]/35" aria-hidden="true">·</span>
                          <span className="font-mono-tabular text-xs text-[#46575D]">
                            {focusedThread.contact.email}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#46575D]">
                          {focusedThread.opportunity?.title} · Stage:{' '}
                          <span className="font-semibold text-[#006456]">
                            {focusedThread.opportunity?.stage || 'Qualified'}
                          </span>{' '}
                          {focusedThread.opportunity &&
                            `· ${formatMoney(focusedThread.opportunity.amountMinor, focusedThread.opportunity.currency, lang)}`}
                          {' · '}Owner: {focusedThread.assignedUserName || 'Shared Queue'}
                        </p>
                      </div>

                      {canWrite && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAiLabInitialTab('decisions');
                              setZoomLevel('ailab');
                            }}
                            className="thread-action-btn spatial-plane min-h-[40px] rounded-lg border border-[#142328]/18 bg-[#F5F1E8] px-3 py-1.5 text-xs font-semibold text-[#142328] hover:bg-white whitespace-nowrap shrink-0"
                          >
                            AI Score
                          </button>
                          {desk.availabilityThursday
                            .filter((s) => s.available && (s.startsAt.includes('16:30') || s.startsAt.includes('17:00')))
                            .map((slot) => (
                              <button
                                key={slot.startsAt}
                                type="button"
                                onClick={() => handleManualProposeSlot(slot, focusedThread)}
                                onMouseEnter={(e) => hoverDeskItem(e.currentTarget, true, reducedMotion)}
                                onMouseLeave={(e) => hoverDeskItem(e.currentTarget, false, reducedMotion)}
                                onFocus={(e) => hoverDeskItem(e.currentTarget, true, reducedMotion)}
                                onBlur={(e) => hoverDeskItem(e.currentTarget, false, reducedMotion)}
                                className="thread-action-btn spatial-plane min-h-[40px] rounded-lg bg-[#006456] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#005045] whitespace-nowrap shrink-0"
                              >
                                {lang === 'bn'
                                  ? `${formatTimeDhaka(slot.startsAt, lang)} প্রস্তাব করুন`
                                  : `Propose ${formatTimeDhaka(slot.startsAt, lang)}`}
                              </button>
                            ))}
                        </div>
                      )}
                    </div>

                    {/* Conflict explanation directly beside thread */}
                    {desk.availabilityThursday.some((s) => s.startsAt.includes('16:00') && !s.available) && (
                      <div className="thread-cascade-item spatial-plane mt-3 rounded-lg border border-[#8A460C]/30 bg-[#F7ECDF] px-3.5 py-2.5 text-xs text-[#8A460C]">
                        <span className="font-semibold">
                          {lang === 'bn' ? 'বৃহস্পতিবার বিকেল ৪:০০ ব্যস্ত:' : 'Thursday 4:00 PM Unavailable:'}
                        </span>{' '}
                        {lang === 'bn'
                          ? 'অন্য একটি মিটিং আছে। ক্যালেন্ডার থেকে খালি সময় বেছে নিন।'
                          : 'Another meeting is booked until 4:30 PM. Choose an available time on the calendar.'}
                      </div>
                    )}

                    {/* Thread message history */}
                    <div className="mt-4 space-y-2.5">
                      {focusedThread.messages.map((msg) => (
                        <div
                          key={msg.id}
                          onMouseEnter={(e) => hoverDeskItem(e.currentTarget, true, reducedMotion)}
                          onMouseLeave={(e) => hoverDeskItem(e.currentTarget, false, reducedMotion)}
                          className={`thread-cascade-item spatial-plane rounded-lg border px-3.5 py-2.5 text-sm ${
                            msg.direction === 'inbound'
                              ? 'border-[#142328]/14 bg-[#F5F1E8]'
                              : 'border-[#006456]/25 bg-[#E2F1EE]/65'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs text-[#46575D]">
                            <span className="font-semibold text-[#142328]">{msg.senderName}</span>
                            <span className="font-mono-tabular">
                              {formatTimeDhaka(msg.createdAt, lang)} · {msg.deliveryStatus}
                            </span>
                          </div>
                          <p className="bn-prose mt-1 text-[#142328]">{msg.body}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Clean office onboarding OR resting Launch proposal editor */}
                {!focusedThread && !activePlan && desk.office.onboardingMode === 'clean' && desk.threads.length === 0 && (
                  <CleanOfficeOnboarding
                    lang={lang}
                    desk={desk}
                    onCompleteStep={async (step) => {
                      await completeOnboardingStepApi(desk.office.slug, step, actorId);
                      await loadWorkspace(actorId, desk.office.slug);
                    }}
                    onTrySampleOrchid={() => handleSwitchOffice('orchid')}
                  />
                )}

                {!focusedThread && !activePlan && (
                  <ProposalDeskEditor
                    lang={lang}
                    deskState={desk.deskState}
                    canWrite={canWrite}
                    saveStatus={draftStatus}
                    onRetry={() => handleDraftChange({content:desk.deskState.content, selectionStart:desk.deskState.selectionStart, selectionEnd:desk.deskState.selectionEnd, scrollTop:desk.deskState.scrollTop})}
                    restoreSignal={restoreSignal}
                    onChangeDraft={handleDraftChange}
                  />
                )}
              </section>

              {/* RIGHT (~26% -> 3 cols): Team Availability, Tasks & Evidence Activity */}
              <aside
                aria-label={t(lang, 'teamRail')}
                className="desk-spatial-plane spatial-plane desk-glass-plane flex flex-col space-y-4 overflow-visible rounded-2xl border border-[#142328]/16 p-4"
              >
                <div>
                  <div className="flex items-center justify-between border-b border-[#142328]/10 pb-2.5">
                    <h2 className="kis-rail-title"><Users size={18}/>{bn ? 'আমার টিম' : 'Team'}</h2>
                    <button
                      type="button"
                      onClick={() => setZoomLevel('team')}
                      className="text-xs font-medium text-[#006456] hover:underline"
                    >
                      {lang === 'bn' ? 'সব দেখুন' : 'Manage'}
                    </button>
                  </div>

                  <div className="mt-2.5 space-y-2">
                    {desk.teamWorkload.map((member) => {
                      const isFocusedOwner = Boolean(
                        focusedThread && focusedThread.assignedUserId === member.userId
                      );
                      return (
                        <div
                          key={member.userId}
                          data-user-id={member.userId}
                          data-focused-owner={isFocusedOwner ? 'true' : 'false'}
                          onMouseEnter={(e) => hoverDeskItem(e.currentTarget, true, reducedMotion)}
                          onMouseLeave={(e) => {
                            hoverDeskItem(e.currentTarget, false, reducedMotion);
                          }}
                          className={`team-workload-item spatial-plane flex items-center justify-between rounded-lg border px-3 py-2 text-xs transition-colors ${
                            isFocusedOwner
                              ? 'border-[#006456]/45 bg-[#E2F1EE]/70'
                              : 'border-[#142328]/10 bg-[#F5F1E8]/80'
                          }`}
                        >
                        <span className="kis-initial" aria-hidden="true">{member.name.split(' ').map(w=>w[0]).slice(0,2).join('')}</span>
                        <div>
                            <p className="font-semibold text-[#142328]">{member.name}</p>
                            <p className="text-[11px] text-[#46575D]">
                            {member.active ? member.role.replace('_',' ') : (bn ? 'অনুমতি নেই' : 'Access revoked')}
                            </p>
                          </div>
                          <span className="font-mono-tabular font-semibold text-[#006456]">
                            {member.openTasksCount} {bn ? 'কাজ' : member.openTasksCount === 1 ? 'task' : 'tasks'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Tasks */}
                <div>
                  <h3 className="border-b border-[#142328]/10 pb-2 text-xs font-semibold uppercase tracking-wide text-[#46575D]">
                    {lang === 'bn' ? 'দায়িত্ব ও প্রস্তুতি' : 'Tasks & Handoffs'} ({desk.tasks.filter((tk) => tk.status === 'open').length})
                  </h3>
                  {desk.tasks.length === 0 ? (
                    <p className="mt-2 text-sm">{bn ? 'কোনো কাজ বাকি নেই।' : 'No tasks yet.'}</p>
                  ) : (
                    <div className="mt-2.5 space-y-2">
                      {desk.tasks.map((task) => (
                        <div
                          key={task.id}
                          onMouseEnter={(e) => hoverDeskItem(e.currentTarget, true, reducedMotion)}
                          onMouseLeave={(e) => hoverDeskItem(e.currentTarget, false, reducedMotion)}
                          className={`desk-task-item spatial-plane rounded-lg border p-2.5 text-xs ${
                            task.exceptionNote
                              ? 'border-[#8A460C]/40 bg-[#F7ECDF]'
                              : task.taskKind === 'booking_prep'
                                ? 'border-[#006456]/35 bg-[#E2F1EE]'
                                : 'border-[#142328]/12 bg-[#F5F1E8]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-[#142328]">{task.title}</p>
                            {task.status === 'completed' && (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#006456]" aria-hidden="true" />
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-[#46575D]">
                            <UserCheck className="mr-1 inline h-3 w-3 text-[#006456]" aria-hidden="true" />
                            {task.assigneeName} · Due {task.dueAt.slice(11, 16)} Dhaka
                          </p>
                          {task.exceptionNote && (
                            <p className="mt-1 text-[11px] font-medium text-[#8A460C]">{task.exceptionNote}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Activity Timeline */}
                <details className="kis-history">
                  <summary>{bn ? 'সাম্প্রতিক রেকর্ড' : 'Recent activity'}</summary>
                  <div className="mt-2 space-y-2">
                    {desk.auditEvents.slice(0, 5).map((ev) => (
                      <div key={ev.id} className="text-[11px] text-[#46575D]">
                        <p className="font-medium text-[#142328]">{ev.summary}</p>
                        <p className="font-mono-tabular text-[10px]">
                          {ev.eventType} · {ev.actorName}
                        </p>
                      </div>
                    ))}
                  </div>
                </details>
              </aside>
            </div>
          </div>
        ) : null}
      </main>

      {/* Front-Edge Command Bar ("What needs doing?" / "কী করতে চান?") + Spatial/List View Toggle */}
      {desk && !accessDeniedMsg && zoomLevel !== 'studio3d' && zoomLevel !== 'ailab' && (
        <div className="kis-dock">
          <div>
            <div id="kis-prompts" className="kis-prompts" hidden={!showPrompts}>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#006456]">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {t(lang, 'localRulesBadge')}:
              </span>
              {[
                {
                  label: 'সাড়ে চারটা প্রস্তাব করো। মীরা রাজি হলে তানিয়াকে দিও।',
                  cmd: 'সাড়ে চারটা প্রস্তাব করো। মীরা রাজি হলে তানিয়াকে দিও।',
                },
                {
                  label: 'আজ আমার কোন কাজটা আগে করা দরকার?',
                  cmd: 'আজ আমার কোন কাজটা আগে করা দরকার?',
                },
                {
                  label: 'How many leads need a reply?',
                  cmd: 'How many leads need a reply?',
                },
              ].map((preset) => (
                <button
                  key={preset.cmd}
                  type="button"
                  onClick={() => {
                    setInstructionInput(preset.cmd);
                    setShowPrompts(false);
                    document.getElementById('front-edge-command')?.focus();
                  }}
                  className="rounded-md border border-[#142328]/14 bg-[#FBF8F1] px-2.5 py-1 text-xs text-[#142328] hover:border-[#006456]/50 hover:bg-[#C9E9ED]/40"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setShowPrompts(false);
                handleRunInstruction();
              }}
              className="kis-controls"
            >
              <button type="button" aria-label={bn ? 'নমুনা নির্দেশ' : 'Suggested instructions'} aria-controls="kis-prompts" aria-expanded={showPrompts} onClick={() => setShowPrompts(v => !v)}>
                <Sparkles size={20} /><span>{bn ? 'লোকাল নিয়ম' : 'Local rules'}</span>
              </button>
              <div className="kis-input">
                <label htmlFor="front-edge-command" className="sr-only">
                  {t(lang, 'whatNeedsDoing')}
                </label>
                <input
                  id="front-edge-command"
                  value={instructionInput}
                  onChange={(e) => setInstructionInput(e.target.value)}
                  placeholder={t(lang,'whatNeedsDoing')}
                  className="min-h-[38px] w-full bg-transparent text-sm text-[#142328] placeholder:text-[#46575D]/75 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={planningBusy || !instructionInput.trim()}
                className="min-h-[44px] rounded-xl bg-[#006456] px-4 py-2 text-xs font-semibold text-white hover:bg-[#005045] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <span className="sr-only">{t(lang,'sendInstruction')}</span>
                {planningBusy ? '…' : <ArrowUp size={19}/>} 
              </button>

              <button
                type="button"
                onClick={() => {
                  const nextMode = viewMode === 'spatial' ? 'list' : 'spatial';
                  setViewMode(nextMode);
                  setZoomLevel('desk');
                  if (nextMode === 'list') {
                    navigateUrl(`/office/${desk.office.slug}/${listTab}`);
                  } else {
                    navigateUrl(`/office/${desk.office.slug}/desk`);
                    setRestoreSignal((n) => n + 1);
                  }
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#142328]/20 bg-[#FBF8F1] px-3.5 py-2 text-xs font-semibold text-[#142328] hover:bg-[#C9E9ED]/45 whitespace-nowrap shrink-0"
              >
                {viewMode === 'spatial' ? (
                  <>
                    <List className="h-4 w-4" aria-hidden="true" />
                    <span>{t(lang, 'listView')}</span>
                  </>
                ) : (
                  <>
                    <Layers className="h-4 w-4" aria-hidden="true" />
                    <span>{t(lang, 'spatialView')}</span>
                  </>
                )}
              </button>

            </form>
          </div>
        </div>
      )}

      {/* Mobile Thursday Slots Sheet */}
      {mobileSlotsOpen && desk && (
        <div role="dialog" aria-label="Thursday Schedule Slots" className="fixed inset-0 z-50 flex items-end bg-[#142328]/40 md:hidden">
          <div className="w-full rounded-t-2xl border-t border-[#142328]/16 bg-[#F5F1E8] p-5">
            <div className="flex items-center justify-between border-b border-[#142328]/10 pb-3">
              <h2 className="font-display text-lg font-semibold text-[#142328]">{t(lang, 'wallSchedule')}</h2>
              <button
                type="button"
                onClick={() => setMobileSlotsOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#142328]/16 bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {desk.availabilityThursday.map((slot) => (
                <button
                  key={slot.startsAt}
                  type="button"
                  disabled={!slot.available || !canWrite}
                  onClick={() => {
                    setMobileSlotsOpen(false);
                    handleManualProposeSlot(slot);
                  }}
                  className={`min-h-[48px] rounded-xl border p-3 text-left text-xs ${
                    slot.available
                      ? 'border-[#006456]/40 bg-[#FBF8F1] text-[#142328]'
                      : 'border-[#8A460C]/35 bg-[#F7ECDF] text-[#8A460C]'
                  }`}
                >
                  <p className="font-mono-tabular font-semibold">{formatTimeDhaka(slot.startsAt, lang)}</p>
                  <p className="mt-0.5">{slot.available ? t(lang, 'openSlot') : t(lang, 'occupiedSlot')}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Quick Navigation Drawer */}
      {mobileTeamOpen && desk && (
        <div role="dialog" aria-label="Quick navigation" className="fixed inset-0 z-50 flex items-end bg-[#142328]/40 lg:hidden">
          <div className="w-full rounded-t-2xl border-t border-[#142328]/16 bg-[#F5F1E8] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">{desk.office.name}</h2>
              <button type="button" onClick={() => setMobileTeamOpen(false)} className="h-10 w-10 rounded-lg border border-[#142328]/16 bg-white flex items-center justify-center">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-2">
              <button type="button" className="p-3 text-left" onClick={() => { setMobileTeamOpen(false); setZoomLevel('desk'); setViewMode('spatial'); navigateUrl('/office/'+officeSlug+'/desk'); }}>{t(lang,'deskZoom')}</button>
              <button type="button" onClick={() => { setMobileTeamOpen(false); setZoomLevel('team'); }} className="min-h-[44px] rounded-lg border border-[#142328]/18 bg-[#FBF8F1] text-xs font-semibold">
                {t(lang, 'teamZoom')}
              </button>
              <button type="button" onClick={() => { setMobileTeamOpen(false); setZoomLevel('agency'); }} className="min-h-[44px] rounded-lg border border-[#142328]/18 bg-[#FBF8F1] text-xs font-semibold">
                <Building2 className="mr-1 inline h-3.5 w-3.5" /> {t(lang, 'agencyZoom')}
              </button>
              <button type="button" onClick={() => { setMobileTeamOpen(false); setCmdOpen(true); }} className="min-h-[44px] rounded-lg border border-[#142328]/18 bg-[#FBF8F1] text-xs font-semibold">
                <Search className="mr-1 inline h-3.5 w-3.5" /> Search
              </button>
              <button type="button" onClick={() => { setMobileTeamOpen(false); setZoomLevel('studio3d'); }} className="min-h-[44px] rounded-lg border border-[#142328]/18 bg-[#FBF8F1] text-xs font-semibold text-[#006456]">
                <Box className="mr-1 inline h-3.5 w-3.5" /> {bn ? '৩ডি অফিস' : '3D Office'}
              </button>
              <button type="button" onClick={() => { setMobileTeamOpen(false); setAiLabInitialTab('chat'); setZoomLevel('ailab'); }} className="min-h-[44px] rounded-lg border border-[#142328]/18 bg-[#FBF8F1] text-xs font-semibold text-[#006456]">
                <Sparkles className="mr-1 inline h-3.5 w-3.5" /> AI & Media Lab
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Isolated Simulated Customer Inbox Drawer */}
      {simOpen && desk && (
        <DemoSimulatorDrawer
          lang={lang}
          officeName={desk.office.name}
          offers={desk.offers}
          threads={desk.threads}
          busy={simBusy}
          simFeedback={simFeedback}
          onRespond={handleSimRespond}
          onReplayThreeTimes={handleReplayThreeTimes}
          onTestCompetingRace={handleTestCompetingRace}
          onClose={() => setSimOpen(false)}
        />
      )}

      {/* Office-Scoped Search & Command Palette */}
      {cmdOpen && desk && (
        <CommandPaletteModal
          officeSlug={desk.office.slug}
          officeName={desk.office.name}
          actorId={actorId}
          onClose={() => setCmdOpen(false)}
          onSwitchView={(mode) => {
            setViewMode(mode);
            setZoomLevel('desk');
          }}
          onSwitchZoom={(zoom) => setZoomLevel(zoom)}
        />
      )}
    </div>
  );
}
