import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Send, ShieldCheck, UserCheck, X } from 'lucide-react';
import type {
  AvailabilitySlot,
  Language,
  ProposalPlan,
  TeamMemberWorkload,
} from '../shared/types.ts';
import { formatTimeDhaka, t } from '../lib/i18n.ts';
import { runProposalReveal } from '../lib/motion.ts';

interface OfferReviewSurfaceProps {
  lang: Language;
  plan: ProposalPlan;
  availability: AvailabilitySlot[];
  teamWorkload: TeamMemberWorkload[];
  canWrite: boolean;
  reducedMotion: boolean;
  sending: boolean;
  errorMsg: string | null;
  onSelectThreadFromPlan: (threadId: string) => void;
  onSendOffer: (payload: {
    threadId: string;
    startsAt: string;
    replyBody: string;
    conditionalHandoffUserId: string | null;
    approvalDigest: string;
    proposalId: string;
  }) => void;
  onClose: () => void;
}

export function OfferReviewSurface({
  lang,
  plan,
  availability,
  teamWorkload,
  canWrite,
  reducedMotion,
  sending,
  errorMsg,
  onSelectThreadFromPlan,
  onSendOffer,
  onClose,
}: OfferReviewSurfaceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [startsAt, setStartsAt] = useState(plan.suggestedStartsAt || '2030-01-10T16:30:00+06:00');
  const [replyBody, setReplyBody] = useState(plan.editableReply);
  const [handoffUserId, setHandoffUserId] = useState<string>(plan.conditionalHandoffUserId || '');
  const [approvedSnapshot, setApprovedSnapshot] = useState<{
    startsAt: string;
    replyBody: string;
    handoffUserId: string;
  }>({
    startsAt: plan.suggestedStartsAt || '2030-01-10T16:30:00+06:00',
    replyBody: plan.editableReply,
    handoffUserId: plan.conditionalHandoffUserId || '',
  });
  const [explicitlyApproved, setExplicitlyApproved] = useState(true);

  useEffect(() => {
    setStartsAt(plan.suggestedStartsAt || '2030-01-10T16:30:00+06:00');
    setReplyBody(plan.editableReply);
    setHandoffUserId(plan.conditionalHandoffUserId || '');
    setApprovedSnapshot({
      startsAt: plan.suggestedStartsAt || '2030-01-10T16:30:00+06:00',
      replyBody: plan.editableReply,
      handoffUserId: plan.conditionalHandoffUserId || '',
    });
    setExplicitlyApproved(true);
    runProposalReveal(containerRef.current, reducedMotion);
  }, [plan.id, reducedMotion]);

  const materialChanged =
    startsAt !== approvedSnapshot.startsAt ||
    replyBody.trim() !== approvedSnapshot.replyBody.trim() ||
    handoffUserId !== approvedSnapshot.handoffUserId;

  const isApprovalValid = explicitlyApproved && !materialChanged;

  const openSlots = availability.filter((s) => s.available);
  const assignableStaff = teamWorkload.filter((m) => m.active && m.role !== 'viewer');

  if (plan.intent !== 'propose_meeting_with_handoff') {
    return (
      <div
        ref={containerRef}
        className="spatial-plane paper-sheet-card rounded-2xl border border-[#142328]/16 p-5"
      >
        <div className="proposal-unfold-item flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#006456]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{plan.engineLabel}</span>
            </div>
            <h3 className="mt-1 font-display text-lg font-semibold text-[#142328]">{plan.summaryTitle}</h3>
            <p className="bn-prose mt-1 text-sm text-[#46575D]">{plan.summaryBody}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close plan"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#142328]/14 text-[#142328] hover:bg-[#142328]/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {plan.rankedItems && plan.rankedItems.length > 0 && (
          <div className="proposal-unfold-item mt-4 space-y-2">
            {plan.rankedItems.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#142328]/12 bg-[#F5F1E8] px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#142328]">
                    <span className="font-mono-tabular mr-2 text-xs text-[#8A460C]">0{idx + 1}.</span>
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[#46575D]">{item.subtitle}</p>
                </div>
                {item.threadId && (
                  <button
                    type="button"
                    onClick={() => onSelectThreadFromPlan(item.threadId!)}
                    className="min-h-[36px] rounded-lg border border-[#006456]/30 bg-white px-3 py-1 text-xs font-medium text-[#006456] hover:bg-[#E2F1EE] whitespace-nowrap shrink-0"
                  >
                    {lang === 'bn' ? 'খুলুন' : 'Open thread'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {plan.evidence.length > 0 && (
          <div className="proposal-unfold-item mt-4 border-t border-[#142328]/10 pt-3">
            <p className="text-xs font-semibold text-[#46575D]">
              {lang === 'bn' ? 'প্রমাণসূত্র (Evidence)' : 'Supporting Evidence'}
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {plan.evidence.map((ev) => (
                <div key={ev.id} className="rounded-lg bg-[#C9E9ED]/35 px-3 py-2 text-xs text-[#142328]">
                  <span className="font-semibold">{ev.label}</span>
                  <span className="mx-1.5 text-[#142328]/40" aria-hidden="true">·</span>
                  <span className="text-[#46575D]">{ev.detail}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="spatial-plane paper-sheet-card rounded-2xl border border-[#8A460C]/35 p-5"
    >
      <div className="proposal-unfold-item flex items-start justify-between gap-3 border-b border-[#142328]/10 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#8A460C]">
            <span>{plan.engineLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{lang === 'bn' ? 'অনুমোদনের জন্য খসড়া' : 'Pending Review Before Send'}</span>
          </div>
          <h3 className="mt-1 font-display text-lg font-semibold text-[#142328]">{plan.summaryTitle}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close proposal review"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#142328]/14 text-[#142328] hover:bg-[#142328]/5"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {plan.conflictDetected && plan.conflictExplanation && (
        <div className="proposal-unfold-item mt-3 flex items-start gap-2.5 rounded-lg border border-[#8A460C]/30 bg-[#F7ECDF] px-3.5 py-2.5 text-sm text-[#8A460C]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="bn-prose">{plan.conflictExplanation}</p>
        </div>
      )}

      {/* Evidence links */}
      <div className="proposal-unfold-item mt-3 grid gap-2 sm:grid-cols-3">
        {plan.evidence.map((ev) => (
          <div key={ev.id} className="rounded-lg border border-[#142328]/10 bg-[#C9E9ED]/35 px-3 py-2 text-xs text-[#142328]">
            <p className="font-semibold">{ev.label}</p>
            <p className="mt-0.5 text-[#46575D]">{ev.detail}</p>
          </div>
        ))}
      </div>

      {/* Editable fields */}
      <div className="proposal-unfold-item mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold text-[#46575D]">
            {lang === 'bn' ? 'প্রস্তাবিত সময় (বৃহস্পতিবার ১০ জানুয়ারি)' : 'Proposed Slot (Thu, Jan 10)'}
          </label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {openSlots.map((slot) => (
              <button
                key={slot.startsAt}
                type="button"
                onClick={() => setStartsAt(slot.startsAt)}
                className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  startsAt === slot.startsAt
                    ? 'border-[#006456] bg-[#006456] text-white'
                    : 'border-[#142328]/18 bg-[#F5F1E8] text-[#142328] hover:bg-[#C9E9ED]/45'
                }`}
              >
                {formatTimeDhaka(slot.startsAt, lang)}
              </button>
            ))}
          </div>
          <p className="mt-1.5 font-mono-tabular text-xs text-[#46575D]">
            {plan.timezone} · {lang === 'bn' ? 'মেয়াদ' : 'Expires'}: 2030-01-10 15:30
          </p>
        </div>

        <div>
          <label htmlFor="handoff-select" className="block text-xs font-semibold text-[#46575D]">
            {lang === 'bn' ? 'সম্মতি পেলে পরবর্তী দায়িত্ব (শর্তসাপেক্ষ)' : 'Conditional Handoff (Only After Acceptance)'}
          </label>
          <select
            id="handoff-select"
            value={handoffUserId}
            onChange={(e) => setHandoffUserId(e.target.value)}
            className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#142328]/18 bg-white px-3 py-2 text-sm text-[#142328]"
          >
            <option value="">{lang === 'bn' ? 'স্বয়ংক্রিয়ভাবে ম্যানেজার কিউ' : 'Default Manager Queue'}</option>
            {assignableStaff.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name} ({m.role})
              </option>
            ))}
          </select>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#46575D]">
            <UserCheck className="h-3.5 w-3.5 text-[#006456]" aria-hidden="true" />
            <span>{t(lang, 'noPrematureHandoff')}</span>
          </p>
        </div>
      </div>

      <div className="proposal-unfold-item mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#46575D]">
          <label htmlFor="offer-reply-editor" className="font-semibold">
            {lang === 'bn' ? 'সম্পাদনাযোগ্য উত্তর (Demo Inbox)' : 'Editable Reply (Demo Inbox)'}
          </label>
          <span className="font-mono-tabular">
            {plan.contactName} ({plan.recipientEmail}) · Demo Inbox
          </span>
        </div>
        <textarea
          id="offer-reply-editor"
          rows={3}
          value={replyBody}
          onChange={(e) => setReplyBody(e.target.value)}
          className="bn-prose mt-1.5 w-full rounded-lg border border-[#142328]/18 bg-white p-3 text-base text-[#142328] focus:border-[#006456] focus:outline-none"
        />
      </div>

      {materialChanged && (
        <div className="proposal-unfold-item mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#8A460C]/35 bg-[#F7ECDF] px-3.5 py-2.5 text-xs text-[#8A460C]">
          <span>
            {lang === 'bn'
              ? 'গুরুত্বপূর্ণ তথ্য পরিবর্তন করা হয়েছে—আগের অনুমোদন বাতিল হয়েছে। পুনরায় নিশ্চিত করুন।'
              : 'Material offer fields were edited; previous approval digest invalidated. Re-approve to send.'}
          </span>
          <button
            type="button"
            onClick={() => {
              setApprovedSnapshot({ startsAt, replyBody, handoffUserId });
              setExplicitlyApproved(true);
            }}
            className="min-h-[36px] rounded-lg bg-[#8A460C] px-3 py-1.5 font-medium text-white hover:opacity-90 whitespace-nowrap shrink-0"
          >
            {lang === 'bn' ? 'পরিবর্তন অনুমোদন করুন' : 'Re-approve Changes'}
          </button>
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="mt-3 rounded-lg border border-[#8A460C]/40 bg-[#F7ECDF] px-3 py-2 text-xs font-medium text-[#8A460C]">
          {errorMsg}
        </p>
      )}

      <div className="proposal-unfold-item mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#142328]/10 pt-3">
        <div className="flex items-center gap-2 text-xs text-[#46575D]">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="font-mono-tabular">Digest: {plan.approvalDigest.slice(0, 12)}…</span>
          {isApprovalValid && (
            <span className="inline-flex items-center gap-1 font-medium text-[#006456]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {lang === 'bn' ? 'অনুমোদিত' : 'Approved'}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={!canWrite || sending || !plan.threadId || !replyBody.trim() || !isApprovalValid}
          onClick={() => {
            if (!plan.threadId) return;
            onSendOffer({
              threadId: plan.threadId,
              startsAt,
              replyBody,
              conditionalHandoffUserId: handoffUserId || null,
              approvalDigest: plan.approvalDigest,
              proposalId: plan.id,
            });
          }}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#006456] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#005045] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span>{sending ? (lang === 'bn' ? 'পাঠানো হচ্ছে…' : 'Sending…') : t(lang, 'sendToDemoInbox')}</span>
        </button>
      </div>
    </div>
  );
}
