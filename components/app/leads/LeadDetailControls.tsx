'use client';

import { useEffect, useState, useTransition } from 'react';
import { Archive, ArchiveRestore } from 'lucide-react';
import {
  toggleArchiveLeadAction,
  updateLeadAssigneeAction,
  updateLeadPriorityAction,
  updateLeadStatusAction,
} from '@/app/app/leads/[id]/actions';
import { useToast } from '@/components/ui/ToastProvider';
import {
  LEAD_PRIORITY_OPTIONS,
  LEAD_STATUS_OPTIONS,
} from '@/lib/leads/constants';
import type { TenantMemberOption } from '@/lib/leads/queries';

interface LeadDetailControlsProps {
  leadId: string;
  initialStatus: string;
  initialPriority: string | null;
  initialAssignedTo: string | null;
  initialArchivedAt: string | null;
  members: TenantMemberOption[];
}

export function LeadDetailControls({
  leadId,
  initialStatus,
  initialPriority,
  initialAssignedTo,
  initialArchivedAt,
  members,
}: LeadDetailControlsProps) {
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState(initialStatus);
  const [priority, setPriority] = useState(initialPriority ?? 'medium');
  const [assignedTo, setAssignedTo] = useState(initialAssignedTo ?? '');
  const [isArchived, setIsArchived] = useState(Boolean(initialArchivedAt));

  useEffect(() => {
    setStatus(initialStatus);
  }, [initialStatus]);

  useEffect(() => {
    setPriority(initialPriority ?? 'medium');
  }, [initialPriority]);

  useEffect(() => {
    setAssignedTo(initialAssignedTo ?? '');
  }, [initialAssignedTo]);

  useEffect(() => {
    setIsArchived(Boolean(initialArchivedAt));
  }, [initialArchivedAt]);

  function handleStatusChange(nextStatus: string) {
    const previous = status;
    setStatus(nextStatus);
    startTransition(async () => {
      const result = await updateLeadStatusAction({
        leadId,
        status: nextStatus,
      });
      if (!result.ok) {
        setStatus(previous);
        showToast(result.message, 'error');
      } else {
        showToast(result.message, 'success');
      }
    });
  }

  function handlePriorityChange(nextPriority: string) {
    const previous = priority;
    setPriority(nextPriority);
    startTransition(async () => {
      const result = await updateLeadPriorityAction({
        leadId,
        priority: nextPriority,
      });
      if (!result.ok) {
        setPriority(previous);
        showToast(result.message, 'error');
      } else {
        showToast(result.message, 'success');
      }
    });
  }

  function handleAssigneeChange(nextAssignee: string) {
    const previous = assignedTo;
    setAssignedTo(nextAssignee);
    startTransition(async () => {
      const result = await updateLeadAssigneeAction({
        leadId,
        assignedTo: nextAssignee,
      });
      if (!result.ok) {
        setAssignedTo(previous);
        showToast(result.message, 'error');
      } else {
        showToast(result.message, 'success');
      }
    });
  }

  function handleToggleArchive() {
    const nextArchived = !isArchived;
    setIsArchived(nextArchived);
    startTransition(async () => {
      const result = await toggleArchiveLeadAction({
        leadId,
        archived: nextArchived ? 'true' : 'false',
      });
      if (!result.ok) {
        setIsArchived(!nextArchived);
        showToast(result.message, 'error');
      } else {
        showToast(result.message, 'success');
      }
    });
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <h2 className="text-sm font-semibold text-slate-900">Lead management</h2>

      <div>
        <label
          htmlFor="lead-status"
          className="block text-xs font-medium text-slate-600"
        >
          Status
        </label>
        <select
          id="lead-status"
          value={status}
          disabled={isPending}
          onChange={(e) => handleStatusChange(e.target.value)}
          className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700 disabled:opacity-60"
        >
          {LEAD_STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor="lead-priority"
          className="block text-xs font-medium text-slate-600"
        >
          Priority
        </label>
        <select
          id="lead-priority"
          value={priority}
          disabled={isPending}
          onChange={(e) => handlePriorityChange(e.target.value)}
          className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700 disabled:opacity-60"
        >
          {LEAD_PRIORITY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor="lead-assignee"
          className="block text-xs font-medium text-slate-600"
        >
          Assigned to
        </label>
        <select
          id="lead-assignee"
          value={assignedTo}
          disabled={isPending}
          onChange={(e) => handleAssigneeChange(e.target.value)}
          className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700 disabled:opacity-60"
        >
          <option value="">Unassigned</option>
          {members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.label}
            </option>
          ))}
        </select>
      </div>

      <div className="border-t border-slate-200 pt-4">
        <button
          type="button"
          onClick={handleToggleArchive}
          disabled={isPending}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-60"
        >
          {isArchived ? (
            <>
              <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
              <span>Restore from archive</span>
            </>
          ) : (
            <>
              <Archive className="h-4 w-4" aria-hidden="true" />
              <span>Archive lead</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
