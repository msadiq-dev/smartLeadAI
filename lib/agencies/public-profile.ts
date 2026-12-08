import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { createAnonClient } from '@/lib/supabase/anon';
import { isSafeHttpUrl, normalizeAgencySlug } from '@/lib/validation/public-profile';

export interface PublicAgencyProfile {
  slug: string;
  agencyName: string;
  headline: string | null;
  description: string | null;
  city: string | null;
  areasServed: string[];
  publicPhone: string | null;
  websiteUrl: string | null;
  published: boolean;
  updatedAt: string;
}

export function formatSlugAsTitle(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function hasAdminEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

// Server-only lookup returning ONLY the agency display name and single active public_form_id
// for a verified published profile. Never exposes tenant_id, staff emails, or lead records.
export async function lookupPublishedAgencyPublicInfo(
  slug: string
): Promise<{ agencyName: string; publicFormId: string | null } | null> {
  const safeSlug = normalizeAgencySlug(slug);
  if (!safeSlug || safeSlug !== slug || !hasAdminEnv()) {
    return null;
  }

  try {
    const admin = createAdminClient();
    const { data: profileRow, error: profileError } = await admin
      .from('public_profiles')
      .select('tenant_id, published')
      .eq('slug', safeSlug)
      .eq('published', true)
      .maybeSingle();

    if (profileError || !profileRow?.tenant_id || !profileRow.published) {
      return null;
    }

    const [tenantRes, formRes] = await Promise.all([
      admin
        .from('tenants')
        .select('name')
        .eq('id', profileRow.tenant_id)
        .maybeSingle(),
      admin
        .from('public_forms')
        .select('public_form_id')
        .eq('tenant_id', profileRow.tenant_id)
        .eq('active', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);

    return {
      agencyName: tenantRes.data?.name?.trim() || formatSlugAsTitle(safeSlug),
      publicFormId: formRes.data?.public_form_id?.trim() || null,
    };
  } catch {
    return null;
  }
}

async function lookupPublishedAgencyNamesBySlug(
  slugs: string[]
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (slugs.length === 0 || !hasAdminEnv()) {
    return names;
  }

  try {
    const admin = createAdminClient();
    const { data: profileRows } = await admin
      .from('public_profiles')
      .select('slug, tenant_id')
      .eq('published', true)
      .in('slug', slugs);

    const tenantIds = Array.from(
      new Set(
        (profileRows ?? [])
          .map((row) => row.tenant_id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      )
    );

    if (tenantIds.length === 0) {
      return names;
    }

    const { data: tenants } = await admin
      .from('tenants')
      .select('id, name')
      .in('id', tenantIds);

    const tenantNameById = new Map<string, string>();
    for (const tenant of tenants ?? []) {
      if (tenant.id && tenant.name) {
        tenantNameById.set(tenant.id, tenant.name.trim());
      }
    }

    for (const row of profileRows ?? []) {
      const resolvedName = tenantNameById.get(row.tenant_id);
      if (row.slug && resolvedName) {
        names.set(row.slug, resolvedName);
      }
    }
  } catch {
    // Fallback cleanly to formatted slug titles if lookup fails.
  }

  return names;
}

// Queries ONLY published public_profiles rows using the cookie-less ANON client (enforcing RLS).
export async function getPublishedAgencyBySlug(slug: string): Promise<{
  profile: PublicAgencyProfile;
  publicFormId: string | null;
} | null> {
  const safeSlug = normalizeAgencySlug(slug);
  if (!safeSlug || safeSlug !== slug) {
    return null;
  }

  const anon = createAnonClient();
  if (!anon) {
    return null;
  }

  try {
    const { data, error } = await anon
      .from('public_profiles')
      .select(
        'slug, headline, description, city, areas_served, public_phone, website_url, published, updated_at'
      )
      .eq('slug', safeSlug)
      .eq('published', true)
      .maybeSingle();

    if (error || !data || !data.published) {
      return null;
    }

    const publicInfo = await lookupPublishedAgencyPublicInfo(safeSlug);

    return {
      profile: {
        slug: data.slug,
        agencyName: publicInfo?.agencyName || formatSlugAsTitle(data.slug),
        headline: data.headline?.trim() || null,
        description: data.description?.trim() || null,
        city: data.city?.trim() || null,
        areasServed: Array.isArray(data.areas_served)
          ? data.areas_served.filter(
              (area): area is string => typeof area === 'string' && area.trim().length > 0
            )
          : [],
        publicPhone: data.public_phone?.trim() || null,
        websiteUrl: isSafeHttpUrl(data.website_url),
        published: true,
        updatedAt: data.updated_at,
      },
      publicFormId: publicInfo?.publicFormId ?? null,
    };
  } catch {
    return null;
  }
}

// Lists all published agency profiles using the cookie-less ANON client (RLS enforces published = true).
export async function listPublishedAgencies(): Promise<PublicAgencyProfile[]> {
  const anon = createAnonClient();
  if (!anon) {
    return [];
  }

  try {
    const { data, error } = await anon
      .from('public_profiles')
      .select(
        'slug, headline, description, city, areas_served, public_phone, website_url, published, updated_at'
      )
      .eq('published', true)
      .order('city', { ascending: true })
      .order('updated_at', { ascending: false })
      .limit(500);

    if (error || !data) {
      return [];
    }

    const publishedRows = data.filter((row) => row.published && row.slug);
    const slugs = publishedRows.map((row) => row.slug);
    const namesBySlug = await lookupPublishedAgencyNamesBySlug(slugs);

    return publishedRows.map((row) => ({
      slug: row.slug,
      agencyName: namesBySlug.get(row.slug) || formatSlugAsTitle(row.slug),
      headline: row.headline?.trim() || null,
      description: row.description?.trim() || null,
      city: row.city?.trim() || null,
      areasServed: Array.isArray(row.areas_served)
        ? row.areas_served.filter(
            (area): area is string => typeof area === 'string' && area.trim().length > 0
          )
        : [],
      publicPhone: row.public_phone?.trim() || null,
      websiteUrl: isSafeHttpUrl(row.website_url),
      published: true,
      updatedAt: row.updated_at,
    }));
  } catch {
    return [];
  }
}
