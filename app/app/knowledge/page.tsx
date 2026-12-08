import type { Metadata } from 'next';
import { KnowledgeBaseManager } from '@/components/app/knowledge/KnowledgeBaseManager';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Knowledge Base',
};

export default async function KnowledgeBasePage() {
  const membership = await requireCurrentTenant();
  const isOwner = membership.role === 'owner';
  const supabase = await createClient();

  const { data: items } = await supabase
    .from('business_knowledge')
    .select('id, category, question, answer, language, approved, created_at')
    .eq('tenant_id', membership.tenant.id)
    .order('created_at', { ascending: false });

  return (
    <section aria-labelledby="knowledge-heading" className="space-y-5">
      <div>
        <h1
          id="knowledge-heading"
          className="text-2xl font-semibold tracking-tight text-slate-900"
        >
          Knowledge Base
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Verified facts and FAQs for {membership.tenant.name}.
        </p>
      </div>

      <KnowledgeBaseManager items={items ?? []} isOwner={isOwner} />
    </section>
  );
}
