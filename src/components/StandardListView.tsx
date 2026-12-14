import { useState } from 'react';
import { Calendar, CheckCircle2, FileText, GitBranch, Inbox, Pause, Play, Users, Briefcase } from 'lucide-react';
import type { AvailabilitySlot, DeskPayload, Language, ThreadSummary } from '../shared/types.ts';
import { formatMoney, formatTimeDhaka, t } from '../lib/i18n.ts';
import { ProposalDeskEditor } from './ProposalDeskEditor.tsx';

export type ListTab = 'inbox' | 'calendar' | 'people' | 'deals' | 'rules' | 'settings';

interface StandardListViewProps {
  lang: Language;
  desk: DeskPayload;
  activeTab: ListTab;
  canWrite: boolean;
  saveStatus: 'ready' | 'saving' | 'saved' | 'error';
  restoreSignal: number;
  onChangeTab: (tab: ListTab) => void;
  onSelectThread: (thread: ThreadSummary) => void;
  onProposeSlot: (slot: AvailabilitySlot, thread?: ThreadSummary) => void;
  onChangeDraft: (next: { content: string; selectionStart: number; selectionEnd: number; scrollTop: number }) => void;
  onToggleTask: (taskId: string, status: 'open' | 'completed') => void;
  onToggleRule: (ruleId: string, status: 'active' | 'paused') => void;
  onCancelBooking: (bookingId: string) => void;
}

