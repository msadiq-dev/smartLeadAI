import { randomUUID } from 'node:crypto';

export interface OutboundEmailInput {
  to: string;
  senderName?: string;
  replyTo?: string;
  subject: string;
  textBody: string;
}

export interface OutboundEmailResult {
  sent: boolean;
  providerMessageId?: string;
  reason?: string;
}

/**
 * Typed mailer adapter boundary for workspace test verification and future
 * transactional email provider wiring.
 */
export interface MailerAdapter {
  send(input: OutboundEmailInput): Promise<OutboundEmailResult>;
}

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class VerificationMailerAdapter implements MailerAdapter {
  async send(input: OutboundEmailInput): Promise<OutboundEmailResult> {
    const to = input.to.trim();
    const replyTo = input.replyTo?.trim();
    const senderName = input.senderName?.trim();

    if (!BASIC_EMAIL_REGEX.test(to)) {
      return { sent: false, reason: 'Signed-in recipient email address is invalid.' };
    }
    if (replyTo && !BASIC_EMAIL_REGEX.test(replyTo)) {
      return { sent: false, reason: 'Reply-to email address is invalid.' };
    }
    if (!senderName || senderName.length < 2) {
      return { sent: false, reason: 'Sender name must be at least 2 characters.' };
    }
    if (!input.subject.trim() || !input.textBody.trim()) {
      return { sent: false, reason: 'Test email subject and body cannot be empty.' };
    }

    return {
      sent: true,
      providerMessageId: `verify_${randomUUID()}`,
    };
  }
}
