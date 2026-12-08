import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';

export interface TenantMemberOption {
  userId: string;
  label: string;
  role: string;
}

// Fetches active members of the current tenant using the user's RLS-enforced client.
export async function getActiveTenantMembers(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  currentUserId: string,
  currentUserEmail: string | null
): Promise<TenantMemberOption[]> {
  const { data: members, error } = await supabase
    .from('tenant_members')
    .select('user_id, role, status')
    .eq('tenant_id', tenantId)
    .eq('status', 'active');

  if (error || !members || members.length === 0) {
    return [];
  }

  const userIds = members.map((m) => m.user_id);
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name')
    .in('id', userIds);

  const nameById = new Map<string, string>();
  if (profiles) {
    for (const profile of profiles) {
      if (profile.display_name?.trim()) {
        nameById.set(profile.id, profile.display_name.trim());
      }
    }
  }

  return members.map((member) => {
    const profileName = nameById.get(member.user_id);
    const fallbackSelf =
      member.user_id === currentUserId && currentUserEmail
        ? currentUserEmail
        : null;
    const label =
      profileName ??
      fallbackSelf ??
      `${member.role === 'owner' ? 'Owner' : 'Staff'} (${member.user_id.slice(0, 6)})`;

    return {
      userId: member.user_id,
      label,
      role: member.role,
    };
  });
}
