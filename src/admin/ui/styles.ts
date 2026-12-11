/**
 * Admin Mode Styles (`auth-kit/admin/ui` & `auth-kit/admin/styles.css`).
 *
 * Scoped under `.admin-shell` and `.ak-ad-*` with fallback CSS custom properties so sites using
 * light or dark themes render cleanly without CSP exceptions.
 */
export const adminStyles = `
/* Admin Mode Shell & Workspaces (auth-kit/admin/styles.css) */
.admin-shell,
.ak-ad-shell {
  --ad-bg: var(--bg, #ffffff);
  --ad-surface: var(--surface, #f8fafc);
  --ad-ink: var(--text, #0f172a);
  --ad-muted: var(--muted, #475569);
  --ad-border: var(--border, #cbd5e1);
  --ad-hair: #e2e8f0;
  --ad-accent: var(--accent, #00539a);
  --ad-danger: var(--danger, #b91c1c);
  --ad-ok: #15803d;
  --ad-warn: #b45309;
  --ad-focus: #2563eb;
  --ad-nav-bg: #0f172a;
  --ad-nav-ink: #f8fafc;
  min-height: 100vh;
  background: var(--ad-bg);
  color: var(--ad-ink);
}

@media (prefers-color-scheme: dark) {
  .admin-shell,
  .ak-ad-shell {
    --ad-hair: var(--border, #2e3440);
    --ad-ok: #4ade80;
    --ad-warn: #fbbf24;
    --ad-focus: #60a5fa;
  }
}

.admin-main,
.ak-ad-main {
  max-width: 1240px;
  margin: 0 auto;
  padding: 24px 20px 64px;
}

/* Sticky Dark Admin Bar */
.ak-ad-topbar {
  background: var(--ad-nav-bg);
  color: var(--ad-nav-ink);
  border-bottom: 1px solid rgba(255, 255, 255, 0.14);
  position: sticky;
  top: 0;
  z-index: 40;
}
.ak-ad-topbar-inner {
  max-width: 1240px;
  margin: 0 auto;
  padding: 10px 20px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 18px;
}
.ak-ad-brand {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ak-ad-brand-badge {
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  padding: 3px 7px;
  border-radius: 3px;
}
.ak-ad-brand-site {
  font-weight: 600;
  font-size: 14px;
  color: #e2e8f0;
}
.ak-ad-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-inline-end: auto;
}
.ak-ad-nav-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 11px;
  border-radius: 4px;
  font-size: 13.5px;
  font-weight: 500;
  color: #cbd5e1;
  text-decoration: none;
}
.ak-ad-nav-link:hover {
  background: rgba(255, 255, 255, 0.09);
  color: #ffffff;
}
.ak-ad-nav-link:focus-visible {
  outline: 2px solid #93c5fd;
  outline-offset: 2px;
}
.ak-ad-nav-link[aria-current="page"] {
  background: rgba(255, 255, 255, 0.16);
  color: #ffffff;
  font-weight: 600;
}
.ak-ad-nav-badge {
  background: #f59e0b;
  color: #0f172a;
  font-size: 11px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  line-height: 1.3;
}
.ak-ad-topbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}
.ak-ad-viewer-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  color: #e2e8f0;
}
.ak-ad-role-pill {
  font-size: 12px;
  font-weight: 600;
  color: #e2e8f0;
  background: rgba(255, 255, 255, 0.12);
  padding: 3px 9px;
  border-radius: 999px;
}
.ak-ad-exit-link {
  font-size: 13px;
  font-weight: 600;
  color: #ffffff;
  text-decoration: none;
  padding: 5px 10px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 4px;
}
.ak-ad-exit-link:hover {
  background: rgba(255, 255, 255, 0.12);
}

/* Shared Workspace Layout & Headers */
.ak-ad-stack {
  display: grid;
  gap: 16px;
  min-width: 0;
}
.ak-ad-page-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
}
.ak-ad-page-title {
  margin: 0;
  font-size: 1.45rem;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: var(--ad-ink);
}
.ak-ad-muted-note {
  font-size: 12.5px;
  color: var(--ad-muted);
}
.ak-ad-cell-sub {
  font-size: 12px;
  color: var(--ad-muted);
  line-height: 1.4;
  margin-top: 2px;
}
.ak-ad-row-btns {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

/* Tabs */
.ak-ad-tablist {
  display: flex;
  align-items: center;
  gap: 4px;
  border-bottom: 1px solid var(--ad-border);
  overflow-x: auto;
}
.ak-ad-tab {
  position: relative;
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--ad-muted);
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  padding: 9px 13px;
  cursor: pointer;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.ak-ad-tab:hover {
  color: var(--ad-ink);
}
.ak-ad-tab:focus-visible {
  outline: 2.5px solid var(--ad-focus);
  outline-offset: -2px;
}
.ak-ad-tab[aria-selected="true"] {
  color: var(--ad-accent);
}
.ak-ad-tab[aria-selected="true"]::after {
  content: "";
  position: absolute;
  inset: auto 0 0;
  border-block-end: 2.5px solid var(--ad-accent);
}
.ak-ad-tab-badge {
  background: var(--ad-surface);
  border: 1px solid var(--ad-border);
  color: var(--ad-ink);
  font-size: 11px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
}
.ak-ad-tabpanel-inner {
  padding-top: 14px;
}

/* Toolbar, Inputs & Buttons */
.ak-ad-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
}
.ak-ad-toolbar-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.ak-ad-search {
  font: inherit;
  font-size: 13px;
  padding: 6px 10px;
  min-width: 220px;
  border: 1px solid var(--ad-border);
  border-radius: 4px;
  background: var(--ad-bg);
  color: var(--ad-ink);
}
.ak-ad-field {
  display: grid;
  gap: 5px;
  font-size: 12.5px;
}
.ak-ad-field > span {
  font-weight: 600;
  color: var(--ad-ink);
}
.ak-ad-field input,
.ak-ad-field textarea {
  font: inherit;
  font-size: 13.5px;
  padding: 7px 10px;
  border-radius: 4px;
  border: 1px solid var(--ad-border);
  background: var(--ad-bg);
  color: var(--ad-ink);
  width: 100%;
  box-sizing: border-box;
}
.ak-ad-btn-primary,
.ak-ad-btn-secondary,
.ak-ad-btn-danger,
.ak-ad-btn-ghost {
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  border-radius: 4px;
  padding: 6px 12px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  text-decoration: none;
  white-space: nowrap;
}
.ak-ad-btn-primary {
  background: var(--ad-accent);
  color: #ffffff;
  border: 1px solid transparent;
}
.ak-ad-btn-secondary {
  background: var(--ad-bg);
  color: var(--ad-ink);
  border: 1px solid var(--ad-border);
}
.ak-ad-btn-secondary:hover:not(:disabled),
.ak-ad-btn-ghost:hover:not(:disabled) {
  background: var(--ad-surface);
}
.ak-ad-btn-danger {
  background: var(--ad-danger);
  color: #ffffff;
  border: 1px solid transparent;
}
.ak-ad-btn-ghost {
  background: transparent;
  color: var(--ad-muted);
  border: 1px solid transparent;
}
.ak-ad-btn-primary:disabled,
.ak-ad-btn-secondary:disabled,
.ak-ad-btn-danger:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.ak-ad-icon-btn {
  appearance: none;
  background: transparent;
  color: var(--ad-muted);
  border: 1px solid var(--ad-border);
  border-radius: 4px;
  padding: 0;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.ak-ad-icon-btn:hover {
  color: var(--ad-ink);
  background: var(--ad-surface);
}
.ak-ad-link-btn,
.ak-ad-link-danger {
  background: none;
  border: 0;
  padding: 0;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: underline;
}
.ak-ad-link-btn {
  color: var(--ad-accent);
}
.ak-ad-link-danger {
  color: var(--ad-danger);
}

/* Custom Popover Select & Disclosures */
.ak-ad-sel-wrap {
  display: inline-block;
  position: relative;
}
.ak-ad-sel-wrap[data-full-width="true"] {
  display: block;
  width: 100%;
}
.ak-ad-sel-trigger {
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 5px 10px;
  min-height: 30px;
  border-radius: 4px;
  border: 1px solid var(--ad-border);
  background: var(--ad-bg);
  color: var(--ad-ink);
  cursor: pointer;
  text-align: start;
}
.ak-ad-sel-trigger[data-size="md"] {
  min-height: 35px;
  padding: 6px 11px;
}
.ak-ad-sel-trigger:hover:not(:disabled) {
  background: var(--ad-surface);
}
.ak-ad-sel-trigger:focus-visible,
.ak-ad-search:focus-visible,
.ak-ad-field input:focus-visible,
.ak-ad-field textarea:focus-visible,
.ak-ad-btn-primary:focus-visible,
.ak-ad-btn-secondary:focus-visible,
.ak-ad-btn-danger:focus-visible,
.ak-ad-inspect-btn:focus-visible,
.ak-ad-icon-btn:focus-visible {
  outline: 2.5px solid var(--ad-focus);
  outline-offset: 2px;
}
.ak-ad-sel-value {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.ak-ad-sel-prefix {
  color: var(--ad-muted);
  font-weight: 600;
}
.ak-ad-pop {
  margin: 0;
  padding: 6px;
  border: 1px solid var(--ad-border);
  border-radius: 6px;
  background: var(--ad-bg);
  color: var(--ad-ink);
  box-shadow: 0 12px 28px rgb(15 23 42 / 0.16), 0 2px 6px rgb(15 23 42 / 0.08);
  overflow-y: auto;
}
@supports (position-area: block-end) {
  .ak-ad-pop {
    inset: auto;
    margin: 0;
    position-area: block-end span-inline-end;
    position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
  }
  .ak-ad-pop[data-align="end"] {
    position-area: block-end span-inline-start;
  }
}
@supports not (position-area: block-end) {
  .ak-ad-pop {
    position: fixed;
    margin: 0;
  }
}
.ak-ad-sel-panel {
  display: grid;
  gap: 2px;
  min-width: 190px;
}
.ak-ad-sel-panel:not(:popover-open) {
  display: none;
}
.ak-ad-sel-option {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--ad-ink);
  font: inherit;
  font-size: 13px;
  text-align: start;
  padding: 6px 9px;
  border-radius: 4px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
}
.ak-ad-sel-option:hover:not(:disabled) {
  background: var(--ad-surface);
}
.ak-ad-sel-option[aria-selected="true"] {
  color: var(--ad-accent);
  font-weight: 600;
}
.ak-ad-sel-option-text {
  display: grid;
  gap: 1px;
}
.ak-ad-sel-option-desc {
  font-size: 11.5px;
  font-weight: 400;
  color: var(--ad-muted);
}
.ak-ad-info-panel {
  padding: 12px;
  max-width: 320px;
  font-size: 12.5px;
}
.ak-ad-info-panel:not(:popover-open) {
  display: none;
}

/* Segmented Control */
.ak-ad-seg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 5px;
  background: var(--ad-surface);
  border: 1px solid var(--ad-border);
}
.ak-ad-seg-btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--ad-muted);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 3px;
  cursor: pointer;
}
.ak-ad-seg-btn[aria-pressed="true"] {
  background: var(--ad-bg);
  color: var(--ad-ink);
  box-shadow: 0 1px 2px rgb(15 23 42 / 0.1);
}

/* Tables & Split Drawer Layout */
.ak-ad-split-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: 18px;
  align-items: start;
}
.ak-ad-split-layout[data-wide="true"] {
  grid-template-columns: minmax(0, 1fr) 520px;
}
@media (max-width: 1080px) {
  .ak-ad-split-layout[data-wide="true"] {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 980px) {
  .ak-ad-split-layout {
    grid-template-columns: 1fr;
  }
}
.ak-ad-table-wrap {
  border: 1px solid var(--ad-border);
  border-radius: 6px;
  overflow-x: auto;
  background: var(--ad-bg);
}
.ak-ad-table,
.ak-ad-matrix-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}
.ak-ad-table th,
.ak-ad-table td,
.ak-ad-matrix-table th,
.ak-ad-matrix-table td {
  text-align: left;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ad-hair);
  vertical-align: top;
}
.ak-ad-table thead th,
.ak-ad-matrix-table thead th {
  font-size: 12px;
  font-weight: 700;
  color: var(--ad-muted);
  background: var(--ad-surface);
  border-bottom: 1px solid var(--ad-border);
}
.ak-ad-table tr[data-selected="true"] td {
  background: color-mix(in srgb, var(--ad-accent) 6%, transparent);
}
.ak-ad-person-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}
.ak-ad-person-name {
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 6px;
}
.ak-ad-you-tag {
  font-size: 11px;
  font-weight: 600;
  color: var(--ad-muted);
  border: 1px solid var(--ad-border);
  padding: 0 5px;
  border-radius: 3px;
}
.ak-ad-status-word {
  font-weight: 700;
  white-space: nowrap;
}
.ak-ad-status-word[data-tone="active"] {
  color: var(--ad-ok);
}
.ak-ad-status-word[data-tone="invited"] {
  color: var(--ad-accent);
}
.ak-ad-status-word[data-tone="warning"] {
  color: var(--ad-warn);
}
.ak-ad-status-word[data-tone="danger"] {
  color: var(--ad-danger);
}
.ak-ad-status-word[data-tone="muted"] {
  color: var(--ad-muted);
}
.ak-ad-num-cell {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.ak-ad-action-cell {
  text-align: right;
  white-space: nowrap;
}
.ak-ad-inspect-btn {
  padding: 4px 9px;
  font-size: 12px;
  font-weight: 600;
  border-radius: 4px;
  border: 1px solid var(--ad-border);
  background: var(--ad-bg);
  color: var(--ad-ink);
  cursor: pointer;
}
.ak-ad-inspect-btn[aria-pressed="true"] {
  border-color: var(--ad-accent);
  color: var(--ad-accent);
}
.ak-ad-empty-cell {
  padding: 24px 12px !important;
  color: var(--ad-muted);
  text-align: center !important;
}
.ak-ad-quiet-dash {
  color: var(--ad-muted);
  opacity: 0.6;
}

/* Right Side Panel */
.ak-ad-side-panel {
  border-inline-start: 1px solid var(--ad-border);
  padding: 4px 0 18px 18px;
  min-width: 0;
}
@media (max-width: 980px) {
  .ak-ad-side-panel {
    border-inline-start: 0;
    border-top: 1px solid var(--ad-border);
    padding: 16px 0 0;
  }
}
.ak-ad-panel-stack {
  display: grid;
  gap: 14px;
}
.ak-ad-panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--ad-hair);
}
.ak-ad-drawer-person {
  display: flex;
  align-items: center;
  gap: 10px;
}
.ak-ad-panel-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
}
.ak-ad-kv {
  margin: 0;
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 6px 12px;
  font-size: 12.5px;
}
.ak-ad-kv dt {
  color: var(--ad-muted);
}
.ak-ad-kv dd {
  margin: 0;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.ak-ad-drawer-section {
  border-top: 1px solid var(--ad-hair);
  padding-top: 12px;
  display: grid;
  gap: 9px;
}
.ak-ad-drawer-section h4 {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ad-muted);
}
.ak-ad-panel-form,
.ak-ad-action-stack {
  display: grid;
  gap: 8px;
}
.ak-ad-two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.ak-ad-inline-check {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  font-size: 12.5px;
  cursor: pointer;
}
.ak-ad-inline-warn {
  margin: 0;
  font-size: 12.5px;
  color: var(--ad-warn);
  font-weight: 600;
}
.ak-ad-inline-err {
  margin: 0;
  font-size: 12.5px;
  color: var(--ad-danger);
  font-weight: 600;
}

/* Role Matrix */
.ak-ad-staged-bar {
  border: 1px solid var(--ad-border);
  border-radius: 6px;
  padding: 12px 14px;
  background: var(--ad-surface);
  display: grid;
  gap: 10px;
}
.ak-ad-staged-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.ak-ad-staged-head > div:first-child {
  display: grid;
  gap: 2px;
}
.ak-ad-staged-save-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: flex-end;
}
.ak-ad-staged-reason {
  flex: 1 1 260px;
  display: grid;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
}
.ak-ad-staged-reason input {
  font: inherit;
  padding: 6px 10px;
  border-radius: 4px;
  border: 1px solid var(--ad-border);
  background: var(--ad-bg);
  color: var(--ad-ink);
}
.ak-ad-matrix-col-trigger {
  background: none;
  border: 0;
  padding: 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.ak-ad-matrix-col-head {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.ak-ad-matrix-cap-col,
.ak-ad-matrix-cell,
.ak-ad-matrix-count-col {
  text-align: center !important;
  vertical-align: middle !important;
}
.ak-ad-matrix-role-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
}
.ak-ad-role-cell-label {
  font-weight: 700;
}
.ak-ad-track-chip {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 3px;
  border: 1px solid var(--ad-border);
  color: var(--ad-muted);
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.ak-ad-count-pill {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--ad-border);
  background: var(--ad-surface);
  color: var(--ad-ink);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.ak-ad-cell-mark-on {
  color: var(--ad-ok);
  display: inline-flex;
}
.ak-ad-cell-mark-off {
  color: var(--ad-muted);
  opacity: 0.45;
}
.ak-ad-cap-popover,
.ak-ad-roster-popover {
  display: grid;
  gap: 6px;
}
.ak-ad-roster-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
.ak-ad-roster-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 4px;
}
.ak-ad-roster-list li {
  display: grid;
  font-size: 12px;
}
.ak-ad-roster-list small {
  color: var(--ad-muted);
}

/* Native Modal Dialog */
dialog.ak-ad-modal {
  padding: 0;
  border: 1px solid var(--ad-border);
  border-radius: 8px;
  width: min(var(--ak-ad-modal-max-w, 560px), calc(100vw - 24px));
  max-height: calc(100vh - 32px);
  background: var(--ad-bg);
  color: var(--ad-ink);
  box-shadow: 0 22px 48px rgb(15 23 42 / 0.28);
}
dialog.ak-ad-modal:modal {
  overscroll-behavior: contain;
}
dialog.ak-ad-modal::backdrop {
  background: rgb(15 23 42 / 0.48);
  overflow: hidden;
  overscroll-behavior: contain;
}
.ak-ad-modal-shell {
  display: grid;
  max-height: calc(100vh - 36px);
}
.ak-ad-modal-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--ad-hair);
}
.ak-ad-modal-kicker {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ad-muted);
}
.ak-ad-modal-title {
  margin: 2px 0 0;
  font-size: 16px;
  font-weight: 700;
}
.ak-ad-modal-body {
  padding: 16px 18px 18px;
  overflow-y: auto;
}
.ak-ad-modal-form {
  display: grid;
  gap: 12px;
}
.ak-ad-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}
.ak-ad-cap-fieldset {
  border: 1px solid var(--ad-border);
  border-radius: 6px;
  padding: 10px 12px;
  margin: 0;
}
.ak-ad-cap-fieldset legend {
  font-size: 12px;
  font-weight: 700;
  padding: 0 4px;
}
.ak-ad-cap-checks {
  display: grid;
  gap: 8px;
}
.ak-ad-cap-choice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  cursor: pointer;
}
.ak-ad-cap-choice span {
  display: grid;
  font-size: 12.5px;
}
.ak-ad-cap-choice small {
  color: var(--ad-muted);
}

/* KPI Grid, Settings, Email Studio, Overview Cards */
.ak-ad-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 780px) {
  .ak-ad-kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.ak-ad-kpi-card,
.ak-ad-card {
  border: 1px solid var(--ad-border);
  border-radius: 6px;
  padding: 14px 16px;
  background: var(--ad-bg);
}
.ak-ad-kpi-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--ad-muted);
}
.ak-ad-kpi-val {
  font-size: 1.55rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  margin-top: 4px;
}
.ak-ad-policy-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  padding: 12px 16px;
  border: 1px solid var(--ad-border);
  border-radius: 6px;
  background: var(--ad-surface);
}
@media (max-width: 780px) {
  .ak-ad-policy-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.ak-ad-policy-strip > div {
  display: grid;
  gap: 2px;
  font-size: 12.5px;
}
.ak-ad-policy-strip span {
  color: var(--ad-muted);
}
.ak-ad-settings-layout {
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.25fr);
  gap: 18px;
  align-items: start;
}
@media (max-width: 960px) {
  .ak-ad-settings-layout {
    grid-template-columns: 1fr;
  }
}
.ak-ad-settings-left {
  display: grid;
  gap: 16px;
}
.ak-ad-card-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
}
.ak-ad-studio-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 12px;
}
.ak-ad-studio-controls {
  display: grid;
  gap: 10px;
  margin-bottom: 14px;
}
.ak-ad-email-meta {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  background: var(--ad-surface);
  border: 1px solid var(--ad-hair);
  border-radius: 6px;
  margin-bottom: 12px;
  font-size: 12.5px;
}
.ak-ad-email-meta span {
  color: var(--ad-muted);
  font-weight: 600;
  display: block;
}
.ak-ad-email-meta p {
  margin: 2px 0 0;
}
.ak-ad-email-card-frame {
  padding: 16px;
  background: var(--ad-surface);
  border: 1px solid var(--ad-hair);
  border-radius: 6px;
}
.ak-ad-email-card {
  max-width: 560px;
  margin: 0 auto;
  padding: 24px;
  border-radius: 8px;
  background: #ffffff;
  color: #1e293b;
  border: 1px solid #cbd5e1;
  font-size: 14px;
  line-height: 1.55;
}
.ak-ad-email-heading {
  margin: 0 0 12px;
  font-size: 18px;
  color: #092940;
}
.ak-ad-email-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: 0.16em;
  color: #092940;
  margin: 8px 0 14px;
}
.ak-ad-email-p {
  margin: 0 0 12px;
}
.ak-ad-email-steps ol {
  margin: 6px 0 12px;
  padding-left: 20px;
}
.ak-ad-email-safe {
  font-size: 12.5px;
  color: #475569;
  margin: 12px 0;
}
.ak-ad-email-hr {
  border: 0;
  border-top: 1px solid #e2e8f0;
  margin: 14px 0 10px;
}
.ak-ad-email-footer {
  margin: 0;
  font-size: 12px;
  color: #64748b;
}
.ak-ad-email-raw {
  margin: 0;
  padding: 14px;
  background: var(--ad-surface);
  border: 1px solid var(--ad-hair);
  border-radius: 6px;
  white-space: pre-wrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12.5px;
  line-height: 1.5;
}
.ak-ad-welcome-editor {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--ad-hair);
  display: grid;
  gap: 8px;
}
.ak-ad-overview-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 14px;
}
.ak-ad-overview-card {
  display: grid;
  gap: 6px;
  padding: 16px 18px;
  border: 1px solid var(--ad-border);
  border-radius: 6px;
  background: var(--ad-bg);
  color: var(--ad-ink);
  text-decoration: none;
}
.ak-ad-overview-card:hover {
  border-color: var(--ad-accent);
  background: var(--ad-surface);
}
.ak-ad-overview-kicker {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--ad-muted);
}
.ak-ad-overview-card h2 {
  margin: 0;
  font-size: 16px;
}
.ak-ad-overview-card p {
  margin: 0;
  font-size: 13px;
  color: var(--ad-muted);
  line-height: 1.45;
}
.ak-ad-overview-stat {
  margin-top: 4px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ad-accent);
}
.ak-ad-alert-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border: 1px solid var(--ad-border);
  border-radius: 6px;
  background: var(--ad-surface);
}
.ak-ad-alert-banner p {
  margin: 2px 0 0;
  font-size: 13px;
  color: var(--ad-muted);
}
.ak-ad-pagination {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
.ak-ad-trail-details summary {
  cursor: pointer;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}
.ak-ad-trail-body {
  margin-top: 4px;
  display: grid;
  gap: 2px;
  font-size: 11.5px;
  color: var(--ad-muted);
}
.ak-ad-top-paths {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--ad-muted);
}
.ak-ad-top-paths code {
  background: var(--ad-surface);
  border: 1px solid var(--ad-hair);
  padding: 2px 6px;
  border-radius: 3px;
}
.ak-ad-unavailable {
  padding: 16px;
  border: 1px solid var(--ad-danger);
  border-radius: 6px;
  color: var(--ad-danger);
}

/* Bulk Invite & Email-to-Name Prediction */
.ak-ad-predict-hint {
  justify-self: start;
  text-align: start;
  margin-top: 2px;
}
.ak-ad-bulk-label,
.ak-field-label {
  font-weight: 600;
  color: var(--ad-ink);
}
.ak-ad-bulk-stage-bar,
.ak-bulk-stage-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 2px;
}
.ak-ad-bulk-review,
.ak-bulk-review {
  display: grid;
  gap: 8px;
  border: 1px solid var(--ad-border);
  border-radius: 6px;
  padding: 10px 12px;
  background: var(--ad-surface);
}
.ak-ad-bulk-review-head,
.ak-bulk-review-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ak-ad-bulk-summary,
.ak-bulk-summary {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ad-ink);
}
.ak-ad-bulk-batch-actions,
.ak-bulk-batch-actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.ak-ad-bulk-list,
.ak-bulk-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
  max-block-size: 360px;
  overflow-y: auto;
}
.ak-ad-bulk-row,
.ak-bulk-row {
  display: grid;
  gap: 8px;
  padding: 9px 10px;
  border: 1px solid var(--ad-hair);
  border-radius: 5px;
  background: var(--ad-bg);
}
.ak-ad-bulk-row-top,
.ak-bulk-row-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 8px;
}
.ak-ad-bulk-email-wrap,
.ak-bulk-email-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.ak-ad-bulk-email,
.ak-bulk-email {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  font-weight: 600;
  color: var(--ad-ink);
  overflow-wrap: anywhere;
}
.ak-ad-bulk-tag,
.ak-bulk-tag {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 3px;
  border: 1px solid var(--ad-border);
  color: var(--ad-muted);
  background: var(--ad-surface);
  white-space: nowrap;
}
.ak-ad-bulk-tag[data-status="predicted"],
.ak-bulk-tag[data-status="predicted"] {
  color: var(--ad-accent);
  border-color: color-mix(in srgb, var(--ad-accent) 45%, var(--ad-border));
}
.ak-ad-bulk-tag[data-status="accepted"],
.ak-ad-bulk-tag[data-status="edited"],
.ak-bulk-tag[data-status="accepted"],
.ak-bulk-tag[data-status="edited"] {
  color: var(--ad-ok);
  border-color: color-mix(in srgb, var(--ad-ok) 45%, var(--ad-border));
}
.ak-ad-bulk-tag[data-status="outside"],
.ak-bulk-tag[data-status="outside"] {
  color: var(--ad-warn);
  border-color: color-mix(in srgb, var(--ad-warn) 50%, var(--ad-border));
}
.ak-ad-bulk-row-actions,
.ak-bulk-row-actions {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.ak-ad-bulk-mini-btn,
.ak-bulk-mini-btn,
.ak-ad-bulk-remove-btn,
.ak-bulk-remove-btn {
  appearance: none;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  border: 1px solid var(--ad-border);
  border-radius: 4px;
  background: var(--ad-bg);
  color: var(--ad-ink);
  padding: 2px 7px;
  min-height: 24px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
}
.ak-ad-bulk-remove-btn,
.ak-bulk-remove-btn {
  color: var(--ad-muted);
  padding: 2px 6px;
}
.ak-ad-bulk-mini-btn:hover,
.ak-bulk-mini-btn:hover,
.ak-ad-bulk-remove-btn:hover,
.ak-bulk-remove-btn:hover {
  background: var(--ad-surface);
  color: var(--ad-ink);
}
.ak-ad-bulk-mini-btn:focus-visible,
.ak-bulk-mini-btn:focus-visible,
.ak-ad-bulk-remove-btn:focus-visible,
.ak-bulk-remove-btn:focus-visible {
  outline: 2px solid var(--ad-focus);
  outline-offset: 2px;
}
.ak-ad-bulk-names,
.ak-bulk-names {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
@media (max-width: 520px) {
  .ak-ad-bulk-names,
  .ak-bulk-names {
    grid-template-columns: 1fr;
  }
}
.ak-ad-bulk-name-field,
.ak-bulk-name-field {
  display: grid;
  gap: 3px;
  font-size: 11.5px;
}
.ak-ad-bulk-name-field > span,
.ak-bulk-name-field > span {
  color: var(--ad-muted);
  font-weight: 600;
}
.ak-ad-bulk-name-field input,
.ak-bulk-name-field input {
  font: inherit;
  font-size: 13px;
  padding: 5px 8px;
  border: 1px solid var(--ad-border);
  border-radius: 4px;
  background: var(--ad-bg);
  color: var(--ad-ink);
  width: 100%;
  box-sizing: border-box;
}
.ak-ad-bulk-name-field input:focus-visible,
.ak-bulk-name-field input:focus-visible {
  outline: 2px solid var(--ad-focus);
  outline-offset: 1px;
}

/* Pre-approved delivery choices & multi-select action bar */
.ak-ad-delivery-choice {
  border: 1px solid var(--ad-border);
  border-radius: 6px;
  padding: 9px 11px;
  margin: 0;
  display: grid;
  gap: 8px;
  background: var(--ad-surface);
}
.ak-ad-delivery-choice legend {
  font-size: 12px;
  font-weight: 700;
  color: var(--ad-ink);
  padding: 0 4px;
}
.ak-ad-delivery-opt {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 5px;
  border: 1px solid var(--ad-hair);
  background: var(--ad-bg);
  cursor: pointer;
}
.ak-ad-delivery-opt[data-selected="true"] {
  border-color: var(--ad-accent);
}
.ak-ad-delivery-opt input[type="radio"] {
  margin: 2px 0 0;
  flex-shrink: 0;
  accent-color: var(--ad-accent);
}
.ak-ad-delivery-opt span {
  display: grid;
  gap: 2px;
  font-size: 12.5px;
}
.ak-ad-delivery-opt small {
  font-size: 11.5px;
  color: var(--ad-muted);
  line-height: 1.35;
}
.ak-ad-selection-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  padding: 10px 12px;
  border: 1px solid var(--ad-accent);
  border-radius: 6px;
  background: color-mix(in srgb, var(--ad-accent) 6%, var(--ad-bg));
}
.ak-ad-check-col {
  width: 36px;
  text-align: center !important;
}
.ak-ad-check-col input[type="checkbox"] {
  width: 15px;
  height: 15px;
  accent-color: var(--ad-accent);
  cursor: pointer;
}
.ak-ad-bulk-tag[data-status="eligible"],
.ak-bulk-tag[data-status="eligible"] {
  color: var(--ad-accent);
  border-color: color-mix(in srgb, var(--ad-accent) 45%, var(--ad-border));
}
`.trim();
