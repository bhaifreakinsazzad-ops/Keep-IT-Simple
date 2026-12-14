import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import type { PublicFormInfo } from '../shared/types.ts';
import { fetchPublicForm, submitPublicFormApi } from '../lib/api.ts';

interface PublicFormViewProps {
  token: string;
}

export function PublicFormView({ token }: PublicFormViewProps) {
  const [formInfo, setFormInfo] = useState<PublicFormInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('Nusrat Jahan');
  const [contactMethod, setContactMethod] = useState('nusrat.jahan@example.test');
  const [service, setService] = useState('');
  const [note, setNote] = useState('Looking for a pilot onboarding timeline next week.');
  const [marketingConsent, setMarketingConsent] = useState(true);
  const [requestId, setRequestId] = useState(() => `form-req-${Date.now()}`);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    submissionId: string;
    ruleOutcome: string;
    deduplicated: boolean;
    createdTaskId: string | null;
  } | null>(null);

  useEffect(() => {
    fetchPublicForm(token)
      .then((info) => {
        setFormInfo(info);
        setService(info.services[0] || 'General Inquiry');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load form.'));
  }, [token]);

  async function handleSubmit(useSameRequestId: boolean) {
    if (!formInfo) return;
    setSubmitting(true);
    setError(null);
    const keyToUse = useSameRequestId ? requestId : `form-req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (!useSameRequestId) setRequestId(keyToUse);

    try {
      const res = await submitPublicFormApi(token, keyToUse, {
        name,
        contactMethod,
        service,
        marketingConsent,
        note,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F1E8] px-4 py-10 text-[#142328]">
      <div className="mx-auto max-w-xl">
        <a
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#006456] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Keep IT Simple Workspace
        </a>

        <div className="mt-5 rounded-xl border border-[#142328]/16 bg-[#FBF8F1] p-6 shadow-xs">
          {error && !formInfo ? (
            <p className="text-sm font-medium text-[#8A460C]">{error}</p>
          ) : formInfo ? (
            <>
              <div className="flex items-center gap-3 border-b border-[#142328]/10 pb-4">
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-lg font-mono-tabular text-sm font-bold text-white"
                  style={{ backgroundColor: formInfo.brandColor }}
                >
                  {formInfo.monogram}
                </div>
                <div>
                  <p className="text-xs font-medium text-[#46575D]">{formInfo.officeName} · Public Inquiry</p>
                  <h1 className="font-display text-2xl font-semibold text-[#142328]">{formInfo.title}</h1>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSubmit(false);
                }}
                className="mt-5 space-y-4"
              >
                <div>
                  <label className="block text-xs font-semibold text-[#46575D]">Full Name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[#142328]/18 bg-white px-3 text-base text-[#142328]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#46575D]">Email or Phone</label>
                  <input
                    required
                    value={contactMethod}
                    onChange={(e) => setContactMethod(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[#142328]/18 bg-white px-3 text-base text-[#142328]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#46575D]">Service Needed</label>
                  <select
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[#142328]/18 bg-white px-3 text-base text-[#142328]"
                  >
                    {formInfo.services.map((svc) => (
                      <option key={svc} value={svc}>
                        {svc}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#46575D]">Project Note</label>
                  <textarea
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#142328]/18 bg-white p-3 text-base text-[#142328]"
                  />
                </div>

                <label className="flex items-start gap-2.5 rounded-lg border border-[#142328]/12 bg-[#F5F1E8] p-3 text-xs text-[#142328]">
                  <input
                    type="checkbox"
                    checked={marketingConsent}
                    onChange={(e) => setMarketingConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#006456]"
                  />
                  <span>
                    I consent to {formInfo.officeName} following up regarding this inquiry and recording my consent preference separately.
                  </span>
                </label>

                {error && <p className="rounded-lg bg-[#F7ECDF] p-3 text-xs font-medium text-[#8A460C]">{error}</p>}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[44px] rounded-lg bg-[#006456] px-5 py-2 text-sm font-semibold text-white hover:bg-[#005045] disabled:opacity-50"
                  >
                    {submitting ? 'Submitting…' : 'Submit Inquiry'}
                  </button>

                  {result && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleSubmit(true)}
                      className="min-h-[40px] rounded-lg border border-[#142328]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#142328] hover:bg-[#C9E9ED]/35"
                    >
                      Test Duplicate Submit (Same Request ID)
                    </button>
                  )}
                </div>
              </form>

              {result && (
                <div className="mt-5 rounded-xl border border-[#006456]/35 bg-[#E2F1EE] p-4 text-sm text-[#142328]">
                  <div className="flex items-center gap-2 font-semibold text-[#006456]">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {result.deduplicated
                        ? 'Duplicate submission blocked safely — original lead returned'
                        : 'Inquiry recorded in office'}
                    </span>
                  </div>
                  <p className="mt-1 font-mono-tabular text-xs text-[#46575D]">
                    Submission ID: {result.submissionId} · Rule outcome: {result.ruleOutcome}
                    {result.createdTaskId ? ` · Task: ${result.createdTaskId}` : ''}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-[#46575D]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#006456]" aria-hidden="true" />
                    Idempotency Key: <span className="font-mono-tabular">{requestId}</span>
                  </p>
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-[#46575D]">Loading public inquiry form…</p>
          )}
        </div>
      </div>
    </div>
  );
}
