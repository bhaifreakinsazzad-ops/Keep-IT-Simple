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
  const bn = lang === 'bn';

  return (
    <section aria-label={t(lang,'wallSchedule')} className="wall-timeline-plane spatial-plane desk-glass-plane">
      <div className="kis-date">
        <Calendar size={22} aria-hidden="true" />
        <div>
          <strong>{bn ? 'বৃহস্পতিবার, ১০ জানু' : 'Thursday, Jan 10'}</strong>
          <small>{timezone} · {bn ? '৩০ মিনিট' : '30 min'}</small>
        </div>
      </div>
      <button type="button" onClick={onOpenMobileSheet} className="flex items-center gap-2 rounded-xl bg-white px-3 min-h-11 text-xs font-semibold md:hidden">
        <Clock size={15} />{bn ? 'সময় দেখুন' : 'View slots'}
      </button>
      <div className="kis-slots">
        {thursdaySlots.map(slot => {
          const booking = confirmedBookings.find(item => item.startsAt === slot.startsAt);
          const time = formatTimeDhaka(slot.startsAt,lang);
          const title = booking?.contactName || booking?.publicLabel || (bn ? slot.reasonBn : slot.reason);
          if (booking || !slot.available) return (
            <div key={slot.startsAt} title={title} className={'wall-slot-node spatial-plane ' + (booking ? 'kis-booked' : 'wall-slot-occupied')}>
              <strong>{time}{booking ? <CheckCircle2 size={13}/> : <Lock size={13}/>}</strong>
              <small>{booking ? (booking.contactName || t(lang,'confirmedStatus')) : (bn ? 'ব্যস্ত' : 'Occupied')}</small>
            </div>
          );
          return (
            <button key={slot.startsAt} type="button" disabled={!canWrite}
              aria-pressed={highlightedStartIso === slot.startsAt}
              onClick={()=>onSelectOpenSlot(slot)}
              onMouseEnter={e=>canWrite && hoverDeskItem(e.currentTarget,true,reducedMotion)}
              onMouseLeave={e=>hoverDeskItem(e.currentTarget,false,reducedMotion)}
              className="wall-slot-node wall-slot-open spatial-plane">
              <strong>{time}</strong><small>{bn ? 'খালি' : 'Available'}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}
