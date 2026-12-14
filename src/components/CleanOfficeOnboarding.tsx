import { CheckCircle2, ExternalLink, FileSpreadsheet, Inbox, Sparkles } from 'lucide-react';
import type { DeskPayload, Language } from '../shared/types.ts';
import { t } from '../lib/i18n.ts';

interface CleanOfficeOnboardingProps {
  lang: Language;
  desk: DeskPayload;
  onCompleteStep: (step: 'inbox' | 'form' | 'sample') => void;
  onTrySampleOrchid: () => void;
}

export function CleanOfficeOnboarding({
  lang,
  desk,
  onCompleteStep,
  onTrySampleOrchid,
}: CleanOfficeOnboardingProps) {
  const { office, publicForm } = desk;
  const { inboxConnected, formCreated, sampleTried } = office.onboardingState;

  return (
    <div className="rounded-xl border border-[#142328]/14 bg-[#FBF8F1] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#142328]/10 pb-3">
        <div>
          <p className="text-xs font-semibold text-[#006456]">
            {office.name} · {lang === 'bn' ? 'পরিচ্ছন্ন অফিস সেটআপ' : 'Clean Office Onboarding'}
          </p>
          <h3 className="font-display text-lg font-semibold text-[#142328]">
            {lang === 'bn'
              ? 'আগের কোনো গ্রাহক ডেটা নেই—নিচের যেকোনো পথ বেছে নিন'
              : 'Zero sample records mixed in — choose how to start'}
          </h3>
        </div>
        <span className="font-mono-tabular text-xs text-[#46575D]">
          {office.entitlements.planName} · {office.currency}
        </span>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <div className="flex flex-col justify-between rounded-xl border border-[#142328]/12 bg-[#F5F1E8] p-4">
          <div>
            <Inbox className="h-5 w-5 text-[#006456]" aria-hidden="true" />
            <h4 className="mt-2 font-display text-base font-semibold text-[#142328]">{t(lang, 'cleanInboxTitle')}</h4>
            <p className="mt-1 text-xs text-[#46575D]">
              Enable local Demo Inbox transport or prepare email/WhatsApp channel routing for {office.name}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onCompleteStep('inbox')}
            className="mt-3 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#142328]/18 bg-white px-3 py-1.5 text-xs font-semibold text-[#142328] hover:bg-[#C9E9ED]/45"
          >
            {inboxConnected && <CheckCircle2 className="h-3.5 w-3.5 text-[#006456]" aria-hidden="true" />}
            <span>{inboxConnected ? 'Demo Inbox Connected' : 'Connect Demo Inbox'}</span>
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-[#142328]/12 bg-[#F5F1E8] p-4">
          <div>
            <FileSpreadsheet className="h-5 w-5 text-[#006456]" aria-hidden="true" />
            <h4 className="mt-2 font-display text-base font-semibold text-[#142328]">{t(lang, 'cleanFormTitle')}</h4>
            <p className="mt-1 text-xs text-[#46575D]">
              Public inquiry form with explicit marketing consent and a 15-minute follow-up rule.
            </p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {publicForm && (
              <a
                href={`/f/${publicForm.token}`}
                target="_blank"
                rel="noreferrer"
                onClick={() => onCompleteStep('form')}
                className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#006456] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#005045]"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{formCreated ? 'Open Inquiry Form' : 'Publish Form'}</span>
              </a>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-[#142328]/12 bg-[#F5F1E8] p-4">
          <div>
            <Sparkles className="h-5 w-5 text-[#8A460C]" aria-hidden="true" />
            <h4 className="mt-2 font-display text-base font-semibold text-[#142328]">{t(lang, 'cleanSampleTitle')}</h4>
            <p className="mt-1 text-xs text-[#46575D]">
              Tour the pre-seeded Orchid office separately without copying sample customers into {office.name}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onCompleteStep('sample');
              onTrySampleOrchid();
            }}
            className="mt-3 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#8A460C]/35 bg-[#F7ECDF] px-3 py-1.5 text-xs font-semibold text-[#8A460C] hover:bg-[#8A460C]/15"
          >
            <span>{sampleTried ? 'Open Sample Orchid' : 'Try Sample Orchid'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
