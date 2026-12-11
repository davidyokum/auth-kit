'use client';

import { type KeyboardEvent as ReactKeyboardEvent, type ReactNode, useActionState, useEffect, useId, useMemo, useRef, useState } from 'react';
import { MEMBER_ROLE } from '../guardrails.js';
import { type NamePredictionSource, parseInviteEntries } from '../invite-list.js';
import { PEOPLE_FORM_FIELDS as F, INVITE_MANY_MAX, type InviteManyRecipient, type InviteManyResult } from '../types.js';
import type { FormAction } from '../types.js';
import { AdminCheckIcon, AdminCloseIcon, AdminSelect } from './primitives.js';
import { ActionResultMessage, unavailableFormAction } from './shared.js';

const EMAIL_SHAPE_RE = /^[^\s@"\\<>(),;:[\]]+@[^\s@"\\<>(),;:[\]]+\.[^\s@"\\<>(),;:[\]]+$/;

export type StagedRecipientStatus = 'predicted' | 'accepted' | 'edited' | 'explicit' | 'cleared' | 'none';

export interface StagedRecipient {
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly originalFirstName: string;
  readonly originalLastName: string;
  readonly originalSource: NamePredictionSource;
  readonly status: StagedRecipientStatus;
}

export interface BulkInviteEditorProps {
  readonly action: FormAction;
  readonly preApproveAction?: FormAction;
  readonly roleOptions: readonly { readonly value: string; readonly label: string }[];
  readonly inviteDomains?: readonly string[];
  readonly existingEmails?: ReadonlySet<string>;
  readonly eligibleEmails?: ReadonlySet<string>;
  readonly defaultDelivery?: 'send-invite' | 'pre-approve';
  readonly variant: 'workspace' | 'minimal';
  readonly renderLegacyRolePicker?: (role: string, setRole: (role: string) => void) => ReactNode;
}

function statusBadgeLabel(status: StagedRecipientStatus): string {
  switch (status) {
    case 'predicted':
      return 'Predicted';
    case 'accepted':
      return 'Accepted';
    case 'edited':
      return 'Edited';
    case 'explicit':
      return 'From paste';
    case 'cleared':
      return 'Cleared';
    case 'none':
      return 'No name';
  }
}

export function BulkInviteEditor({
  action,
  preApproveAction,
  roleOptions,
  inviteDomains = [],
  existingEmails,
  eligibleEmails,
  defaultDelivery = 'send-invite',
  variant,
  renderLegacyRolePicker,
}: BulkInviteEditorProps): ReactNode {
  const baseId = useId();
  const textareaId = `${baseId}-bulk-emails`;
  const helpId = `${baseId}-bulk-help`;

  const [draftText, setDraftText] = useState('');
  const [staged, setStaged] = useState<StagedRecipient[]>([]);
  const [role, setRole] = useState<string>(MEMBER_ROLE);
  const [delivery, setDelivery] = useState<'send-invite' | 'pre-approve'>(
    preApproveAction ? defaultDelivery : 'send-invite',
  );
  const [stageNotice, setStageNotice] = useState<{ readonly tone: 'info' | 'warn'; readonly text: string } | null>(null);
  const [inviteRes, runInvite, sendingInvite] = useActionState(action, null);
  const [preApproveRes, runPreApprove, savingPreApprove] = useActionState(
    preApproveAction ?? unavailableFormAction,
    null,
  );
  const handledResultRef = useRef<InviteManyResult | null>(null);

  useEffect(() => {
    if (preApproveAction) {
      setDelivery(defaultDelivery);
    } else {
      setDelivery('send-invite');
    }
  }, [defaultDelivery, preApproveAction]);

  const isPreApprove = Boolean(preApproveAction) && delivery === 'pre-approve';
  const result = isPreApprove ? preApproveRes : inviteRes;
  const run = isPreApprove ? runPreApprove : runInvite;
  const pending = sendingInvite || savingPreApprove;

  // Remove invited or already-existing addresses from the staged list after a successful submit,
  // keeping any unsent/failed rows so the admin can retry just the remainder.
  useEffect(() => {
    if (!result || result === handledResultRef.current) return;
    handledResultRef.current = result;
    const many = result as InviteManyResult;
    if (!many.ok) return;
    const remove = new Set<string>((many.invited ?? []).map((e) => e.toLowerCase()));
    for (const s of many.skipped ?? []) {
      if (s.status === 'exists' || s.status === 'not-logged') remove.add(s.email.toLowerCase());
    }
    if (remove.size > 0) {
      setStaged((prev) => prev.filter((item) => !remove.has(item.email)));
    }
  }, [result]);

  const domains = useMemo(() => inviteDomains.map((d) => d.toLowerCase().replace(/^@/, '')), [inviteDomains]);

  const draftAnalysis = useMemo(() => {
    if (draftText.trim() === '') {
      return { validEntries: [], invalidTokens: [] as string[], tooLong: false };
    }
    const parsed = parseInviteEntries(draftText);
    if (parsed.tooLong) {
      return { validEntries: [], invalidTokens: [] as string[], tooLong: true };
    }
    const validEntries = parsed.entries.filter((e) => EMAIL_SHAPE_RE.test(e.email));
    const invalidEmails = parsed.entries.filter((e) => !EMAIL_SHAPE_RE.test(e.email)).map((e) => e.rawEmail.slice(0, 60));
    return {
      validEntries,
      invalidTokens: [...parsed.unreadable, ...invalidEmails],
      tooLong: false,
    };
  }, [draftText]);

  const stageDraft = () => {
    if (draftText.trim() === '') return;
    if (draftAnalysis.tooLong) {
      setStageNotice({
        tone: 'warn',
        text: `That’s more text than ${INVITE_MANY_MAX} addresses need. Paste at most ${INVITE_MANY_MAX} at a time.`,
      });
      return;
    }

    const existingInStage = new Set(staged.map((s) => s.email));
    const fresh = draftAnalysis.validEntries.filter((e) => !existingInStage.has(e.email));
    const duplicates = draftAnalysis.validEntries.filter((e) => existingInStage.has(e.email));
    const capacity = Math.max(0, INVITE_MANY_MAX - staged.length);
    const toAdd = fresh.slice(0, capacity);
    const overflow = fresh.slice(capacity);

    if (toAdd.length > 0) {
      const addedRows: StagedRecipient[] = toAdd.map((entry) => ({
        email: entry.email,
        firstName: entry.predicted.firstName,
        lastName: entry.predicted.lastName,
        originalFirstName: entry.predicted.firstName,
        originalLastName: entry.predicted.lastName,
        originalSource: entry.predicted.source,
        status:
          entry.predicted.source === 'explicit'
            ? 'explicit'
            : entry.predicted.source === 'predicted'
              ? 'predicted'
              : 'none',
      }));
      setStaged((prev) => [...prev, ...addedRows]);
    }

    const leftovers = [...draftAnalysis.invalidTokens, ...overflow.map((e) => e.rawEmail)];
    setDraftText(leftovers.join('\n'));

    const parts: string[] = [];
    if (toAdd.length > 0) {
      const predictedCount = toAdd.filter((e) => e.predicted.source === 'predicted').length;
      parts.push(
        `Added ${toAdd.length} ${toAdd.length === 1 ? 'address' : 'addresses'}${
          predictedCount > 0 ? ` with ${predictedCount} predicted ${predictedCount === 1 ? 'name' : 'names'}` : ''
        }.`,
      );
    }
    if (duplicates.length > 0) {
      parts.push(`${duplicates.length} already in the review list.`);
    }
    if (overflow.length > 0) {
      parts.push(`Limit is ${INVITE_MANY_MAX} per batch; ${overflow.length} kept in the box.`);
    }
    if (draftAnalysis.invalidTokens.length > 0) {
      parts.push(
        `${draftAnalysis.invalidTokens.length === 1 ? 'This isn’t an email address' : 'These aren’t email addresses'}: ${draftAnalysis.invalidTokens.slice(0, 4).join(', ')}${
          draftAnalysis.invalidTokens.length > 4 ? `, and ${draftAnalysis.invalidTokens.length - 4} more` : ''
        }.`,
      );
    }

    if (parts.length > 0) {
      setStageNotice({
        tone: draftAnalysis.invalidTokens.length > 0 || overflow.length > 0 ? 'warn' : 'info',
        text: parts.join(' '),
      });
    } else {
      setStageNotice(null);
    }
  };

  const handleTextareaKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // IME safety: never interrupt composition confirmation on Enter (including Safari's keyCode 229).
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      if (draftText.trim() !== '') {
        e.preventDefault();
        stageDraft();
      }
    }
  };

  const updateRowName = (email: string, field: 'firstName' | 'lastName', value: string) => {
    setStaged((prev) =>
      prev.map((row) => {
        if (row.email !== email) return row;
        const nextFirst = field === 'firstName' ? value : row.firstName;
        const nextLast = field === 'lastName' ? value : row.lastName;
        const isEmpty = nextFirst.trim() === '' && nextLast.trim() === '';
        return {
          ...row,
          firstName: nextFirst,
          lastName: nextLast,
          status: isEmpty ? 'cleared' : 'edited',
        };
      }),
    );
  };

  const acceptRow = (email: string) => {
    setStaged((prev) =>
      prev.map((row) =>
        row.email === email && row.status === 'predicted' ? { ...row, status: 'accepted' } : row,
      ),
    );
  };

  const clearRowName = (email: string) => {
    setStaged((prev) =>
      prev.map((row) =>
        row.email === email ? { ...row, firstName: '', lastName: '', status: 'cleared' } : row,
      ),
    );
  };

  const restoreRowName = (email: string) => {
    setStaged((prev) =>
      prev.map((row) => {
        if (row.email !== email) return row;
        return {
          ...row,
          firstName: row.originalFirstName,
          lastName: row.originalLastName,
          status:
            row.originalSource === 'explicit'
              ? 'explicit'
              : row.originalSource === 'predicted'
                ? 'predicted'
                : 'none',
        };
      }),
    );
  };

  const removeRow = (email: string) => {
    setStaged((prev) => prev.filter((row) => row.email !== email));
  };

  const acceptAllPredictions = () => {
    setStaged((prev) => prev.map((row) => (row.status === 'predicted' ? { ...row, status: 'accepted' } : row)));
  };

  const clearAllNames = () => {
    setStaged((prev) => prev.map((row) => ({ ...row, firstName: '', lastName: '', status: 'cleared' })));
  };

  const stagedEmailSet = useMemo(() => new Set(staged.map((s) => s.email)), [staged]);
  const unstagedValid = useMemo(
    () => draftAnalysis.validEntries.filter((e) => !stagedEmailSet.has(e.email)),
    [draftAnalysis.validEntries, stagedEmailSet],
  );

  const submissionRecipients: InviteManyRecipient[] = useMemo(() => {
    const fromStaged: InviteManyRecipient[] = staged.map((s) => ({
      email: s.email,
      firstName: s.firstName.trim(),
      lastName: s.lastName.trim(),
    }));
    // Unstaged entries never auto-apply unreviewed email-string guesses; only explicit "Name <email>" carries over.
    const fromUnstaged: InviteManyRecipient[] = unstagedValid.map((e) => ({
      email: e.email,
      ...(e.explicitName !== undefined && { name: e.explicitName }),
    }));
    return [...fromStaged, ...fromUnstaged];
  }, [staged, unstagedValid]);

  const draftHasInvalid = draftAnalysis.tooLong || draftAnalysis.invalidTokens.length > 0;
  const count = submissionRecipients.length;
  const allSubmissionEmails = useMemo(() => submissionRecipients.map((r) => r.email), [submissionRecipients]);
  const refusedOutside = result !== null && 'outside' in result ? (result as InviteManyResult).outside : undefined;
  const outside =
    domains.length > 0
      ? allSubmissionEmails.filter((e) => !domains.includes(e.slice(e.lastIndexOf('@') + 1)))
      : (refusedOutside ?? []).filter((e) => allSubmissionEmails.includes(e));

  const predictedCount = staged.filter((s) => s.status === 'predicted').length;
  const hasAnyNames = staged.some((s) => s.firstName.trim() !== '' || s.lastName.trim() !== '');
  const isWorkspace = variant === 'workspace';
  const emitStructuredRecipients = count > 0 && !draftHasInvalid;

  return (
    <form action={run} className={isWorkspace ? 'ak-ad-panel-form' : 'ak-invite'}>
      <div className={isWorkspace ? 'ak-ad-field' : 'ak-field'}>
        <label htmlFor={textareaId} className={isWorkspace ? 'ak-ad-bulk-label' : 'ak-field-label'}>
          <span>
            {isWorkspace
              ? 'Email addresses (comma, semicolon, space, or line separated)'
              : 'Email addresses'}
          </span>
        </label>
        <small id={helpId} className={isWorkspace ? 'ak-ad-cell-sub' : 'ak-muted'}>
          {isWorkspace
            ? `Paste up to ${INVITE_MANY_MAX} addresses and press Enter to predict first and last names. Shift+Enter adds a new line.`
            : `Paste up to ${INVITE_MANY_MAX}, one per line or separated by commas. “Name <address>” works too. Press Enter to predict and review names.`}
        </small>
        <textarea
          {...(staged.length === 0 ? { name: F.emails } : {})}
          required={staged.length === 0}
          id={textareaId}
          rows={staged.length > 0 ? 3 : 6}
          aria-describedby={helpId}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="done"
          value={draftText}
          onChange={(e) => {
            setDraftText(e.target.value);
            if (stageNotice) setStageNotice(null);
          }}
          onKeyDown={handleTextareaKeyDown}
        />
        <div className={isWorkspace ? 'ak-ad-bulk-stage-bar' : 'ak-bulk-stage-bar'}>
          <button
            type="button"
            className={isWorkspace ? 'ak-ad-btn-secondary' : 'ak-button'}
            disabled={draftText.trim() === ''}
            onClick={stageDraft}
          >
            Add &amp; predict names
          </button>
          {staged.length > 0 ? (
            <span className={isWorkspace ? 'ak-ad-muted-note' : 'ak-muted'}>
              {staged.length} / {INVITE_MANY_MAX} staged
            </span>
          ) : null}
        </div>
      </div>

      {stageNotice ? (
        <p
          role="status"
          aria-live="polite"
          className={
            stageNotice.tone === 'warn'
              ? isWorkspace
                ? 'ak-ad-inline-warn'
                : 'ak-note ak-warn'
              : isWorkspace
                ? 'ak-ad-muted-note'
                : 'ak-muted'
          }
        >
          {stageNotice.text}
        </p>
      ) : null}

      {staged.length > 0 ? (
        <>
          <input type="hidden" name={F.emails} value={allSubmissionEmails.join('\n')} />
          <section className={isWorkspace ? 'ak-ad-bulk-review' : 'ak-bulk-review'} aria-label="Review recipients and predicted names">
            <div className={isWorkspace ? 'ak-ad-bulk-review-head' : 'ak-bulk-review-head'}>
              <span className={isWorkspace ? 'ak-ad-bulk-summary' : 'ak-bulk-summary'}>
                {staged.length} {staged.length === 1 ? 'person' : 'people'} ready
                {predictedCount > 0 ? ` · ${predictedCount} predicted` : ''}
              </span>
              <div className={isWorkspace ? 'ak-ad-bulk-batch-actions' : 'ak-bulk-batch-actions'}>
                {predictedCount > 0 ? (
                  <button
                    type="button"
                    className={isWorkspace ? 'ak-ad-link-btn' : 'ak-link-btn'}
                    onClick={acceptAllPredictions}
                  >
                    Accept all predictions
                  </button>
                ) : null}
                {hasAnyNames ? (
                  <button
                    type="button"
                    className={isWorkspace ? 'ak-ad-link-btn' : 'ak-link-btn'}
                    onClick={clearAllNames}
                  >
                    Clear all names
                  </button>
                ) : null}
                <button
                  type="button"
                  className={isWorkspace ? 'ak-ad-link-danger' : 'ak-link-danger'}
                  onClick={() => {
                    setStaged([]);
                    setStageNotice(null);
                  }}
                >
                  Clear list
                </button>
              </div>
            </div>

            <ul className={isWorkspace ? 'ak-ad-bulk-list' : 'ak-bulk-list'}>
              {staged.map((row) => {
                const domain = row.email.slice(row.email.lastIndexOf('@') + 1);
                const isOutside = domains.length > 0 && !domains.includes(domain);
                const alreadyInDirectory = existingEmails?.has(row.email) ?? false;
                const alreadyEligible = eligibleEmails?.has(row.email) ?? false;
                const hasName = row.firstName.trim() !== '' || row.lastName.trim() !== '';
                const hasOriginal = row.originalFirstName !== '' || row.originalLastName !== '';
                const canRestore = !hasName && hasOriginal;

                return (
                  <li key={row.email} className={isWorkspace ? 'ak-ad-bulk-row' : 'ak-bulk-row'}>
                    <div className={isWorkspace ? 'ak-ad-bulk-row-top' : 'ak-bulk-row-top'}>
                      <div className={isWorkspace ? 'ak-ad-bulk-email-wrap' : 'ak-bulk-email-wrap'}>
                        <code className={isWorkspace ? 'ak-ad-bulk-email' : 'ak-bulk-email'}>{row.email}</code>
                        <span
                          className={isWorkspace ? 'ak-ad-bulk-tag' : 'ak-bulk-tag'}
                          data-status={row.status}
                        >
                          {statusBadgeLabel(row.status)}
                        </span>
                        {isOutside ? (
                          <span className={isWorkspace ? 'ak-ad-bulk-tag' : 'ak-bulk-tag'} data-status="outside">
                            Outside domain
                          </span>
                        ) : null}
                        {alreadyInDirectory ? (
                          <span className={isWorkspace ? 'ak-ad-bulk-tag' : 'ak-bulk-tag'} data-status="exists">
                            Already in directory
                          </span>
                        ) : null}
                        {alreadyEligible && !alreadyInDirectory ? (
                          <span className={isWorkspace ? 'ak-ad-bulk-tag' : 'ak-bulk-tag'} data-status="eligible">
                            Already pre-approved
                          </span>
                        ) : null}
                      </div>

                      <div className={isWorkspace ? 'ak-ad-bulk-row-actions' : 'ak-bulk-row-actions'}>
                        {row.status === 'predicted' ? (
                          <button
                            type="button"
                            className={isWorkspace ? 'ak-ad-bulk-mini-btn' : 'ak-bulk-mini-btn'}
                            aria-label={`Accept predicted name for ${row.email}`}
                            onClick={() => acceptRow(row.email)}
                          >
                            <AdminCheckIcon size={12} />
                            <span>Accept</span>
                          </button>
                        ) : null}
                        {hasName ? (
                          <button
                            type="button"
                            className={isWorkspace ? 'ak-ad-bulk-mini-btn' : 'ak-bulk-mini-btn'}
                            aria-label={`Clear name for ${row.email}`}
                            onClick={() => clearRowName(row.email)}
                          >
                            Clear
                          </button>
                        ) : canRestore ? (
                          <button
                            type="button"
                            className={isWorkspace ? 'ak-ad-bulk-mini-btn' : 'ak-bulk-mini-btn'}
                            aria-label={`Restore predicted name for ${row.email}`}
                            onClick={() => restoreRowName(row.email)}
                          >
                            Restore
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className={isWorkspace ? 'ak-ad-bulk-remove-btn' : 'ak-bulk-remove-btn'}
                          aria-label={`Remove ${row.email}`}
                          onClick={() => removeRow(row.email)}
                        >
                          <AdminCloseIcon size={12} />
                        </button>
                      </div>
                    </div>

                    <div className={isWorkspace ? 'ak-ad-bulk-names' : 'ak-bulk-names'}>
                      <label className={isWorkspace ? 'ak-ad-bulk-name-field' : 'ak-bulk-name-field'}>
                        <span>First name</span>
                        <input
                          type="text"
                          maxLength={80}
                          autoComplete="off"
                          value={row.firstName}
                          aria-label={`First name for ${row.email}`}
                          onChange={(e) => updateRowName(row.email, 'firstName', e.target.value)}
                        />
                      </label>
                      <label className={isWorkspace ? 'ak-ad-bulk-name-field' : 'ak-bulk-name-field'}>
                        <span>Last name</span>
                        <input
                          type="text"
                          maxLength={80}
                          autoComplete="off"
                          value={row.lastName}
                          aria-label={`Last name for ${row.email}`}
                          onChange={(e) => updateRowName(row.email, 'lastName', e.target.value)}
                        />
                      </label>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      ) : null}

      {emitStructuredRecipients ? (
        <input type="hidden" name={F.recipients} value={JSON.stringify(submissionRecipients)} />
      ) : null}

      {isWorkspace ? (
        roleOptions.length > 1 ? (
          <div className="ak-ad-field">
            <span>Role for everyone listed</span>
            <AdminSelect name={F.role} fullWidth size="md" value={role} onChange={setRole} options={roleOptions} />
          </div>
        ) : (
          <>
            <input type="hidden" name={F.role} value={MEMBER_ROLE} />
            <p className="ak-ad-muted-note">
              Everyone in the list joins as Member. Give admin roles one person at a time.
            </p>
          </>
        )
      ) : renderLegacyRolePicker && roleOptions.length > 1 ? (
        renderLegacyRolePicker(role, setRole)
      ) : (
        <>
          <input type="hidden" name={F.role} value={MEMBER_ROLE} />
          <p className="ak-note ak-muted">
            Everyone in the list joins as Member. Give admin roles one person at a time.
          </p>
        </>
      )}

      {isWorkspace && preApproveAction ? (
        <fieldset className="ak-ad-delivery-choice">
          <legend>How to add these people</legend>
          <label className="ak-ad-delivery-opt" data-selected={delivery === 'pre-approve' ? 'true' : undefined}>
            <input
              type="radio"
              name={`${baseId}-delivery`}
              value="pre-approve"
              checked={delivery === 'pre-approve'}
              onChange={() => setDelivery('pre-approve')}
            />
            <span>
              <strong>Pre-approve for self sign-in (don’t email yet)</strong>
              <small>
                They can go to <code>/sign-in</code> anytime and request a code themselves, or you can select them later to send an invite. No 7-day expiry.
              </small>
            </span>
          </label>
          <label className="ak-ad-delivery-opt" data-selected={delivery === 'send-invite' ? 'true' : undefined}>
            <input
              type="radio"
              name={`${baseId}-delivery`}
              value="send-invite"
              checked={delivery === 'send-invite'}
              onChange={() => setDelivery('send-invite')}
            />
            <span>
              <strong>Send invite emails now</strong>
              <small>
                Creates accounts immediately and emails branded invitations (expire in 7 days if unused).
              </small>
            </span>
          </label>
        </fieldset>
      ) : null}

      {outside.length > 0 ? (
        <label className={isWorkspace ? 'ak-ad-inline-check ak-ad-warn-check' : 'ak-field ak-warn'}>
          <input type="checkbox" name={F.confirmedOutside} value={outside.join('\n')} required />
          <span>
            {outside.length === 1 ? 'This address is' : `These ${outside.length} addresses are`} outside the usual domains
            {domains.length > 0 ? ` (${domains.join(', ')})` : ''}: {outside.join(', ')}. An invite to a mistyped address is a live account for whoever owns that inbox. I’ve checked{' '}
            {outside.length === 1 ? 'it' : 'them'}.
          </span>
        </label>
      ) : null}

      {staged.length > 0 && draftHasInvalid ? (
        <p className={isWorkspace ? 'ak-ad-inline-err' : 'ak-note ak-warn'} role="alert">
          Fix or clear the invalid text in the box above before sending.
        </p>
      ) : null}

      {count > INVITE_MANY_MAX ? (
        <p className={isWorkspace ? 'ak-ad-inline-err' : 'ak-note ak-warn'} role="alert">
          Add at most {INVITE_MANY_MAX} people at a time (currently {count}).
        </p>
      ) : null}

      <button
        type="submit"
        className={isWorkspace ? 'ak-ad-btn-primary' : 'ak-button ak-button-primary'}
        disabled={pending || count === 0 || count > INVITE_MANY_MAX || (staged.length > 0 && draftHasInvalid)}
      >
        {pending
          ? isPreApprove
            ? 'Pre-approving…'
            : 'Sending…'
          : isPreApprove
            ? count > 0
              ? `Pre-approve ${count} ${count === 1 ? 'person' : 'people'} (no email)`
              : 'Pre-approve (no email)'
            : count > 0
              ? `Send ${count} ${count === 1 ? 'invite' : 'invites'}`
              : 'Send invites'}
      </button>
      <ActionResultMessage result={result} />
    </form>
  );
}
