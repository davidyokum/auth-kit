'use client';

import type { ReactNode } from 'react';
import { useActionState, useId, useMemo, useState } from 'react';
import type { AdminEmailPreviewSpec } from '../email-catalog.js';
import type { FormAction } from '../types.js';
import { AdminSegmentedControl, AdminSelect } from './primitives.js';
import { ActionResultMessage, formatDateTimeDisplay, unavailableFormAction } from './shared.js';

export interface SettingsEmailsWorkspaceProps {
  readonly siteName: string;
  readonly signInHelpElement: ReactNode;
  readonly emailCatalog: readonly AdminEmailPreviewSpec[];
  readonly welcomeNote?: {
    readonly note: string | null;
    readonly version: number;
    readonly updatedAt?: string | null;
    readonly saveAction: FormAction;
    readonly resetAction?: FormAction;
  };
  readonly testEmailAction?: {
    readonly recipientEmail: string;
    readonly sendAction: FormAction;
  };
  readonly policySummary?: {
    readonly signInLabel: string;
    readonly accountCreationLabel: string;
    readonly helpEmail: string;
    readonly inviteExpiryDays?: number;
  };
  /** Optional app-specific Settings panels rendered on the left column below Sign-in help. */
  readonly extraSections?: ReactNode;
  readonly stepUpHref?: string;
}

/**
 * Unified Settings & Email Studio workspace (`auth-kit/admin/ui`).
 * Pairs `SignInHelpSettings` and optional app settings on the left with the interactive
 * Email Studio and live invite welcome-paragraph editor on the right.
 */
