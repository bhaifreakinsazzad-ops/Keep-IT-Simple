import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import type {
  AgencySummary,
  AuditEvent,
  AvailabilitySlot,
  CalendarInterval,
  Contact,
  DeskDraftState,
  DeskPayload,
  Membership,
  Message,
  Offer,
  Office,
  Opportunity,
  PublicFormInfo,
  Role,
  RuleItem,
  TaskItem,
  TeamMemberWorkload,
  ThreadSummary,
  User,
} from '../shared/types.ts';
import { seedDatabaseIfEmpty } from './db.ts';

export class DomainError extends Error {
  status: number;
  code: string;
  fieldErrors?: Record<string, string>;
  retryable: boolean;
  freshAvailability?: AvailabilitySlot[];

  constructor(
    status: number,
    code: string,
    message: string,
    opts?: {
      fieldErrors?: Record<string, string>;
      retryable?: boolean;
      freshAvailability?: AvailabilitySlot[];
    }
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = opts?.fieldErrors;
    this.retryable = opts?.retryable ?? false;
    this.freshAvailability = opts?.freshAvailability;
  }
}

export function computeApprovalDigest(input: {
  officeId: string;
  threadId: string;
  contactId: string;
  startsAt: string;
  durationMinutes: number;
  replyBody: string;
  conditionalHandoffUserId: string | null;
}): string {
  const canonical = JSON.stringify({
    officeId: input.officeId,
    threadId: input.threadId,
    contactId: input.contactId,
    startsAt: input.startsAt,
    durationMinutes: input.durationMinutes,
    replyBody: input.replyBody.trim(),
    conditionalHandoffUserId: input.conditionalHandoffUserId || null,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function getDemoClock(db: Database.Database): string {
  const row = db.prepare("SELECT value FROM system_state WHERE key = 'demo_clock'").get() as { value: string } | undefined;
  return row?.value || '2030-01-09T09:00:00+06:00';
}

export function setDemoClock(db: Database.Database, iso: string): string {
  db.prepare("INSERT OR REPLACE INTO system_state (key, value) VALUES ('demo_clock', ?)").run(iso);
  bumpCursor(db);
  return iso;
}

export function getCursor(db: Database.Database): number {
  const row = db.prepare("SELECT value FROM system_state WHERE key = 'change_cursor'").get() as { value: string } | undefined;
  return Number(row?.value || '1');
}

export function bumpCursor(db: Database.Database): number {
  const next = getCursor(db) + 1;
  db.prepare("INSERT OR REPLACE INTO system_state (key, value) VALUES ('change_cursor', ?)").run(String(next));
  return next;
}

export function requireActor(db: Database.Database, actorIdHeader?: string): User {
  const actorId = actorIdHeader?.trim() || 'user-orchid-mgr';
  const row = db
    .prepare('SELECT id, name, email, title, avatar_initials FROM users WHERE id = ?')
    .get(actorId) as { id: string; name: string; email: string; title: string; avatar_initials: string } | undefined;
  if (!row) {
    throw new DomainError(401, 'UNAUTHORIZED', 'No valid session user found.');
  }
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    title: row.title,
    avatarInitials: row.avatar_initials,
  };
}

export function getActorMemberships(db: Database.Database, userId: string): Membership[] {
  const rows = db
    .prepare(
      `SELECT m.id, m.user_id, m.office_id, o.slug as office_slug, o.name as office_name, o.agency_id, m.role, m.active
       FROM memberships m
       JOIN offices o ON o.id = m.office_id
       WHERE m.user_id = ? AND m.active = 1
       ORDER BY o.created_at ASC`
    )
    .all(userId) as Array<{
    id: string;
    user_id: string;
    office_id: string;
    office_slug: string;
    office_name: string;
    agency_id: string;
    role: Role;
    active: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    officeId: r.office_id,
    officeSlug: r.office_slug,
    officeName: r.office_name,
    agencyId: r.agency_id,
    role: r.role,
    active: Boolean(r.active),
  }));
}

export function resolveOfficeByIdOrSlug(db: Database.Database, officeKey: string): Office {
  const row = db
    .prepare('SELECT * FROM offices WHERE id = ? OR slug = ? LIMIT 1')
    .get(officeKey, officeKey) as Record<string, unknown> | undefined;
  if (!row) {
    throw new DomainError(404, 'OFFICE_NOT_FOUND', 'Office not found.');
  }
  return mapOfficeRow(row);
}

function mapOfficeRow(row: Record<string, unknown>): Office {
  return {
    id: String(row.id),
    agencyId: String(row.agency_id),
    slug: String(row.slug),
    name: String(row.name),
    timezone: String(row.timezone),
    currency: String(row.currency),
    brandColor: String(row.brand_color),
    monogram: String(row.monogram),
    templateId: row.template_id ? String(row.template_id) : null,
    onboardingMode: (String(row.onboarding_mode) as 'seeded' | 'clean') || 'seeded',
    onboardingState: {
      inboxConnected: Boolean(row.inbox_connected),
      formCreated: Boolean(row.form_created),
      sampleTried: Boolean(row.sample_tried),
    },
    entitlements: {
      maxSeats: Number(row.max_seats || 12),
      maxActiveRules: Number(row.max_active_rules || 5),
      planName: String(row.plan_name || 'Pilot Growth'),
    },
    createdAt: String(row.created_at),
  };
}

export function requireOfficeMembership(
  db: Database.Database,
  userId: string,
  officeKey: string,
  options?: { writeRequired?: boolean; managerRequired?: boolean }
): { office: Office; membership: Membership } {
  const office = resolveOfficeByIdOrSlug(db, officeKey);
  const memRow = db
    .prepare(
      `SELECT m.id, m.user_id, m.office_id, o.slug as office_slug, o.name as office_name, o.agency_id, m.role, m.active
       FROM memberships m
       JOIN offices o ON o.id = m.office_id
       WHERE m.user_id = ? AND m.office_id = ? AND m.active = 1`
    )
    .get(userId, office.id) as
    | {
        id: string;
        user_id: string;
        office_id: string;
        office_slug: string;
        office_name: string;
        agency_id: string;
        role: Role;
        active: number;
      }
    | undefined;

  if (!memRow) {
    throw new DomainError(403, 'FORBIDDEN_OFFICE', 'You do not have active membership in this office.');
  }
  if (options?.writeRequired && memRow.role === 'viewer') {
    throw new DomainError(403, 'FORBIDDEN_VIEWER', 'Viewers have read-only access and cannot modify records.');
  }
  if (options?.managerRequired && memRow.role !== 'manager' && memRow.role !== 'agency_admin') {
    throw new DomainError(403, 'FORBIDDEN_MANAGER_ONLY', 'Manager or Agency Administrator permission required.');
  }

  return {
    office,
    membership: {
      id: memRow.id,
      userId: memRow.user_id,
      officeId: memRow.office_id,
      officeSlug: memRow.office_slug,
      officeName: memRow.office_name,
      agencyId: memRow.agency_id,
      role: memRow.role,
      active: Boolean(memRow.active),
    },
  };
}

export function getSessionInfo(db: Database.Database, actorIdHeader?: string) {
  const actor = requireActor(db, actorIdHeader);
  const memberships = getActorMemberships(db, actor.id);
  const allUsers = db
    .prepare('SELECT id, name, email, title, avatar_initials FROM users ORDER BY rowid ASC')
    .all() as Array<{ id: string; name: string; email: string; title: string; avatar_initials: string }>;

  const agency = getAgencySummaryForActor(db, actor.id);

  return {
    actor,
    memberships,
    agency,
    demoClockIso: getDemoClock(db),
    allDemoUsers: allUsers.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      title: u.title,
      avatarInitials: u.avatar_initials,
    })),
  };
}

export function getAgencySummaryForActor(db: Database.Database, actorId: string): AgencySummary | null {
  const memberships = getActorMemberships(db, actorId);
  if (memberships.length === 0) return null;
  const agencyId = memberships[0].agencyId;
  const agencyRow = db.prepare('SELECT id, name, slug FROM agencies WHERE id = ?').get(agencyId) as
    | { id: string; name: string; slug: string }
    | undefined;
  if (!agencyRow) return null;

  const isAgencyAdmin = memberships.some((m) => m.role === 'agency_admin');
  const permittedOfficeIds = new Set(memberships.map((m) => m.officeId));

  const officeRows = db
    .prepare('SELECT * FROM offices WHERE agency_id = ? ORDER BY created_at ASC')
    .all(agencyId) as Array<Record<string, unknown>>;

  const visibleOffices = officeRows
    .filter((o) => isAgencyAdmin || permittedOfficeIds.has(String(o.id)))
    .map((o) => {
      const oid = String(o.id);
      const openThreads = (
        db.prepare("SELECT COUNT(*) as c FROM threads WHERE office_id = ? AND status IN ('open', 'needs_review')").get(oid) as {
          c: number;
        }
      ).c;
      const pendingOffers = (
        db.prepare("SELECT COUNT(*) as c FROM offers WHERE office_id = ? AND status = 'pending'").get(oid) as { c: number }
      ).c;
      const confirmedBookings = (
        db.prepare("SELECT COUNT(*) as c FROM bookings WHERE office_id = ? AND status = 'confirmed'").get(oid) as { c: number }
      ).c;
      const openTasks = (
        db.prepare("SELECT COUNT(*) as c FROM tasks WHERE office_id = ? AND status = 'open'").get(oid) as { c: number }
      ).c;
      return {
        id: oid,
        slug: String(o.slug),
        name: String(o.name),
        brandColor: String(o.brand_color),
        monogram: String(o.monogram),
        timezone: String(o.timezone),
        currency: String(o.currency),
        openThreadsCount: openThreads,
        pendingOffersCount: pendingOffers,
        confirmedBookingsCount: confirmedBookings,
        openTasksCount: openTasks,
        onboardingMode: (String(o.onboarding_mode) as 'seeded' | 'clean') || 'seeded',
      };
    });

  return {
    id: agencyRow.id,
    name: agencyRow.name,
    slug: agencyRow.slug,
    offices: visibleOffices,
  };
}

