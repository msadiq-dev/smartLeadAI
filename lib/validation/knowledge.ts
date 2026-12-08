import { z } from 'zod';

export const KNOWLEDGE_CATEGORIES = [
  'faq',
  'services',
  'areas',
  'pricing_policy',
  'hours',
  'contact',
] as const;

export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number];

export const KNOWLEDGE_CATEGORY_OPTIONS: ReadonlyArray<{
  value: KnowledgeCategory;
  label: string;
}> = [
  { value: 'faq', label: 'FAQ' },
  { value: 'services', label: 'Services' },
  { value: 'areas', label: 'Areas served' },
  { value: 'pricing_policy', label: 'Pricing policy' },
  { value: 'hours', label: 'Office hours' },
  { value: 'contact', label: 'Contact & booking' },
];

export const KNOWLEDGE_LANGUAGES = ['en', 'ur', 'roman_urdu'] as const;
export type KnowledgeLanguage = (typeof KNOWLEDGE_LANGUAGES)[number];

export const KNOWLEDGE_LANGUAGE_OPTIONS: ReadonlyArray<{
  value: KnowledgeLanguage;
  label: string;
}> = [
  { value: 'en', label: 'English' },
  { value: 'ur', label: 'Urdu' },
  { value: 'roman_urdu', label: 'Roman Urdu' },
];

export const knowledgeItemSchema = z.object({
  category: z.enum(KNOWLEDGE_CATEGORIES, {
    error: 'Please select a category.',
  }),
  question: z
    .string()
    .trim()
    .min(3, 'Question or topic must be at least 3 characters.')
    .max(500, 'Question must be 500 characters or fewer.'),
  answer: z
    .string()
    .trim()
    .min(3, 'Answer must be at least 3 characters.')
    .max(4000, 'Answer must be 4,000 characters or fewer.'),
  language: z.enum(KNOWLEDGE_LANGUAGES, {
    error: 'Please select a language.',
  }),
  approved: z.boolean(),
});

export const updateKnowledgeItemSchema = knowledgeItemSchema.extend({
  id: z.string().uuid('Invalid knowledge item ID.'),
});

export const toggleKnowledgeApprovalSchema = z.object({
  id: z.string().uuid('Invalid knowledge item ID.'),
  approved: z.boolean(),
});

export const deleteKnowledgeItemSchema = z.object({
  id: z.string().uuid('Invalid knowledge item ID.'),
});

export const automationSettingsSchema = z.object({
  ai_enabled: z.boolean(),
  auto_send_enabled: z.boolean(),
  auto_send_confirmed: z.boolean().optional().default(false),
  followup_enabled: z.boolean(),
  delay_hours: z.coerce
    .number()
    .int('Follow-up delay must be a whole number of hours.')
    .min(1, 'Follow-up delay must be at least 1 hour.')
    .max(720, 'Follow-up delay cannot exceed 720 hours (30 days).'),
});

export type KnowledgeItemInput = z.infer<typeof knowledgeItemSchema>;
export type AutomationSettingsInput = z.infer<typeof automationSettingsSchema>;

// 6 sample real-estate items seeded unapproved so the owner must review and edit them first.
export const SAMPLE_REAL_ESTATE_KNOWLEDGE: ReadonlyArray<KnowledgeItemInput> = [
  {
    category: 'areas',
    question: '[Example — Edit before approving] Which areas and societies do you cover?',
    answer:
      'Example: We assist buyers and tenants in DHA Phase 5–8 and Bahria Town. Please replace this with the exact cities and housing societies your agency covers.',
    language: 'en',
    approved: false,
  },
  {
    category: 'services',
    question: '[Example — Edit before approving] Do you handle both buying/selling and rentals?',
    answer:
      'Example: Yes, we assist with residential plot and home sales, commercial leasing, and rental management. Update this to list your exact services.',
    language: 'en',
    approved: false,
  },
  {
    category: 'pricing_policy',
    question: '[Example — Edit before approving] What is your agency commission or service fee?',
    answer:
      'Example: Standard market commission applies based on transaction type, and our team confirms exact terms before any commitment. Replace with your agency policy.',
    language: 'en',
    approved: false,
  },
  {
    category: 'faq',
    question: '[Example — Edit before approving] How can I book a property site visit?',
    answer:
      'Example: Site visits can be scheduled Monday to Saturday with 24 hours notice. Share your preferred day and our advisor will confirm availability.',
    language: 'en',
    approved: false,
  },
  {
    category: 'hours',
    question: '[Example — Edit before approving] What are your office timings?',
    answer:
      'Example: Our office is open Monday to Saturday from 10:00 AM to 7:00 PM PKT (closed Friday 1:00 PM–2:30 PM for Jummah). Edit to match your hours.',
    language: 'en',
    approved: false,
  },
  {
    category: 'contact',
    question: '[Example — Edit before approving] Aap ka office kahan hai aur rabta kaise karein?',
    answer:
      'Example: Hamara office Lahore mein hai aur aap WhatsApp ya email ke zariye appointment book kar sakte hain. Replace with your real office location and contact instructions.',
    language: 'roman_urdu',
    approved: false,
  },
];
