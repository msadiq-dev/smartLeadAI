import crypto from 'node:crypto';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Strip CR/LF and angle brackets from email display names and subjects to prevent header injection.
export function sanitizeEmailHeaderText(input: string): string {
  return input
    .replace(/[\r\n\0]+/g, ' ')
    .replace(/[<>]/g, '')
    .trim();
}

export function computeEmailIdempotencyKey(
  leadId: string,
  subject: string,
  bodyText: string,
  nowMs = Date.now()
): string {
  const minuteBucket = Math.floor(nowMs / 60_000);
  const contentHash = crypto
    .createHash('sha256')
    .update(`${subject}\n${bodyText}`, 'utf8')
    .digest('hex')
    .slice(0, 16);

  return `reply:${leadId}:${contentHash}:${minuteBucket}`;
}

export function containsRtlScript(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
}

export function renderReplyEmailText(params: {
  bodyText: string;
  businessName: string;
  unsubscribeUrl: string;
}): string {
  return `${params.bodyText.trim()}\n\n--\nSent on behalf of ${params.businessName}\nTo stop receiving follow-up emails from ${params.businessName}, unsubscribe here:\n${params.unsubscribeUrl}`;
}

export function renderReplyEmailHtml(params: {
  bodyText: string;
  businessName: string;
  unsubscribeUrl: string;
  replyLanguage?: string | null;
}): string {
  const trimmedBody = params.bodyText.trim();
  const normalizedReplyLang = params.replyLanguage?.trim().toLowerCase();
  const isRtl =
    normalizedReplyLang === 'ur' || containsRtlScript(trimmedBody);
  const paragraphAlign = isRtl ? 'text-align:right;line-height:2;' : 'line-height:1.65;';

  const escapedParagraphs = trimmedBody
    .split(/\r?\n\r?\n+/)
    .map((paragraph) => {
      const withBreaks = escapeHtml(paragraph).replace(/\r?\n/g, '<br />');
      return `<p dir="${isRtl ? 'rtl' : 'ltr'}" style="margin:0 0 14px 0;${paragraphAlign}">${withBreaks}</p>`;
    })
    .join('');

  const safeBusinessName = escapeHtml(params.businessName);
  const safeUnsubscribeUrl = escapeHtml(params.unsubscribeUrl);
  const rtlFontFamily = isRtl
    ? "font-family:'Noto Nastaliq Urdu','Noto Naskh Arabic',Tahoma,Arial,sans-serif;"
    : '';

  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ur' : 'en'}">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;font-size:15px;">
  <div style="max-width:600px;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:24px;">
    <div dir="${isRtl ? 'rtl' : 'ltr'}"${isRtl ? ' lang="ur"' : ''} style="color:#0f172a;font-size:${isRtl ? '16px' : '15px'};${rtlFontFamily}${isRtl ? 'text-align:right;line-height:2;' : ''}">
      ${escapedParagraphs}
    </div>
    <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 16px 0;" />
    <p dir="ltr" style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">
      Sent on behalf of ${safeBusinessName}. If you no longer wish to receive replies or follow-ups, you can
      <a href="${safeUnsubscribeUrl}" style="color:#047857;text-decoration:underline;">unsubscribe here</a>.
    </p>
  </div>
</body>
</html>`;
}
