import type {
  AgencySummary,
  AvailabilitySlot,
  DeskDraftState,
  DeskPayload,
  Language,
  Membership,
  Office,
  ProposalPlan,
  PublicFormInfo,
  User,
} from '../shared/types.ts';

export class ApiError extends Error {
  status: number;
  code: string;
  requestId: string;
  freshAvailability?: AvailabilitySlot[];

  constructor(status: number, code: string, message: string, requestId: string, freshAvailability?: AvailabilitySlot[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.freshAvailability = freshAvailability;
  }
}

export interface SessionData {
  actor: User;
  memberships: Membership[];
  agency: AgencySummary | null;
  demoClockIso: string;
  allDemoUsers: User[];
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  actorId?: string,
  idempotencyKey?: string
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (actorId) {
    headers.set('x-demo-user-id', actorId);
  }
  if (idempotencyKey) {
    headers.set('Idempotency-Key', idempotencyKey);
  }

  const res = await fetch(url, { ...options, headers });
  const json = await res.json();
  if (!res.ok) {
    throw new ApiError(
      res.status,
      json.code || 'API_ERROR',
      json.safeMessage || 'Request failed',
      json.requestId || '',
      json.freshAvailability
    );
  }
  return json.data as T;
}

export function fetchSession(actorId?: string): Promise<SessionData> {
  return requestJson<SessionData>('/api/v1/session', {}, actorId);
}

export function fetchDesk(officeKey: string, actorId?: string): Promise<DeskPayload> {
  return requestJson<DeskPayload>(`/api/v1/offices/${encodeURIComponent(officeKey)}/desk`, {}, actorId);
}

export function saveDeskStateApi(
  officeKey: string,
  actorId: string,
  payload: Partial<DeskDraftState>
): Promise<DeskDraftState> {
  return requestJson<DeskDraftState>(
    `/api/v1/offices/${encodeURIComponent(officeKey)}/desk-state`,
    { method: 'PUT', body: JSON.stringify(payload) },
    actorId
  );
}

export function generateProposalApi(
  officeKey: string,
  actorId: string,
  payload: { instruction: string; threadId?: string | null; locale?: Language }
): Promise<ProposalPlan> {
  return requestJson<ProposalPlan>(
    `/api/v1/offices/${encodeURIComponent(officeKey)}/proposals`,
    { method: 'POST', body: JSON.stringify(payload) },
    actorId
  );
}

export function createOfferApi(
  officeKey: string,
  actorId: string,
  idempotencyKey: string,
  payload: {
    threadId: string;
    startsAt: string;
    durationMinutes?: number;
    replyBody: string;
    conditionalHandoffUserId?: string | null;
    approvalDigest?: string;
    proposalId?: string;
  }
) {
  return requestJson<{ offerId: string; responseToken: string; status: string; deliveryStatus: string; approvalDigest: string }>(
    `/api/v1/offices/${encodeURIComponent(officeKey)}/offers`,
    { method: 'POST', body: JSON.stringify(payload) },
    actorId,
    idempotencyKey
  );
}

export function respondSimulatorOfferApi(
  officeKey: string,
  offerId: string,
  actorId: string,
  idempotencyKey: string,
  payload: { choice: 'accept' | 'decline' | 'suggest' | 'expire'; expectedVersion?: number; suggestedText?: string }
) {
  return requestJson<{
    outcome: string;
    offerId: string;
    bookingId?: string;
    taskId?: string;
    assigneeName?: string;
    exceptionNote?: string | null;
    replayed?: boolean;
    message?: string;
  }>(
    `/api/v1/offices/${encodeURIComponent(officeKey)}/simulator/offers/${encodeURIComponent(offerId)}/respond`,
    { method: 'POST', body: JSON.stringify(payload) },
    actorId,
    idempotencyKey
  );
}

export function spawnCompetingOfferApi(officeKey: string, actorId: string, startsAt = '2030-01-10T16:30:00+06:00') {
  return requestJson<{ offerId: string; responseToken: string; startsAt: string }>(
    `/api/v1/offices/${encodeURIComponent(officeKey)}/simulator/competing-offer`,
    { method: 'POST', body: JSON.stringify({ startsAt }) },
    actorId
  );
}

export function cancelBookingApi(officeKey: string, bookingId: string, actorId: string, reason: string) {
  return requestJson<{ bookingId: string; status: string }>(
    `/api/v1/offices/${encodeURIComponent(officeKey)}/bookings/${encodeURIComponent(bookingId)}/cancel`,
    { method: 'POST', body: JSON.stringify({ reason }) },
    actorId
  );
}

export function toggleMemberApi(officeKey: string, userId: string, active: boolean, actorId: string) {
  return requestJson<{ userId: string; active: boolean }>(
    `/api/v1/offices/${encodeURIComponent(officeKey)}/members/${encodeURIComponent(userId)}`,
    { method: 'PATCH', body: JSON.stringify({ active }) },
    actorId
  );
}

export function toggleTaskApi(officeKey: string, taskId: string, status: 'open' | 'completed', actorId: string) {
  return requestJson<{ taskId: string; status: string }>(
    `/api/v1/offices/${encodeURIComponent(officeKey)}/tasks/${encodeURIComponent(taskId)}`,
    { method: 'PATCH', body: JSON.stringify({ status }) },
    actorId
  );
}

export function toggleRuleApi(officeKey: string, ruleId: string, status: 'active' | 'paused', actorId: string) {
  return requestJson<{ ruleId: string; status: string }>(
    `/api/v1/offices/${encodeURIComponent(officeKey)}/rules/${encodeURIComponent(ruleId)}`,
    { method: 'PATCH', body: JSON.stringify({ status }) },
    actorId
  );
}

export function createOfficeApi(
  agencyId: string,
  actorId: string,
  payload: {
    name: string;
    slug: string;
    templateId: string;
    brandColor: string;
    monogram: string;
    timezone: string;
    currency: string;
  }
) {
  return requestJson<{ office: Office; formToken: string }>(
    `/api/v1/agencies/${encodeURIComponent(agencyId)}/offices`,
    { method: 'POST', body: JSON.stringify(payload) },
    actorId
  );
}

export function completeOnboardingStepApi(officeKey: string, step: 'inbox' | 'form' | 'sample', actorId: string) {
  return requestJson<{ officeId: string; step: string; completed: boolean }>(
    `/api/v1/offices/${encodeURIComponent(officeKey)}/onboarding/${step}`,
    { method: 'POST' },
    actorId
  );
}

export function searchOfficeApi(officeKey: string, query: string, actorId: string) {
  return requestJson<{ officeId: string; contacts: Array<{ id: string; name: string; email: string }>; tasks: Array<{ id: string; title: string; status: string; due_at: string }> }>(
    `/api/v1/offices/${encodeURIComponent(officeKey)}/search?q=${encodeURIComponent(query)}`,
    {},
    actorId
  );
}

export function fetchPublicForm(token: string) {
  return requestJson<PublicFormInfo>(`/api/v1/public/forms/${encodeURIComponent(token)}`);
}

export function submitPublicFormApi(
  token: string,
  idempotencyKey: string,
  payload: { name: string; contactMethod: string; service: string; marketingConsent: boolean; note?: string }
) {
  return requestJson<{
    submissionId: string;
    threadId: string;
    contactId: string;
    createdTaskId: string | null;
    ruleOutcome: string;
    deduplicated: boolean;
  }>(`/api/v1/public/forms/${encodeURIComponent(token)}/submissions`, { method: 'POST', body: JSON.stringify(payload) }, undefined, idempotencyKey);
}

export function fetchPublicOffer(token: string) {
  return requestJson<{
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
  }>(`/api/v1/public/offers/${encodeURIComponent(token)}`);
}

export function respondPublicOfferApi(
  token: string,
  idempotencyKey: string,
  payload: { choice: 'accept' | 'decline' | 'suggest'; expectedVersion: number; suggestedText?: string }
) {
  return requestJson<{
    outcome: string;
    offerId: string;
    bookingId?: string;
    taskId?: string;
    replayed?: boolean;
    message?: string;
  }>(`/api/v1/public/offers/${encodeURIComponent(token)}/respond`, { method: 'POST', body: JSON.stringify(payload) }, undefined, idempotencyKey);
}

export function resetDemoApi() {
  return requestJson<{ reset: boolean; demoClockIso: string }>('/api/v1/demo/reset', { method: 'POST' });
}

export function setDemoClockApi(iso: string) {
  return requestJson<{ demoClockIso: string }>('/api/v1/demo/clock', { method: 'POST', body: JSON.stringify({ iso }) });
}
