import type { Language } from '../shared/types.ts';

export function toBnDigits(input: string | number): string {
  const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(input).replace(/\d/g, (d) => bn[Number(d)] ?? d);
}

export function formatTimeDhaka(iso: string, lang: Language): string {
  const hhmm = iso.slice(11, 16);
  if (lang === 'bn') {
    const [hStr, mStr] = hhmm.split(':');
    const h = Number(hStr);
    const period = h < 12 ? 'সকাল' : h < 17 ? 'বিকেল' : 'সন্ধ্যা';
    const h12 = h > 12 ? h - 12 : h === 0 ? 12 : h;
    return `${period} ${toBnDigits(h12)}:${toBnDigits(mStr)}`;
  }
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h > 12 ? h - 12 : h === 0 ? 12 : h;
  return `${h12}:${mStr} ${ampm}`;
}

export function formatMoney(minor: number, currency: string, lang: Language): string {
  const major = Math.round(minor / 100);
  const formatted = major.toLocaleString('en-US');
  return lang === 'bn' ? `${currency} ${toBnDigits(formatted)}` : `${currency} ${formatted}`;
}

const DICT = {
  en: {
    brandName: 'Keep IT Simple',
    agencyLabel: 'Riverlight',
    spatialView: 'Spatial Office',
    listView: 'List View',
    agencyZoom: 'Agency',
    teamZoom: 'Team',
    deskZoom: 'Desk',
    searchPlaceholder: 'Search office records (Cmd+K)',
    whatNeedsDoing: 'What needs doing?',
    askPlaceholder: 'e.g. "Offer 4:30 and hand it to Tania if Mira accepts" or "How many leads need a reply?"',
    sendInstruction: 'Plan',
    incomingRail: 'Incoming Correspondence',
    workSurface: 'Active Work Surface',
    teamRail: 'Team & Ownership',
    wallSchedule: "Thursday's Schedule · Jan 10 (Asia/Dhaka)",
    todaySchedule: "Today's Schedule · Wed Jan 9",
    bringToDesk: 'Bring to Desk',
    returnToDraft: 'Return to Draft',
    openOfferBuilder: 'Propose Slot',
    occupiedSlot: 'Occupied · Details hidden',
    openSlot: 'Available · 30 min',
    bookedSlot: 'Confirmed Booking',
    sendToDemoInbox: 'Send to Demo Inbox',
    reapproveAndSend: 'Re-approve & Send Updated Offer',
    pendingOfferStatus: 'Pending Customer Acceptance',
    confirmedStatus: 'Confirmed',
    noPrematureHandoff: 'Not assigned to Tania until Mira accepts',
    simInboxBtn: 'Customer Inbox Simulator',
    demoClockLabel: 'Demo Clock',
    resetDemo: 'Reset Demo',
    reducedMotion: 'Reduced Motion',
    disconnectedMode: 'Offline Queue Test',
    draftSaved: 'Draft & selection saved',
    draftRestored: 'Restored saved selection',
    viewerReadOnly: 'Viewer mode · Read-only access',
    createOffice: 'New Branded Office',
    cleanInboxTitle: 'Connect an inbox',
    cleanFormTitle: 'Create a form',
    cleanSampleTitle: 'Try sample office',
    localRulesBadge: 'Local rules',
  },
  bn: {
    brandName: 'Keep IT Simple',
    agencyLabel: 'Riverlight',
    spatialView: 'হলোগ্রাফিক অফিস',
    listView: 'তালিকা দৃশ্য',
    agencyZoom: 'এজেন্সি',
    teamZoom: 'টিম',
    deskZoom: 'ডেস্ক',
    searchPlaceholder: 'অফিসের রেকর্ড খুঁজুন (Cmd+K)',
    whatNeedsDoing: 'কী করতে চান?',
    askPlaceholder: 'যেমন: "সাড়ে চারটা প্রস্তাব করো। মীরা রাজি হলে তানিয়াকে দিও।" অথবা "আজ আমার কোন কাজটা আগে করা দরকার?"',
    sendInstruction: 'পরিকল্পনা দেখুন',
    incomingRail: 'আগত বার্তা',
    workSurface: 'মূল কাজের টেবিল',
    teamRail: 'টিম ও দায়িত্ব',
    wallSchedule: 'বৃহস্পতিবারের সূচি · ১০ জানুয়ারি (ঢাকা সময়)',
    todaySchedule: 'আজকের সূচি · বুধবার ৯ জানুয়ারি',
    bringToDesk: 'টেবিলে আনুন',
    returnToDraft: 'আগের প্রস্তাবে ফিরুন',
    openOfferBuilder: 'সময় প্রস্তাব করুন',
    occupiedSlot: 'ব্যস্ত · বিবরণ গোপন',
    openSlot: 'খালি আছে · ৩০ মিনিট',
    bookedSlot: 'নিশ্চিত বুকিং',
    sendToDemoInbox: 'ডেমো ইনবক্সে পাঠান',
    reapproveAndSend: 'সংশোধিত প্রস্তাব অনুমোদন ও পাঠান',
    pendingOfferStatus: 'গ্রাহকের সম্মতির অপেক্ষায়',
    confirmedStatus: 'বুকিং নিশ্চিত',
    noPrematureHandoff: 'মীরা রাজি না হওয়া পর্যন্ত তানিয়াকে দায়িত্ব দেওয়া হবে না',
    simInboxBtn: 'গ্রাহক ইনবক্স সিমুলেটর',
    demoClockLabel: 'ডেমো ঘড়ি',
    resetDemo: 'ডেমো রিসেট',
    reducedMotion: 'কম মোশন',
    disconnectedMode: 'অফলাইন পরীক্ষা',
    draftSaved: 'খসড়া ও কার্সর সংরক্ষিত',
    draftRestored: 'আগের নির্বাচিত অংশ ফেরত এসেছে',
    viewerReadOnly: 'দর্শক মোড · শুধুমাত্র দেখার অনুমতি',
    createOffice: 'নতুন ব্র্যান্ডেড অফিস',
    cleanInboxTitle: 'ইনবক্স সংযুক্ত করুন',
    cleanFormTitle: 'তথ্য ফর্ম তৈরি করুন',
    cleanSampleTitle: 'নমুনা অফিস দেখুন',
    localRulesBadge: 'Local rules',
  },
} as const;

export function t(lang: Language, key: keyof typeof DICT.en): string {
  return DICT[lang][key] ?? DICT.en[key];
}
