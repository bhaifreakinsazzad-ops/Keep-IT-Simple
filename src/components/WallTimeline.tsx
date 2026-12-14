import { Calendar, CheckCircle2, Lock, Clock } from 'lucide-react';
import type { AvailabilitySlot, CalendarInterval, Language } from '../shared/types.ts';
import { formatTimeDhaka, t } from '../lib/i18n.ts';
import { hoverDeskItem } from '../lib/motion.ts';

interface WallTimelineProps {
  lang: Language;
  timezone: string;
  intervals: CalendarInterval[];
  thursdaySlots: AvailabilitySlot[];
  highlightedStartIso?: string | null;
  canWrite: boolean;
  reducedMotion?: boolean;
  onSelectOpenSlot: (slot: AvailabilitySlot) => void;
  onOpenMobileSheet: () => void;
}

export function WallTimeline({
  lang,
  timezone,
  intervals,
  thursdaySlots,
  highlightedStartIso,
  canWrite,
  reducedMotion = false,
  onSelectOpenSlot,
  onOpenMobileSheet,
}: WallTimelineProps) {
  const confirmedBookings = intervals.filter((i) => i.kind === 'booking' && i.status === 'confirmed');
  const wedInternal = intervals.filter((i) => i.kind === 'internal' && i.startsAt.startsWith('2030-01-09'));

  return (
    <section
      aria-label={t(lang, 'wallSchedule')}
      className="wall-timeline-plane spatial-plane desk-glass-plane relative z-10 rounded-2xl border border-[#142328]/16 px-4 py-3.5 backdrop-blur-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm font-medium text-[#142328]">
          <Calendar className="h-4 w-4 text-[#006456]" aria-hidden="true" />
          <span>{t(lang, 'wallSchedule')}</span>
          <span className="text-[#142328]/35" aria-hidden="true">·</span>
          <span className="font-mono-tabular text-xs text-[#46575D]">{timezone}</span>
          {wedInternal.length > 0 && (
            <>
              <span className="hidden text-[#142328]/35 md:inline" aria-hidden="true">·</span>
              <span className="hidden text-xs text-[#46575D] md:inline">
                {lang === 'bn' ? 'আজ ১১:৩০ টিম মিটিং' : `Today ${formatTimeDhaka(wedInternal[0].startsAt, lang)} Standup`}
              </span>
            </>
          )}
        </div>

        {/* Mobile quick-sheet button */}
        <button
          type="button"
          onClick={onOpenMobileSheet}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#142328]/18 bg-[#F5F1E8] px-3 py-1.5 text-xs font-medium text-[#142328] hover:bg-[#C9E9ED]/40 md:hidden whitespace-nowrap shrink-0"
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {lang === 'bn' ? 'স্লট দেখুন' : 'View Slots'}
        </button>
      </div>

      {/* Horizontal wall strip — visible on tablet/desktop, crisp scroll-free grid */}
      <div className="mt-3 hidden grid-cols-6 gap-2 md:grid">
        {thursdaySlots.map((slot) => {
          const booking = confirmedBookings.find((b) => b.startsAt === slot.startsAt);
          const isHighlighted = highlightedStartIso === slot.startsAt;
          const timeText = formatTimeDhaka(slot.startsAt, lang);

          if (booking) {
            return (
              <div
                key={slot.startsAt}
                className="wall-slot-node spatial-plane flex flex-col justify-between rounded-xl border border-[#006456]/45 bg-[#E2F1EE]/95 px-3 py-2.5 text-[#142328] shadow-xs"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono-tabular text-xs font-bold text-[#006456]">{timeText}</span>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#006456]" aria-hidden="true" />
                </div>
                <p className="mt-1 truncate text-xs font-semibold text-[#006456]" title={booking.publicLabel}>
                  {booking.contactName ? `${t(lang, 'bookedSlot')} · ${booking.contactName}` : booking.publicLabel}
                </p>
              </div>
            );
          }

          if (!slot.available) {
            return (
              <div
                key={slot.startsAt}
                title={lang === 'bn' ? slot.reasonBn : slot.reason}
                className="wall-slot-node wall-slot-occupied spatial-plane flex flex-col justify-between rounded-xl border border-[#8A460C]/45 bg-[#F7ECDF]/95 px-3 py-2.5 text-[#142328] shadow-xs"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono-tabular text-xs font-bold text-[#8A460C]">{timeText}</span>
                  <Lock className="h-3.5 w-3.5 text-[#8A460C]" aria-hidden="true" />
                </div>
                <p className="mt-1 truncate text-xs font-semibold text-[#8A460C]">{t(lang, 'occupiedSlot')}</p>
              </div>
            );
          }

          return (
            <button
              key={slot.startsAt}
              type="button"
              disabled={!canWrite}
              onClick={() => onSelectOpenSlot(slot)}
              onMouseEnter={(e) => canWrite && hoverDeskItem(e.currentTarget, true, reducedMotion)}
              onMouseLeave={(e) => hoverDeskItem(e.currentTarget, false, reducedMotion)}
              onFocus={(e) => canWrite && hoverDeskItem(e.currentTarget, true, reducedMotion)}
              onBlur={(e) => hoverDeskItem(e.currentTarget, false, reducedMotion)}
              className={`wall-slot-node wall-slot-open spatial-plane flex min-h-[44px] flex-col justify-between rounded-xl border px-3 py-2.5 text-left shadow-xs transition-colors ${
                isHighlighted
                  ? 'border-[#006456] bg-[#C9E9ED]/85 ring-2 ring-[#006456]/35'
                  : 'border-[#142328]/16 bg-[#FBF8F1]/90 hover:border-[#006456]/65 hover:bg-[#C9E9ED]/55'
              } disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono-tabular text-xs font-bold text-[#142328]">{timeText}</span>
                <span className="text-[11px] font-semibold text-[#006456]">30m</span>
              </div>
              <p className="mt-1 truncate text-xs font-medium text-[#46575D]">{t(lang, 'openSlot')}</p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