export function getAvailability(
  db: Database.Database,
  officeId: string,
  dayIsoDate = '2030-01-10',
  _durationMinutes = 30
): AvailabilitySlot[] {
  const slotDefs = [
    { start: '15:00', end: '15:30', label: '3:00 PM – 3:30 PM', labelBn: 'বিকেল ৩:০০ – ৩:৩০' },
    { start: '15:30', end: '16:00', label: '3:30 PM – 4:00 PM', labelBn: 'বিকেল ৩:৩০ – ৪:০০' },
    { start: '16:00', end: '16:30', label: '4:00 PM – 4:30 PM', labelBn: 'বিকেল ৪:০০ – ৪:৩০' },
    { start: '16:30', end: '17:00', label: '4:30 PM – 5:00 PM', labelBn: 'বিকেল ৪:৩০ – ৫:০০' },
    { start: '17:00', end: '17:30', label: '5:00 PM – 5:30 PM', labelBn: 'বিকেল ৫:০০ – ৫:৩০' },
    { start: '17:30', end: '18:00', label: '5:30 PM – 6:00 PM', labelBn: 'বিকেল ৫:৩০ – ৬:০০' },
  ];

  const internalEvents = db
    .prepare('SELECT starts_at, ends_at, kind FROM calendar_events WHERE office_id = ?')
    .all(officeId) as Array<{ starts_at: string; ends_at: string; kind: string }>;

  const confirmedBookings = db
    .prepare("SELECT starts_at, ends_at FROM bookings WHERE office_id = ? AND status = 'confirmed'")
    .all(officeId) as Array<{ starts_at: string; ends_at: string }>;

  return slotDefs.map((slot) => {
    const startsAt = `${dayIsoDate}T${slot.start}:00+06:00`;
    const endsAt = `${dayIsoDate}T${slot.end}:00+06:00`;
    const startMs = Date.parse(startsAt);
    const endMs = Date.parse(endsAt);

    const hasInternalConflict = internalEvents.some(
      (ev) => Date.parse(ev.starts_at) < endMs && Date.parse(ev.ends_at) > startMs
    );
    const hasBookingConflict = confirmedBookings.some(
      (bk) => Date.parse(bk.starts_at) < endMs && Date.parse(bk.ends_at) > startMs
    );

    if (hasBookingConflict) {
      return {
        startsAt,
        endsAt,
        label: slot.label,
        labelBn: slot.labelBn,
        available: false,
        reason: 'Confirmed customer booking on calendar',
        reasonBn: 'এই সময়ে একটি নিশ্চিত বুকিং রয়েছে',
      };
    }
    if (hasInternalConflict) {
      return {
        startsAt,
        endsAt,
        label: slot.label,
        labelBn: slot.labelBn,
        available: false,
        reason: 'Occupied by an existing calendar meeting (private details hidden)',
        reasonBn: 'অন্য একটি মিটিং নির্ধারিত আছে (ব্যক্তিগত বিবরণ গোপন)',
      };
    }

    return {
      startsAt,
      endsAt,
      label: slot.label,
      labelBn: slot.labelBn,
      available: true,
    };
  });
}

