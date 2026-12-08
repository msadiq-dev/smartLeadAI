import 'server-only';
import nodemailer, { type Transporter } from 'nodemailer';

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  secure: boolean;
}

export interface EmailSenderConfig {
  fromAddress: string;
  fromName: string;
}

let cachedTransport: Transporter | null = null;
let cachedConfigSignature: string | null = null;

function readSmtpConfig(): SmtpConfig {
  const host = process.env.SMTP_HOST?.trim() ?? '';
  const portRaw = process.env.SMTP_PORT?.trim() ?? '';
  const port = Number(portRaw);
  const user = process.env.SMTP_USER?.trim() ?? '';
  const pass = process.env.SMTP_PASS ?? '';

  if (!host || !Number.isInteger(port) || port <= 0 || !user || !pass) {
    throw new Error(
      'SMTP configuration is incomplete. Please set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS.'
    );
  }

  return {
    host,
    port,
    user,
    pass,
    secure: port === 465,
  };
}

export function getEmailSenderConfig(): EmailSenderConfig {
  const fromAddress = process.env.EMAIL_FROM_ADDRESS?.trim() ?? '';
  const fromName = process.env.EMAIL_FROM_NAME?.trim() || 'SmartLead AI';

  if (!fromAddress || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromAddress)) {
    throw new Error(
      'EMAIL_FROM_ADDRESS must be configured as a valid email address.'
    );
  }

  return {
    fromAddress,
    fromName,
  };
}

export function getMailTransport(): Transporter {
  const config = readSmtpConfig();
  const signature = `${config.host}:${config.port}:${config.user}`;

  if (cachedTransport && cachedConfigSignature === signature) {
    return cachedTransport;
  }

  cachedTransport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass,
    },
  });
  cachedConfigSignature = signature;

  return cachedTransport;
}

export function getEmailRuntimeSummary(): {
  fromAddress: string | null;
  smtpSummary: string;
} {
  const fromAddress = process.env.EMAIL_FROM_ADDRESS?.trim() || null;
  const smtpHost = process.env.SMTP_HOST?.trim() || '';
  const smtpPort = process.env.SMTP_PORT?.trim() || '';
  const smtpSummary =
    smtpHost && smtpPort
      ? `Configured (port ${smtpPort}${smtpPort === '465' ? ', TLS' : ', STARTTLS'})`
      : 'Not configured (set SMTP_HOST & SMTP_PORT)';

  return {
    fromAddress,
    smtpSummary,
  };
}

export async function verifyTransport(): Promise<{
  ok: boolean;
  message: string;
}> {
  try {
    const transport = getMailTransport();
    await transport.verify();
    return {
      ok: true,
      message: 'SMTP connection verified successfully.',
    };
  } catch (err) {
    const detail =
      err instanceof Error && err.message.includes('SMTP configuration')
        ? err.message
        : 'Could not connect to the SMTP server. Check SMTP host, port, and credentials.';
    return {
      ok: false,
      message: detail,
    };
  }
}
