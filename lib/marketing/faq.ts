export interface MarketingFaqItem {
  question: string;
  answer: string;
}

export const MARKETING_FAQ_ITEMS: MarketingFaqItem[] = [
  {
    question: 'Does SmartLead AI ever invent property prices or availability?',
    answer:
      'No. The AI only uses approved items from your Knowledge Base. When pricing, plot availability, discounts, or legal status are missing from approved facts, it explicitly states that your team will confirm and flags the lead for human review.',
  },
  {
    question: 'Does SmartLead AI send messages automatically without approval?',
    answer:
      'Auto-send is turned off by default. Every AI summary and suggested reply stays as an editable draft inside your workspace so a broker or coordinator reviews and approves it before sending via WhatsApp or email.',
  },
  {
    question: 'Which languages does SmartLead AI detect and draft in?',
    answer:
      'It detects incoming inquiries in English, Urdu (Nastaliq/Arabic script with right-to-left layout), and Roman Urdu, and drafts replies in the prospect’s language. Staff can switch any draft between English, Urdu, and Roman Urdu in one click.',
  },
  {
    question: 'How does WhatsApp integration work? Will my number get banned?',
    answer:
      'SmartLead AI uses WhatsApp-assisted click-to-chat (wa.me links pre-filled with your approved draft) rather than unofficial bulk automation or third-party scraping. You reply directly from your own WhatsApp or WhatsApp Business app, keeping your number safe.',
  },
  {
    question: 'Is my agency lead data isolated from other businesses?',
    answer:
      'Yes. Every workspace is isolated in PostgreSQL using Row Level Security (RLS), so team members can only view and manage leads, knowledge base items, and logs belonging to their own agency.',
  },
  {
    question: 'How does email sending and unsubscribe compliance work?',
    answer:
      'Workspaces connect their own verified SMTP credentials to send replies and follow-ups from your business identity. Every outbound email includes an HMAC-signed one-click unsubscribe link and honors a per-tenant suppression list.',
  },
  {
    question: 'How long does workspace setup take?',
    answer:
      'Most real estate agencies get started in under 15 minutes: create a workspace, add 6 starter Knowledge Base facts (or seed sample FAQs and edit them), copy your hosted inquiry link or iframe embed, and invite your team.',
  },
  {
    question: 'Can staff view leads without editing our AI rules or Knowledge Base?',
    answer:
      'Yes. Workspaces separate Owner and Staff permissions. Staff can view, qualify, edit drafts, and follow up with assigned leads, while only Owners can edit approved Knowledge Base facts, automation rules, and SMTP settings.',
  },
  {
    question: 'How do automatic follow-up reminders work?',
    answer:
      'When a lead receives its first contact action, SmartLead AI schedules a reminder 24 hours later if the lead is still active. Optional delayed follow-up drafts can also be enabled in AI Settings with a configurable delay window.',
  },
  {
    question: 'Can we import existing inquiries from spreadsheets or property portals?',
    answer:
      'Yes. Use the built-in CSV import wizard to upload spreadsheets from property portals or ad campaigns, map columns in your browser, validate Pakistani phone numbers to E.164 format, and deduplicate against existing leads.',
  },
  {
    question: 'How are pilot plan upgrades billed in Pakistan?',
    answer:
      'During the pilot, paid upgrades are settled via local bank transfer or JazzCash / Easypaisa mobile wallet. Submit an upgrade request from your Usage & Plan page to receive transfer instructions and activation.',
  },
  {
    question: 'Can we cancel or pause our subscription anytime?',
    answer:
      'Yes. You can downgrade or request cancellation at any time with no long-term lock-in, and your workspace remains under strict access control while you export your lead history.',
  },
];
