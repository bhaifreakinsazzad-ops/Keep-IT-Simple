import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Building2, Lock, Plus, Users } from 'lucide-react';
import type { AgencySummary, Language, Office, TeamMemberWorkload } from '../shared/types.ts';
import { t } from '../lib/i18n.ts';
import { runZoomScaleShift } from '../lib/motion.ts';

interface AgencyPortfolioViewProps {
  mode: 'team' | 'agency';
  lang: Language;
  activeOffice: Office;
  teamWorkload: TeamMemberWorkload[];
  agency: AgencySummary | null;
  canCreateOffice: boolean;
  canManageTeam: boolean;
  reducedMotion: boolean;
  creating: boolean;
  errorMsg: string | null;
  onSelectOffice: (slug: string) => void;
  onToggleMemberActive: (userId: string, active: boolean) => void;
  onCreateOffice: (payload: {
    name: string;
    slug: string;
    templateId: string;
    brandColor: string;
    monogram: string;
    timezone: string;
    currency: string;
  }) => void;
  onReturnToDesk: () => void;
}

const COLOR_SWATCHES = ['#006456', '#8A460C', '#142328', '#2C5282'];

export function AgencyPortfolioView({
  mode,
  lang,
  activeOffice,
  teamWorkload,
  agency,
  canCreateOffice,
  canManageTeam,
  reducedMotion,
  creating,
  errorMsg,
  onSelectOffice,
  onToggleMemberActive,
  onCreateOffice,
  onReturnToDesk,
}: AgencyPortfolioViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [name, setName] = useState('Dhaka FinTech Studio');
  const [slug, setSlug] = useState('dhaka-fintech');
  const [templateId, setTemplateId] = useState('tpl-growth-studio');
  const [brandColor, setBrandColor] = useState('#2C5282');
  const [monogram, setMonogram] = useState('DF');
  const [timezone, setTimezone] = useState('Asia/Dhaka');
  const [currency, setCurrency] = useState('BDT');

  useEffect(() => {
    runZoomScaleShift(containerRef.current, reducedMotion);
  }, [mode, reducedMotion]);

  if (mode === 'team') {
    return (
      <div ref={containerRef} className="spatial-plane mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#142328]/14 bg-[#FBF8F1] p-5">
          <div>
            <p className="text-xs font-medium text-[#46575D]">
              {activeOffice.name} · {lang === 'bn' ? 'টিম কাজের চাপ' : 'Team Workload Zoom'}
            </p>
            <h2 className="mt-1 font-display text-2xl font-semibold text-[#142328]">
              {lang === 'bn' ? `${activeOffice.name} টিম ও অ্যাক্সেস` : `${activeOffice.name} Team & Ownership`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onReturnToDesk}
            className="min-h-[42px] rounded-lg bg-[#006456] px-4 py-2 text-sm font-semibold text-white hover:bg-[#005045] whitespace-nowrap shrink-0"
          >
            {t(lang, 'returnToDraft')}
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {teamWorkload.map((member) => (
            <div
              key={member.userId}
              className="flex flex-col justify-between rounded-xl border border-[#142328]/14 bg-[#FBF8F1] p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#142328]">{member.name}</h3>
                    <p className="text-xs text-[#46575D]">
                      {member.email} · {member.role}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold ${member.active ? 'text-[#006456]' : 'text-[#8A460C]'}`}
                  >
                    {member.active ? (lang === 'bn' ? 'সক্রিয়' : 'Active') : (lang === 'bn' ? 'অ্যাক্সেস বন্ধ' : 'Access Revoked')}
                  </span>
                </div>

                <div className="mt-4 flex gap-6 border-t border-[#142328]/10 pt-3 text-sm">
                  <div>
                    <span className="block text-xs text-[#46575D]">{lang === 'bn' ? 'খোলা কাজ' : 'Open Tasks'}</span>
                    <span className="font-mono-tabular text-lg font-semibold text-[#142328]">{member.openTasksCount}</span>
                  </div>
                  <div>
                    <span className="block text-xs text-[#46575D]">{lang === 'bn' ? 'নির্ধারিত থ্রেড' : 'Threads'}</span>
                    <span className="font-mono-tabular text-lg font-semibold text-[#142328]">{member.assignedThreadsCount}</span>
                  </div>
                </div>
              </div>

              {canManageTeam && member.role === 'operator' && (
                <div className="mt-4 border-t border-[#142328]/10 pt-3">
                  <button
                    type="button"
                    onClick={() => onToggleMemberActive(member.userId, !member.active)}
                    className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      member.active
                        ? 'border-[#8A460C]/40 bg-[#F7ECDF] text-[#8A460C] hover:bg-[#8A460C]/15'
                        : 'border-[#006456]/40 bg-[#E2F1EE] text-[#006456] hover:bg-[#006456]/15'
                    }`}
                  >
                    {member.active
                      ? lang === 'bn'
                        ? `${member.name}-এর অ্যাক্সেস সাময়িক বন্ধ করুন`
                        : `Revoke ${member.name}'s Access (Test Manager Queue)`
                      : lang === 'bn'
                        ? `${member.name}-এর অ্যাক্সেস পুনরায় চালু করুন`
                        : `Restore ${member.name}'s Access`}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Agency Zoom View
  return (
    <div ref={containerRef} className="spatial-plane mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#142328]/14 bg-[#FBF8F1] p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#46575D]">
            <Building2 className="h-3.5 w-3.5 text-[#006456]" aria-hidden="true" />
            <span>{agency?.name || 'Riverlight'} · {lang === 'bn' ? 'এজেন্সি পোর্টফোলিও' : 'Agency Portfolio'}</span>
          </div>
          <h2 className="mt-1 font-display text-2xl font-semibold text-[#142328]">
            {lang === 'bn' ? 'অনুমোদিত অফিসসমূহ (গোপন বার্তা প্রদর্শিত হয় না)' : 'Permitted Offices · Counts Only'}
          </h2>
          <p className="mt-1 text-sm text-[#46575D]">
            {lang === 'bn'
              ? 'এজেন্সি স্তর থেকে শুধুমাত্র অনুমোদিত সংখ্যা দেখা যায়; গ্রাহকের কথোপকথন অফিসের ভেতরে সীমাবদ্ধ।'
              : 'Agency visibility shows permitted aggregate counts only. Customer message bodies remain isolated inside each office.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canCreateOffice && (
            <button
              type="button"
              onClick={() => setShowBuilder((v) => !v)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#006456] px-4 py-2 text-sm font-semibold text-white hover:bg-[#005045] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t(lang, 'createOffice')}
            </button>
          )}
          <button
            type="button"
            onClick={onReturnToDesk}
            className="min-h-[44px] rounded-lg border border-[#142328]/18 bg-[#F5F1E8] px-4 py-2 text-sm font-medium text-[#142328] hover:bg-[#C9E9ED]/40 whitespace-nowrap shrink-0"
          >
            {t(lang, 'returnToDraft')}
          </button>
        </div>
      </div>

      {/* Branded Office Builder */}
      {showBuilder && canCreateOffice && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onCreateOffice({ name, slug, templateId, brandColor, monogram, timezone, currency });
          }}
          className="rounded-xl border border-[#006456]/35 bg-[#FBF8F1] p-5 shadow-xs"
        >
          <h3 className="font-display text-lg font-semibold text-[#142328]">
            {lang === 'bn' ? 'সার্ভিস টেমপ্লেট থেকে নতুন ব্র্যান্ডেড অফিস খুলুন' : 'Launch Branded Office from Service Template'}
          </h3>
          <p className="mt-1 text-xs text-[#46575D]">
            {lang === 'bn'
              ? 'শুধুমাত্র কনফিগারেশন ও লিড ফর্ম তৈরি হবে—আগের কোনো গ্রাহক ডেটা কপি হবে না।'
              : 'Copies template configuration, inquiry form, and 15-minute rule only. Zero sample customer records transfer.'}
          </p>

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#46575D]">Office Name</label>
              <input
                required
                value={name}
                onChange={(e) => {
                  const v = e.target.value;
                  setName(v);
                  setSlug(v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
                  setMonogram(v.slice(0, 2).toUpperCase() || 'OF');
                }}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#142328]/18 bg-white px-3 text-sm text-[#142328]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#46575D]">Normalized Slug</label>
              <input
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className="font-mono-tabular mt-1 min-h-[40px] w-full rounded-lg border border-[#142328]/18 bg-white px-3 text-sm text-[#142328]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#46575D]">Service Template</label>
              <select
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#142328]/18 bg-white px-3 text-sm text-[#142328]"
              >
                <option value="tpl-growth-studio">Client Advisory (10 seats · 5 rules)</option>
                <option value="tpl-commerce-desk">Commerce Desk (10 seats · 5 rules)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#46575D]">Monogram & Brand Color</label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  maxLength={2}
                  value={monogram}
                  onChange={(e) => setMonogram(e.target.value.toUpperCase())}
                  className="font-mono-tabular min-h-[40px] w-16 rounded-lg border border-[#142328]/18 bg-white px-2.5 text-center text-sm font-bold text-[#142328]"
                />
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setBrandColor(hex)}
                    aria-label={`Select color ${hex}`}
                    className={`h-9 w-9 rounded-lg border-2 ${
                      brandColor === hex ? 'border-[#142328] scale-105' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#46575D]">Time Zone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#142328]/18 bg-white px-3 text-sm text-[#142328]"
              >
                <option value="Asia/Dhaka">Asia/Dhaka (UTC+06:00)</option>
                <option value="Asia/Singapore">Asia/Singapore (UTC+08:00)</option>
                <option value="UTC">UTC</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#46575D]">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#142328]/18 bg-white px-3 text-sm text-[#142328]"
              >
                <option value="BDT">BDT (Bangladeshi Taka)</option>
                <option value="USD">USD</option>
              </select>
            </div>
          </div>

          {errorMsg && (
            <p role="alert" className="mt-3 rounded-lg bg-[#F7ECDF] px-3 py-2 text-xs font-medium text-[#8A460C]">
              {errorMsg}
            </p>
          )}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="min-h-[40px] rounded-lg border border-[#142328]/18 px-4 py-2 text-xs font-medium text-[#142328]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="min-h-[40px] rounded-lg bg-[#006456] px-5 py-2 text-xs font-semibold text-white hover:bg-[#005045] disabled:opacity-50"
            >
              {creating ? 'Provisioning…' : 'Create Clean Office'}
            </button>
          </div>
        </form>
      )}

      {/* Office cards — counts only! */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {(agency?.offices || []).map((off) => (
          <div
            key={off.id}
            className="flex flex-col justify-between rounded-xl border border-[#142328]/14 bg-[#FBF8F1] p-5 transition-colors hover:border-[#006456]/45"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-lg font-mono-tabular text-sm font-bold text-white"
                    style={{ backgroundColor: off.brandColor }}
                  >
                    {off.monogram}
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#142328]">{off.name}</h3>
                    <p className="font-mono-tabular text-xs text-[#46575D]">
                      /{off.slug} · {off.timezone}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-medium text-[#46575D]">{off.onboardingMode}</span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#142328]/10 pt-3 text-xs">
                <div>
                  <span className="text-[#46575D]">Open Threads</span>
                  <p className="font-mono-tabular text-base font-semibold text-[#142328]">{off.openThreadsCount}</p>
                </div>
                <div>
                  <span className="text-[#46575D]">Pending Offers</span>
                  <p className="font-mono-tabular text-base font-semibold text-[#8A460C]">{off.pendingOffersCount}</p>
                </div>
                <div>
                  <span className="text-[#46575D]">Bookings</span>
                  <p className="font-mono-tabular text-base font-semibold text-[#006456]">{off.confirmedBookingsCount}</p>
                </div>
                <div>
                  <span className="text-[#46575D]">Open Tasks</span>
                  <p className="font-mono-tabular text-base font-semibold text-[#142328]">{off.openTasksCount}</p>
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[#142328]/10 pt-3">
              <span className="inline-flex items-center gap-1 text-[11px] text-[#46575D]">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Tenant isolated
              </span>
              <button
                type="button"
                onClick={() => onSelectOffice(off.slug)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#142328] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#006456] whitespace-nowrap shrink-0"
              >
                <span>Open Desk</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {!agency?.offices.some((o) => o.slug === 'orchid') && (
        <div className="flex items-center gap-2 rounded-xl border border-[#142328]/14 bg-[#C9E9ED]/35 px-4 py-3 text-xs text-[#142328]">
          <Users className="h-4 w-4 text-[#006456]" aria-hidden="true" />
          <span>
            Your current persona only has membership in {agency?.offices.map((o) => o.name).join(', ')}. Other Riverlight offices are hidden by server tenant isolation.
          </span>
        </div>
      )}
    </div>
  );
}