export function getDeskPayload(db: Database.Database, officeKey: string, actorIdHeader?: string): DeskPayload {
  const actor = requireActor(db, actorIdHeader);
  const { office, membership } = requireOfficeMembership(db, actor.id, officeKey);

  // Desk state for this user + office (fallback to default template if user hasn't edited yet)
  let deskRow = db
    .prepare('SELECT * FROM desk_state WHERE office_id = ? AND user_id = ?')
    .get(office.id, actor.id) as Record<string, unknown> | undefined;

  if (!deskRow) {
    const now = getDemoClock(db);
    const defaultTitle = office.onboardingMode === 'clean' ? `${office.name} Onboarding Notes` : `${office.name} Working Draft`;
    const defaultBody =
      office.onboardingMode === 'clean'
        ? `Welcome to ${office.name}.\nUse this quiet desk to capture notes, connect your inbox, or publish an inquiry form.`
        : `${office.name} Client Proposal Draft`;
    db.prepare(
      `INSERT INTO desk_state (office_id, user_id, doc_title, content, selection_start, selection_end, scroll_top, selected_thread_id, active_filter, version, updated_at)
       VALUES (?, ?, ?, ?, 0, 0, 0, NULL, 'all', 1, ?)`
    ).run(office.id, actor.id, defaultTitle, defaultBody, now);
    deskRow = db
      .prepare('SELECT * FROM desk_state WHERE office_id = ? AND user_id = ?')
      .get(office.id, actor.id) as Record<string, unknown>;
  }

  const deskState: DeskDraftState = {
    officeId: office.id,
    userId: actor.id,
    docTitle: String(deskRow.doc_title),
    content: String(deskRow.content),
    selectionStart: Number(deskRow.selection_start || 0),
    selectionEnd: Number(deskRow.selection_end || 0),
    scrollTop: Number(deskRow.scroll_top || 0),
    selectedThreadId: deskRow.selected_thread_id ? String(deskRow.selected_thread_id) : null,
    activeFilter: (String(deskRow.active_filter) as 'all' | 'needs_reply' | 'pending') || 'all',
    version: Number(deskRow.version || 1),
    updatedAt: String(deskRow.updated_at),
  };

  // Threads scoped strictly to office.id
  const threadRows = db
    .prepare(
      `SELECT t.*, c.name as c_name, c.email as c_email, c.phone as c_phone,
              c.marketing_consent as c_consent, c.opted_out as c_opted_out, c.source as c_source,
              u.name as assigned_name,
              o.id as opp_id, o.title as opp_title, o.stage as opp_stage, o.amount_minor as opp_amount, o.currency as opp_currency, o.version as opp_version, o.updated_at as opp_updated
       FROM threads t
       JOIN contacts c ON c.id = t.contact_id AND c.office_id = t.office_id
       LEFT JOIN users u ON u.id = t.assigned_user_id
       LEFT JOIN opportunities o ON o.id = t.opportunity_id AND o.office_id = t.office_id
       WHERE t.office_id = ?
       ORDER BY t.last_message_at DESC`
    )
    .all(office.id) as Array<Record<string, unknown>>;

  const threads: ThreadSummary[] = threadRows.map((tr) => {
    const tid = String(tr.id);
    const msgs = db
      .prepare('SELECT * FROM messages WHERE office_id = ? AND thread_id = ? ORDER BY created_at ASC')
      .all(office.id, tid) as Array<Record<string, unknown>>;

    const mappedMsgs: Message[] = msgs.map((m) => ({
      id: String(m.id),
      officeId: office.id,
      threadId: tid,
      direction: String(m.direction) as 'inbound' | 'outbound',
      channel: String(m.channel) as Message['channel'],
      senderName: String(m.sender_name),
      body: String(m.body),
      deliveryStatus: String(m.delivery_status) as Message['deliveryStatus'],
      createdAt: String(m.created_at),
    }));

    const lastMsg = mappedMsgs[mappedMsgs.length - 1];
    const lastInbound = [...mappedMsgs].reverse().find((m) => m.direction === 'inbound');
    const lastOutbound = [...mappedMsgs].reverse().find((m) => m.direction === 'outbound');
    const optedOut = Boolean(tr.c_opted_out);
    const status = String(tr.status) as ThreadSummary['status'];
    const needsReply =
      !optedOut &&
      status !== 'closed' &&
      Boolean(lastInbound) &&
      (!lastOutbound || Date.parse(lastInbound!.createdAt) > Date.parse(lastOutbound.createdAt));

    const contact: Contact = {
      id: String(tr.contact_id),
      officeId: office.id,
      name: String(tr.c_name),
      email: String(tr.c_email),
      phone: String(tr.c_phone),
      marketingConsent: Boolean(tr.c_consent),
      optedOut,
      source: String(tr.c_source),
    };

    const opportunity: Opportunity | null = tr.opp_id
      ? {
          id: String(tr.opp_id),
          officeId: office.id,
          contactId: contact.id,
          title: String(tr.opp_title),
          stage: String(tr.opp_stage) as Opportunity['stage'],
          amountMinor: Number(tr.opp_amount || 0),
          currency: String(tr.opp_currency || office.currency),
          version: Number(tr.opp_version || 1),
          updatedAt: String(tr.opp_updated),
        }
      : null;

    return {
      id: tid,
      officeId: office.id,
      contact,
      opportunity,
      assignedUserId: tr.assigned_user_id ? String(tr.assigned_user_id) : null,
      assignedUserName: tr.assigned_name ? String(tr.assigned_name) : null,
      status,
      needsReply,
      lastMessageAt: String(tr.last_message_at),
      lastMessagePreview: lastMsg ? lastMsg.body : '',
      lastMessageSender: lastMsg ? lastMsg.senderName : contact.name,
      unreadCount: Number(tr.unread_count || 0),
      messages: mappedMsgs,
    };
  });

  // Calendar intervals (private details stripped for occupied!)
  const calEvents = db
    .prepare('SELECT id, calendar_id, starts_at, ends_at, kind, private_title FROM calendar_events WHERE office_id = ?')
    .all(office.id) as Array<{ id: string; calendar_id: string; starts_at: string; ends_at: string; kind: string; private_title: string }>;

  const bookingRows = db
    .prepare(
      `SELECT b.*, c.name as contact_name, u.name as assignee_name
       FROM bookings b
       JOIN contacts c ON c.id = b.contact_id AND c.office_id = b.office_id
       LEFT JOIN users u ON u.id = b.assignee_user_id
       WHERE b.office_id = ?`
    )
    .all(office.id) as Array<Record<string, unknown>>;

  const intervals: CalendarInterval[] = [
    ...calEvents.map((ev) => ({
      id: ev.id,
      officeId: office.id,
      calendarId: ev.calendar_id,
      startsAt: ev.starts_at,
      endsAt: ev.ends_at,
      kind: ev.kind as 'occupied' | 'internal',
      // Strip private details for occupied blocks!
      publicLabel: ev.kind === 'occupied' ? 'Occupied · Private slot' : ev.private_title,
    })),
    ...bookingRows.map((bk) => ({
      id: String(bk.id),
      officeId: office.id,
      calendarId: String(bk.calendar_id),
      startsAt: String(bk.starts_at),
      endsAt: String(bk.ends_at),
      kind: 'booking' as const,
      publicLabel: `Demo with ${String(bk.contact_name)}`,
      bookingId: String(bk.id),
      contactName: String(bk.contact_name),
      assigneeName: bk.assignee_name ? String(bk.assignee_name) : undefined,
      status: String(bk.status) as 'confirmed' | 'cancelled' | 'completed',
    })),
  ].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));

  const availabilityThursday = getAvailability(db, office.id, '2030-01-10', 30);

  // Offers
  const offerRows = db
    .prepare(
      `SELECT o.*, u.name as handoff_name
       FROM offers o
       LEFT JOIN users u ON u.id = o.conditional_handoff_user_id
       WHERE o.office_id = ?
       ORDER BY o.created_at DESC`
    )
    .all(office.id) as Array<Record<string, unknown>>;

  const offers: Offer[] = offerRows.map((o) => ({
    id: String(o.id),
    officeId: office.id,
    threadId: String(o.thread_id),
    contactId: String(o.contact_id),
    calendarId: String(o.calendar_id),
    startsAt: String(o.starts_at),
    endsAt: String(o.ends_at),
    durationMinutes: Number(o.duration_minutes),
    timezone: String(o.timezone),
    channel: 'demo_inbox',
    replyBody: String(o.reply_body),
    conditionalHandoffUserId: o.conditional_handoff_user_id ? String(o.conditional_handoff_user_id) : null,
    conditionalHandoffUserName: o.handoff_name ? String(o.handoff_name) : null,
    status: String(o.status) as Offer['status'],
    responseToken: String(o.response_token),
    approvalDigest: String(o.approval_digest),
    expiresAt: String(o.expires_at),
    version: Number(o.version),
    createdAt: String(o.created_at),
    updatedAt: String(o.updated_at),
  }));

  // Tasks
  const taskRows = db
    .prepare(
      `SELECT t.*, u.name as assignee_name
       FROM tasks t
       JOIN users u ON u.id = t.assignee_user_id
       WHERE t.office_id = ?
       ORDER BY t.due_at ASC`
    )
    .all(office.id) as Array<Record<string, unknown>>;

  const tasks: TaskItem[] = taskRows.map((t) => ({
    id: String(t.id),
    officeId: office.id,
    bookingId: t.booking_id ? String(t.booking_id) : null,
    threadId: t.thread_id ? String(t.thread_id) : null,
    assigneeUserId: String(t.assignee_user_id),
    assigneeName: String(t.assignee_name),
    title: String(t.title),
    taskKind: String(t.task_kind) as TaskItem['taskKind'],
    dueAt: String(t.due_at),
    status: String(t.status) as TaskItem['status'],
    exceptionNote: t.exception_note ? String(t.exception_note) : null,
    version: Number(t.version),
    createdAt: String(t.created_at),
  }));

  // Team workload in this office (including inactive members so manager can restore Tania!)
  const memberRows = db
    .prepare(
      `SELECT m.user_id, m.role, m.active, u.name, u.email
       FROM memberships m
       JOIN users u ON u.id = m.user_id
       WHERE m.office_id = ?
       ORDER BY m.rowid ASC`
    )
    .all(office.id) as Array<{ user_id: string; role: Role; active: number; name: string; email: string }>;

  const teamWorkload: TeamMemberWorkload[] = memberRows.map((m) => ({
    userId: m.user_id,
    name: m.name,
    email: m.email,
    role: m.role,
    active: Boolean(m.active),
    openTasksCount: tasks.filter((t) => t.assigneeUserId === m.user_id && t.status === 'open').length,
    assignedThreadsCount: threads.filter((th) => th.assignedUserId === m.user_id && th.status !== 'closed').length,
  }));

  // Audit events
  const auditRows = db
    .prepare('SELECT * FROM audit_events WHERE office_id = ? ORDER BY rowid DESC LIMIT 30')
    .all(office.id) as Array<Record<string, unknown>>;

  const auditEvents: AuditEvent[] = auditRows.map((a) => ({
    id: String(a.id),
    officeId: office.id,
    actorId: String(a.actor_id),
    actorName: String(a.actor_name),
    eventType: String(a.event_type),
    aggregateType: String(a.aggregate_type),
    aggregateId: String(a.aggregate_id),
    summary: String(a.summary),
    occurredAt: String(a.occurred_at),
  }));

  // Rules
  const ruleRows = db
    .prepare(
      `SELECT r.*, u.name as assignee_name
       FROM rules r
       JOIN users u ON u.id = r.assignee_user_id
       WHERE r.office_id = ?
       ORDER BY r.created_at ASC`
    )
    .all(office.id) as Array<Record<string, unknown>>;

  const rules: RuleItem[] = ruleRows.map((r) => {
    const runs = db
      .prepare('SELECT * FROM rule_runs WHERE office_id = ? AND rule_id = ? ORDER BY rowid DESC LIMIT 10')
      .all(office.id, String(r.id)) as Array<Record<string, unknown>>;
    return {
      id: String(r.id),
      officeId: office.id,
      name: String(r.name),
      triggerEvent: String(r.trigger_event),
      delayMinutes: Number(r.delay_minutes),
      assigneeUserId: String(r.assignee_user_id),
      assigneeName: String(r.assignee_name),
      status: String(r.status) as 'active' | 'paused',
      version: Number(r.version),
      runs: runs.map((run) => ({
        id: String(run.id),
        status: String(run.status) as 'completed' | 'skipped' | 'cancelled',
        reason: String(run.reason),
        createdTaskId: run.created_task_id ? String(run.created_task_id) : null,
        occurredAt: String(run.occurred_at),
      })),
    };
  });

  // Public form
  const formRow = db.prepare('SELECT * FROM forms WHERE office_id = ? LIMIT 1').get(office.id) as
    | Record<string, unknown>
    | undefined;
  const publicForm: PublicFormInfo | null = formRow
    ? {
        id: String(formRow.id),
        officeId: office.id,
        officeName: office.name,
        officeSlug: office.slug,
        brandColor: office.brandColor,
        monogram: office.monogram,
        token: String(formRow.token),
        title: String(formRow.title),
        services: JSON.parse(String(formRow.services_json)) as string[],
        active: Boolean(formRow.active),
      }
    : null;

  return {
    demoClockIso: getDemoClock(db),
    actor,
    membership,
    office,
    deskState,
    threads,
    intervals,
    availabilityThursday,
    offers,
    tasks,
    teamWorkload,
    auditEvents,
    rules,
    publicForm,
    cursor: getCursor(db),
  };
}

