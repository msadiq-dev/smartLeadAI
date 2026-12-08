# Security Summary

**Reviewed Files**: 46
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Diagnostic Route Access | `app/app/_health/page.tsx` | 16 | Any signed-in user could view database and RPC health diagnostics on `/app/_health`. | High | Fixed | Replaced the basic user check with `requireSuperAdmin()` so non-super-admins receive a 404. |
| Host / Origin Validation | `app/(auth)/actions.ts`, `app/app/page.tsx`, `lib/forms/cors.ts` | 20, 92, 48 | Unvalidated `x-forwarded-host` and `x-forwarded-proto` headers were interpolated into auth redirect links, iframe snippets, and origin checks. | High | Fixed | Added strict hostname regex (`^[a-z0-9.-]+(?::\d{1,5})?$`) and `http`/`https` protocol checks, preferring `NEXT_PUBLIC_SITE_URL` first. |
| Rate-Limit IP Spoofing | `app/api/leads/intake/route.ts`, `app/(marketing)/contact/actions.ts` | 22, 15 | Client IP extraction read the leftmost `x-forwarded-for` entry first, allowing forged headers to bypass per-IP rate limits. | High | Fixed | Prioritized proxy-verified IP headers (`x-vercel-forwarded-for`, `cf-connecting-ip`, `x-real-ip`) and fell back to the rightmost `x-forwarded-for` entry. |
| Admin-Client Tenant Guard | `lib/ai/analyze.ts`, `lib/ai/regenerate-reply.ts`, `app/app/leads/[id]/actions.ts` | 85, 72, 310 | Service-role helpers queried `leads` by `leadId` alone without enforcing `tenant_id` when invoked from dashboard actions. | High | Fixed | Added `expectedTenantId` filtering on the `leads` query and passed `membership.tenant.id` from lead actions. |
| SMTP Test Rate Limit & Role | `app/app/email/actions.ts` | 19 | Any workspace member could trigger unlimited SMTP verification or test-email sends. | Medium | Fixed | Restricted both actions to workspace owners (or super-admins) and added a 5-per-10-minute `hit_rate_limit` check. |
| SMTP Error & Host Disclosure | `lib/email/send-reply.ts`, `lib/email/transport.ts` | 308, 86 | Raw Nodemailer errors and `SMTP_HOST` were stored in `email_logs` or displayed in Email Settings. | Medium | Fixed | Mapped SMTP exceptions to safe category messages and masked the raw SMTP hostname in `getEmailRuntimeSummary()`. |
| CSV Formula Injection Guard | `lib/validation/import.ts` | 56 | `guardFormulaInjection` checked only leading `=`, `+`, `-`, `@`, missing tab, CR, and whitespace-padded triggers. | Medium | Fixed | Expanded the pattern to `/^[\t\r]|^\s*[=+\-@]/` with regression tests. |
| Unsubscribe Redirect Origin | `app/api/email/unsubscribe/route.ts` | 11 | `GET` built the redirect URL from raw `request.url`. | Low | Fixed | Built the redirect target from `NEXT_PUBLIC_SITE_URL` or validated `request.nextUrl.origin`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets Boundary | `lib/supabase/admin.ts`, `lib/ai/client.ts`, `lib/email/transport.ts`, `lib/email/unsubscribe.ts` | All server secrets (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `SMTP_*`, `CRON_SECRET`, `UNSUBSCRIBE_SECRET`) are isolated in `'server-only'` modules or route handlers. |
| Tenant RLS & Isolation | `app/app/leads/[id]/actions.ts`, `app/app/knowledge/actions.ts`, `app/app/ai-settings/actions.ts`, `app/app/public-profile/actions.ts` | User mutations execute via the cookie-scoped RLS client, require active membership, and filter by `membership.tenant.id`. |
| Input & AI Prompt Defense | `lib/ai/prompt.ts`, `lib/ai/schema.ts`, `lib/validation/*` | Inputs use strict Zod schemas; untrusted customer inquiry text is fenced inside `<lead_message>` with tag-escaping and structured JSON output validation. |
| Open Redirect Protection | `lib/validation/auth.ts`, `app/auth/callback/route.ts` | `getSafeRedirectPath` rejects protocol-relative (`//`), backslash, and non-relative URLs. |
| Email Header Injection | `lib/email/html.ts`, `lib/validation/contact.ts`, `lib/email/unsubscribe.ts` | Strips CR/LF/NUL/`<`/`>`/`"` from headers, escapes HTML email bodies, and signs unsubscribe links with HMAC-SHA256 using `timingSafeEqual`. |
| Content Security Policy | `lib/security/csp.mjs`, `next.config.mjs` | Enforces baseline security headers and reports CSP violations with `frame-ancestors` restrictions. |

## PoC Verification

