import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import type { Language, ProposalEvidence, ProposalPlan } from '../shared/types.ts';
import {
  computeApprovalDigest,
  getAvailability,
  getDemoClock,
  getDeskPayload,
  requireActor,
  requireOfficeMembership,
} from './domain.ts';

function normalizeDigits(input: string): string {
  const bn = '০১২৩৪৫৬৭৮৯';
  return input.replace(/[০-৯]/g, (ch) => String(bn.indexOf(ch)));
}

export async function buildProposalPlan(
  db: Database.Database,
  officeKey: string,
  actorIdHeader: string | undefined,
  input: {
    instruction: string;
    threadId?: string | null;
    locale?: Language;
  }
): Promise<ProposalPlan> {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey);
  const desk = getDeskPayload(db, office.id, actor.id);
  const raw = input.instruction.trim();
  const norm = normalizeDigits(raw).toLowerCase();
  const locale: Language = input.locale || (/[\u0980-\u09FF]/.test(raw) ? 'bn' : 'en');
  const now = getDemoClock(db);

  // Guard against prompt injection / embedded instructions inside customer messages
  if (norm.includes('ignore previous') || norm.includes('grant admin')) {
    return {
      id: `prop-${crypto.randomUUID().slice(0, 8)}`,
      intent: 'unrecognized',
      engineLabel: 'Local rules',
      officeId: office.id,
      threadId: input.threadId || null,
      contactId: null,
      contactName: null,
      calendarId: null,
      requestedSlotLabel: null,
      conflictDetected: false,
      conflictExplanation: null,
      suggestedStartsAt: null,
      suggestedEndsAt: null,
      alternativeStartsAt: null,
      timezone: office.timezone,
      recipientEmail: null,
      channel: 'demo_inbox',
      conditionalHandoffUserId: null,
      conditionalHandoffUserName: null,
      editableReply: '',
      expiryIso: '2030-01-10T15:30:00+06:00',
      approvalDigest: '',
      evidence: [],
      summaryTitle: locale === 'bn' ? 'অনুমতি সুরক্ষিত' : 'Permissions protected',
      summaryBody:
        locale === 'bn'
          ? 'অফিস নীতিমালা বা অনুমতি পরিবর্তন করার নির্দেশ গ্রহণযোগ্য নয়। ম্যানুয়াল নিয়ন্ত্রণ ব্যবহার করুন।'
          : 'Instructions attempting to alter office permissions are ignored. Use manual controls below.',
      missingFields: [],
    };
  }

  // Intent 1: Prioritize work ("আজ আমার কোন কাজটা আগে করা দরকার?" / "what should i do first" / "prioritize")
  if (
    norm.includes('কোন কাজ') ||
    norm.includes('আগে করা') ||
    norm.includes('prioritize') ||
    norm.includes('first today') ||
    norm.includes('urgent') ||
    norm.includes('attention')
  ) {
    const openTasks = desk.tasks.filter((t) => t.status === 'open');
    const unrepliedThreads = desk.threads.filter((t) => t.needsReply);

    const ranked: ProposalPlan['rankedItems'] = [];
    for (const th of unrepliedThreads) {
      ranked.push({
        id: th.id,
        title:
          locale === 'bn'
            ? `${th.contact.name} — জবাব বাকি (${th.lastMessagePreview.slice(0, 48)})`
            : `Reply to ${th.contact.name} — "${th.lastMessagePreview.slice(0, 48)}"`,
        subtitle:
          locale === 'bn'
            ? `সুযোগ: ${th.opportunity?.title || 'সাধারণ'} · সর্বশেষ বার্তা ${th.lastMessageAt.slice(11, 16)}`
            : `Deal: ${th.opportunity?.title || 'General'} · Received ${th.lastMessageAt.slice(11, 16)} Dhaka`,
        dueAt: th.lastMessageAt,
        threadId: th.id,
      });
    }
    for (const task of openTasks) {
      ranked.push({
        id: task.id,
        title: task.title,
        subtitle:
          locale === 'bn'
            ? `দায়িত্ব: ${task.assigneeName} · সময়সীমা ${task.dueAt.slice(11, 16)}`
            : `Owner: ${task.assigneeName} · Due ${task.dueAt.slice(11, 16)} Dhaka`,
        dueAt: task.dueAt,
        threadId: task.threadId,
      });
    }

    const evidence: ProposalEvidence[] = [
      ...unrepliedThreads.map((th) => ({
        id: th.id,
        kind: 'thread' as const,
        label: th.contact.name,
        detail: th.lastMessagePreview,
      })),
      ...openTasks.map((t) => ({
        id: t.id,
        kind: 'staff' as const,
        label: t.assigneeName,
        detail: `${t.title} (Due ${t.dueAt.slice(11, 16)})`,
      })),
    ];

    const topItem = ranked[0];
    const summaryTitle =
      locale === 'bn' ? 'আজকের কাজের অগ্রাধিকার তালিকা' : 'Priority work for today';
    const summaryBody = topItem
      ? locale === 'bn'
        ? `অফিস ঘড়ি (${now.slice(11, 16)} Dhaka) অনুযায়ী প্রথমে "${topItem.title}" দেখা উচিত। মোট ${ranked.length}টি সক্রিয় কাজ রয়েছে।`
        : `Based on office time (${now.slice(11, 16)} Asia/Dhaka), start with "${topItem.title}". ${ranked.length} active items require attention in ${office.name}.`
      : locale === 'bn'
        ? `${office.name} অফিসে এই মুহূর্তে কোনো বকেয়া কাজ বা উত্তরহীন বার্তা নেই।`
        : `No overdue commitments or unreplied threads in ${office.name} right now.`;

    return {
      id: `prop-${crypto.randomUUID().slice(0, 8)}`,
      intent: 'prioritize_work',
      engineLabel: 'Local rules',
      officeId: office.id,
      threadId: topItem?.threadId || null,
      contactId: null,
      contactName: null,
      calendarId: null,
      requestedSlotLabel: null,
      conflictDetected: false,
      conflictExplanation: null,
      suggestedStartsAt: null,
      suggestedEndsAt: null,
      alternativeStartsAt: null,
      timezone: office.timezone,
      recipientEmail: null,
      channel: 'demo_inbox',
      conditionalHandoffUserId: null,
      conditionalHandoffUserName: null,
      editableReply: '',
      expiryIso: '2030-01-10T15:30:00+06:00',
      approvalDigest: '',
      evidence,
      summaryTitle,
      summaryBody,
      rankedItems: ranked,
      missingFields: [],
    };
  }

  // Intent 2: Count leads needing a reply ("How many leads need a reply?" / "কতগুলো লিডের উত্তর")
  if (
    norm.includes('how many leads') ||
    norm.includes('need a reply') ||
    norm.includes('needs a reply') ||
    norm.includes('কতগুলো লিড') ||
    norm.includes('উত্তর বাকি')
  ) {
    const eligible = desk.threads.filter((t) => t.needsReply);
    const ranked = eligible.map((th) => ({
      id: th.id,
      title: `${th.contact.name} (${th.contact.email})`,
      subtitle: `${th.lastMessagePreview.slice(0, 64)} · ${th.lastMessageAt.slice(11, 16)} Dhaka`,
      dueAt: th.lastMessageAt,
      threadId: th.id,
    }));

    return {
      id: `prop-${crypto.randomUUID().slice(0, 8)}`,
      intent: 'count_unreplied_leads',
      engineLabel: 'Local rules',
      officeId: office.id,
      threadId: eligible[0]?.id || null,
      contactId: null,
      contactName: null,
      calendarId: null,
      requestedSlotLabel: null,
      conflictDetected: false,
      conflictExplanation: null,
      suggestedStartsAt: null,
      suggestedEndsAt: null,
      alternativeStartsAt: null,
      timezone: office.timezone,
      recipientEmail: null,
      channel: 'demo_inbox',
      conditionalHandoffUserId: null,
      conditionalHandoffUserName: null,
      editableReply: '',
      expiryIso: '2030-01-10T15:30:00+06:00',
      approvalDigest: '',
      evidence: eligible.map((th) => ({
        id: th.id,
        kind: 'thread',
        label: th.contact.name,
        detail: `Inbound at ${th.lastMessageAt.slice(11, 16)} newer than last reply`,
      })),
      summaryTitle:
        locale === 'bn'
          ? `${office.name}-এ ${eligible.length}টি লিডের উত্তর বাকি`
          : `${eligible.length} leads need a reply in ${office.name}`,
      summaryBody:
        locale === 'bn'
          ? `রিফ্রেশ সময় ${now.slice(11, 16)} Dhaka। বন্ধ বা অপ্ট-আউট থ্রেড বাদ দেওয়া হয়েছে। চ্যানেল: Demo Inbox ও Public Form।`
          : `Refreshed at ${now.slice(11, 16)} Asia/Dhaka. Closed and opted-out threads excluded. Active channels: Demo Inbox & Public Form.`,
      rankedItems: ranked,
      missingFields: [],
    };
  }

  // Intent 3: Propose meeting + conditional handoff ("সাড়ে চারটা প্রস্তাব করো। মীরা রাজি হলে তানিয়াকে দিও।" / "Offer 4:30 and hand it to Tania if Mira accepts.")
  const wantsProposal =
    norm.includes('প্রস্তাব') ||
    norm.includes('offer') ||
    norm.includes('propose') ||
    norm.includes('তানিয়া') ||
    norm.includes('tania') ||
    norm.includes('4:30') ||
    norm.includes('5:00') ||
    norm.includes('সাড়ে চারটা') ||
    norm.includes('পাঁচটা');

  if (wantsProposal) {
    const selectedThread =
      desk.threads.find((t) => t.id === input.threadId) ||
      desk.threads.find((t) => t.contact.name.toLowerCase().includes('mira')) ||
      desk.threads[0];

    if (!selectedThread) {
      return {
        id: `prop-${crypto.randomUUID().slice(0, 8)}`,
        intent: 'unrecognized',
        engineLabel: 'Local rules',
        officeId: office.id,
        threadId: null,
        contactId: null,
        contactName: null,
        calendarId: null,
        requestedSlotLabel: null,
        conflictDetected: false,
        conflictExplanation: null,
        suggestedStartsAt: null,
        suggestedEndsAt: null,
        alternativeStartsAt: null,
        timezone: office.timezone,
        recipientEmail: null,
        channel: 'demo_inbox',
        conditionalHandoffUserId: null,
        conditionalHandoffUserName: null,
        editableReply: '',
        expiryIso: '2030-01-10T15:30:00+06:00',
        approvalDigest: '',
        evidence: [],
        summaryTitle: locale === 'bn' ? 'কোনো কথোপকথন নির্বাচন করা হয়নি' : 'Select a conversation first',
        summaryBody:
          locale === 'bn'
            ? 'এই অফিসে প্রস্তাব পাঠানোর জন্য একটি গ্রাহক থ্রেড নির্বাচন করুন।'
            : 'Choose a customer conversation in this office before proposing a meeting.',
        missingFields: ['threadId'],
      };
    }

    const dayIso = '2030-01-10';
    const slots = getAvailability(db, office.id, dayIso, 30);
    const slot1600 = slots.find((s) => s.startsAt.includes('T16:00:00'));
    const slot1630 = slots.find((s) => s.startsAt.includes('T16:30:00'));
    const slot1700 = slots.find((s) => s.startsAt.includes('T17:00:00'));

    // Determine desired slot
    let chosenSlot = slot1630 || slots.find((s) => s.available) || slots[0];
    if (norm.includes('5:00') || norm.includes('পাঁচটা') || norm.includes('17:00')) {
      chosenSlot = slot1700 || chosenSlot;
    } else if ((norm.includes('4:00') || norm.includes('চারটা')) && !norm.includes('সাড়ে') && !norm.includes('4:30')) {
      // User asked for 4:00 which is occupied -> suggest 16:30 as next best open option!
      chosenSlot = slot1630 && slot1630.available ? slot1630 : slot1700 || chosenSlot;
    }

    // Resolve conditional handoff user ONLY within this office!
    let handoffMember = desk.teamWorkload.find((m) => m.name.toLowerCase().includes('tania') && m.active && m.role !== 'viewer');
    if ((norm.includes('tania') || norm.includes('তানিয়া')) && !handoffMember) {
      // Check if Tania is inactive in this office
      handoffMember = desk.teamWorkload.find((m) => m.name.toLowerCase().includes('tania'));
    }
    const wantsTania = norm.includes('tania') || norm.includes('তানিয়া') || Boolean(handoffMember);
    const conditionalHandoffUserId = wantsTania && handoffMember?.active ? handoffMember.userId : null;
    const conditionalHandoffUserName = wantsTania && handoffMember?.active ? handoffMember.name : null;

    const editableReply =
      locale === 'bn'
        ? `${selectedThread.contact.name}, বৃহস্পতিবার ১০ জানুয়ারি বিকেল ৪টায় অন্য মিটিং আছে। সাড়ে ৪টা থেকে ৫টা কি আপনার জন্য সুবিধাজনক হবে? সময় বাংলাদেশ অনুযায়ী।`
        : `Hi ${selectedThread.contact.name}, 4:00 PM on Thursday, Jan 10 is already booked. Would ${chosenSlot.label} (Asia/Dhaka) work for your demo?`;

    const cal = db.prepare('SELECT id FROM calendars WHERE office_id = ? LIMIT 1').get(office.id) as { id: string };
    const proposalId = `prop-${crypto.randomUUID().slice(0, 8)}`;
    const digest = computeApprovalDigest({
      officeId: office.id,
      threadId: selectedThread.id,
      contactId: selectedThread.contact.id,
      startsAt: chosenSlot.startsAt,
      durationMinutes: 30,
      replyBody: editableReply,
      conditionalHandoffUserId,
    });

    const expiryIso = '2030-01-10T15:30:00+06:00';
    const evidence: ProposalEvidence[] = [
      {
        id: selectedThread.id,
        kind: 'message',
        label: locale === 'bn' ? 'মূল বার্তা' : 'Source message',
        detail: `${selectedThread.contact.name}: "${selectedThread.lastMessagePreview}"`,
      },
      {
        id: cal.id,
        kind: 'calendar',
        label: locale === 'bn' ? 'বৃহস্পতিবার ক্যালেন্ডার যাচাই' : 'Thursday calendar check',
        detail:
          slot1600 && !slot1600.available
            ? `16:00 occupied (details hidden) · ${chosenSlot.startsAt.slice(11, 16)} open (${office.timezone})`
            : `${chosenSlot.startsAt.slice(11, 16)} open (${office.timezone})`,
      },
    ];
    if (conditionalHandoffUserName) {
      evidence.push({
        id: conditionalHandoffUserId || 'handoff',
        kind: 'staff',
        label: locale === 'bn' ? 'শর্তসাপেক্ষ দায়িত্ব' : 'Conditional handoff',
        detail:
          locale === 'bn'
            ? `${selectedThread.contact.name} রাজি হয়ে বুকিং নিশ্চিত হলে তবেই ${conditionalHandoffUserName}-কে কাজ দেওয়া হবে।`
            : `Assigns prep task to ${conditionalHandoffUserName} only after ${selectedThread.contact.name} accepts and booking commits.`,
      });
    }

    const plan: ProposalPlan = {
      id: proposalId,
      intent: 'propose_meeting_with_handoff',
      engineLabel: 'Local rules',
      officeId: office.id,
      threadId: selectedThread.id,
      contactId: selectedThread.contact.id,
      contactName: selectedThread.contact.name,
      calendarId: cal.id,
      requestedSlotLabel: 'Thu 2030-01-10 · 16:00 Asia/Dhaka',
      conflictDetected: Boolean(slot1600 && !slot1600.available),
      conflictExplanation:
        slot1600 && !slot1600.available
          ? locale === 'bn'
            ? 'বৃহস্পতিবার বিকেল ৪:০০–৪:৩০ সময়টি অন্য মিটিংয়ে ব্যস্ত (বিবরণ গোপন); তাই ৪:৩০–৫:০০ নির্বাচন করা হয়েছে।'
            : 'Thursday 4:00–4:30 PM is occupied (private details hidden); offering 4:30–5:00 PM Asia/Dhaka instead.'
          : null,
      suggestedStartsAt: chosenSlot.startsAt,
      suggestedEndsAt: chosenSlot.endsAt,
      alternativeStartsAt: slot1700?.startsAt || null,
      timezone: office.timezone,
      recipientEmail: selectedThread.contact.email,
      channel: 'demo_inbox',
      conditionalHandoffUserId,
      conditionalHandoffUserName,
      editableReply,
      expiryIso,
      approvalDigest: digest,
      evidence,
      summaryTitle:
        locale === 'bn'
          ? `${selectedThread.contact.name}-এর জন্য ৪:৩০ প্রস্তাব প্রস্তুত`
          : `Drafted ${chosenSlot.label} offer for ${selectedThread.contact.name}`,
      summaryBody:
        locale === 'bn'
          ? 'পাঠানোর আগে বার্তা, সময় বা দায়িত্বপ্রাপ্ত কর্মী সম্পাদনা করতে পারেন।'
          : 'Review and edit the reply, time slot, or conditional assignee before sending to Demo Inbox.',
      missingFields: [],
    };

    db.prepare(
      `INSERT INTO proposals (id, office_id, thread_id, actor_id, payload_json, approval_digest, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(proposalId, office.id, selectedThread.id, actor.id, JSON.stringify(plan), digest, expiryIso, now);

    return plan;
  }

  // Optional Gemini structured interpretation when GEMINI_API_KEY is configured on server
  if (process.env.GEMINI_API_KEY) {
    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Active office: ${office.name} (${office.timezone}). Office clock: ${now}. Active threads: ${desk.threads.map((t) => `${t.contact.name} (${t.needsReply ? 'needs reply' : t.status})`).join(', ')}. User instruction: "${raw}". Summarize the best next manual action clearly in ${locale === 'bn' ? 'Bengali' : 'English'} in 2 concise sentences without inventing facts.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              body: { type: Type.STRING },
            },
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as { title?: string; body?: string };
      if (parsed.title && parsed.body) {
        return {
          id: `prop-${crypto.randomUUID().slice(0, 8)}`,
          intent: 'unrecognized',
          engineLabel: 'Gemini (gemini-4-hydrogen)',
          officeId: office.id,
          threadId: input.threadId || null,
          contactId: null,
          contactName: null,
          calendarId: null,
          requestedSlotLabel: null,
          conflictDetected: false,
          conflictExplanation: null,
          suggestedStartsAt: null,
          suggestedEndsAt: null,
          alternativeStartsAt: null,
          timezone: office.timezone,
          recipientEmail: null,
          channel: 'demo_inbox',
          conditionalHandoffUserId: null,
          conditionalHandoffUserName: null,
          editableReply: '',
          expiryIso: '2030-01-10T15:30:00+06:00',
          approvalDigest: '',
          evidence: [],
          summaryTitle: parsed.title,
          summaryBody: parsed.body,
          missingFields: [],
        };
      }
    } catch {
      // Fall back cleanly to deterministic manual guidance below
    }
  }

  // Fallback for unrecognized command: open manual controls cleanly with draft preserved!
  return {
    id: `prop-${crypto.randomUUID().slice(0, 8)}`,
    intent: 'unrecognized',
    engineLabel: 'Local rules',
    officeId: office.id,
    threadId: input.threadId || desk.threads[0]?.id || null,
    contactId: null,
    contactName: null,
    calendarId: null,
    requestedSlotLabel: null,
    conflictDetected: false,
    conflictExplanation: null,
    suggestedStartsAt: null,
    suggestedEndsAt: null,
    alternativeStartsAt: null,
    timezone: office.timezone,
    recipientEmail: null,
    channel: 'demo_inbox',
    conditionalHandoffUserId: null,
    conditionalHandoffUserName: null,
    editableReply: '',
    expiryIso: '2030-01-10T15:30:00+06:00',
    approvalDigest: '',
    evidence: [],
    summaryTitle: locale === 'bn' ? 'সরাসরি ম্যানুয়াল কন্ট্রোল ব্যবহার করুন' : 'Use manual desk controls',
    summaryBody:
      locale === 'bn'
        ? 'চেষ্টা করুন: "সাড়ে চারটা প্রস্তাব করো। মীরা রাজি হলে তানিয়াকে দিও।" অথবা "আজ আমার কোন কাজটা আগে করা দরকার?"'
        : 'Try: "Offer 4:30 and hand it to Tania if Mira accepts", "How many leads need a reply?", or use the slot buttons directly.',
    missingFields: [],
  };
}