export function saveDeskState(
  db: Database.Database,
  officeKey: string,
  actorIdHeader: string | undefined,
  body: {
    docTitle?: string;
    content?: string;
    selectionStart?: number;
    selectionEnd?: number;
    scrollTop?: number;
    selectedThreadId?: string | null;
    activeFilter?: 'all' | 'needs_reply' | 'pending';
    expectedVersion?: number;
  }
): DeskDraftState {
  const actor = requireActor(db, actorIdHeader);
  const { office, membership } = requireOfficeMembership(db, actor.id, officeKey);
  const now = getDemoClock(db);

  // Viewers cannot overwrite document text, though they can inspect threads locally in memory.
  if (membership.role === 'viewer') {
    throw new DomainError(403, 'FORBIDDEN_VIEWER', 'Viewers cannot modify saved drafts.');
  }

  const existing = db
    .prepare('SELECT * FROM desk_state WHERE office_id = ? AND user_id = ?')
    .get(office.id, actor.id) as Record<string, unknown> | undefined;

  const nextVersion = existing ? Number(existing.version) + 1 : 1;
  const docTitle = body.docTitle ?? (existing ? String(existing.doc_title) : 'Launch proposal');
  const content = body.content ?? (existing ? String(existing.content) : '');
  const selectionStart = body.selectionStart ?? (existing ? Number(existing.selection_start) : 0);
  const selectionEnd = body.selectionEnd ?? (existing ? Number(existing.selection_end) : 0);
  const scrollTop = body.scrollTop ?? (existing ? Number(existing.scroll_top) : 0);
  const selectedThreadId =
    body.selectedThreadId !== undefined
      ? body.selectedThreadId
      : existing?.selected_thread_id
        ? String(existing.selected_thread_id)
        : null;
  const activeFilter = body.activeFilter ?? (existing ? String(existing.active_filter) : 'all');

  db.prepare(
    `INSERT INTO desk_state (office_id, user_id, doc_title, content, selection_start, selection_end, scroll_top, selected_thread_id, active_filter, version, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(office_id, user_id) DO UPDATE SET
       doc_title = excluded.doc_title,
       content = excluded.content,
       selection_start = excluded.selection_start,
       selection_end = excluded.selection_end,
       scroll_top = excluded.scroll_top,
       selected_thread_id = excluded.selected_thread_id,
       active_filter = excluded.active_filter,
       version = excluded.version,
       updated_at = excluded.updated_at`
  ).run(office.id, actor.id, docTitle, content, selectionStart, selectionEnd, scrollTop, selectedThreadId, activeFilter, nextVersion, now);

  bumpCursor(db);

  return {
    officeId: office.id,
    userId: actor.id,
    docTitle,
    content,
    selectionStart,
    selectionEnd,
    scrollTop,
    selectedThreadId,
    activeFilter: activeFilter as DeskDraftState['activeFilter'],
    version: nextVersion,
    updatedAt: now,
  };
}

export function createOfferFromDesk(
  db: Database.Database,
  officeKey: string,
  actorIdHeader: string | undefined,
  idempotencyKey: string,
  input: {
    threadId: string;
    startsAt: string;
    durationMinutes?: number;
    replyBody: string;
    conditionalHandoffUserId?: string | null;
    approvalDigest?: string;
    proposalId?: string;
  }
) {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey, { writeRequired: true });

  if (!idempotencyKey) {
    throw new DomainError(422, 'MISSING_IDEMPOTENCY_KEY', 'Idempotency-Key header is required.');
  }

  const payloadHash = crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');

  return db.transaction(() => {
    const replay = db
      .prepare('SELECT payload_hash, response_json FROM idempotency_keys WHERE office_id = ? AND idempotency_key = ?')
      .get(office.id, idempotencyKey) as { payload_hash: string; response_json: string } | undefined;

    if (replay) {
      if (replay.payload_hash !== payloadHash) {
        throw new DomainError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key already used with different request payload.');
      }
      return JSON.parse(replay.response_json);
    }

    const thread = db
      .prepare('SELECT * FROM threads WHERE id = ? AND office_id = ?')
      .get(input.threadId, office.id) as Record<string, unknown> | undefined;
    if (!thread) {
      throw new DomainError(404, 'THREAD_NOT_FOUND', 'Conversation thread not found in this office.');
    }

    const cal = db
      .prepare('SELECT id, timezone FROM calendars WHERE office_id = ? LIMIT 1')
      .get(office.id) as { id: string; timezone: string } | undefined;
    if (!cal) {
      throw new DomainError(422, 'NO_CALENDAR', 'No active calendar configured for this office.');
    }

    const duration = input.durationMinutes || 30;
    const startMs = Date.parse(input.startsAt);
    if (Number.isNaN(startMs)) {
      throw new DomainError(422, 'INVALID_TIME', 'Invalid appointment start time.');
    }
    const endsAtDate = new Date(startMs + duration * 60_000);
    // Format back in +06:00 for Asia/Dhaka consistency
    const endsAt = toDhakaIso(endsAtDate);

    // Check slot availability before offering
    const slots = getAvailability(db, office.id, input.startsAt.slice(0, 10), duration);
    const matchingSlot = slots.find((s) => s.startsAt === input.startsAt);
    if (matchingSlot && !matchingSlot.available) {
      throw new DomainError(409, 'SLOT_OCCUPIED', matchingSlot.reason || 'Requested slot is occupied.', {
        freshAvailability: slots,
      });
    }

    // Verify conditional handoff user belongs to THIS office and is active
    const handoffUserId = input.conditionalHandoffUserId || null;
    if (handoffUserId) {
      const mem = db
        .prepare("SELECT id FROM memberships WHERE office_id = ? AND user_id = ? AND active = 1 AND role != 'viewer'")
        .get(office.id, handoffUserId);
      if (!mem) {
        throw new DomainError(422, 'INVALID_HANDOFF_USER', 'Selected conditional assignee is not an active operator in this office.');
      }
    }

    // If proposalId is provided, enforce exact approval digest binding!
    const expectedDigest = computeApprovalDigest({
      officeId: office.id,
      threadId: String(thread.id),
      contactId: String(thread.contact_id),
      startsAt: input.startsAt,
      durationMinutes: duration,
      replyBody: input.replyBody,
      conditionalHandoffUserId: handoffUserId,
    });

    if (input.proposalId) {
      const prop = db
        .prepare('SELECT approval_digest, expires_at FROM proposals WHERE id = ? AND office_id = ?')
        .get(input.proposalId, office.id) as { approval_digest: string; expires_at: string } | undefined;
      if (prop && input.approvalDigest && input.approvalDigest !== expectedDigest) {
        throw new DomainError(
          409,
          'STALE_APPROVAL',
          'Material fields changed after proposal generation. Please review and re-approve before sending.'
        );
      }
    }

    const now = getDemoClock(db);
    const expiresAt = '2030-01-10T15:30:00+06:00';
    const offerId = `off-${crypto.randomUUID().slice(0, 8)}`;
    const responseToken = `tok-${crypto.randomUUID().slice(0, 12)}`;

    db.prepare(
      `INSERT INTO offers (id, office_id, thread_id, contact_id, calendar_id, starts_at, ends_at, duration_minutes, timezone, channel, reply_body, conditional_handoff_user_id, status, response_token, approval_digest, expires_at, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo_inbox', ?, ?, 'pending', ?, ?, ?, 1, ?, ?)`
    ).run(
      offerId,
      office.id,
      String(thread.id),
      String(thread.contact_id),
      cal.id,
      input.startsAt,
      endsAt,
      duration,
      office.timezone,
      input.replyBody.trim(),
      handoffUserId,
      responseToken,
      expectedDigest,
      expiresAt,
      now,
      now
    );

    // Update thread and opportunity to Offer Sent (NOT Booked!)
    db.prepare("UPDATE threads SET status = 'pending_offer', unread_count = 0, last_message_at = ? WHERE id = ? AND office_id = ?").run(
      now,
      String(thread.id),
      office.id
    );
    if (thread.opportunity_id) {
      db.prepare("UPDATE opportunities SET stage = 'Offer Sent', version = version + 1, updated_at = ? WHERE id = ? AND office_id = ?").run(
        now,
        String(thread.opportunity_id),
        office.id
      );
    }

    // Record simulated outbound message
    const msgId = `msg-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO messages (id, office_id, thread_id, direction, channel, sender_name, body, delivery_status, created_at)
       VALUES (?, ?, ?, 'outbound', 'demo_inbox', ?, ?, 'simulated', ?)`
    ).run(msgId, office.id, String(thread.id), actor.name, input.replyBody.trim(), now);

    // Audit + outbox events
    db.prepare(
      `INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at)
       VALUES (?, ?, ?, ?, 'offer.proposed', 'offer', ?, ?, ?)`
    ).run(
      `aud-${crypto.randomUUID().slice(0, 8)}`,
      office.id,
      actor.id,
      actor.name,
      offerId,
      `Proposed ${input.startsAt.slice(11, 16)} (${office.timezone}) to demo inbox${handoffUserId ? ' with conditional handoff' : ''}.`,
      now
    );

    db.prepare(
      `INSERT INTO outbox_events (id, office_id, event_type, aggregate_id, payload_json, status, attempts, created_at)
       VALUES (?, ?, 'offer.proposed', ?, ?, 'simulated', 1, ?)`
    ).run(`out-${crypto.randomUUID().slice(0, 8)}`, office.id, offerId, JSON.stringify({ offerId, channel: 'demo_inbox' }), now);

    bumpCursor(db);

    const result = {
      offerId,
      responseToken,
      status: 'pending',
      deliveryStatus: 'simulated',
      approvalDigest: expectedDigest,
    };

    db.prepare(
      `INSERT INTO idempotency_keys (office_id, idempotency_key, payload_hash, response_status, response_json, created_at)
       VALUES (?, ?, ?, 201, ?, ?)`
    ).run(office.id, idempotencyKey, payloadHash, JSON.stringify(result), now);

    return result;
  }).immediate();
}

