'use server';

import { revalidatePath } from 'next/cache';
import { getSafeErrorMessage } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';
import {
  publicProfileSchema,
  type PublicProfileInput,
} from '@/lib/validation/public-profile';

export interface SavePublicProfileResult {
  ok: boolean;
  message: string;
  profile?: {
    slug: string;
    headline: string;
    description: string;
    city: string;
    areas_served: string[];
    public_phone: string;
    website_url: string;
    published: boolean;
    updated_at: string;
  };
}

export async function savePublicProfileAction(
  input: PublicProfileInput
): Promise<SavePublicProfileResult> {
  const membership = await requireCurrentTenant();
  if (membership.role !== 'owner') {
    return {
      ok: false,
      message: 'Only workspace owners can update the public agency profile.',
    };
  }

  const parsed = publicProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        'Please check all public profile fields.',
    };
  }

  const supabase = await createClient();

  const { data: existingProfile } = await supabase
    .from('public_profiles')
    .select('slug')
    .eq('tenant_id', membership.tenant.id)
    .maybeSingle();

  const deduplicatedAreas = Array.from(
    new Set(
      parsed.data.areas_served
        .map((area) => area.trim())
        .filter((area) => area.length > 0)
    )
  );

  const { data: savedRow, error } = await supabase
    .from('public_profiles')
    .upsert(
      {
        tenant_id: membership.tenant.id,
        slug: parsed.data.slug,
        headline: parsed.data.headline || null,
        description: parsed.data.description || null,
        city: parsed.data.city || null,
        areas_served: deduplicatedAreas,
        public_phone: parsed.data.public_phone || null,
        website_url: parsed.data.website_url || null,
        published: parsed.data.published,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id' }
    )
    .select(
      'slug, headline, description, city, areas_served, public_phone, website_url, published, updated_at'
    )
    .single();

  if (error || !savedRow) {
    if (error?.code === '23505') {
      return {
        ok: false,
        message:
          'That public URL slug is already taken by another agency. Please choose another slug.',
      };
    }

    return {
      ok: false,
      message: error
        ? getSafeErrorMessage(error)
        : 'Could not save public agency profile.',
    };
  }

  revalidatePath('/app/public-profile');
  revalidatePath('/agencies');
  revalidatePath(`/agencies/${savedRow.slug}`);
  if (existingProfile?.slug && existingProfile.slug !== savedRow.slug) {
    revalidatePath(`/agencies/${existingProfile.slug}`);
  }
  revalidatePath('/sitemap.xml');

  return {
    ok: true,
    message: savedRow.published
      ? `Public profile saved and published at /agencies/${savedRow.slug}.`
      : 'Public profile saved as a private draft (not publicly listed).',
    profile: {
      slug: savedRow.slug,
      headline: savedRow.headline ?? '',
      description: savedRow.description ?? '',
      city: savedRow.city ?? '',
      areas_served: Array.isArray(savedRow.areas_served)
        ? savedRow.areas_served
        : [],
      public_phone: savedRow.public_phone ?? '',
      website_url: savedRow.website_url ?? '',
      published: savedRow.published,
      updated_at: savedRow.updated_at,
    },
  };
}
