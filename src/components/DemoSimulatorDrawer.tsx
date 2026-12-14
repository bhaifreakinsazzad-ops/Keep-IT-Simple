import { useState } from 'react';
import { Check, Clock, Copy, ExternalLink, RefreshCw, ShieldAlert, X, Zap } from 'lucide-react';
import type { Language, Offer, ThreadSummary } from '../shared/types.ts';
import { formatTimeDhaka } from '../lib/i18n.ts';

interface DemoSimulatorDrawerProps {
  lang: Language;
  officeName: string;
  offers: Offer[];
  threads: ThreadSummary[];
  busy: boolean;
  simFeedback: string | null;
  onRespond: (
    offer: Offer,
    choice: 'accept' | 'decline' | 'suggest' | 'expire',
    suggestedText?: string
  ) => void;
  onReplayThreeTimes: (offer: Offer) => void;
  onTestCompetingRace: (offer: Offer) => void;
  onClose: () => void;
}

export function DemoSimulatorDrawer({
  lang,
  officeName,
  offers,
  threads,
  busy,
  simFeedback,
  onRespond,
  onReplayThreeTimes,
  onTestCompetingRace,
  onClose,
}: DemoSimulatorDrawerProps) {
  const [customReply, setCustomReply] = useState('Could we do Friday morning or around 5:15 PM instead?');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const pendingOffers = offers.filter((o) => o.status === 'pending');
  const recentOffers = offers.slice(0, 4);

  return (
    <div
      role="dialog"
      aria-label="Simulated Customer Inbox"
      className="fixed inset-0 z-50 flex items-end justify-end bg-[#142328]/35 backdrop-blur-[2px] md:items-stretch"
    >
      <div className="flex h-[88vh] w-full flex-col border-l border-[#142328]/15 bg-[#F5F1E8] p-5 shadow-2xl md:h-full md:max-w-lg">
        <div className="flex items-start justify-between gap-3 border-b border-[#142328]/12 pb-3">
          <div>
            <p className="text-xs font-semibold text-[#8A460C]">
              {lang === 'bn' ? 'পৃথক ডেমো সিমুলেটর' : 'Isolated Demo Transport'} · {officeName}
            </p>
            <h2 className="font-display text-xl font-semibold text-[#142328]">
              {lang === 'bn' ? 'গ্রাহকের ইনবক্স (Mira View)' : 'Simulated Customer Inbox'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close customer simulator"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#142328]/16 bg-[#FBF8F1] text-[#142328] hover:bg-[#142328]/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
          {simFeedback && (
            <div
              role="status"
              className="rounded-lg border border-[#006456]/35 bg-[#E2F1EE] px-3.5 py-2.5 text-sm font-medium text-[#006456]"
            >
              {simFeedback}
            </div>
          )}

          {pendingOffers.length === 0 ? (
            <div className="rounded-xl border border-[#142328]/14 bg-[#FBF8F1] p-5 text-sm text-[#46575D]">
              <p className="font-medium text-[#142328]">
                {lang === 'bn'
                  ? 'এখনো কোনো অপেক্ষমাণ প্রস্তাব পাঠানো হয়নি।'
                  : 'No pending offer awaiting customer response.'}
              </p>
              <p className="mt-1">
                {lang === 'bn'
                  ? 'প্রথমে ডেস্ক থেকে "ডেমো ইনবক্সে পাঠান" চাপুন, তারপর এখানে মীরার পক্ষ থেকে সম্মতি বা প্রত্যাখ্যান পরীক্ষা করুন।'
                  : 'Propose 4:30 PM from the desk and send to Demo Inbox first, then accept, decline, or test conflicts here.'}
              </p>
            </div>
          ) : (
            pendingOffers.map((offer) => {
              const thread = threads.find((t) => t.id === offer.threadId);
              const contactName = thread?.contact.name || 'Customer';
              return (
                <div
                  key={offer.id}
                  className="rounded-xl border border-[#142328]/16 bg-[#FBF8F1] p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#142328]">
                      To: {contactName} ({thread?.contact.email})
                    </span>
                    <span className="font-mono-tabular text-xs font-medium text-[#8A460C]">
                      v{offer.version} · {formatTimeDhaka(offer.startsAt, lang)}
                    </span>
                  </div>

                  <p className="bn-prose mt-2.5 rounded-lg border border-[#142328]/10 bg-[#F5F1E8] p-3 text-sm text-[#142328]">
                    {offer.replyBody}
                  </p>

                  {offer.conditionalHandoffUserName && (
                    <p className="mt-2 text-xs text-[#46575D]">
                      {lang === 'bn'
                        ? `সম্মতি পেলে স্বয়ংক্রিয় দায়িত্ব: ${offer.conditionalHandoffUserName}`
                        : `Conditional handoff on commit: ${offer.conditionalHandoffUserName}`}
                    </p>
                  )}

                  {/* Primary customer actions */}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRespond(offer, 'accept')}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#006456] px-4 py-2 text-xs font-semibold text-white hover:bg-[#005045] disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {lang === 'bn' ? 'সম্মতি দিন (Accept)' : 'Accept Offer'}
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRespond(offer, 'decline')}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#8A460C]/40 bg-[#F7ECDF] px-3.5 py-2 text-xs font-semibold text-[#8A460C] hover:bg-[#8A460C]/15 disabled:opacity-50"
                    >
                      {lang === 'bn' ? 'প্রত্যাখ্যান (Decline)' : 'Decline'}
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRespond(offer, 'expire')}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#142328]/18 bg-white px-3 py-2 text-xs font-medium text-[#46575D] hover:bg-[#142328]/5 disabled:opacity-50"
                    >
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {lang === 'bn' ? 'মেয়াদ উত্তীর্ণ' : 'Simulate Expiry'}
                    </button>
                  </div>

                  {/* Ambiguous free-text reply */}
                  <div className="mt-3 border-t border-[#142328]/10 pt-3">
                    <label className="block text-xs font-medium text-[#46575D]">
                      {lang === 'bn' ? 'অন্য সময় প্রস্তাব / অস্পষ্ট উত্তর:' : 'Suggest another time (routes to human review):'}
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="text"
                        value={customReply}
                        onChange={(e) => setCustomReply(e.target.value)}
                        className="min-h-[38px] flex-1 rounded-lg border border-[#142328]/18 bg-white px-3 text-xs text-[#142328]"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRespond(offer, 'suggest', customReply)}
                        className="min-h-[38px] rounded-lg border border-[#142328]/20 bg-[#F5F1E8] px-3 text-xs font-medium text-[#142328] hover:bg-[#C9E9ED]/40 whitespace-nowrap shrink-0"
                      >
                        {lang === 'bn' ? 'পাঠান' : 'Suggest'}
                      </button>
                    </div>
                  </div>

                  {/* Concurrency, Idempotency & Public Link Tests */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#142328]/10 pt-3">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onReplayThreeTimes(offer)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#142328]/16 bg-white px-2.5 py-1 text-xs font-medium text-[#142328] hover:bg-[#C9E9ED]/35"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Replay 3x
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onTestCompetingRace(offer)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#8A460C]/30 bg-[#F7ECDF] px-2.5 py-1 text-xs font-medium text-[#8A460C] hover:bg-[#8A460C]/15"
                      >
                        <Zap className="h-3 w-3" aria-hidden="true" />
                        Test Competing Race
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <a
                        href={`/offer/${offer.responseToken}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#006456] hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        Public Link
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(`${window.location.origin}/offer/${offer.responseToken}`);
                          setCopiedToken(offer.id);
                          window.setTimeout(() => setCopiedToken(null), 1500);
                        }}
                        aria-label="Copy offer link"
                        className="rounded p-1 text-[#46575D] hover:bg-[#142328]/5"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      {copiedToken === offer.id && <span className="text-[11px] text-[#006456]">Copied</span>}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {recentOffers.length > 0 && (
            <div className="rounded-xl border border-[#142328]/12 bg-[#FBF8F1]/75 p-4">
              <p className="text-xs font-semibold text-[#46575D]">
                {lang === 'bn' ? 'প্রস্তাবের ইতিহাস' : 'Recent Offer States'}
              </p>
              <div className="mt-2 space-y-1.5">
                {recentOffers.map((o) => (
                  <div key={o.id} className="flex items-center justify-between text-xs">
                    <span className="font-mono-tabular text-[#142328]">
                      {o.id} · {formatTimeDhaka(o.startsAt, lang)}
                    </span>
                    <span
                      className={`font-semibold ${
                        o.status === 'accepted'
                          ? 'text-[#006456]'
                          : o.status === 'conflict' || o.status === 'declined'
                            ? 'text-[#8A460C]'
                            : 'text-[#46575D]'
                      }`}
                    >
                      {o.status} (v{o.version})
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-[#46575D]">
                <ShieldAlert className="h-3.5 w-3.5 text-[#8A460C]" aria-hidden="true" />
                <span>Read receipts never count as acceptance. Only explicit server-verified confirmation books.</span>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