export function respondToOffer(
  db: Database.Database,
  opts: {
    offerId?: string;
    token?: string;
    officeKey?: string;
    choice: 'accept' | 'decline' | 'suggest' | 'expire';
    expectedVersion?: number;
    idempotencyKey: string;
    suggestedText?: string;
  }
) {
  if (!opts.idempotencyKey) {
    throw new DomainError(422, 'MISSING_IDEMPOTENCY_KEY', 'Idempotency-Key is required for offer responses.');
  }

  return db.transaction(() => {
    const offerRow = opts.token
      ? (db.prepare('SELECT * FROM offers WHERE response_token = ?').get(opts.token) as Record<string, unknown> | undefined)
      : (db.prepare('SELECT * FROM offers WHERE id = ?').get(opts.offerId) as Record<string, unknown> | undefined);

    if (!offerRow) {
      throw new DomainError(404, 'OFFER_NOT_FOUND', 'Offer not found.');
    }

    const officeId = String(offerRow.office_id);
    if (opts.officeKey) {
      const resolved = resolveOfficeByIdOrSlug(db, opts.officeKey);
      if (resolved.id !== officeId) {
        throw new DomainError(404, 'OFFER_NOT_FOUND', 'Offer does not belong to this office.');
      }
    }

    const payloadHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ offerId: offerRow.id, choice: opts.choice, suggestedText: opts.suggestedText || '' }))
      .digest('hex');

    // Replay check!
    const replay = db
      .prepare('SELECT payload_hash, response_json FROM idempotency_keys WHERE office_id = ? AND idempotency_key = ?')
      .get(officeId, opts.idempotencyKey) as { payload_hash: string; response_json: string } | undefined;

    if (replay) {
      if (replay.payload_hash !== payloadHash) {
        throw new DomainError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key already used with different choice.');
      }
      const parsed = JSON.parse(replay.response_json);
      return { ...parsed, replayed: true };
    }

    const currentVersion = Number(offerRow.version);
    if (opts.expectedVersion !== undefined && opts.expectedVersion !== currentVersion) {
      // If already accepted and client sends replay or stale version, return current state clearly
      if (offerRow.status === 'accepted' && opts.choice === 'accept') {
        const existingBooking = db
          .prepare('SELECT id, starts_at, ends_at, assignee_user_id FROM bookings WHERE office_id = ? AND offer_id = ?')
          .get(officeId, String(offerRow.id)) as Record<string, unknown> | undefined;
        return {
          outcome: 'confirmed',
          replayed: true,
          offerId: String(offerRow.id),
          bookingId: existingBooking ? String(existingBooking.id) : null,
          message: 'Already confirmed earlier; duplicate acceptance returned first outcome safely.',
        };
      }
      throw new DomainError(409, 'STALE_VERSION', 'Offer state changed since you opened it. Please refresh.');
    }

    if (offerRow.status !== 'pending') {
      if (offerRow.status === 'accepted' && opts.choice === 'accept') {
        const existingBooking = db
          .prepare('SELECT id FROM bookings WHERE office_id = ? AND offer_id = ?')
          .get(officeId, String(offerRow.id)) as { id: string } | undefined;
        return {
          outcome: 'confirmed',
          replayed: true,
          offerId: String(offerRow.id),
          bookingId: existingBooking?.id || null,
          message: 'Offer already accepted; idempotently returning confirmed booking.',
        };
      }
      throw new DomainError(409, 'OFFER_NOT_PENDING', `Offer is currently ${String(offerRow.status)}.`);
    }

    const now = getDemoClock(db);
    const contact = db
      .prepare('SELECT id, name FROM contacts WHERE id = ? AND office_id = ?')
      .get(String(offerRow.contact_id), officeId) as { id: string; name: string };
    const thread = db
      .prepare('SELECT id, opportunity_id FROM threads WHERE id = ? AND office_id = ?')
      .get(String(offerRow.thread_id), officeId) as { id: string; opportunity_id: string | null };

    // Handle explicit expiry simulation or expired clock
    if (opts.choice === 'expire' || Date.parse(now) > Date.parse(String(offerRow.expires_at))) {
      db.prepare("UPDATE offers SET status = 'expired', version = version + 1, updated_at = ? WHERE id = ? AND office_id = ?").run(
        now,
        String(offerRow.id),
        officeId
      );
      db.prepare("UPDATE threads SET status = 'open' WHERE id = ? AND office_id = ?").run(thread.id, officeId);
      db.prepare(
        `INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at)
         VALUES (?, ?, 'system', 'Offer Expiry', 'offer.expired', 'offer', ?, 'Offer link expired before acceptance; no booking or handoff created.', ?)`
      ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, officeId, String(offerRow.id), now);
      bumpCursor(db);

      const res = { outcome: 'expired', offerId: String(offerRow.id), replayed: false };
      db.prepare(
        `INSERT INTO idempotency_keys (office_id, idempotency_key, payload_hash, response_status, response_json, created_at)
         VALUES (?, ?, ?, 200, ?, ?)`
      ).run(officeId, opts.idempotencyKey, payloadHash, JSON.stringify(res), now);
      return res;
    }

    if (opts.choice === 'decline') {
      db.prepare("UPDATE offers SET status = 'declined', version = version + 1, updated_at = ? WHERE id = ? AND office_id = ?").run(
        now,
        String(offerRow.id),
        officeId
      );
      db.prepare("UPDATE threads SET status = 'open', unread_count = 1, last_message_at = ? WHERE id = ? AND office_id = ?").run(
        now,
        thread.id,
        officeId
      );
      if (thread.opportunity_id) {
        db.prepare("UPDATE opportunities SET stage = 'Qualified', version = version + 1, updated_at = ? WHERE id = ? AND office_id = ?").run(
          now,
          thread.opportunity_id,
          officeId
        );
      }
      db.prepare(
        `INSERT INTO messages (id, office_id, thread_id, direction, channel, sender_name, body, delivery_status, created_at)
         VALUES (?, ?, ?, 'inbound', 'demo_inbox', ?, ?, 'received', ?)`
      ).run(
        `msg-${crypto.randomUUID().slice(0, 8)}`,
        officeId,
        thread.id,
        contact.name,
        'Thanks for checking — that slot does not work for me. Please keep my inquiry open.',
        now
      );
      db.prepare(
        `INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at)
         VALUES (?, ?, ?, ?, 'offer.declined', 'offer', ?, 'Customer declined offer; lead kept open with zero premature task handoff.', ?)`
      ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, officeId, contact.id, contact.name, String(offerRow.id), now);
      bumpCursor(db);

      const res = { outcome: 'declined', offerId: String(offerRow.id), replayed: false };
      db.prepare(
        `INSERT INTO idempotency_keys (office_id, idempotency_key, payload_hash, response_status, response_json, created_at)
         VALUES (?, ?, ?, 200, ?, ?)`
      ).run(officeId, opts.idempotencyKey, payloadHash, JSON.stringify(res), now);
      return res;
    }

    if (opts.choice === 'suggest') {
      const msgText =
        opts.suggestedText?.trim() || 'Could we do sometime after 5:15 PM or Friday morning instead? Not sure yet.';
      db.prepare("UPDATE threads SET status = 'needs_review', unread_count = 1, last_message_at = ? WHERE id = ? AND office_id = ?").run(
        now,
        thread.id,
        officeId
      );
      db.prepare(
        `INSERT INTO messages (id, office_id, thread_id, direction, channel, sender_name, body, delivery_status, created_at)
         VALUES (?, ?, ?, 'inbound', 'demo_inbox', ?, ?, 'received', ?)`
      ).run(`msg-${crypto.randomUUID().slice(0, 8)}`, officeId, thread.id, contact.name, msgText, now);
      db.prepare(
        `INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at)
         VALUES (?, ?, ?, ?, 'message.received', 'thread', ?, 'Ambiguous/alternate time reply routed to human review (not booked).', ?)`
      ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, officeId, contact.id, contact.name, thread.id, now);
      bumpCursor(db);

      const res = { outcome: 'needs_review', offerId: String(offerRow.id), replayed: false };
      db.prepare(
        `INSERT INTO idempotency_keys (office_id, idempotency_key, payload_hash, response_status, response_json, created_at)
         VALUES (?, ?, ?, 200, ?, ?)`
      ).run(officeId, opts.idempotencyKey, payloadHash, JSON.stringify(res), now);
      return res;
    }

    // === ACCEPTANCE TRANSACTION ===
    const startsAt = String(offerRow.starts_at);
    const endsAt = String(offerRow.ends_at);
    const startMs = Date.parse(startsAt);
    const endMs = Date.parse(endsAt);

    // 1. Fresh overlap check inside IMMEDIATE transaction!
    const internalOverlap = db
      .prepare('SELECT id, starts_at, ends_at FROM calendar_events WHERE office_id = ? AND calendar_id = ?')
      .all(officeId, String(offerRow.calendar_id)) as Array<{ id: string; starts_at: string; ends_at: string }>;

    const bookingOverlap = db
      .prepare("SELECT id, starts_at, ends_at FROM bookings WHERE office_id = ? AND calendar_id = ? AND status = 'confirmed'")
      .all(officeId, String(offerRow.calendar_id)) as Array<{ id: string; starts_at: string; ends_at: string }>;

    const hasConflict =
      internalOverlap.some((ev) => Date.parse(ev.starts_at) < endMs && Date.parse(ev.ends_at) > startMs) ||
      bookingOverlap.some((bk) => Date.parse(bk.starts_at) < endMs && Date.parse(bk.ends_at) > startMs);

    if (hasConflict) {
      db.prepare("UPDATE offers SET status = 'conflict', version = version + 1, updated_at = ? WHERE id = ? AND office_id = ?").run(
        now,
        String(offerRow.id),
        officeId
      );
      db.prepare("UPDATE threads SET status = 'open' WHERE id = ? AND office_id = ?").run(thread.id, officeId);
      db.prepare(
        `INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at)
         VALUES (?, ?, ?, ?, 'booking.conflict', 'offer', ?, 'Slot was already taken by a competing booking; fresh options offered.', ?)`
      ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, officeId, contact.id, contact.name, String(offerRow.id), now);
      bumpCursor(db);

      const fresh = getAvailability(db, officeId, startsAt.slice(0, 10), Number(offerRow.duration_minutes));
      throw new DomainError(409, 'SLOT_CONFLICT', 'This slot was just claimed by another booking. Please choose one of the remaining open slots.', {
        freshAvailability: fresh,
      });
    }

    // 2. Verify conditional assignee still has active access in this office!
    const desiredAssigneeId = offerRow.conditional_handoff_user_id ? String(offerRow.conditional_handoff_user_id) : null;
    let finalAssigneeId: string | null = null;
    let finalAssigneeName = '';
    let exceptionNote: string | null = null;

    if (desiredAssigneeId) {
      const activeMember = db
        .prepare(
          `SELECT u.id, u.name
           FROM memberships m
           JOIN users u ON u.id = m.user_id
           WHERE m.office_id = ? AND m.user_id = ? AND m.active = 1 AND m.role != 'viewer'`
        )
        .get(officeId, desiredAssigneeId) as { id: string; name: string } | undefined;

      if (activeMember) {
        finalAssigneeId = activeMember.id;
        finalAssigneeName = activeMember.name;
      } else {
        // Fallback to active manager queue!
        const desiredUser = db.prepare('SELECT name FROM users WHERE id = ?').get(desiredAssigneeId) as { name: string } | undefined;
        const managerFallback = db
          .prepare(
            `SELECT u.id, u.name
             FROM memberships m
             JOIN users u ON u.id = m.user_id
             WHERE m.office_id = ? AND m.active = 1 AND m.role IN ('manager', 'agency_admin')
             ORDER BY CASE m.role WHEN 'manager' THEN 0 ELSE 1 END
             LIMIT 1`
          )
          .get(officeId) as { id: string; name: string } | undefined;

        if (!managerFallback) {
          throw new DomainError(500, 'NO_MANAGER_QUEUE', 'No active manager available to receive fallback task.');
        }
        finalAssigneeId = managerFallback.id;
        finalAssigneeName = managerFallback.name;
        exceptionNote = `Exception: ${desiredUser?.name || 'Assignee'} lost office access; task routed to ${managerFallback.name} (manager queue).`;
      }
    } else {
      const fallbackOwner = db
        .prepare(
          `SELECT u.id, u.name
           FROM memberships m
           JOIN users u ON u.id = m.user_id
           WHERE m.office_id = ? AND m.active = 1 AND m.role != 'viewer'
           ORDER BY CASE m.role WHEN 'manager' THEN 0 WHEN 'operator' THEN 1 ELSE 2 END
           LIMIT 1`
        )
        .get(officeId) as { id: string; name: string };
      finalAssigneeId = fallbackOwner.id;
      finalAssigneeName = fallbackOwner.name;
    }

    // 3. Commit booking, opportunity, thread, and exactly 1 prep task due 30 mins prior
    const bookingId = `bk-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO bookings (id, office_id, offer_id, calendar_id, contact_id, assignee_user_id, starts_at, ends_at, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`
    ).run(bookingId, officeId, String(offerRow.id), String(offerRow.calendar_id), contact.id, finalAssigneeId, startsAt, endsAt, now);

    db.prepare("UPDATE offers SET status = 'accepted', version = version + 1, updated_at = ? WHERE id = ? AND office_id = ?").run(
      now,
      String(offerRow.id),
      officeId
    );
    db.prepare("UPDATE threads SET status = 'booked', assigned_user_id = ?, unread_count = 0, last_message_at = ? WHERE id = ? AND office_id = ?").run(
      finalAssigneeId,
      now,
      thread.id,
      officeId
    );
    if (thread.opportunity_id) {
      db.prepare("UPDATE opportunities SET stage = 'Booked', version = version + 1, updated_at = ? WHERE id = ? AND office_id = ?").run(
        now,
        thread.opportunity_id,
        officeId
      );
    }

    const prepDueAt = toDhakaIso(new Date(startMs - 30 * 60_000));
    const taskId = `tsk-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO tasks (id, office_id, booking_id, thread_id, assignee_user_id, title, task_kind, due_at, status, exception_note, version, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'booking_prep', ?, 'open', ?, 1, ?)`
    ).run(
      taskId,
      officeId,
      bookingId,
      thread.id,
      finalAssigneeId,
      `Prepare demo environment & brief for ${contact.name} (${startsAt.slice(11, 16)} Dhaka)`,
      prepDueAt,
      exceptionNote,
      now
    );

    db.prepare(
      `INSERT INTO messages (id, office_id, thread_id, direction, channel, sender_name, body, delivery_status, created_at)
       VALUES (?, ?, ?, 'inbound', 'demo_inbox', ?, ?, 'received', ?)`
    ).run(
      `msg-${crypto.randomUUID().slice(0, 8)}`,
      officeId,
      thread.id,
      contact.name,
      `হ্যাঁ, ${startsAt.slice(11, 16)} আমার জন্য সুবিধাজনক। নিশ্চিত করছি। (Confirmed ${startsAt.slice(11, 16)})`,
      now
    );

    const insertAud = db.prepare(
      `INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertAud.run(`aud-${crypto.randomUUID().slice(0, 8)}`, officeId, contact.id, contact.name, 'offer.accepted', 'offer', String(offerRow.id), `${contact.name} accepted offer for ${startsAt.slice(11, 16)}.`, now);
    insertAud.run(`aud-${crypto.randomUUID().slice(0, 8)}`, officeId, contact.id, contact.name, 'booking.confirmed', 'booking', bookingId, `Booking confirmed for ${contact.name} at ${startsAt.slice(11, 16)} Asia/Dhaka.`, now);
    insertAud.run(
      `aud-${crypto.randomUUID().slice(0, 8)}`,
      officeId,
      'system',
      'Workflow Handoff',
      'task.assigned',
      'task',
      taskId,
      exceptionNote ? exceptionNote : `Prep task assigned to ${finalAssigneeName} due 30m prior (${prepDueAt.slice(11, 16)}).`,
      now
    );

    db.prepare(
      `INSERT INTO outbox_events (id, office_id, event_type, aggregate_id, payload_json, status, attempts, created_at)
       VALUES (?, ?, 'booking.confirmed', ?, ?, 'delivered', 1, ?)`
    ).run(`out-${crypto.randomUUID().slice(0, 8)}`, officeId, bookingId, JSON.stringify({ bookingId, taskId, assigneeId: finalAssigneeId }), now);

    bumpCursor(db);

    const res = {
      outcome: 'confirmed',
      offerId: String(offerRow.id),
      bookingId,
      taskId,
      assigneeUserId: finalAssigneeId,
      assigneeName: finalAssigneeName,
      exceptionNote,
      replayed: false,
    };

    db.prepare(
      `INSERT INTO idempotency_keys (office_id, idempotency_key, payload_hash, response_status, response_json, created_at)
       VALUES (?, ?, ?, 200, ?, ?)`
    ).run(officeId, opts.idempotencyKey, payloadHash, JSON.stringify(res), now);

    return res;
  }).immediate();
}

export function spawnCompetingOffer(db: Database.Database, officeKey: string, actorIdHeader?: string, startsAt = '2030-01-10T16:30:00+06:00') {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey, { writeRequired: true });
  const now = getDemoClock(db);

  // Pick another thread in this office (e.g. Arif Karim in Orchid)
  const otherThread = db
    .prepare("SELECT id, contact_id FROM threads WHERE office_id = ? AND id != 'thread-orchid-mira' LIMIT 1")
    .get(office.id) as { id: string; contact_id: string } | undefined;

  if (!otherThread) {
    throw new DomainError(422, 'NO_COMPETING_THREAD', 'Need a second contact thread in this office to create a competing offer.');
  }

  const cal = db.prepare('SELECT id FROM calendars WHERE office_id = ? LIMIT 1').get(office.id) as { id: string };
  const offerId = `off-comp-${crypto.randomUUID().slice(0, 6)}`;
  const endsAt = toDhakaIso(new Date(Date.parse(startsAt) + 30 * 60_000));
  const token = `tok-comp-${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(
    `INSERT INTO offers (id, office_id, thread_id, contact_id, calendar_id, starts_at, ends_at, duration_minutes, timezone, channel, reply_body, conditional_handoff_user_id, status, response_token, approval_digest, expires_at, version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 30, ?, 'demo_inbox', 'Competing Thursday 4:30 PM slot hold for Arif Karim.', NULL, 'pending', ?, 'competing', '2030-01-10T15:30:00+06:00', 1, ?, ?)`
  ).run(offerId, office.id, otherThread.id, otherThread.contact_id, cal.id, startsAt, endsAt, office.timezone, token, now, now);

  bumpCursor(db);
  return { offerId, responseToken: token, startsAt };
}

export function cancelBooking(db: Database.Database, officeKey: string, bookingId: string, actorIdHeader: string | undefined, reason: string) {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey, { writeRequired: true });
  const now = getDemoClock(db);

  return db.transaction(() => {
    const bk = db.prepare('SELECT * FROM bookings WHERE id = ? AND office_id = ?').get(bookingId, office.id) as Record<string, unknown> | undefined;
    if (!bk) throw new DomainError(404, 'BOOKING_NOT_FOUND', 'Booking not found.');

    db.prepare("UPDATE bookings SET status = 'cancelled', cancel_reason = ? WHERE id = ? AND office_id = ?").run(
      reason || 'Cancelled by operator',
      bookingId,
      office.id
    );
    db.prepare("UPDATE tasks SET status = 'cancelled', version = version + 1 WHERE booking_id = ? AND office_id = ? AND status = 'open'").run(
      bookingId,
      office.id
    );
    db.prepare("UPDATE offers SET status = 'superseded', version = version + 1, updated_at = ? WHERE id = ? AND office_id = ?").run(
      now,
      String(bk.offer_id),
      office.id
    );
    db.prepare(
      `INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at)
       VALUES (?, ?, ?, ?, 'booking.cancelled', 'booking', ?, ?, ?)`
    ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, office.id, actor.id, actor.name, bookingId, `Cancelled booking (${reason || 'operator request'}) and closed prep task.`, now);
    bumpCursor(db);
    return { bookingId, status: 'cancelled' };
  }).immediate();
}