export function SettingsEmailsWorkspace({
  siteName,
  signInHelpElement,
  emailCatalog,
  welcomeNote,
  testEmailAction,
  policySummary,
  extraSections,
  stepUpHref,
}: SettingsEmailsWorkspaceProps): ReactNode {
  const welcomeInputId = useId();
  const [selectedId, setSelectedId] = useState<string>(emailCatalog[0]?.id ?? 'invite');
  const [previewMode, setPreviewMode] = useState<'card' | 'text'>('card');
  const [draftWelcome, setDraftWelcome] = useState<string>(welcomeNote?.note ?? '');

  const [welcomeSaveRes, runWelcomeSave, savingWelcome] = useActionState(welcomeNote?.saveAction ?? unavailableFormAction, null);
  const [welcomeResetRes, runWelcomeReset, resettingWelcome] = useActionState(welcomeNote?.resetAction ?? unavailableFormAction, null);
  const [testEmailRes, runTestEmail, sendingTest] = useActionState(testEmailAction?.sendAction ?? unavailableFormAction, null);

  const selected = useMemo(
    () => emailCatalog.find((e) => e.id === selectedId) ?? emailCatalog[0] ?? null,
    [emailCatalog, selectedId],
  );

  const effectivePreviewParagraphs = useMemo(() => {
    if (!selected) return [];
    if (selected.id !== 'invite' || !welcomeNote) return selected.paragraphs;
    const trimmedDraft = draftWelcome.trim();
    const initialNote = welcomeNote.note?.trim() ?? '';
    if (trimmedDraft === initialNote) return selected.paragraphs;

    // Reflect live unsaved welcome note changes directly in the invite preview.
    const opening = selected.paragraphs[0];
    const tail = initialNote
      ? selected.paragraphs.slice(2)
      : selected.paragraphs.slice(1);
    return [opening ?? '', ...(trimmedDraft ? [trimmedDraft] : []), ...tail].filter(Boolean);
  }, [draftWelcome, selected, welcomeNote]);

  return (
    <div className="ak-ad-stack">
      {policySummary ? (
        <div className="ak-ad-policy-strip">
          <div>
            <span>Sign-in mode</span>
            <strong>{policySummary.signInLabel}</strong>
          </div>
          <div>
            <span>Account creation</span>
            <strong>{policySummary.accountCreationLabel}</strong>
          </div>
          <div>
            <span>Reply-To &amp; Help</span>
            <strong>{policySummary.helpEmail}</strong>
          </div>
          <div>
            <span>Invite expiry</span>
            <strong>{policySummary.inviteExpiryDays ?? 7} days</strong>
          </div>
        </div>
      ) : null}

      <div className="ak-ad-settings-layout">
        <div className="ak-ad-settings-left">
          <div className="ak-ad-card">{signInHelpElement}</div>
          {extraSections ? <div className="ak-ad-settings-extra">{extraSections}</div> : null}
        </div>

        <section className="ak-ad-card ak-ad-email-studio" aria-label="Email studio">
          <div className="ak-ad-studio-head">
            <div>
              <h2 className="ak-ad-card-title">Email studio</h2>
              <p className="ak-ad-cell-sub">
                Live transactional, notice, and owner-alert templates rendered directly from {siteName}’s mailer.
              </p>
            </div>
            <AdminSegmentedControl
              ariaLabel="Email preview mode"
              value={previewMode}
              onChange={setPreviewMode}
              options={[
                { value: 'card', label: 'Card view' },
                { value: 'text', label: 'Plain text' },
              ]}
            />
          </div>

          {selected ? (
            <>
              <div className="ak-ad-studio-controls">
                <AdminSelect
                  prefix="Template"
                  ariaLabel="Choose email template"
                  fullWidth
                  size="md"
                  value={selected.id}
                  onChange={setSelectedId}
                  options={emailCatalog.map((item) => ({
                    value: item.id,
                    label: item.name,
                    description: item.trigger,
                  }))}
                />

                {testEmailAction ? (
                  <form action={runTestEmail} className="ak-ad-test-email-form">
                    <input type="hidden" name="templateId" value={selected.id} />
                    <button type="submit" className="ak-ad-btn-secondary" disabled={sendingTest}>
                      {sendingTest ? 'Sending…' : `Send test to ${testEmailAction.recipientEmail}`}
                    </button>
                  </form>
                ) : null}
              </div>

              {testEmailRes ? (
                <ActionResultMessage result={testEmailRes} {...(stepUpHref !== undefined && { stepUpHref })} />
              ) : null}

              <div className="ak-ad-email-meta">
                <div>
                  <span>Trigger</span>
                  <p>{selected.trigger}</p>
                </div>
                <div>
                  <span>Subject</span>
                  <strong>{selected.subject}</strong>
                </div>
                {selected.preheader ? (
                  <div>
                    <span>Inbox preheader</span>
                    <p>{selected.preheader}</p>
                  </div>
                ) : null}
              </div>

              {previewMode === 'card' ? (
                <div className="ak-ad-email-card-frame">
                  <div className="ak-ad-email-card">
                    <h3 className="ak-ad-email-heading">{selected.heading}</h3>
                    {selected.code ? <div className="ak-ad-email-code">{selected.code}</div> : null}
                    {effectivePreviewParagraphs.map((para, idx) => (
                      <p key={idx} className="ak-ad-email-p">
                        {para}
                      </p>
                    ))}
                    {selected.steps && selected.steps.length > 0 ? (
                      <div className="ak-ad-email-steps">
                        <strong>To accept</strong>
                        <ol>
                          {selected.steps.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    ) : null}
                    {selected.safeLine ? <p className="ak-ad-email-safe">{selected.safeLine}</p> : null}
                    <hr className="ak-ad-email-hr" />
                    <p className="ak-ad-email-footer">{selected.footer}</p>
                  </div>
                </div>
              ) : (
                <pre className="ak-ad-email-raw">{selected.text}</pre>
              )}

              {selected.editableWelcomeNote && welcomeNote ? (
                <div className="ak-ad-welcome-editor">
                  <h3 className="ak-ad-panel-title">Custom invite welcome paragraph</h3>
                  <p className="ak-ad-cell-sub">
                    Shown below the greeting on every outgoing invitation email (new invites and resends).
                    {welcomeNote.updatedAt ? ` Last updated ${formatDateTimeDisplay(welcomeNote.updatedAt)}.` : ''}
                  </p>

                  <form action={runWelcomeSave} className="ak-ad-panel-form">
                    <input type="hidden" name="version" value={String(welcomeNote.version)} />
                    <label htmlFor={welcomeInputId} className="ak-ad-field">
                      <span>Welcome paragraph (plain text, up to 600 characters)</span>
                      <textarea
                        id={welcomeInputId}
                        name="welcomeNote"
                        rows={3}
                        maxLength={600}
                        value={draftWelcome}
                        placeholder="Optional message introducing what this workspace is for and where to start…"
                        onChange={(e) => setDraftWelcome(e.target.value)}
                      />
                    </label>
                    <div className="ak-ad-row-btns">
                      <button
                        type="submit"
                        className="ak-ad-btn-primary"
                        disabled={savingWelcome || resettingWelcome}
                      >
                        {savingWelcome ? 'Saving…' : 'Save welcome paragraph'}
                      </button>
                      {welcomeNote.resetAction && (welcomeNote.note || draftWelcome) ? (
                        <button
                          type="submit"
                          formAction={runWelcomeReset}
                          className="ak-ad-btn-ghost"
                          disabled={savingWelcome || resettingWelcome}
                          onClick={() => setDraftWelcome('')}
                        >
                          {resettingWelcome ? 'Clearing…' : 'Clear override'}
                        </button>
                      ) : null}
                    </div>
                    <ActionResultMessage result={welcomeSaveRes ?? welcomeResetRes} {...(stepUpHref !== undefined && { stepUpHref })} />
                  </form>
                </div>
              ) : null}
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}
