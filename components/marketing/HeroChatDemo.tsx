'use client';

import { useState } from 'react';
import { AlertCircle, Check, Mail, MessageSquare } from 'lucide-react';

interface DemoLead {
  id: string;
  name: string;
  city: string;
  intent: string;
  language: 'Roman Urdu' | 'English' | 'Urdu';
  priority: 'High' | 'Medium';
  phone: string;
  receivedLabel: string;
  inquiry: string;
  draftReply: string;
  isRtl?: boolean;
  missingFactNote: string;
}

const DEMO_LEADS: DemoLead[] = [
  {
    id: 'hamza-tariq',
    name: 'Hamza Tariq',
    city: 'DHA Phase 6, Lahore',
    intent: '1 Kanal residential plot inquiry',
    language: 'Roman Urdu',
    priority: 'High',
    phone: '+92 300 4128910',
    receivedLabel: '2 mins ago · Hosted form',
    inquiry:
      'Salam, DHA Phase 6 mein 1 Kanal plot ka rate aur possession details mil sakti hain? Sunday ko visit possible hai?',
    draftReply:
      'Walaikum Assalam Hamza! Rabtay ka shukriya. Hamari team DHA Phase 6 ke verified rates aur latest plot availability confirm kar ke share karegi. Kya Sunday dopehr 2 baje site visit suitable rahegi?',
    missingFactNote:
      'Plot rate not listed in approved Knowledge Base — confirm live rate before sending.',
  },
  {
    id: 'sana-farooq',
    name: 'Sana Farooq',
    city: 'Bahria Town, Karachi',
    intent: '500 sq yd villa · Overseas buyer',
    language: 'English',
    priority: 'High',
    phone: '+971 50 384 1920',
    receivedLabel: '9 mins ago · Website embed',
    inquiry:
      'Hi, I am inquiring from Dubai about a 500 sq yd villa or plot in Bahria Town. Could you share available payment options and documentation status?',
    draftReply:
      'Thank you for reaching out, Sana. Our team supports overseas buyers with verified documentation checks and live video walkthroughs. A senior advisor will confirm current pricing and payment schedules shortly.',
    missingFactNote:
      'Installment schedule not in Knowledge Base — advisor confirmation noted.',
  },
  {
    id: 'bilal-ahmed',
    name: 'Bilal Ahmed',
    city: 'Bahria Enclave, Islamabad',
    intent: '10 Marla house viewing request',
    language: 'Urdu',
    priority: 'Medium',
    phone: '+92 321 5541092',
    receivedLabel: '18 mins ago · Portal CSV',
    inquiry:
      'السلام علیکم، بحریہ انکلیو میں 10 مرلہ گھر کی قیمت اور وزٹ کا وقت بتا دیں؟',
    draftReply:
      'وعلیکم السلام بلال صاحب، آپ کے پیغام کا شکریہ۔ ہماری ٹیم آپ کی مطلوبہ تفصیلات کی تصدیق کر کے جلد رابطہ کرے گی اور وزٹ کا وقت طے کر دے گی۔',
    isRtl: true,
    missingFactNote:
      'Exact house price omitted from approved facts — flagged for manual confirmation.',
  },
];