export function StandardListView({
  lang,
  desk,
  activeTab,
  canWrite,
  saveStatus,
  restoreSignal,
  onChangeTab,
  onSelectThread,
  onProposeSlot,
  onChangeDraft,
  onToggleTask,
  onToggleRule,
  onCancelBooking,
}: StandardListViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'needs_reply' | 'booked'>('all');

  const filteredThreads = desk.threads.filter((th) => {
    if (statusFilter === 'needs_reply') return th.needsReply;
    if (statusFilter === 'booked') return th.status === 'booked';
    return true;
  });

  const tabs: Array<{ id: ListTab; label: string; icon: typeof Inbox }> = [
    { id: 'inbox', label: lang === 'bn' ? 'ইনবক্স ও খসড়া' : 'Inbox & Draft', icon: Inbox },
    { id: 'calendar', label: lang === 'bn' ? 'ক্যালেন্ডার' : 'Calendar', icon: Calendar },
    { id: 'people', label: lang === 'bn' ? 'গ্রাহক ও কাজ' : 'People & Tasks', icon: Users },
    { id: 'deals', label: lang === 'bn' ? 'ডিলসমূহ' : 'Deals', icon: Briefcase },
    { id: 'rules', label: lang === 'bn' ? 'অটোমেশন নিয়ম' : 'Rules', icon: GitBranch },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      {/* Sub-route segmented navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#142328]/14 bg-[#FBF8F1] px-4 py-2.5">
        <nav aria-label="Office sections" className="flex flex-wrap items-center gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#142328] text-white'
                    : 'text-[#46575D] hover:bg-[#142328]/5 hover:text-[#142328]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <span className="font-mono-tabular text-xs text-[#46575D]">
          /office/{desk.office.slug}/{activeTab}
        </span>
      </div>

      {activeTab === 'inbox' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-xl border border-[#142328]/14 bg-[#FBF8F1] p-4 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#142328]/10 pb-3">
              <h2 className="font-display text-lg font-semibold text-[#142328]">
                {desk.office.name} · {lang === 'bn' ? 'কথোপকথন' : 'Conversations'}
              </h2>
              <div className="flex gap-1 rounded-lg bg-[#F5F1E8] p-1">
                {(['all', 'needs_reply', 'booked'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setStatusFilter(f)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      statusFilter === f ? 'bg-white text-[#142328] shadow-xs' : 'text-[#46575D]'
                    }`}
                  >
                    {f === 'all' ? 'All' : f === 'needs_reply' ? 'Needs Reply' : 'Booked'}
                  </button>
                ))}
              </div>
            </div>

            {filteredThreads.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#46575D]">No threads match this filter in {desk.office.name}.</p>
            ) : (
              <div className="mt-3 divide-y divide-[#142328]/10">
                {filteredThreads.map((th) => (
                  <div key={th.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-semibold text-[#142328]">{th.contact.name}</span>
                        <span className="text-[#142328]/35" aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-xs text-[#46575D]">{th.contact.email}</span>
                      </div>
                      <p className="bn-prose mt-1 text-sm text-[#142328]">{th.lastMessagePreview}</p>
                      <p className="mt-1 text-xs text-[#46575D]">
                        Status: <span className="font-medium text-[#142328]">{th.status}</span> · Owner:{' '}
                        {th.assignedUserName || 'Unassigned'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectThread(th)}
                      className="min-h-[40px] rounded-lg border border-[#006456]/35 bg-white px-3 py-1.5 text-xs font-semibold text-[#006456] hover:bg-[#E2F1EE] whitespace-nowrap shrink-0"
                    >
                      {t(lang, 'bringToDesk')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <ProposalDeskEditor
              lang={lang}
              deskState={desk.deskState}
              canWrite={canWrite}
              saveStatus={saveStatus}
              onRetry={() => onChangeDraft({
                content: desk.deskState.content,
                selectionStart: desk.deskState.selectionStart,
                selectionEnd: desk.deskState.selectionEnd,
                scrollTop: desk.deskState.scrollTop,
              })}
              restoreSignal={restoreSignal}
              onChangeDraft={onChangeDraft}
            />
          </div>
        </div>
      )}

      {activeTab === 'calendar' && (
        <div className="rounded-xl border border-[#142328]/14 bg-[#FBF8F1] p-5">
          <h2 className="font-display text-lg font-semibold text-[#142328]">{t(lang, 'wallSchedule')}</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#142328]/12 text-xs text-[#46575D]">
                  <th className="py-2 pr-4">Time ({desk.office.timezone})</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Details</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#142328]/10">
                {desk.availabilityThursday.map((slot) => {
                  const bk = desk.intervals.find((i) => i.kind === 'booking' && i.status === 'confirmed' && i.startsAt === slot.startsAt);
                  return (
                    <tr key={slot.startsAt}>
                      <td className="font-mono-tabular py-3 pr-4 font-medium text-[#142328]">
                        {formatTimeDhaka(slot.startsAt, lang)}
                      </td>
                      <td className="py-3 pr-4">
                        {bk ? (
                          <span className="font-semibold text-[#006456]">{t(lang, 'bookedSlot')}</span>
                        ) : slot.available ? (
                          <span className="text-[#006456]">{t(lang, 'openSlot')}</span>
                        ) : (
                          <span className="font-medium text-[#8A460C]">{t(lang, 'occupiedSlot')}</span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#46575D]">
                        {bk
                          ? `${bk.publicLabel} · Owner: ${bk.assigneeName || 'Manager'}`
                          : slot.available
                            ? '30 minutes'
                            : lang === 'bn'
                              ? slot.reasonBn
                              : slot.reason}
                      </td>
                      <td className="py-3 text-right">
                        {bk && canWrite && bk.bookingId ? (
                          <button
                            type="button"
                            onClick={() => onCancelBooking(bk.bookingId!)}
                            className="min-h-[36px] rounded-lg border border-[#8A460C]/35 px-3 py-1 text-xs font-medium text-[#8A460C] hover:bg-[#F7ECDF]"
                          >
                            Cancel Booking
                          </button>
                        ) : slot.available && canWrite ? (
                          <button
                            type="button"
                            onClick={() => onProposeSlot(slot, desk.threads[0])}
                            className="min-h-[36px] rounded-lg bg-[#006456] px-3 py-1 text-xs font-semibold text-white hover:bg-[#005045]"
                          >
                            {t(lang, 'openOfferBuilder')}
                          </button>
                        ) : (
                          <span className="text-xs text-[#46575D]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'people' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[#142328]/14 bg-[#FBF8F1] p-5">
            <h2 className="font-display text-lg font-semibold text-[#142328]">Contacts ({desk.threads.length})</h2>
            <div className="mt-3 divide-y divide-[#142328]/10">
              {desk.threads.map((th) => (
                <div key={th.contact.id} className="py-2.5">
                  <p className="font-semibold text-[#142328]">{th.contact.name}</p>
                  <p className="font-mono-tabular text-xs text-[#46575D]">
                    {th.contact.email} · {th.contact.phone} · Source: {th.contact.source}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#142328]/14 bg-[#FBF8F1] p-5">
            <h2 className="font-display text-lg font-semibold text-[#142328]">Assigned Tasks ({desk.tasks.length})</h2>
            <div className="mt-3 space-y-2.5">
              {desk.tasks.map((task) => (
                <div key={task.id} className="flex items-start justify-between gap-3 rounded-lg border border-[#142328]/12 bg-[#F5F1E8] p-3">
                  <div>
                    <p className={`text-sm font-medium ${task.status === 'completed' ? 'line-through text-[#46575D]' : 'text-[#142328]'}`}>
                      {task.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[#46575D]">
                      Assignee: <span className="font-semibold text-[#142328]">{task.assigneeName}</span> · Due {task.dueAt.slice(11, 16)}
                    </p>
                    {task.exceptionNote && (
                      <p className="mt-1 text-xs font-medium text-[#8A460C]">{task.exceptionNote}</p>
                    )}
                  </div>
                  {canWrite && task.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id, task.status === 'open' ? 'completed' : 'open')}
                      className="min-h-[36px] rounded-lg border border-[#006456]/35 bg-white px-2.5 py-1 text-xs font-medium text-[#006456]"
                    >
                      {task.status === 'open' ? 'Complete' : 'Reopen'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'deals' && (
        <div className="rounded-xl border border-[#142328]/14 bg-[#FBF8F1] p-5">
          <h2 className="font-display text-lg font-semibold text-[#142328]">Pipeline Opportunities</h2>
          <table className="mt-4 w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#142328]/12 text-xs text-[#46575D]">
                <th className="py-2">Deal</th>
                <th className="py-2">Contact</th>
                <th className="py-2">Stage</th>
                <th className="py-2 text-right">Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#142328]/10">
              {desk.threads.map((th) =>
                th.opportunity ? (
                  <tr key={th.opportunity.id}>
                    <td className="py-3 font-medium text-[#142328]">{th.opportunity.title}</td>
                    <td className="py-3 text-[#46575D]">{th.contact.name}</td>
                    <td className="py-3">
                      <span
                        className={`font-semibold ${
                          th.opportunity.stage === 'Booked'
                            ? 'text-[#006456]'
                            : th.opportunity.stage === 'Offer Sent'
                              ? 'text-[#8A460C]'
                              : 'text-[#142328]'
                        }`}
                      >
                        {th.opportunity.stage}
                      </span>
                    </td>
                    <td className="font-mono-tabular py-3 text-right font-medium text-[#142328]">
                      {formatMoney(th.opportunity.amountMinor, th.opportunity.currency, lang)}
                    </td>
                  </tr>
                ) : null
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'rules' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#142328]/14 bg-[#FBF8F1] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#142328]">Versioned Automation Rules</h2>
                <p className="text-xs text-[#46575D]">
                  Inspect rule runs, see exact skip reasons, or pause automation without altering historical records.
                </p>
              </div>
              {desk.publicForm && (
                <a
                  href={`/f/${desk.publicForm.token}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#006456]/35 bg-[#E2F1EE] px-3 py-1.5 text-xs font-semibold text-[#006456] hover:bg-[#006456] hover:text-white"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Open Public Inquiry Form (/f/{desk.publicForm.token})
                </a>
              )}
            </div>

            <div className="mt-4 space-y-3">
              {desk.rules.map((rule) => (
                <div key={rule.id} className="rounded-xl border border-[#142328]/14 bg-[#F5F1E8] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-[#142328]">
                        {rule.name} <span className="font-mono-tabular text-xs text-[#46575D]">v{rule.version}</span>
                      </p>
                      <p className="text-xs text-[#46575D]">
                        Trigger: {rule.triggerEvent} · Delay: {rule.delayMinutes}m · Assignee: {rule.assigneeName}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`text-xs font-semibold ${rule.status === 'active' ? 'text-[#006456]' : 'text-[#8A460C]'}`}>
                        {rule.status === 'active' ? 'Active' : 'Paused'}
                      </span>
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => onToggleRule(rule.id, rule.status === 'active' ? 'paused' : 'active')}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#142328]/18 bg-white px-3 py-1 text-xs font-medium text-[#142328] hover:bg-[#C9E9ED]/35"
                        >
                          {rule.status === 'active' ? (
                            <>
                              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                              Pause Rule
                            </>
                          ) : (
                            <>
                              <Play className="h-3.5 w-3.5" aria-hidden="true" />
                              Activate Rule
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 border-t border-[#142328]/10 pt-2.5">
                    <p className="text-xs font-semibold text-[#46575D]">Rule Execution Log</p>
                    {rule.runs.length === 0 ? (
                      <p className="mt-1 text-xs text-[#46575D]">No rule runs yet. Submit the office inquiry form to trigger.</p>
                    ) : (
                      <div className="mt-1.5 space-y-1">
                        {rule.runs.map((run) => (
                          <div key={run.id} className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-[#142328]">
                              <CheckCircle2 className="mr-1 inline h-3.5 w-3.5 text-[#006456]" aria-hidden="true" />
                              {run.reason}
                            </span>
                            <span className="font-mono-tabular text-[#46575D]">{run.status}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