export function toggleMemberAccess(db: Database.Database, officeKey: string, targetUserId: string, active: boolean, actorIdHeader?: string) {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey, { managerRequired: true });
  const now = getDemoClock(db);

  const mem = db
    .prepare('SELECT id FROM memberships WHERE office_id = ? AND user_id = ?')
    .get(office.id, targetUserId) as { id: string } | undefined;
  if (!mem) throw new DomainError(404, 'MEMBER_NOT_FOUND', 'User is not a member of this office.');

  db.prepare('UPDATE memberships SET active = ? WHERE id = ?').run(active ? 1 : 0, mem.id);
  const targetUser = db.prepare('SELECT name FROM users WHERE id = ?').get(targetUserId) as { name: string };
  db.prepare(
    `INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at)
     VALUES (?, ?, ?, ?, 'membership.updated', 'membership', ?, ?, ?)`
  ).run(
    `aud-${crypto.randomUUID().slice(0, 8)}`,
    office.id,
    actor.id,
    actor.name,
    targetUserId,
    `${targetUser.name} access ${active ? 'restored' : 'revoked'} in ${office.name}.`,
    now
  );
  bumpCursor(db);
  return { userId: targetUserId, active };
}

export function createOfficeFromTemplate(
  db: Database.Database,
  agencyId: string,
  actorIdHeader: string | undefined,
  input: {
    name: string;
    slug: string;
    templateId: string;
    brandColor: string;
    monogram: string;
    timezone: string;
    currency: string;
  }
) {
  const actor = requireActor(db, actorIdHeader);
  const memberships = getActorMemberships(db, actor.id);
  const canCreate = memberships.some((m) => m.agencyId === agencyId && (m.role === 'agency_admin' || m.role === 'manager'));
  if (!canCreate) {
    throw new DomainError(403, 'FORBIDDEN_CREATE_OFFICE', 'Only Agency Admins or Managers can provision new offices.');
  }

  const normalizedSlug = input.slug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '');

  if (!input.name.trim() || !normalizedSlug) {
    throw new DomainError(422, 'INVALID_OFFICE_INPUT', 'Office name and slug are required.');
  }

  const dup = db.prepare('SELECT id FROM offices WHERE agency_id = ? AND slug = ?').get(agencyId, normalizedSlug);
  if (dup) {
    throw new DomainError(409, 'SLUG_EXISTS', 'An office with this slug already exists in Riverlight.');
  }

  const now = getDemoClock(db);
  const officeId = `office-${normalizedSlug}-${crypto.randomUUID().slice(0, 4)}`;
  const calId = `cal-${normalizedSlug}-${crypto.randomUUID().slice(0, 4)}`;
  const formToken = `${normalizedSlug}-intake-${crypto.randomUUID().slice(0, 4)}`;

  return db.transaction(() => {
    db.prepare(
      `INSERT INTO offices (id, agency_id, slug, name, timezone, currency, brand_color, monogram, template_id, onboarding_mode, inbox_connected, form_created, sample_tried, max_seats, max_active_rules, plan_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'clean', 0, 1, 0, 10, 5, ?, ?)`
    ).run(
      officeId,
      agencyId,
      normalizedSlug,
      input.name.trim(),
      input.timezone || 'Asia/Dhaka',
      input.currency || 'BDT',
      input.brandColor || '#006456',
      (input.monogram || input.name.slice(0, 2)).toUpperCase().slice(0, 2),
      input.templateId || 'tpl-growth-studio',
      input.templateId === 'tpl-commerce-desk' ? 'Commerce Desk' : 'Client Advisory',
      now
    );

    // Grant membership to creator + agency admin
    db.prepare("INSERT OR IGNORE INTO memberships (id, user_id, office_id, role, active) VALUES (?, ?, ?, 'agency_admin', 1)").run(
      `mem-${crypto.randomUUID().slice(0, 8)}`,
      actor.id,
      officeId
    );
    db.prepare("INSERT OR IGNORE INTO memberships (id, user_id, office_id, role, active) VALUES (?, 'user-admin', ?, 'agency_admin', 1)").run(
      `mem-${crypto.randomUUID().slice(0, 8)}`,
      officeId
    );

    db.prepare('INSERT INTO calendars (id, office_id, name, timezone) VALUES (?, ?, ?, ?)').run(
      calId,
      officeId,
      `${input.name.trim()} Main Calendar`,
      input.timezone || 'Asia/Dhaka'
    );

    // Public inquiry form (zero sample customers copied!)
    const services =
      input.templateId === 'tpl-commerce-desk'
        ? ['Storefront Launch', 'Order Automation', 'VIP Consultation']
        : ['Strategy Discovery', 'Brand Advisory', 'Workflow Pilot'];

    db.prepare('INSERT INTO forms (id, office_id, token, title, services_json, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(
      `form-${crypto.randomUUID().slice(0, 8)}`,
      officeId,
      formToken,
      `${input.name.trim()} Inquiry Form`,
      JSON.stringify(services),
      now
    );

    // Default 15-minute delayed follow-up rule
    db.prepare(
      `INSERT INTO rules (id, office_id, name, trigger_event, delay_minutes, assignee_user_id, status, version, created_at)
       VALUES (?, ?, '15-Minute Inquiry Follow-up', 'form.submitted', 15, ?, 'active', 1, ?)`
    ).run(`rule-${crypto.randomUUID().slice(0, 8)}`, officeId, actor.id, now);

    db.prepare(
      `INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at)
       VALUES (?, ?, ?, ?, 'office.provisioned', 'office', ?, ?, ?)`
    ).run(
      `aud-${crypto.randomUUID().slice(0, 8)}`,
      officeId,
      actor.id,
      actor.name,
      officeId,
      `Provisioned clean branded office "${input.name.trim()}" from template with zero sample customer bleed.`,
      now
    );

    bumpCursor(db);
    const officeRow = db.prepare('SELECT * FROM offices WHERE id = ?').get(officeId) as Record<string, unknown>;
    return { office: mapOfficeRow(officeRow), formToken };
  }).immediate();
}