export function HeroChatDemo() {
  const [selectedId, setSelectedId] = useState<string>(DEMO_LEADS[0].id);
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [approvedNotice, setApprovedNotice] = useState<string | null>(null);

  const selectedLead =
    DEMO_LEADS.find((lead) => lead.id === selectedId) ?? DEMO_LEADS[0];
  const currentDraft = draftEdits[selectedLead.id] ?? selectedLead.draftReply;

  return (
    <div
      aria-label="Interactive product demonstration"
      className="overflow-hidden rounded-lg border border-[#1C1C1A]/18 bg-white text-start"
    >
      {/* Top Demo Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1C1C1A]/12 bg-[#F4EFE6] px-5 py-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-[#1C1C1A]">
          <span className="font-semibold tracking-wide text-[#C4552D] uppercase">
            Interactive Demo
          </span>
          <span aria-hidden="true" className="text-[#1C1C1A]/35">
            ·
          </span>
          <span className="font-medium text-[#4A4945]">
            Lead Inbox &amp; Human-Approved Draft Preview
          </span>
        </div>

        <p className="font-medium text-[#5C6B4E]">
          Auto-send off · Human approval required
        </p>
      </div>

      {/* Wide Two-Column Workspace Preview */}
      <div className="grid grid-cols-1 divide-y divide-[#1C1C1A]/12 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left Pane: Lead Inbox */}
        <div className="lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[#1C1C1A]/10 px-5 py-3 text-xs text-[#575651]">
            <span className="font-semibold text-[#1C1C1A]">Lead Inbox</span>
            <span className="tabular-nums">3 sample inquiries</span>
          </div>

          <div className="divide-y divide-[#1C1C1A]/10">
            {DEMO_LEADS.map((lead) => {
              const isSelected = lead.id === selectedLead.id;
              return (
                <button
                  key={lead.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(lead.id);
                    setApprovedNotice(null);
                  }}
                  aria-pressed={isSelected}
                  className={`block w-full px-5 py-4 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C4552D] ${
                    isSelected
                      ? 'bg-[#FAF7F2]'
                      : 'bg-white hover:bg-[#FAF7F2]/60'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`font-display text-base font-semibold ${
                        isSelected ? 'text-[#C4552D]' : 'text-[#1C1C1A]'
                      }`}
                    >
                      {lead.name}
                    </span>
                    <span className="text-xs font-medium text-[#5C6B4E]">
                      {lead.language}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-[#1C1C1A]">
                    {lead.city}
                  </p>
                  <p className="mt-1 text-xs text-[#575651]">{lead.intent}</p>
                  <p className="mt-2 text-[11px] text-[#575651]">
                    {lead.priority} priority · {lead.receivedLabel}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Pane: Drafted Reply Awaiting Human Approval */}
        <div className="flex flex-col justify-between p-5 sm:p-6 lg:col-span-7">
          <div className="space-y-5">
            {/* Lead Metadata Strip */}
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#1C1C1A]/10 pb-3.5">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#1C1C1A]">
                  {selectedLead.name}
                </h2>
                <p className="mt-0.5 text-xs text-[#575651]">
                  {selectedLead.city} ·{' '}
                  <span className="font-mono">{selectedLead.phone}</span>
                </p>
              </div>
              <p className="text-xs font-semibold text-[#C4552D]">
                Awaiting human approval
              </p>
            </div>

            {/* Incoming Inquiry */}
            <div>
              <p className="text-xs font-semibold text-[#575651]">
                Prospect inquiry ({selectedLead.language})
              </p>
              <p
                dir={selectedLead.isRtl ? 'rtl' : 'ltr'}
                className={`mt-2 rounded-md border border-[#1C1C1A]/10 bg-[#FAF7F2] px-4 py-3 text-sm leading-relaxed text-[#1C1C1A] ${
                  selectedLead.isRtl ? 'font-urdu text-right' : 'text-left'
                }`}
              >
                {selectedLead.inquiry}
              </p>
            </div>

            {/* Grounded Knowledge Base Guardrail Notice */}
            <div className="flex items-start gap-2.5 rounded-md border border-[#5C6B4E]/30 bg-[#5C6B4E]/8 px-3.5 py-2.5 text-xs leading-relaxed text-[#3B4631]">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#5C6B4E]"
                aria-hidden="true"
              />
              <span>{selectedLead.missingFactNote}</span>
            </div>

            {/* Editable AI Reply Draft */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={`demo-draft-${selectedLead.id}`}
                  className="text-xs font-semibold text-[#1C1C1A]"
                >
                  Drafted reply (edit before sending)
                </label>
                <span className="text-[11px] text-[#575651]">
                  Grounded in agency facts
                </span>
              </div>
              <textarea
                id={`demo-draft-${selectedLead.id}`}
                rows={3}
                dir={selectedLead.isRtl ? 'rtl' : 'ltr'}
                value={currentDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraftEdits((prev) => ({
                    ...prev,
                    [selectedLead.id]: val,
                  }));
                  setApprovedNotice(null);
                }}
                className={`mt-2 w-full rounded-md border border-[#1C1C1A]/20 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-[#1C1C1A] focus:border-[#C4552D] focus:outline-none focus:ring-1 focus:ring-[#C4552D] ${
                  selectedLead.isRtl ? 'font-urdu text-right' : 'text-left'
                }`}
              />
            </div>
          </div>

          {/* Approval Action Bar */}
          <div className="mt-5 border-t border-[#1C1C1A]/10 pt-4">
            {approvedNotice ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#5C6B4E]/35 bg-[#5C6B4E]/10 px-4 py-2.5 text-xs font-medium text-[#2F3827]"
              >
                <span className="inline-flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#5C6B4E]" aria-hidden="true" />
                  {approvedNotice}
                </span>
                <button
                  type="button"
                  onClick={() => setApprovedNotice(null)}
                  className="font-semibold text-[#C4552D] underline-offset-4 hover:underline"
                >
                  Reset demo
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[#575651]">
                  24-hour reminder queues after first reply
                </span>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setApprovedNotice(
                        `Demo approved: email draft queued for ${selectedLead.name}.`
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 text-xs font-semibold text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#1C1C1A] hover:text-[#FAF7F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    Send via Email
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setApprovedNotice(
                        `Demo approved: WhatsApp (wa.me) pre-filled for ${selectedLead.name}.`
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#C4552D] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                  >
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    Approve &amp; Open WhatsApp
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
