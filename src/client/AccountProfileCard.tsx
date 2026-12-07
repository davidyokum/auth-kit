'use client';

import type { FormEvent, ReactNode } from 'react';
import { useId, useRef, useState } from 'react';
import { cleanProfileText, type ActionResult } from '../shared/admin-types.js';
import { cropImageFileToAvatarDataUrl, PersonAvatar } from './Avatar.js';
import { PROFILE } from './copy.js';

export interface AccountProfileCardProps {
  readonly email: string;
  readonly roleLabel: string;
  readonly initialFirstName: string;
  readonly initialLastName: string;
  readonly initialTitle: string;
  readonly initialAvatarUrl?: string | null;
  readonly onSaveProfile: (input: {
    firstName: string;
    lastName: string;
    title: string;
    avatarDataUrl?: string | null;
    removeAvatar?: boolean;
  }) => Promise<ActionResult>;
}

function CameraIcon(): ReactNode {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 5.25A1.25 1.25 0 0 1 3.25 4h1.6l.9-1.5h4.5l.9 1.5h1.6A1.25 1.25 0 0 1 14 5.25v6.5A1.25 1.25 0 0 1 12.75 13h-9.5A1.25 1.25 0 0 1 2 11.75v-6.5Z" />
      <circle cx="8" cy="8.5" r="2.25" />
    </svg>
  );
}

function TrashIcon(): ReactNode {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 4.25h11M6 4.25V2.75h4v1.5M4.25 4.25l.6 8.5a1 1 0 0 0 1 .95h4.3a1 1 0 0 0 1-.95l.6-8.5" />
    </svg>
  );
}

/** Self-service Profile & Headshot section for `/account`. */
export function AccountProfileCard({
  email,
  roleLabel,
  initialFirstName,
  initialLastName,
  initialTitle,
  initialAvatarUrl = null,
  onSaveProfile,
}: AccountProfileCardProps): ReactNode {
  const headingId = useId();
  const firstId = useId();
  const lastId = useId();
  const titleId = useId();
  const photoInputId = useId();
  const firstErrorId = useId();

  const [firstName, setFirstName] = useState(initialFirstName);
  const [lastName, setLastName] = useState(initialLastName);
  const [title, setTitle] = useState(initialTitle);
  const [previewAvatarUrl, setPreviewAvatarUrl] = useState<string | null>(initialAvatarUrl);
  const [stagedDataUrl, setStagedDataUrl] = useState<string | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);

  const [firstNameError, setFirstNameError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const firstInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const displayName = [cleanProfileText(firstName, 80), cleanProfileText(lastName, 80)].filter(Boolean).join(' ') || email;

  async function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setStatusMessage(null);
    try {
      const dataUrl = await cropImageFileToAvatarDataUrl(file);
      setStagedDataUrl(dataUrl);
      setPreviewAvatarUrl(dataUrl);
      setRemoveAvatar(false);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : PROFILE.avatarGenericError);
    }
  }

  function handleRemovePhoto() {
    setStagedDataUrl(null);
    setPreviewAvatarUrl(null);
    setRemoveAvatar(true);
    setPhotoError(null);
    setStatusMessage(null);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmedFirst = cleanProfileText(firstName, 80);
    if (!trimmedFirst) {
      setFirstNameError(PROFILE.firstNameRequired);
      firstInputRef.current?.focus();
      return;
    }
    setFirstNameError(null);
    setSaving(true);
    setStatusMessage(null);
    try {
      const res = await onSaveProfile({
        firstName: trimmedFirst,
        lastName: cleanProfileText(lastName, 80),
        title: cleanProfileText(title, 120),
        ...(stagedDataUrl !== null && { avatarDataUrl: stagedDataUrl }),
        ...(removeAvatar && { removeAvatar: true }),
      });
      if (!res.ok) {
        setStatusMessage({ kind: 'err', text: res.error });
        return;
      }
      setStagedDataUrl(null);
      setRemoveAvatar(false);
      setStatusMessage({ kind: 'ok', text: res.message || PROFILE.saved });
    } catch {
      setStatusMessage({ kind: 'err', text: PROFILE.networkError });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section data-auth-kit-profile="" aria-labelledby={headingId} className="ak-profile-card">
      <div className="ak-profile-head">
        <div className="ak-profile-identity">
          <PersonAvatar nameOrEmail={displayName} avatarUrl={previewAvatarUrl} sizePx={56} />
          <div className="ak-profile-meta">
            <h2 id={headingId} className="ak-profile-heading">{PROFILE.heading}</h2>
            <p className="ak-profile-sub">
              <strong>{displayName}</strong> · {email} · {roleLabel}
            </p>
          </div>
        </div>
        <div className="ak-profile-photo-actions">
          <input
            ref={fileInputRef}
            id={photoInputId}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handlePhotoChange(e)}
            hidden
          />
          <button
            type="button"
            className="ak-profile-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={saving}
          >
            <CameraIcon />
            <span>{previewAvatarUrl ? PROFILE.replacePhoto : PROFILE.uploadPhoto}</span>
          </button>
          {previewAvatarUrl ? (
            <button
              type="button"
              className="ak-profile-btn ak-profile-btn-quiet"
              onClick={handleRemovePhoto}
              disabled={saving}
            >
              <TrashIcon />
              <span>{PROFILE.removePhoto}</span>
            </button>
          ) : null}
        </div>
      </div>

      {photoError ? (
        <p className="ak-profile-error" role="alert">
          {photoError}
        </p>
      ) : null}

      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="ak-profile-form">
        <div className="ak-profile-grid">
          <label htmlFor={firstId} className="ak-profile-field">
            <span>{PROFILE.firstNameLabel}</span>
            <input
              ref={firstInputRef}
              id={firstId}
              type="text"
              value={firstName}
              maxLength={80}
              required
              autoComplete="given-name"
              aria-invalid={firstNameError ? true : undefined}
              aria-describedby={firstNameError ? firstErrorId : undefined}
              onChange={(e) => {
                setFirstName(e.target.value);
                if (firstNameError) setFirstNameError(null);
              }}
            />
            {firstNameError ? (
              <span id={firstErrorId} className="ak-profile-field-error" role="alert">
                {firstNameError}
              </span>
            ) : null}
          </label>

          <label htmlFor={lastId} className="ak-profile-field">
            <span>{PROFILE.lastNameLabel}</span>
            <input
              id={lastId}
              type="text"
              value={lastName}
              maxLength={80}
              autoComplete="family-name"
              onChange={(e) => setLastName(e.target.value)}
            />
          </label>

          <label htmlFor={titleId} className="ak-profile-field ak-profile-field-wide">
            <span>{PROFILE.titleLabel}</span>
            <input
              id={titleId}
              type="text"
              value={title}
              maxLength={120}
              autoComplete="organization-title"
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
        </div>

        <div className="ak-profile-footer">
          <p className="ak-profile-hint">{PROFILE.photoHint}</p>
          <button type="submit" className="ak-profile-submit" disabled={saving}>
            {saving ? PROFILE.saving : PROFILE.saveButton}
          </button>
        </div>

        {statusMessage ? (
          <p
            className={statusMessage.kind === 'ok' ? 'ak-profile-status-ok' : 'ak-profile-error'}
            role={statusMessage.kind === 'ok' ? 'status' : 'alert'}
          >
            {statusMessage.text}
          </p>
        ) : null}
      </form>
    </section>
  );
}
