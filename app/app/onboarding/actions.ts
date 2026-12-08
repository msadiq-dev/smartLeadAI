'use server';

import { redirect } from 'next/navigation';
import { getSafeErrorMessage, mapDatabaseError } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { createWorkspaceSchema } from '@/lib/validation/workspace';

export interface OnboardingActionState {
  error?: string;
}

export async function createWorkspaceAction(
  _prevState: OnboardingActionState,
  formData: FormData
): Promise<OnboardingActionState> {
  const parsed = createWorkspaceSchema.safeParse({
    name: formData.get('name'),
    slug: formData.get('slug'),
    businessType: formData.get('businessType'),
    timezone: formData.get('timezone'),
    defaultLanguage: formData.get('defaultLanguage'),
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Please check your workspace details.',
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login?next=/app/onboarding');
  }

  // Run create_workspace RPC under the signed-in user's session so auth.uid() is enforced in Postgres.
  const { error } = await supabase.rpc('create_workspace', {
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
    p_business_type: parsed.data.businessType,
    p_timezone: parsed.data.timezone,
    p_default_language: parsed.data.defaultLanguage,
    p_support_email: user.email ?? undefined,
  });

  if (error) {
    const mapped = mapDatabaseError(error);
    if (mapped.code === 'unique_violation') {
      return {
        error: 'This workspace URL slug is already taken. Please choose another one.',
      };
    }
    return { error: getSafeErrorMessage(error) };
  }

  redirect('/app');
}
