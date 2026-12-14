import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_DB_PATH = process.env.DB_PATH || './data/keep-it-simple.db';

export function createDatabase(dbPath: string = DEFAULT_DB_PATH): Database.Database {
  const resolved = path.resolve(process.cwd(), dbPath);
  const dir = path.dirname(resolved);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new Database(resolved);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  runMigrations(db);
  seedDatabaseIfEmpty(db);
  return db;
}

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS system_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agencies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS offices (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
      currency TEXT NOT NULL DEFAULT 'BDT',
      brand_color TEXT NOT NULL DEFAULT '#006456',
      monogram TEXT NOT NULL DEFAULT 'OR',
      template_id TEXT,
      onboarding_mode TEXT NOT NULL DEFAULT 'seeded',
      inbox_connected INTEGER NOT NULL DEFAULT 1,
      form_created INTEGER NOT NULL DEFAULT 1,
      sample_tried INTEGER NOT NULL DEFAULT 1,
      max_seats INTEGER NOT NULL DEFAULT 12,
      max_active_rules INTEGER NOT NULL DEFAULT 5,
      plan_name TEXT NOT NULL DEFAULT 'Pilot Growth',
      created_at TEXT NOT NULL,
      UNIQUE(agency_id, slug)
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      avatar_initials TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memberships (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('agency_admin', 'manager', 'operator', 'viewer')),
      active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(user_id, office_id)
    );

    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      marketing_consent INTEGER NOT NULL DEFAULT 1,
      opted_out INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'direct',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS opportunities (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('Qualified', 'Offer Sent', 'Booked', 'Closed Lost')),
      amount_minor INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'BDT',
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      opportunity_id TEXT REFERENCES opportunities(id) ON DELETE SET NULL,
      assigned_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL CHECK(status IN ('open', 'pending_offer', 'booked', 'closed', 'needs_review')),
      unread_count INTEGER NOT NULL DEFAULT 0,
      last_message_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      direction TEXT NOT NULL CHECK(direction IN ('inbound', 'outbound')),
      channel TEXT NOT NULL DEFAULT 'demo_inbox',
      sender_name TEXT NOT NULL,
      body TEXT NOT NULL,
      delivery_status TEXT NOT NULL DEFAULT 'received',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS calendars (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka'
    );

    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('occupied', 'internal')),
      private_title TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS proposals (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      thread_id TEXT REFERENCES threads(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      approval_digest TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS offers (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
      channel TEXT NOT NULL DEFAULT 'demo_inbox',
      reply_body TEXT NOT NULL,
      conditional_handoff_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL CHECK(status IN ('draft', 'pending', 'accepted', 'declined', 'expired', 'superseded', 'conflict')),
      response_token TEXT NOT NULL UNIQUE,
      approval_digest TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      offer_id TEXT NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
      calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      assignee_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('confirmed', 'cancelled', 'completed')),
      cancel_reason TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(office_id, offer_id)
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      booking_id TEXT REFERENCES bookings(id) ON DELETE CASCADE,
      thread_id TEXT REFERENCES threads(id) ON DELETE SET NULL,
      assignee_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      task_kind TEXT NOT NULL CHECK(task_kind IN ('booking_prep', 'follow_up', 'general')),
      due_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('open', 'completed', 'cancelled')),
      exception_note TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_booking_prep_task
      ON tasks(office_id, booking_id, task_kind)
      WHERE booking_id IS NOT NULL AND task_kind = 'booking_prep';

    CREATE INDEX IF NOT EXISTS idx_tasks_office_status_due
      ON tasks(office_id, status, due_at);

    CREATE INDEX IF NOT EXISTS idx_messages_thread_created
      ON messages(thread_id, created_at);

    CREATE TABLE IF NOT EXISTS desk_state (
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      doc_title TEXT NOT NULL,
      content TEXT NOT NULL,
      selection_start INTEGER NOT NULL DEFAULT 0,
      selection_end INTEGER NOT NULL DEFAULT 0,
      scroll_top INTEGER NOT NULL DEFAULT 0,
      selected_thread_id TEXT,
      active_filter TEXT NOT NULL DEFAULT 'all',
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(office_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS forms (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      services_json TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
      contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      idempotency_key TEXT NOT NULL,
      service_requested TEXT NOT NULL,
      marketing_consent INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(office_id, idempotency_key)
    );

    CREATE TABLE IF NOT EXISTS consent_records (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL,
      granted INTEGER NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rules (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      trigger_event TEXT NOT NULL,
      delay_minutes INTEGER NOT NULL DEFAULT 15,
      assignee_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK(status IN ('active', 'paused')),
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rule_runs (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      rule_id TEXT NOT NULL REFERENCES rules(id) ON DELETE CASCADE,
      rule_version INTEGER NOT NULL,
      trigger_event_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('completed', 'skipped', 'cancelled')),
      reason TEXT NOT NULL,
      created_task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
      occurred_at TEXT NOT NULL,
      UNIQUE(office_id, trigger_event_id, rule_id, rule_version)
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      office_id TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      response_status INTEGER NOT NULL,
      response_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY(office_id, idempotency_key)
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      event_type TEXT NOT NULL,
      aggregate_type TEXT NOT NULL,
      aggregate_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      occurred_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS outbox_events (
      id TEXT PRIMARY KEY,
      office_id TEXT NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      aggregate_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending', 'simulated', 'delivered', 'failed')),
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);
}

export function seedDatabaseIfEmpty(db: Database.Database, forceReset = false): void {
  if (forceReset) {
    db.exec(`
      DELETE FROM outbox_events;
      DELETE FROM audit_events;
      DELETE FROM idempotency_keys;
      DELETE FROM rule_runs;
      DELETE FROM rules;
      DELETE FROM consent_records;
      DELETE FROM submissions;
      DELETE FROM forms;
      DELETE FROM desk_state;
      DELETE FROM tasks;
      DELETE FROM bookings;
      DELETE FROM offers;
      DELETE FROM proposals;
      DELETE FROM calendar_events;
      DELETE FROM calendars;
      DELETE FROM messages;
      DELETE FROM threads;
      DELETE FROM opportunities;
      DELETE FROM contacts;
      DELETE FROM memberships;
      DELETE FROM users;
      DELETE FROM offices;
      DELETE FROM agencies;
      DELETE FROM system_state;
    `);
  }

  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM agencies').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const demoClock = '2030-01-09T09:00:00+06:00';
  const insertSystem = db.prepare('INSERT OR REPLACE INTO system_state (key, value) VALUES (?, ?)');
  insertSystem.run('demo_clock', demoClock);
  insertSystem.run('change_cursor', '1');

  // Agency: Riverlight
  db.prepare('INSERT INTO agencies (id, name, slug, created_at) VALUES (?, ?, ?, ?)').run(
    'agency-riverlight',
    'Riverlight',
    'riverlight',
    demoClock
  );

  // Offices: Orchid & Harbor
  const insertOffice = db.prepare(`
    INSERT INTO offices (id, agency_id, slug, name, timezone, currency, brand_color, monogram, template_id, onboarding_mode, inbox_connected, form_created, sample_tried, max_seats, max_active_rules, plan_name, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertOffice.run('office-orchid', 'agency-riverlight', 'orchid', 'Orchid', 'Asia/Dhaka', 'BDT', '#006456', 'OR', 'tpl-growth-studio', 'seeded', 1, 1, 1, 12, 5, 'Pilot Growth', demoClock);
  insertOffice.run('office-harbor', 'agency-riverlight', 'harbor', 'Harbor', 'Asia/Dhaka', 'BDT', '#8A460C', 'HB', 'tpl-commerce-desk', 'seeded', 1, 1, 1, 8, 3, 'Pilot Growth', demoClock);

  // Users
  const insertUser = db.prepare('INSERT INTO users (id, name, email, title, avatar_initials) VALUES (?, ?, ?, ?, ?)');
  insertUser.run('user-admin', 'Nadia Rahman', 'nadia@riverlight.example.test', 'Agency Administrator', 'NR');
  insertUser.run('user-orchid-mgr', 'Rafiq Hasan', 'rafiq@orchid.example.test', 'Orchid Manager', 'RH');
  insertUser.run('user-tania', 'Tania Akter', 'tania@orchid.example.test', 'Orchid Operator', 'TA');
  insertUser.run('user-orchid-viewer', 'Samira Chowdhury', 'samira@orchid.example.test', 'Orchid Viewer', 'SC');
  insertUser.run('user-harbor-op', 'Kamal Uddin', 'kamal@harbor.example.test', 'Harbor Operator', 'KU');

  // Memberships
  const insertMem = db.prepare('INSERT INTO memberships (id, user_id, office_id, role, active) VALUES (?, ?, ?, ?, ?)');
  insertMem.run('mem-admin-orchid', 'user-admin', 'office-orchid', 'agency_admin', 1);
  insertMem.run('mem-admin-harbor', 'user-admin', 'office-harbor', 'agency_admin', 1);
  insertMem.run('mem-mgr-orchid', 'user-orchid-mgr', 'office-orchid', 'manager', 1);
  insertMem.run('mem-tania-orchid', 'user-tania', 'office-orchid', 'operator', 1);
  insertMem.run('mem-viewer-orchid', 'user-orchid-viewer', 'office-orchid', 'viewer', 1);
  insertMem.run('mem-kamal-harbor', 'user-harbor-op', 'office-harbor', 'operator', 1);

  // Calendars
  const insertCal = db.prepare('INSERT INTO calendars (id, office_id, name, timezone) VALUES (?, ?, ?, ?)');
  insertCal.run('cal-orchid-main', 'office-orchid', 'Orchid Executive Demo Calendar', 'Asia/Dhaka');
  insertCal.run('cal-harbor-main', 'office-harbor', 'Harbor Operations Calendar', 'Asia/Dhaka');

  // Calendar Occupied Events (private_title stripped on public/availability responses)
  const insertCalEvt = db.prepare('INSERT INTO calendar_events (id, office_id, calendar_id, starts_at, ends_at, kind, private_title) VALUES (?, ?, ?, ?, ?, ?, ?)');
  insertCalEvt.run(
    'evt-orchid-wed-standup',
    'office-orchid',
    'cal-orchid-main',
    '2030-01-09T11:30:00+06:00',
    '2030-01-09T12:00:00+06:00',
    'internal',
    'Morning Team Alignment'
  );
  insertCalEvt.run(
    'evt-orchid-thu-occupied',
    'office-orchid',
    'cal-orchid-main',
    '2030-01-10T16:00:00+06:00',
    '2030-01-10T16:30:00+06:00',
    'occupied',
    'Confidential Investor Review — Apex Holding (Private)'
  );
  insertCalEvt.run(
    'evt-harbor-thu-occupied',
    'office-harbor',
    'cal-harbor-main',
    '2030-01-10T15:00:00+06:00',
    '2030-01-10T15:30:00+06:00',
    'occupied',
    'Port Customs Walkthrough (Private)'
  );

  // Contacts — Separate Miras in Orchid and Harbor!
  const insertContact = db.prepare('INSERT INTO contacts (id, office_id, name, email, phone, marketing_consent, opted_out, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insertContact.run('contact-orchid-mira', 'office-orchid', 'Mira', 'mira.orchid@example.test', '+8801711000101', 1, 0, 'inbox_direct', demoClock);
  insertContact.run('contact-orchid-arif', 'office-orchid', 'Arif Karim', 'arif.karim@example.test', '+8801711000199', 1, 0, 'referral', demoClock);
  insertContact.run('contact-harbor-mira', 'office-harbor', 'Mira', 'mira.harbor@example.test', '+8801811000202', 1, 0, 'inbox_direct', demoClock);

  // Opportunities
  const insertOpp = db.prepare('INSERT INTO opportunities (id, office_id, contact_id, title, stage, amount_minor, currency, version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insertOpp.run('opp-orchid-mira', 'office-orchid', 'contact-orchid-mira', 'Orchid Q1 Brand & Workflow Pilot', 'Qualified', 12000000, 'BDT', 1, demoClock);
  insertOpp.run('opp-orchid-arif', 'office-orchid', 'contact-orchid-arif', 'Orchid Retainer Renewal', 'Qualified', 8500000, 'BDT', 1, demoClock);
  insertOpp.run('opp-harbor-mira', 'office-harbor', 'contact-harbor-mira', 'Harbor Port Logistics Suite', 'Qualified', 19500000, 'BDT', 1, demoClock);

  // Threads
  const insertThread = db.prepare('INSERT INTO threads (id, office_id, contact_id, opportunity_id, assigned_user_id, status, unread_count, last_message_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insertThread.run('thread-orchid-mira', 'office-orchid', 'contact-orchid-mira', 'opp-orchid-mira', 'user-orchid-mgr', 'open', 1, '2030-01-09T08:52:00+06:00', '2030-01-07T14:20:00+06:00');
  insertThread.run('thread-orchid-arif', 'office-orchid', 'contact-orchid-arif', 'opp-orchid-arif', 'user-tania', 'open', 1, '2030-01-09T08:15:00+06:00', '2030-01-08T10:00:00+06:00');
  insertThread.run('thread-harbor-mira', 'office-harbor', 'contact-harbor-mira', 'opp-harbor-mira', 'user-harbor-op', 'open', 1, '2030-01-09T08:40:00+06:00', '2030-01-08T16:10:00+06:00');

  // Messages
  const insertMsg = db.prepare('INSERT INTO messages (id, office_id, thread_id, direction, channel, sender_name, body, delivery_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  // Orchid Mira history
  insertMsg.run('msg-om-1', 'office-orchid', 'thread-orchid-mira', 'inbound', 'demo_inbox', 'Mira', 'Hi Orchid team, we reviewed your Q1 pilot overview and would like to walk through the booking handoff before Friday.', 'received', '2030-01-08T11:10:00+06:00');
  insertMsg.run('msg-om-2', 'office-orchid', 'thread-orchid-mira', 'outbound', 'demo_inbox', 'Rafiq Hasan', 'Certainly Mira. Let us know what afternoon window works best in Dhaka time and we will arrange a live walkthrough.', 'delivered', '2030-01-08T15:35:00+06:00');
  insertMsg.run('msg-om-3', 'office-orchid', 'thread-orchid-mira', 'inbound', 'demo_inbox', 'Mira', 'বৃহস্পতিবার বিকেল চারটায় ডেমো করা যাবে?', 'received', '2030-01-09T08:52:00+06:00');

  // Orchid Arif history
  insertMsg.run('msg-oa-1', 'office-orchid', 'thread-orchid-arif', 'inbound', 'demo_inbox', 'Arif Karim', 'Could you confirm the updated Q1 retainer scope before 5 PM today?', 'received', '2030-01-09T08:15:00+06:00');

  // Harbor Mira history (completely separate!)
  insertMsg.run('msg-hm-1', 'office-harbor', 'thread-harbor-mira', 'inbound', 'demo_inbox', 'Mira', 'Can Harbor dispatch the Chittagong port clearance schedule by Thursday morning?', 'received', '2030-01-09T08:40:00+06:00');

  // Initial Task in Orchid for priority demonstration ("আজ আমার কোন কাজটা আগে করা দরকার?")
  const insertTask = db.prepare('INSERT INTO tasks (id, office_id, booking_id, thread_id, assignee_user_id, title, task_kind, due_at, status, exception_note, version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insertTask.run('task-orchid-initial-1', 'office-orchid', null, 'thread-orchid-arif', 'user-tania', 'Confirm Q1 retainer scope with Arif Karim', 'follow_up', '2030-01-09T11:00:00+06:00', 'open', null, 1, '2030-01-08T17:00:00+06:00');
  insertTask.run('task-harbor-initial-1', 'office-harbor', null, 'thread-harbor-mira', 'user-harbor-op', 'Prepare Harbor clearance timeline for Mira', 'follow_up', '2030-01-09T12:00:00+06:00', 'open', null, 1, '2030-01-08T18:00:00+06:00');

  // Saved Desk State ("Launch proposal" with exact cursor selection preserved!)
  const launchProposalText = `Launch Proposal — Orchid Q1 Client Workspace

Prepared for: Riverlight Leadership & Orchid Operations
Date: January 9, 2030 (Asia/Dhaka)

1. Executive Summary
This four-week pilot rollout connects client intake, calendar verification, and team handoffs into one calm desk without losing context mid-draft.

2. Scope & Deliverables
• Single-desk client messaging with live calendar slot verification
• Conditional team assignment only after verified customer confirmation
• Full tenant isolation between Orchid and Harbor client records

3. Commercial Terms
Pilot fee: BDT 120,000 (inclusive of onboarding and rule templates).`;

  const targetPhrase = 'four-week pilot rollout';
  const selStart = launchProposalText.indexOf(targetPhrase);
  const selEnd = selStart + targetPhrase.length;

  const insertDesk = db.prepare(`
    INSERT INTO desk_state (office_id, user_id, doc_title, content, selection_start, selection_end, scroll_top, selected_thread_id, active_filter, version, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const uid of ['user-admin', 'user-orchid-mgr', 'user-tania', 'user-orchid-viewer']) {
    insertDesk.run('office-orchid', uid, 'Launch proposal', launchProposalText, selStart, selEnd, 42, null, 'all', 1, demoClock);
  }
  const harborDraftText = `Harbor Maritime Retainer — Operations Brief

Client: Harbor Logistics Division
Effective: Q1 2030 (Asia/Dhaka)

Key milestones:
• Automated berth intake and customs clearance tracking
• Dedicated Harbor queue isolated from sister agency offices.`;
  for (const uid of ['user-admin', 'user-harbor-op']) {
    insertDesk.run('office-harbor', uid, 'Harbor Maritime Retainer', harborDraftText, 27, 44, 0, null, 'all', 1, demoClock);
  }

  // Default Rule in Orchid & Harbor
  const insertRule = db.prepare('INSERT INTO rules (id, office_id, name, trigger_event, delay_minutes, assignee_user_id, status, version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insertRule.run('rule-orchid-followup', 'office-orchid', '15-Minute Inbound Inquiry Follow-up', 'form.submitted', 15, 'user-tania', 'active', 1, demoClock);
  insertRule.run('rule-harbor-followup', 'office-harbor', '15-Minute Port Inquiry Follow-up', 'form.submitted', 15, 'user-harbor-op', 'active', 1, demoClock);

  // Default Public Forms
  const insertForm = db.prepare('INSERT INTO forms (id, office_id, token, title, services_json, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  insertForm.run('form-orchid-intake', 'office-orchid', 'orchid-intake-2030', 'Orchid Client Inquiry', JSON.stringify(['Brand & Workflow Pilot', 'Executive Demo', 'Retainer Advisory']), 1, demoClock);
  insertForm.run('form-harbor-intake', 'office-harbor', 'harbor-intake-2030', 'Harbor Logistics Inquiry', JSON.stringify(['Port Clearance Automation', 'Fleet Tracking Pilot']), 1, demoClock);

  // Initial Audit Event
  db.prepare('INSERT INTO audit_events (id, office_id, actor_id, actor_name, event_type, aggregate_type, aggregate_id, summary, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    `aud-${crypto.randomUUID().slice(0, 8)}`,
    'office-orchid',
    'user-orchid-mgr',
    'Rafiq Hasan',
    'desk.resumed',
    'desk_state',
    'office-orchid',
    'Saved Launch proposal draft and morning inbox ready at 09:00 Asia/Dhaka.',
    demoClock
  );
}