### 1. Non-Admin Access to `/app/_health`
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role Authorization on Diagnostic Route |
| Impact | High |
| Affected File | `app/app/_health/page.tsx:16` |
| Test Scenario | A newly signed-up standard user requests `GET /app/_health` while signed in. |

#### How It Was Fixed
Replaced the generic authenticated-user check with `requireSuperAdmin()` from `lib/admin/auth.ts`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Signed-in tenant user navigates to `/app/_health` (`app/app/_health/page.tsx:15`) | Request enters `DbHealthPage` |
| 2 | `await requireSuperAdmin()` queries `profiles.is_super_admin` (`lib/admin/auth.ts:22-30`) | `is_super_admin !== true`, calls `notFound()` |
| 3 | Final result | **Blocked with HTTP 404** |

#### Conclusion
**Fix Verified** - Standard tenant accounts can no longer reach database diagnostics at `/app/_health`.

### 2. Forged Host / Protocol Header Injection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Host Header & Protocol Injection |
| Impact | High |
| Affected File | `app/app/page.tsx:92`, `app/(auth)/actions.ts:20`, `lib/forms/cors.ts:48` |
| Test Scenario | Caller sends `X-Forwarded-Proto: javascript` and `X-Forwarded-Host: evil.example/path` to `/app` or `signUpAction`. |

#### How It Was Fixed
Preferred validated `NEXT_PUBLIC_SITE_URL` first, restricted fallback protocols strictly to `'http'` or `'https'`, and required hostnames to match `/^[a-z0-9.-]+(?::\d{1,5})?$/i`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request with `X-Forwarded-Proto: javascript` and `X-Forwarded-Host: evil.example/path` arrives | Evaluated by `resolvePublicOrigin()` / `getSiteUrl()` |
| 2 | `NEXT_PUBLIC_SITE_URL` takes precedence when valid; otherwise regex rejects `/` in host and rejects `javascript` protocol | Untrusted headers ignored |
| 3 | Final result | **Safe canonical or `http://localhost:3000` origin used** |

#### Conclusion
**Fix Verified** - Forged proxy headers can no longer inject untrusted domains or non-HTTP schemes into auth redirects or iframe snippets.

### 3. Rate-Limit Bypass via Spoofed `X-Forwarded-For`
#### Summary
| Field | Value |
|---|---|
| Issue Type | Rate-Limit Bypass via Client IP Spoofing |
| Impact | High |
| Affected File | `app/api/leads/intake/route.ts:22`, `app/(marketing)/contact/actions.ts:15` |
| Test Scenario | Repeated `POST /api/leads/intake` requests rotating `X-Forwarded-For: 203.0.113.1`, `203.0.113.2`, etc., behind a reverse proxy. |

#### How It Was Fixed
Updated IP extraction to prefer proxy-managed headers (`x-vercel-forwarded-for`, `cf-connecting-ip`, `x-real-ip`) and fall back to the rightmost `x-forwarded-for` address added by the edge proxy.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `POST /api/leads/intake` with spoofed leftmost `X-Forwarded-For` IP | `extractClientIp(request)` runs |
| 2 | Proxy-managed header (`x-vercel-forwarded-for` / `x-real-ip`) or rightmost entry is selected | Spoofed prefix ignored; real client IP returned |
| 3 | `admin.rpc('hit_rate_limit', { p_key: `${ip}:${formId}` })` executes (`route.ts:212`) | **6th request within 10 minutes returns HTTP 429** |

#### Conclusion
**Fix Verified** - Rotating client-supplied `X-Forwarded-For` prefixes no longer creates fresh rate-limit buckets.

### 4. Service-Role Lead Lookup Without Tenant Verification
#### Summary
| Field | Value |
|---|---|
| Issue Type | Service-Role Tenant Boundary Defense |
| Impact | High |
| Affected File | `lib/ai/analyze.ts:85`, `lib/ai/regenerate-reply.ts:72`, `app/app/leads/[id]/actions.ts:310,491` |
| Test Scenario | Invocation of `analyzeLead` or `regenerateReply` from a tenant dashboard action with an arbitrary `leadId` belonging to another workspace. |

#### How It Was Fixed
Added `expectedTenantId` validation and `.eq('tenant_id', options.expectedTenantId)` filtering inside both admin-client helpers and passed `membership.tenant.id` from dashboard actions.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Action calls `analyzeLead(leadId, { expectedTenantId })` or `regenerateReply(leadId, lang, { expectedTenantId })` | Enters service-role helper |
| 2 | Query filters by both `.eq('id', leadId)` and `.eq('tenant_id', expectedTenantId)` | Cross-tenant row returns `null` |
| 3 | Helper returns `{ ok: false, reason: 'lead_not_found' }` prior to consuming AI quota or calling Gemini | **Blocked Safely** |

#### Conclusion
**Fix Verified** - Even below the RLS check in callers, the service-role AI helpers enforce tenant scope when `expectedTenantId` is provided.