export function updateCleanOnboardingStep(
  db: Database.Database,
  officeKey: string,
  actorIdHeader: string | undefined,
  step: 'inbox' | 'form' | 'sample'
) {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey, { writeRequired: true });
  const col = step === 'inbox' ? 'inbox_connected' : step === 'form' ? 'form_created' : 'sample_tried';
  db.prepare(`UPDATE offices SET ${col} = 1 WHERE id = ?`).run(office.id);
  bumpCursor(db);
  return { officeId: office.id, step, completed: true };
}

export function getPublicFormByToken(db: Database.Database, token: string): PublicFormInfo {
  const row = db
    .prepare(
      `SELECT f.*, o.name as office_name, o.slug as office_slug, o.brand_color, o.monogram
       FROM forms f
       JOIN offices o ON o.id = f.office_id
       WHERE f.token = ? AND f.active = 1`
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!row) {
    throw new DomainError(404, 'FORM_NOT_FOUND', 'Public inquiry form not found.');
  }
  return {
    id: String(row.id),
    officeId: String(row.office_id),
    officeName: String(row.office_name),
    officeSlug: String(row.office_slug),
    brandColor: String(row.brand_color),
    monogram: String(row.monogram),
    token: String(row.token),
    title: String(row.title),
    services: JSON.parse(String(row.services_json)) as string[],
    active: Boolean(row.active),
  };
}

