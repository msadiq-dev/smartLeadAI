'use server';

import { randomBytes } from 'node:crypto';
import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/supabase/server';
import {
  createWorkspaceSchema,
  type CreateWorkspaceInput,
} from '@/lib/validation/workspace';

export type OnboardingActionState =
  | { ok: true; tenantId: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

function toBaseSlug(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 38);
  if (cleaned.length >= 3) {
    return cleaned;
  }
  return `ws-${cleaned || 'team'}`.slice(0, 38);
}

function buildUniqueSlug(baseSlug: string): string {
  const suffix = randomBytes(3).toString('hex');
  return `${baseSlug}-${suffix}`.slice(0, 50);
}

export async function createWorkspaceAction(
  input: CreateWorkspaceInput
): Promise<OnboardingActionState> {
  const parsed = createWorkspaceSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      ok: false,
      error: 'Please check the highlighted workspace fields.',
      fieldErrors,
    };
  }

  const { supabase, user } = await getAuthenticatedUser();
  if (!user) {
    return { ok: false, error: 'You must be signed in to create a workspace.' };
  }

  const { data: existingMembership } = await supabase
    .from('tenant_members')
    .select('tenant_id, tenants!inner(status)')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .eq('tenants.status', 'active')
    .limit(1)
    .maybeSingle();

  if (existingMembership?.tenant_id) {
    redirect('/dashboard');
  }

  const baseSlug = toBaseSlug(parsed.data.name);
  let tenantId: string | null = null;
  let lastErrorCode: string | null = null;
  let lastErrorMessage = '';

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const candidateSlug = attempt === 0 ? baseSlug : buildUniqueSlug(baseSlug);
    const { data, error } = await supabase.rpc('create_tenant_with_owner', {
      p_name: parsed.data.name,
      p_slug: candidateSlug,
      p_business_type: parsed.data.businessType,
      p_timezone: parsed.data.timezone,
    });

    if (!error && typeof data === 'string') {
      tenantId = data;
      break;
    }

    lastErrorCode = error?.code ?? null;
    lastErrorMessage = error?.message ?? '';
    if (error?.code !== '23505') {
      break;
    }
  }

  if (!tenantId) {
    if (/not authenticated/i.test(lastErrorMessage) || lastErrorCode === '28000') {
      return {
        ok: false,
        error: 'You must be signed in to create a workspace.',
      };
    }
    if (/email not verified/i.test(lastErrorMessage) || lastErrorCode === '42501') {
      return {
        ok: false,
        error: 'Please verify your email address before creating a workspace.',
      };
    }
    if (lastErrorCode === '23505') {
      return {
        ok: false,
        error: 'That workspace address is already taken. Please try a different workspace name.',
      };
    }
    if (/workspace limit reached/i.test(lastErrorMessage) || lastErrorCode === '54000') {
      return {
        ok: false,
        error: 'You have reached the maximum number of workspaces (3).',
      };
    }
    if (/invalid timezone/i.test(lastErrorMessage) || lastErrorCode === '22023') {
      return {
        ok: false,
        error: 'Please select a valid timezone.',
      };
    }
    return {
      ok: false,
      error: 'Unable to create workspace right now. Please try again.',
    };
  }

  if (parsed.data.supportEmail) {
    await supabase
      .from('tenants')
      .update({ support_email: parsed.data.supportEmail.trim().toLowerCase() })
      .eq('id', tenantId);
  }

  redirect('/dashboard');
}
