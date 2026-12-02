'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import type { MemberStatus, TenantRole } from '@/types/database';

export interface TeamInviteMemberRow {
  userId: string;
  displayName: string;
  role: TenantRole;
  status: MemberStatus | string;
  joinedAt: string;
}

export function TeamInvitePanel({
  tenantSlug,
  timezone,
  callerRole,
  seatsLimit,
  members,
}: {
  tenantSlug: string;
  timezone: string;
  callerRole: TenantRole;
  seatsLimit: number | null;
  members: TeamInviteMemberRow[];
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'staff' | 'admin'>('staff');
  const [submitting, setSubmitting] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );

  const isOwnerCaller = callerRole === 'owner';
  const canInvite = callerRole === 'owner' || callerRole === 'admin';
  const seatsUsed = members.filter(
    (m) => m.status === 'active' || m.status === 'invited'
  ).length;
  const isAtSeatLimit = seatsLimit !== null && seatsUsed >= seatsLimit;

  async function handleInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canInvite || isAtSeatLimit || submitting) return;

    setSubmitting(true);
    setFeedback(null);

    try {
      const response = await fetch('/api/workspace/members/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          role,
          tenantSlug,
        }),
      });

      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
      };

      if (!response.ok || !payload.ok) {
        setFeedback({
          type: 'error',
          text: payload.error || 'Unable to send workspace invitation.',
        });
        return;
      }

      setEmail('');
      setRole('staff');
      setFeedback({
        type: 'ok',
        text: 'Invitation sent. The member has been added as invited and will activate upon sign-in.',
      });
      router.refresh();
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error while inviting team member. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(member: TeamInviteMemberRow, nextRole: 'admin' | 'staff') {
    if (!isOwnerCaller || member.role === 'owner' || busyUserId) return;
    setBusyUserId(member.userId);
    setFeedback(null);

    try {
      const response = await fetch(
        `/api/workspace/members/${encodeURIComponent(member.userId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: nextRole }),
        }
      );

      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        setFeedback({
          type: 'error',
          text: payload.error || 'Unable to change member role.',
        });
        return;
      }

      setFeedback({
        type: 'ok',
        text: `Updated ${member.displayName} role to ${nextRole}.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error while updating member role.',
      });
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleRemoveMember(member: TeamInviteMemberRow) {
    if (!isOwnerCaller || member.role === 'owner' || busyUserId) return;
    setBusyUserId(member.userId);
    setFeedback(null);

    try {
      const response = await fetch(
        `/api/workspace/members/${encodeURIComponent(member.userId)}`,
        {
          method: 'DELETE',
        }
      );

      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        setFeedback({
          type: 'error',
          text: payload.error || 'Unable to remove team member.',
        });
        return;
      }

      setConfirmRemoveId(null);
      setFeedback({
        type: 'ok',
        text: `Removed ${member.displayName} from the workspace.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error while removing team member.',
      });
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">Team seats &amp; members</h2>
          <p className="mt-1 text-xs text-slate-500">
            Active and invited workspace members count toward your plan&apos;s seat quota. The
            workspace owner account is protected and cannot be altered or removed.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-slate-700">
          {seatsUsed} / {seatsLimit !== null ? seatsLimit : 'Unconfigured'} seats used
        </span>
      </div>

      {canInvite ? (
        <form onSubmit={handleInviteSubmit} className="space-y-3 border-t border-slate-100 pt-4">
          <div className="grid gap-3 md:grid-cols-12 md:items-end">
            <div className="md:col-span-6">
              <label
                htmlFor="invite-member-email"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Teammate email
              </label>
              <input
                id="invite-member-email"
                type="email"
                inputMode="email"
                required
                disabled={submitting || isAtSeatLimit}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="agent@agency.pk"
                className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="invite-member-role"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Role
              </label>
              <select
                id="invite-member-role"
                disabled={submitting || isAtSeatLimit}
                value={role}
                onChange={(e) => setRole(e.target.value as 'staff' | 'admin')}
                className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
              >
                <option value="staff">Staff</option>
                <option value="admin">Admin</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={submitting || isAtSeatLimit}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{submitting ? 'Sending...' : 'Invite'}</span>
              </button>
            </div>
          </div>

          {isAtSeatLimit && (
            <p className="text-xs text-amber-800">
              Seat limit reached ({seatsUsed}/{seatsLimit}).{' '}
              <Link
                href={`/app/${encodeURIComponent(tenantSlug)}/billing`}
                className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2"
              >
                Upgrade your plan
              </Link>{' '}
              to invite more team members.
            </p>
          )}
        </form>
      ) : (
        <p className="border-t border-slate-100 pt-3 text-xs text-slate-500">
          Only workspace owners or admins can send team invitations.
        </p>
      )}

      {feedback && (
        <div
          role="status"
          className={`wrap-anywhere rounded-lg border px-3 py-2 text-xs ${
            feedback.type === 'ok'
              ? 'border-teal-200 bg-teal-50 text-teal-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Mobile Member Cards (< md) */}
      <div className="space-y-3 border-t border-slate-100 pt-3 md:hidden">
        {members.map((member) => {
          const isRowOwner = member.role === 'owner';
          const isBusy = busyUserId === member.userId;
          const isConfirming = confirmRemoveId === member.userId;

          return (
            <article
              key={member.userId}
              className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-sm text-slate-900 wrap-anywhere">
                    {member.displayName}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 capitalize">
                    {member.status} · Added{' '}
                    {new Date(member.joinedAt).toLocaleDateString('en-PK', {
                      timeZone: timezone,
                      dateStyle: 'medium',
                    })}
                  </p>
                </div>
                {isRowOwner && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-900 shrink-0">
                    <ShieldCheck className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                    Owner
                  </span>
                )}
              </div>

              {!isRowOwner && isOwnerCaller && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <select
                    aria-label={`Mobile role for ${member.displayName}`}
                    value={member.role}
                    disabled={isBusy}
                    onChange={(e) =>
                      handleRoleChange(member, e.target.value as 'admin' | 'staff')
                    }
                    className="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-medium text-slate-800 disabled:opacity-50"
                  >
                    <option value="staff">Staff</option>
                    <option value="admin">Admin</option>
                  </select>

                  {isConfirming ? (
                    <div className="flex w-full items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRemoveMember(member)}
                        className="min-h-11 flex-1 rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                      >
                        {isBusy ? 'Removing...' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmRemoveId(null)}
                        className="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmRemoveId(member.userId)}
                      aria-label={`Remove ${member.displayName}`}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              )}

              {!isRowOwner && !isOwnerCaller && (
                <p className="text-xs text-slate-600 capitalize">Role: {member.role}</p>
              )}
            </article>
          );
        })}
      </div>

      {/* Tablet/Desktop Table (>= md) */}
      <div className="hidden md:block overflow-x-auto border-t border-slate-100 pt-2">
        <table className="w-full text-start text-sm">
          <thead className="border-b border-slate-200 text-xs font-medium text-slate-500">
            <tr>
              <th className="py-2.5 pe-4 text-left">Name</th>
              <th className="py-2.5 pe-4 text-left">Role</th>
              <th className="py-2.5 pe-4 text-left">Status</th>
              <th className="py-2.5 pe-4 text-left">Added</th>
              <th className="py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {members.map((member) => {
              const isRowOwner = member.role === 'owner';
              const isBusy = busyUserId === member.userId;
              const isConfirming = confirmRemoveId === member.userId;

              return (
                <tr key={member.userId}>
                  <td className="py-3 pe-4 wrap-anywhere font-medium text-slate-900">
                    {member.displayName}
                  </td>
                  <td className="py-3 pe-4">
                    {isRowOwner ? (
                      <span className="inline-flex items-center gap-1 font-medium text-teal-900">
                        <ShieldCheck className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                        Owner
                      </span>
                    ) : isOwnerCaller ? (
                      <select
                        aria-label={`Role for ${member.displayName}`}
                        value={member.role}
                        disabled={isBusy}
                        onChange={(e) =>
                          handleRoleChange(member, e.target.value as 'admin' | 'staff')
                        }
                        className="min-h-11 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base md:text-xs font-medium text-slate-800 disabled:opacity-50"
                      >
                        <option value="staff">Staff</option>
                        <option value="admin">Admin</option>
                      </select>
                    ) : (
                      <span className="capitalize text-slate-700">{member.role}</span>
                    )}
                  </td>
                  <td className="py-3 pe-4 capitalize text-slate-600">{member.status}</td>
                  <td className="py-3 pe-4 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                    {new Date(member.joinedAt).toLocaleDateString('en-PK', {
                      timeZone: timezone,
                      dateStyle: 'medium',
                    })}
                  </td>
                  <td className="py-3 text-right whitespace-nowrap">
                    {isRowOwner ? (
                      <span className="text-xs text-slate-400">Protected</span>
                    ) : isOwnerCaller ? (
                      isConfirming ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRemoveMember(member)}
                            className="min-h-11 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                          >
                            {isBusy ? 'Removing...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmRemoveId(null)}
                            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmRemoveId(member.userId)}
                          aria-label={`Remove ${member.displayName}`}
                          className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      )
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
