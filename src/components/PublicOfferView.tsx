import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock } from 'lucide-react';
import { fetchPublicOffer, respondPublicOfferApi } from '../lib/api.ts';
import { playBookingConfirmedSound, playBookingConflictSound } from '../lib/audioFeedback.ts';

interface PublicOfferViewProps {
  token: string;
}

export function PublicOfferView({ token }: PublicOfferViewProps) {
  const [offer, setOffer] = useState<{
    id: string;
    startsAt: string;
    endsAt: string;
    timezone: string;
    replyBody: string;
    status: string;
    expiresAt: string;
    version: number;
    officeName: string;
    brandColor: string;
    monogram: string;
    contactName: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcomeMsg, setOutcomeMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchPublicOffer(token)
      .then(setOffer)
      .catch((err) => setError(err instanceof Error ? err.message : 'Offer link not found.'));
  }, [token]);

  async function submitChoice(choice: 'accept' | 'decline') {
    if (!offer) return;
    setBusy(true);
    setError(null);
    try {
      const res = await respondPublicOfferApi(token, `pub-offer-${offer.id}-${choice}`, {
        choice,
        expectedVersion: offer.version,
      });
      if (res.outcome === 'confirmed') {
        playBookingConfirmedSound();
      } else {
        playBookingConflictSound();
      }
      setOutcomeMsg(
        res.outcome === 'confirmed'
          ? `Confirmed! Booking ${res.bookingId} locked on calendar.`
          : `Offer ${res.outcome}.`
      );
      const updated = await fetchPublicOffer(token);
      setOffer(updated);
    } catch (err) {
      playBookingConflictSound();
      setError(err instanceof Error ? err.message : 'Unable to respond.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F1E8] px-4 py-10 text-[#142328]">
      <div className="mx-auto max-w-lg">
        <a href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-[#006456] hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Keep IT Simple Workspace
        </a>

        <div className="mt-5 rounded-xl border border-[#142328]/16 bg-[#FBF8F1] p-6">
          {error && <p className="mb-3 rounded-lg bg-[#F7ECDF] p-3 text-xs font-medium text-[#8A460C]">{error}</p>}
          {offer ? (
            <>
              <div className="flex items-center gap-3 border-b border-[#142328]/10 pb-4">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-lg font-mono-tabular text-sm font-bold text-white"
                  style={{ backgroundColor: offer.brandColor }}
                >
                  {offer.monogram}
                </div>
                <div>
                  <p className="text-xs text-[#46575D]">{offer.officeName} · Single-Use Scheduling Link</p>
                  <h1 className="font-display text-xl font-semibold text-[#142328]">
                    Invitation for {offer.contactName}
                  </h1>
                </div>
              </div>

              <p className="bn-prose mt-4 rounded-lg border border-[#142328]/12 bg-[#F5F1E8] p-4 text-base text-[#142328]">
                {offer.replyBody}
              </p>

              <div className="mt-3 flex items-center gap-2 font-mono-tabular text-xs text-[#46575D]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {offer.startsAt.slice(0, 10)} · {offer.startsAt.slice(11, 16)}–{offer.endsAt.slice(11, 16)} ({offer.timezone})
                </span>
              </div>

              {outcomeMsg && (
                <div className="mt-4 flex items-center gap-2 rounded-lg bg-[#E2F1EE] p-3 text-sm font-semibold text-[#006456]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{outcomeMsg}</span>
                </div>
              )}

              {offer.status === 'pending' ? (
                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => submitChoice('accept')}
                    className="min-h-[44px] rounded-lg bg-[#006456] px-5 py-2 text-sm font-semibold text-white hover:bg-[#005045]"
                  >
                    Confirm Time
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => submitChoice('decline')}
                    className="min-h-[44px] rounded-lg border border-[#8A460C]/40 bg-[#F7ECDF] px-4 py-2 text-sm font-semibold text-[#8A460C]"
                  >
                    Decline
                  </button>
                </div>
              ) : (
                <p className="mt-4 text-xs font-medium text-[#46575D]">
                  Current offer status: <span className="font-semibold text-[#142328]">{offer.status}</span>
                </p>
              )}
            </>
          ) : (
            !error && <p className="text-sm text-[#46575D]">Loading invitation…</p>
          )}
        </div>
      </div>
    </div>
  );
}
