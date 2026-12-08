'use server';

import { revalidatePath } from 'next/cache';
import { getSafeErrorMessage } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { getCurrentTenant, type CurrentTenantContext } from '@/lib/tenant';
import {
  deleteKnowledgeItemSchema,
  knowledgeItemSchema,
  SAMPLE_REAL_ESTATE_KNOWLEDGE,
  toggleKnowledgeApprovalSchema,
  updateKnowledgeItemSchema,
} from '@/lib/validation/knowledge';

export interface KnowledgeActionResult {
  ok: boolean;
  message: string;
}

async function requireOwner(): Promise<
  | { ok: true; membership: CurrentTenantContext }
  | { ok: false; message: string }
> {
  const membership = await getCurrentTenant();
  if (!membership) {
    return { ok: false, message: 'Please sign in to an active workspace.' };
  }
  if (membership.role !== 'owner') {
    return {
      ok: false,
      message: 'Only workspace owners can edit the knowledge base.',
    };
  }
  return { ok: true, membership };
}

export async function createKnowledgeItemAction(input: {
  category: string;
  question: string;
  answer: string;
  language: string;
  approved: boolean;
}): Promise<KnowledgeActionResult> {
  const ownerCheck = await requireOwner();
  if (!ownerCheck.ok) {
    return { ok: false, message: ownerCheck.message };
  }

  const parsed = knowledgeItemSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid knowledge item.',
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('business_knowledge').insert({
    tenant_id: ownerCheck.membership.tenant.id,
    category: parsed.data.category,
    question: parsed.data.question,
    answer: parsed.data.answer,
    language: parsed.data.language,
    approved: parsed.data.approved,
  });

  if (error) {
    return { ok: false, message: getSafeErrorMessage(error) };
  }

  revalidatePath('/app/knowledge');
  return { ok: true, message: 'Knowledge item added.' };
}

export async function updateKnowledgeItemAction(input: {
  id: string;
  category: string;
  question: string;
  answer: string;
  language: string;
  approved: boolean;
}): Promise<KnowledgeActionResult> {
  const ownerCheck = await requireOwner();
  if (!ownerCheck.ok) {
    return { ok: false, message: ownerCheck.message };
  }

  const parsed = updateKnowledgeItemSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid knowledge item.',
    };
  }

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from('business_knowledge')
    .update({
      category: parsed.data.category,
      question: parsed.data.question,
      answer: parsed.data.answer,
      language: parsed.data.language,
      approved: parsed.data.approved,
    })
    .eq('id', parsed.data.id)
    .eq('tenant_id', ownerCheck.membership.tenant.id)
    .select('id')
    .maybeSingle();

  if (error) {
    return { ok: false, message: getSafeErrorMessage(error) };
  }
  if (!updated) {
    return { ok: false, message: 'Knowledge item not found.' };
  }

  revalidatePath('/app/knowledge');
  return { ok: true, message: 'Knowledge item updated.' };
}

export async function toggleKnowledgeApprovedAction(input: {
  id: string;
  approved: boolean;
}): Promise<KnowledgeActionResult> {
  const ownerCheck = await requireOwner();
  if (!ownerCheck.ok) {
    return { ok: false, message: ownerCheck.message };
  }

  const parsed = toggleKnowledgeApprovalSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: 'Invalid knowledge item.' };
  }

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from('business_knowledge')
    .update({ approved: parsed.data.approved })
    .eq('id', parsed.data.id)
    .eq('tenant_id', ownerCheck.membership.tenant.id)
    .select('id')
    .maybeSingle();

  if (error) {
    return { ok: false, message: getSafeErrorMessage(error) };
  }
  if (!updated) {
    return { ok: false, message: 'Knowledge item not found.' };
  }

  revalidatePath('/app/knowledge');
  return {
    ok: true,
    message: parsed.data.approved
      ? 'Item approved for AI use.'
      : 'Item marked unapproved.',
  };
}

export async function deleteKnowledgeItemAction(input: {
  id: string;
}): Promise<KnowledgeActionResult> {
  const ownerCheck = await requireOwner();
  if (!ownerCheck.ok) {
    return { ok: false, message: ownerCheck.message };
  }

  const parsed = deleteKnowledgeItemSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: 'Invalid knowledge item.' };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('business_knowledge')
    .delete()
    .eq('id', parsed.data.id)
    .eq('tenant_id', ownerCheck.membership.tenant.id);

  if (error) {
    return { ok: false, message: getSafeErrorMessage(error) };
  }

  revalidatePath('/app/knowledge');
  return { ok: true, message: 'Knowledge item deleted.' };
}

export async function seedSampleKnowledgeAction(): Promise<KnowledgeActionResult> {
  const ownerCheck = await requireOwner();
  if (!ownerCheck.ok) {
    return { ok: false, message: ownerCheck.message };
  }

  const supabase = await createClient();
  const rows = SAMPLE_REAL_ESTATE_KNOWLEDGE.map((item) => ({
    tenant_id: ownerCheck.membership.tenant.id,
    category: item.category,
    question: item.question,
    answer: item.answer,
    language: item.language,
    approved: item.approved,
  }));

  const { error } = await supabase.from('business_knowledge').insert(rows);
  if (error) {
    return { ok: false, message: getSafeErrorMessage(error) };
  }

  revalidatePath('/app/knowledge');
  return {
    ok: true,
    message:
      'Added 6 example FAQs (unapproved). Please edit each one with your real agency details before approving.',
  };
}