export function submitPublicForm(
  db: Database.Database,
  token: string,
  idempotencyKey: string,
  input: {
    name: string;
    contactMethod: string;
    service: string;
    marketingConsent: boolean;
    note?: string;
  }
) {
  if (!idempotencyKey) {
    throw new DomainError(422, 'MISSING_IDEMPOTENCY_KEY', 'Submission requires a unique request ID.');
  }
  if (!input.name?.trim() || !input.contactMethod?.trim()) {
    throw new DomainError(422, 'VALIDATION_ERROR', 'Name and contact email or phone are required.');
  }

  return db.transaction(() => {
    const form = db.prepare('SELECT * FROM forms WHERE token = ? AND active = 1').get(token) as Record<string, unknown> | undefined;
    if (!form) throw new DomainError(404, 'FORM_NOT_FOUND', 'Inquiry form not found.');
    const officeId = String(form.office_id);

    const payloadHash = crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const replay = db
      .prepare('SELECT payload_hash, response_json FROM idempotency_keys WHERE office_id = ? AND idempotency_key = ?')
      .get(officeId, idempotencyKey) as { payload_hash: string; response_json: string } | undefined;

    if (replay) {
      if (replay.payload_hash !== payloadHash) {
        throw new DomainError(409, 'IDEMPOTENCY_CONFLICT', 'Request ID already used with different form values.');
      }
      return { ...JSON.parse(replay.response_json), deduplicated: true };
    }

    const now = getDemoClock(db);
    const normalizedContact = input.contactMethod.trim().toLowerCase();
    const isEmail = normalizedContact.includes('@');

    let contact = db
      .prepare('SELECT * FROM contacts WHERE office_id = ? AND (LOWER(email) = ? OR phone = ?) LIMIT 1')
      .get(officeId, normalizedContact, input.contactMethod.trim()) as Record<string, unknown> | undefined;

    let contactId: string;
    if (contact) {
      contactId = String(contact.id);
    } else {
      contactId = `con-${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(
        `INSERT INTO contacts (id, office_id, name, email, phone, marketing_consent, opted_out, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 'public_form', ?)`
      ).run(
        contactId,
        officeId,
        input.name.trim(),
        isEmail ? normalizedContact : `${normalizedContact.replace(/[^a-z0-9]/g, '')}@phone.example.test`,
        isEmail ? '+8801700000000' : input.contactMethod.trim(),
        input.marketingConsent ? 1 : 0,
        now
      );
    }

    db.prepare(
      `INSERT INTO consent_records (id, office_id, contact_id, purpose, granted, recorded_at)
       VALUES (?, ?, ?, 'marketing_follow_up', ?, ?)`
    ).run(`cns-${crypto.randomUUID().slice(0, 8)}`, officeId, contactId, input.marketingConsent ? 1 : 0, now);

    const oppId = `opp-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO opportunities (id, office_id, contact_id, title, stage, amount_minor, currency, version, updated_at)
       VALUES (?, ?, ?, ?, 'Qualified', 5000000, 'BDT', 1, ?)`
    ).run(oppId, officeId, contactId, `${input.service} — ${input.name.trim()}`, now);

    const threadId = `thr-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO threads (id, office_id, contact_id, opportunity_id, assigned_user_id, status, unread_count, last_message_at, created_at)
       VALUES (?, ?, ?, ?, NULL, 'open', 1, ?, ?)`
    ).run(threadId, officeId, contactId, oppId, now, now);

    const msgBody = input.note?.trim()
      ? `Inquiry for ${input.service}: ${input.note.trim()}`
      : `New inquiry submitted via form for ${input.service}.`;

    db.prepare(
      `INSERT INTO messages (id, office_id, thread_id, direction, channel, sender_name, body, delivery_status, created_at)
       VALUES (?, ?, ?, 'inbound', 'form', ?, ?, 'received', ?)`
    ).run(`msg-${crypto.randomUUID().slice(0, 8)}`, officeId, threadId, input.name.trim(), msgBody, now);

    const subId = `sub-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO submissions (id, office_id, form_id, contact_id, idempotency_key, service_requested, marketing_consent, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'public_form', ?)`
    ).run(subId, officeId, String(form.id), contactId, idempotencyKey, input.service, input.marketingConsent ? 1 : 0, now);

    // Run versioned rule on form.submitted!
    const rule = db
      .prepare("SELECT * FROM rules WHERE office_id = ? AND trigger_event = 'form.submitted' LIMIT 1")
      .get(officeId) as Record<string, unknown> | undefined;

    let createdTaskId: string | null = null;
    let ruleOutcome = 'no_rule';

    if (rule) {
      if (String(rule.status) === 'active') {
        const due15m = toDhakaIso(new Date(Date.parse(now) + Number(rule.delay_minutes || 15) * 60_000));
        createdTaskId = `tsk-${crypto.randomUUID().slice(0, 8)}`;
        db.prepare(
          `INSERT INTO tasks (id, office_id, booking_id, thread_id, assignee_user_id, title, task_kind, due_at, status, exception_note, version, created_at)
           VALUES (?, ?, NULL, ?, ?, ?, 'follow_up', ?, 'open', NULL, 1, ?)`
        ).run(
          createdTaskId,
          officeId,
          threadId,
          String(rule.assignee_user_id),
          `Follow up ${input.name.trim()} (${input.service}) within ${Number(rule.delay_minutes || 15)}m`,
          due15m,
          now
        );
        db.prepare('UPDATE threads SET assigned_user_id = ? WHERE id = ?').run(String(rule.assignee_user_id), threadId);
        db.prepare(
          `INSERT INTO rule_runs (id, office_id, rule_id, rule_version, trigger_event_id, status, reason, created_task_id, occurred_at)
           VALUES (?, ?, ?, ?, ?, 'completed', ?, ?, ?)`
        ).run(
          `run-${crypto.randomUUID().slice(0, 8)}`,
          officeId,
          String(rule.id),
          Number(rule.version),
          subId,
          `Fired on form.submitted (${input.service}); assigned 15-minute follow-up task.`,
          createdTaskId,
          now
        );
        ruleOutcome = 'completed';
      } else {
        db.prepare(
          `INSERT INTO rule_runs (id, office_id, rule_id, rule_version, trigger_event_id, status, reason, created_task_id, occurred_at)
           VALUES (?, ?, ?, ?, ?, 'skipped', 'Rule is currently paused by office manager; no automated task created.', NULL, ?)`
        ).run(`run-${crypto.randomUUID().slice(0, 8)}`, officeId, String(rule.id), Number(rule.version), subId, now);
        ruleOutcome = 'skipped_paused';
      }
    }

    db.prepare(
      `INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at)
       VALUES (?, ?, ?, ?, 'form.submitted', 'submission', ?, ?, ?)`
    ).run(
      `aud-${crypto.randomUUID().slice(0, 8)}`,
      officeId,
      contactId,
      input.name.trim(),
      subId,
      `Public inquiry received for ${input.service} (rule status: ${ruleOutcome}).`,
      now
    );

    bumpCursor(db);

    const result = {
      submissionId: subId,
      threadId,
      contactId,
      createdTaskId,
      ruleOutcome,
      deduplicated: false,
    };

    db.prepare(
      `INSERT INTO idempotency_keys (office_id, idempotency_key, payload_hash, response_status, response_json, created_at)
       VALUES (?, ?, ?, 201, ?, ?)`
    ).run(officeId, idempotencyKey, payloadHash, JSON.stringify(result), now);

    return result;
  }).immediate();
}

export function toggleRuleStatus(db: Database.Database, officeKey: string, ruleId: string, status: 'active' | 'paused', actorIdHeader?: string) {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey, { writeRequired: true });
  const now = getDemoClock(db);

  const info = db
    .prepare('UPDATE rules SET status = ?, version = version + 1 WHERE id = ? AND office_id = ?')
    .run(status, ruleId, office.id);
  if (info.changes === 0) throw new DomainError(404, 'RULE_NOT_FOUND', 'Rule not found in this office.');

  db.prepare(
    `INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at)
     VALUES (?, ?, ?, ?, 'rule.updated', 'rule', ?, ?, ?)`
  ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, office.id, actor.id, actor.name, ruleId, `Automation rule set to ${status}.`, now);

  bumpCursor(db);
  return { ruleId, status };
}

export function completeTask(db: Database.Database, officeKey: string, taskId: string, status: 'open' | 'completed', actorIdHeader?: string) {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey, { writeRequired: true });
  const now = getDemoClock(db);

  const info = db
    .prepare('UPDATE tasks SET status = ?, version = version + 1 WHERE id = ? AND office_id = ?')
    .run(status, taskId, office.id);
  if (info.changes === 0) throw new DomainError(404, 'TASK_NOT_FOUND', 'Task not found in this office.');

  db.prepare(
    `INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at)
     VALUES (?, ?, ?, ?, 'task.updated', 'task', ?, ?, ?)`
  ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, office.id, actor.id, actor.name, taskId, `Task marked ${status}.`, now);

  bumpCursor(db);
  return { taskId, status };
}

export function searchOfficeRecords(db: Database.Database, officeKey: string, query: string, actorIdHeader?: string) {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey);
  const q = `%${query.trim().toLowerCase()}%`;

  const contacts = db
    .prepare(
      `SELECT id, name, email FROM contacts
       WHERE office_id = ? AND (LOWER(name) LIKE ? OR LOWER(email) LIKE ?)`
    )
    .all(office.id, q, q) as Array<{ id: string; name: string; email: string }>;

  const tasks = db
    .prepare(
      `SELECT id, title, status, due_at FROM tasks
       WHERE office_id = ? AND LOWER(title) LIKE ?`
    )
    .all(office.id, q) as Array<{ id: string; title: string; status: string; due_at: string }>;

  return { officeId: office.id, contacts, tasks };
}

export function resetAllDemo(db: Database.Database) {
  seedDatabaseIfEmpty(db, true);
  return { reset: true, demoClockIso: getDemoClock(db) };
}

function toDhakaIso(date: Date): string {
  const dhakaMs = date.getTime() + 6 * 3600_000;
  const d = new Date(dhakaMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}+06:00`;
}
