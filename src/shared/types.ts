export type Role = 'agency_admin' | 'manager' | 'operator' | 'viewer';

export type Language = 'en' | 'bn';

export interface User {
  id: string;
  name: string;
  email: string;
  title: string;
  avatarInitials: string;
}

export interface Membership {
  id: string;
  userId: string;
  officeId: string;
  officeSlug: string;
  officeName: string;
  agencyId: string;
  role: Role;
  active: boolean;
}

export interface Office {
  id: string;
  agencyId: string;
  slug: string;
  name: string;
  timezone: string;
  currency: string;
  brandColor: string;
  monogram: string;
  templateId: string | null;
  onboardingMode: 'seeded' | 'clean';
  onboardingState: {
    inboxConnected: boolean;
    formCreated: boolean;
    sampleTried: boolean;
  };
  entitlements: {
    maxSeats: number;
    maxActiveRules: number;
    planName: string;
  };
  createdAt: string;
}

export interface AgencySummary {
  id: string;
  name: string;
  slug: string;
  offices: Array<{
    id: string;
    slug: string;
    name: string;
    brandColor: string;
    monogram: string;
    timezone: string;
    currency: string;
    openThreadsCount: number;
    pendingOffersCount: number;
    confirmedBookingsCount: number;
    openTasksCount: number;
    onboardingMode: 'seeded' | 'clean';
  }>;
}

export interface Contact {
  id: string;
  officeId: string;
  name: string;
  email: string;
  phone: string;
  marketingConsent: boolean;
  optedOut: boolean;
  source: string;
}

export interface Message {
  id: string;
  officeId: string;
  threadId: string;
  direction: 'inbound' | 'outbound';
  channel: 'demo_inbox' | 'email' | 'whatsapp' | 'form';
  senderName: string;
  body: string;
  deliveryStatus: 'received' | 'queued' | 'simulated' | 'delivered' | 'failed';
  createdAt: string;
}

export interface Opportunity {
  id: string;
  officeId: string;
  contactId: string;
  title: string;
  stage: 'Qualified' | 'Offer Sent' | 'Booked' | 'Closed Lost';
  amountMinor: number;
  currency: string;
  version: number;
  updatedAt: string;
}

export interface ThreadSummary {
  id: string;
  officeId: string;
  contact: Contact;
  opportunity: Opportunity | null;
  assignedUserId: string | null;
  assignedUserName: string | null;
  status: 'open' | 'pending_offer' | 'booked' | 'closed' | 'needs_review';
  needsReply: boolean;
  lastMessageAt: string;
  lastMessagePreview: string;
  lastMessageSender: string;
  unreadCount: number;
  messages: Message[];
}

export interface CalendarInterval {
  id: string;
  officeId: string;
  calendarId: string;
  startsAt: string;
  endsAt: string;
  kind: 'occupied' | 'booking' | 'internal';
  /** Stripped for occupied internal events so private details never leak */
  publicLabel: string;
  bookingId?: string;
  contactName?: string;
  assigneeName?: string;
  status?: 'confirmed' | 'cancelled' | 'completed';
}

export interface AvailabilitySlot {
  startsAt: string;
  endsAt: string;
  label: string;
  labelBn: string;
  available: boolean;
  reason?: string;
  reasonBn?: string;
}

export interface Offer {
  id: string;
  officeId: string;
  threadId: string;
  contactId: string;
  calendarId: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  timezone: string;
  channel: 'demo_inbox';
  replyBody: string;
  conditionalHandoffUserId: string | null;
  conditionalHandoffUserName: string | null;
  status: 'draft' | 'pending' | 'accepted' | 'declined' | 'expired' | 'superseded' | 'conflict';
  responseToken: string;
  approvalDigest: string;
  expiresAt: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface TaskItem {
  id: string;
  officeId: string;
  bookingId: string | null;
  threadId: string | null;
  assigneeUserId: string;
  assigneeName: string;
  title: string;
  taskKind: 'booking_prep' | 'follow_up' | 'general';
  dueAt: string;
  status: 'open' | 'completed' | 'cancelled';
  exceptionNote: string | null;
  version: number;
  createdAt: string;
}

export interface DeskDraftState {
  officeId: string;
  userId: string;
  docTitle: string;
  content: string;
  selectionStart: number;
  selectionEnd: number;
  scrollTop: number;
  selectedThreadId: string | null;
  activeFilter: 'all' | 'needs_reply' | 'pending';
  version: number;
  updatedAt: string;
}

export interface AuditEvent {
  id: string;
  officeId: string;
  actorId: string;
  actorName: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  summary: string;
  occurredAt: string;
}

export interface RuleItem {
  id: string;
  officeId: string;
  name: string;
  triggerEvent: string;
  delayMinutes: number;
  assigneeUserId: string;
  assigneeName: string;
  status: 'active' | 'paused';
  version: number;
  runs: Array<{
    id: string;
    status: 'completed' | 'skipped' | 'cancelled';
    reason: string;
    createdTaskId: string | null;
    occurredAt: string;
  }>;
}

export interface PublicFormInfo {
  id: string;
  officeId: string;
  officeName: string;
  officeSlug: string;
  brandColor: string;
  monogram: string;
  token: string;
  title: string;
  services: string[];
  active: boolean;
}

export interface ProposalEvidence {
  id: string;
  kind: 'message' | 'calendar' | 'staff' | 'thread';
  label: string;
  detail: string;
}

export interface ProposalPlan {
  id: string;
  intent: 'propose_meeting_with_handoff' | 'prioritize_work' | 'count_unreplied_leads' | 'unrecognized';
  engineLabel: 'Local rules' | 'Gemini (gemini-4-hydrogen)';
  officeId: string;
  threadId: string | null;
  contactId: string | null;
  contactName: string | null;
  calendarId: string | null;
  requestedSlotLabel: string | null;
  conflictDetected: boolean;
  conflictExplanation: string | null;
  suggestedStartsAt: string | null;
  suggestedEndsAt: string | null;
  alternativeStartsAt: string | null;
  timezone: string;
  recipientEmail: string | null;
  channel: 'demo_inbox';
  conditionalHandoffUserId: string | null;
  conditionalHandoffUserName: string | null;
  editableReply: string;
  expiryIso: string;
  approvalDigest: string;
  evidence: ProposalEvidence[];
  summaryTitle: string;
  summaryBody: string;
  rankedItems?: Array<{
    id: string;
    title: string;
    subtitle: string;
    dueAt?: string;
    threadId?: string | null;
  }>;
  missingFields: string[];
}

export interface TeamMemberWorkload {
  userId: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  openTasksCount: number;
  assignedThreadsCount: number;
}

export interface DeskPayload {
  demoClockIso: string;
  actor: User;
  membership: Membership;
  office: Office;
  deskState: DeskDraftState;
  threads: ThreadSummary[];
  intervals: CalendarInterval[];
  availabilityThursday: AvailabilitySlot[];
  offers: Offer[];
  tasks: TaskItem[];
  teamWorkload: TeamMemberWorkload[];
  auditEvents: AuditEvent[];
  rules: RuleItem[];
  publicForm: PublicFormInfo | null;
  cursor: number;
}

export interface ApiSuccess<T> {
  data: T;
  requestId: string;
  version?: number;
}

export interface ApiFailure {
  code: string;
  safeMessage: string;
  requestId: string;
  fieldErrors?: Record<string, string>;
  retryable: boolean;
  freshAvailability?: AvailabilitySlot[];
}
