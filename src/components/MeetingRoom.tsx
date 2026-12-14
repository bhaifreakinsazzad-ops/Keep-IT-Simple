import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LumenCta } from '@designcodeio/threeui/components/LumenCta';
import { ArrowLeft, ArrowUpRight, Box, CalendarDays, Check, ChevronDown, Clock3, FileText, Inbox, LockKeyhole, UserRound } from 'lucide-react';
import type { AvailabilitySlot, DeskPayload, Language, ThreadSummary } from '../shared/types.ts';
import { formatTimeDhaka, t } from '../lib/i18n.ts';
import { TimeDial } from './TimeDial.tsx';
import { ThreeStudioView } from './ThreeStudioView.tsx';
import './meeting-room.css';

interface RoomProps {
  desk: DeskPayload;
  lang: Language;
  quiet: boolean;
  busy: boolean;
  active: ThreadSummary | null;
  review: ReactNode;
  onReview: (slot: AvailabilitySlot, thread: ThreadSummary) => void;
  onThread: (thread: ThreadSummary) => void;
  onDesk: () => void;
  onDraft: () => void;
  onDemoInbox: () => void;
}

export function MeetingRoom({ desk, lang, quiet, busy, active, review, onReview, onThread, onDesk, onDraft, onDemoInbox }: RoomProps) {
  const [explore, setExplore] = useState(false);
  const [choice, setChoice] = useState<{ thread: string; time: string } | null>(null);
  const [history, setHistory] = useState(false);
  useEffect(() => {
    if (!explore) return;
    const leaveRoom = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('[role="dialog"],dialog[open]')) return;
      event.stopPropagation();
      setExplore(false);
    };
    document.addEventListener('keydown', leaveRoom);
    return () => document.removeEventListener('keydown', leaveRoom);
  }, [explore]);
  const bn = lang === 'bn';
  const thread = active ?? desk.threads.find(item => item.needsReply) ?? desk.threads[0];
  const slots = desk.availabilityThursday;
  const blocked = slots.filter(slot => !slot.available);
  const firstConflict = slots.findIndex(s => !s.available);
  const afterBusy = slots.findIndex((slot, index) => slot.available && index > firstConflict);
  const picked = slots.findIndex(slot => slot.available && choice?.thread === thread?.id && slot.startsAt === choice?.time);
  const selectedIndex = picked >= 0 ? picked : afterBusy >= 0 ? afterBusy : slots.findIndex(s => s.available);
  const slot = slots[selectedIndex];
  const time = (iso: string) => formatTimeDhaka(iso, lang);
  const hasOffer = desk.offers.some(o => o.threadId === thread?.id && o.status === 'pending');
  const canOffer = thread && thread.status !== 'booked' && thread.status !== 'closed' && !hasOffer;
  const reviewRef = useRef<HTMLDivElement>(null);
  const actionRef = useRef<HTMLDivElement>(null);
  const wasReview = useRef(false);
  const reviewing = Boolean(review);
  useEffect(() => {
    if (reviewing) {
      reviewRef.current?.focus();
      reviewRef.current?.scrollIntoView({ block: 'start' });
    } else if (wasReview.current) {
      actionRef.current?.querySelector('button')?.focus();
    }
    wasReview.current = reviewing;
  }, [reviewing]);
  useEffect(() => { setHistory(false); }, [thread?.id]);

  if (explore && !reviewing) return (
    <ThreeStudioView desk={desk} lang={lang} quiet={quiet} onResume={onDraft}
      onSelectTime={iso => {
        if (thread) setChoice({ thread: thread.id, time: iso });
        setExplore(false);
      }}
      onReturnToDesk={() => setExplore(false)}
      onSelectThreadToDesk={item => { onThread(item); setExplore(false); }} />
  );

  return (
    <section className="meeting-room" aria-label={bn ? 'মিটিং রুম' : 'Meeting room'}>
      <header className="meeting-nav">
        <button type="button" onClick={onDesk}><ArrowLeft size={17}/>{bn ? 'ডেস্ক' : 'Desk'}</button>
        <div>
          {!reviewing && <button type="button" onClick={() => setExplore(true)} disabled={busy}>
            <Box size={17}/>{bn ? 'অফিস ঘুরে দেখুন' : 'Explore room'}
          </button>}
          <button type="button" onClick={onDemoInbox}>
            <Inbox size={17}/>{bn ? 'ডেমো ইনবক্স' : 'Demo inbox'}
          </button>
        </div>
      </header>
      {reviewing ? (
        <div className="meeting-review" tabIndex={-1} ref={reviewRef}>{review}</div>
      ) : (
        <div className="meeting-body">
          <div className="meeting-clock">
            <p><CalendarDays size={16}/>{desk.office.name} · {bn ? 'মিটিং রুম' : 'Meeting room'}</p>
            <h1>{bn ? 'বৃহস্পতিবার, ১০ জানুয়ারি' : 'Thursday, January 10'}</h1>
            <TimeDial slots={slots} selected={selectedIndex} lang={lang} quiet={quiet}
              onPick={index => {
                if (thread && slots[index]?.available && !busy) setChoice({ thread: thread.id, time: slots[index].startsAt });
              }} />
            <div className="meeting-key">
              <span><i/>{bn ? 'খালি' : 'Available'}</span>
              <span><LockKeyhole size={13}/>{bn ? 'ব্যস্ত' : 'Occupied'}</span>
              <span><Check size={15}/>{bn ? 'নির্বাচিত' : 'Selected'}</span>
            </div>
          </div>
          <div className="meeting-rail" data-offer={Boolean(canOffer && desk.membership.role !== 'viewer')}>
            <article className="meeting-card">
              <header>
                <span><Inbox size={17}/>{bn ? 'কথোপকথন' : 'Conversation'}</span>
                {thread && <label>
                  <select aria-label={bn ? 'কথোপকথন বাছুন' : 'Select conversation'} value={thread.id} disabled={busy}
                    onChange={event => {
                      const next = desk.threads.find(th => th.id === event.target.value);
                      if (next) onThread(next);
                    }}>
                    {desk.threads.map(item => <option key={item.id} value={item.id}>{item.contact.name}</option>)}
                  </select>
                  <ChevronDown size={14}/>
                </label>}
              </header>
              {thread ? <>
                <div className="meeting-person">
                  <span>{thread.contact.name.slice(0,1)}</span>
                  <div><h2>{thread.contact.name}</h2>
                    <p>{thread.opportunity?.title || thread.contact.email}</p>
                  </div>
                </div>
                <div className="meeting-message">
                  <p dir="auto">{thread.lastMessagePreview}</p>
                  <button type="button" aria-expanded={history} onClick={() => setHistory(v => !v)}>
                    {history ? (bn ? 'আগের বার্তা লুকান' : 'Hide history') : (bn ? 'আগের বার্তা' : 'View history')}
                    <ChevronDown size={14}/>
                  </button>
                  <time dateTime={thread.lastMessageAt}>{time(thread.lastMessageAt)}</time>
                </div>
                {history && <div className="meeting-history" tabIndex={0}>
                  {thread.messages.slice(0,-1).map(message => <p key={message.id}><strong>{message.senderName}</strong> · {time(message.createdAt)}<br/>{message.body}</p>)}
                  {thread.messages.length < 2 && <p>{bn ? 'আগের বার্তা নেই।' : 'No earlier messages.'}</p>}
                </div>}
                <dl>
                  <div><dt><UserRound size={16}/>{bn ? 'দায়িত্বে' : 'Owner'}</dt>
                    <dd>{thread.assignedUserName || (bn ? 'নির্ধারিত নয়' : 'Unassigned')}</dd></div>
                  {blocked.length > 0 && <div><dt><LockKeyhole size={16}/>{bn ? 'ব্যস্ত' : 'Occupied'}</dt>
                    <dd className="occupied-times">{blocked.map(s => time(s.startsAt)).join(' · ')}</dd></div>}
                  <div><dt><Clock3 size={16}/>{bn ? 'প্রস্তাবিত সময়' : 'Proposed time'}</dt>
                    <dd>{slot ? time(slot.startsAt) + ' – ' + time(slot.endsAt) : (bn ? 'খালি নেই' : 'No opening')}</dd></div>
                </dl>
                <div ref={actionRef} className="meeting-action">
                  {hasOffer ? <LumenCta label={bn ? 'অপেক্ষমাণ প্রস্তাব দেখুন' : 'View pending offer'} onClick={onDemoInbox}/> :
                  canOffer && desk.membership.role !== 'viewer' ?
                    <LumenCta disabled={!slot || busy} label={busy ? (bn ? 'খসড়া তৈরি হচ্ছে…' : 'Preparing draft…') :
                      (bn ? 'প্রস্তাব দেখে নিন' : 'Review offer')} onClick={() => slot && onReview(slot,thread)}/> :
                    <p role="status">{desk.membership.role === 'viewer' ? t(lang,'viewerReadOnly') :
                      thread.status === 'booked' ? (bn ? 'বুকিং নিশ্চিত' : 'Booking confirmed') : (bn ? 'কথোপকথন শেষ' : 'Conversation closed')}</p>}
                </div>
                {canOffer && desk.membership.role !== 'viewer' &&
                  <small>{bn ? 'পরের ধাপে বার্তা ও দায়িত্ব যাচাই করুন।' : 'Check the message and handoff before sending.'}</small>}
              </> : <p>{bn ? 'এখনও কোনো বার্তা আসেনি।' : 'No conversations in this office yet.'}</p>}
            </article>
            <button type="button" className="meeting-draft" onClick={onDraft} disabled={busy}>
              <FileText size={19}/><span>{bn ? 'খসড়ায় ফিরুন' : 'Resume draft'} <b>{desk.deskState.docTitle}</b></span><ArrowUpRight size={18}/>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
