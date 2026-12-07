'use client';

import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

// ---- Stroked Icons (No Unicode Triangles) -------------------------------------------------------

export function AdminChevronIcon({
  dir = 'down',
  size = 12,
  className,
}: {
  readonly dir?: 'down' | 'up' | 'left' | 'right';
  readonly size?: number;
  readonly className?: string;
}): ReactNode {
  const rot = dir === 'up' ? 180 : dir === 'right' ? -90 : dir === 'left' ? 90 : 0;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className ? `ak-ad-chev ${className}` : 'ak-ad-chev'}
      style={rot ? { transform: `rotate(${rot}deg)` } : undefined}
    >
      <path d="M4.25 6.25 8 10l3.75-3.75" />
    </svg>
  );
}

export function AdminCheckIcon({ size = 13 }: { readonly size?: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.8 7.3 5.8 10l5.4-5.8" />
    </svg>
  );
}

export function AdminCloseIcon({ size = 14 }: { readonly size?: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

export function AdminLockIcon({ size = 12 }: { readonly size?: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.25" y="7" width="9.5" height="6.5" rx="1.5" />
      <path d="M5.25 7V5a2.75 2.75 0 0 1 5.5 0v2" />
    </svg>
  );
}

// ---- Viewport-Aware Popover Geometry Hook -------------------------------------------------------

const emptySubscribe = () => () => {};
const getServerAnchorSupport = () => false;

function supportsAnchorPositioning(): boolean {
  if (typeof window === 'undefined' || typeof CSS === 'undefined' || !CSS.supports) return false;
  return CSS.supports('position-area', 'block-end');
}

function positionFixedPopover(trigger: HTMLElement, panel: HTMLElement, align: 'start' | 'end') {
  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const gap = 4;
  const pad = 12;

  const spaceBelow = Math.max(120, vh - rect.bottom - gap - pad);
  const spaceAbove = Math.max(120, rect.top - gap - pad);
  const naturalH = panel.scrollHeight || 220;
  const chosenSpace = naturalH <= spaceBelow ? spaceBelow : spaceAbove > spaceBelow ? spaceAbove : spaceBelow;
  panel.style.maxBlockSize = `${Math.floor(chosenSpace)}px`;

  const panelW = panel.offsetWidth || Math.max(rect.width, 200);
  const panelH = Math.min(panel.offsetHeight || naturalH, chosenSpace);

  let left = align === 'end' ? rect.right - panelW : rect.left;
  left = Math.max(pad, Math.min(left, vw - panelW - pad));

  let top = rect.bottom + gap;
  if (spaceBelow < panelH && spaceAbove > spaceBelow) {
    top = Math.max(pad, rect.top - panelH - gap);
  } else if (top + panelH > vh - pad) {
    top = Math.max(pad, vh - panelH - pad);
  }
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
}

// ---- Accessible Custom <AdminSelect /> (No Native <select>) -------------------------------------

export interface AdminSelectOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly description?: string;
  readonly disabled?: boolean;
}

export interface AdminSelectProps<T extends string = string> {
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly options: readonly AdminSelectOption<T>[];
  readonly name?: string;
  readonly id?: string;
  readonly ariaLabel?: string;
  readonly prefix?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly align?: 'start' | 'end';
  readonly size?: 'sm' | 'md';
  readonly fullWidth?: boolean;
  readonly className?: string;
}

/** Custom accessible listbox select using Popover API (`popover="auto"`) + hidden `<input>` for FormData. */
export function AdminSelect<T extends string = string>({
  value,
  onChange,
  options,
  name,
  id,
  ariaLabel,
  prefix,
  placeholder = 'Select…',
  disabled = false,
  align = 'start',
  size = 'sm',
  fullWidth = false,
  className,
}: AdminSelectProps<T>): ReactNode {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const triggerId = id ?? `ak-sel-${rawId}`;
  const panelId = `ak-sel-pop-${rawId}`;
  const anchorName = `--ak-sel-anc-${rawId}`;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const useCssAnchor = useSyncExternalStore(emptySubscribe, supportsAnchorPositioning, getServerAnchorSupport);

  const selected = options.find((o) => o.value === value);

  const syncGeometry = useCallback(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!trigger || !panel) return;
    panel.style.minInlineSize = `${Math.round(trigger.getBoundingClientRect().width)}px`;
    if (!supportsAnchorPositioning()) {
      positionFixedPopover(trigger, panel, align);
    }
  }, [align]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const onToggle = (ev: Event) => {
      const te = ev as ToggleEvent;
      const nowOpen = te.newState === 'open' || (typeof panel.matches === 'function' && panel.matches(':popover-open'));
      setOpen(nowOpen);
      if (nowOpen) syncGeometry();
    };
    panel.addEventListener('toggle', onToggle);
    return () => panel.removeEventListener('toggle', onToggle);
  }, [syncGeometry]);

  useEffect(() => {
    if (!open) return;
    const onRelayout = () => syncGeometry();
    window.addEventListener('resize', onRelayout);
    window.addEventListener('scroll', onRelayout, true);
    return () => {
      window.removeEventListener('resize', onRelayout);
      window.removeEventListener('scroll', onRelayout, true);
    };
  }, [open, syncGeometry]);

  const close = useCallback((restoreFocus = false) => {
    try {
      const panel = panelRef.current;
      if (panel?.matches(':popover-open')) panel.hidePopover();
    } catch {
      setOpen(false);
    }
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  const openPanel = useCallback((focusSelected: boolean) => {
    const panel = panelRef.current;
    if (!panel) return;
    try {
      if (!panel.matches(':popover-open')) panel.showPopover();
    } catch {
      setOpen(true);
    }
    if (focusSelected) {
      requestAnimationFrame(() => {
        const target =
          panel.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ??
          panel.querySelector<HTMLElement>('[role="option"]:not(:disabled)');
        target?.focus({ preventScroll: true });
      });
    }
  }, []);

  function onTriggerKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openPanel(true);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      close(true);
    }
  }

  function onListKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const panel = panelRef.current;
    if (!panel) return;
    const items = [...panel.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)')];
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    }
  }

  const triggerStyle: CSSProperties = useCssAnchor ? { anchorName } : {};
  const panelStyle: CSSProperties = useCssAnchor ? { positionAnchor: anchorName } : {};

  return (
    <span className={className ? `ak-ad-sel-wrap ${className}` : 'ak-ad-sel-wrap'} data-full-width={fullWidth ? 'true' : undefined}>
      {name !== undefined ? <input type="hidden" name={name} value={value} /> : null}
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={disabled}
        popoverTarget={panelId}
        popoverTargetAction="toggle"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={ariaLabel}
        data-size={size}
        data-open={open ? 'true' : undefined}
        className="ak-ad-sel-trigger"
        style={triggerStyle}
        onKeyDown={onTriggerKeyDown}
      >
        <span className="ak-ad-sel-value">
          {prefix ? <span className="ak-ad-sel-prefix">{prefix}</span> : null}
          <span>{selected?.label ?? placeholder}</span>
        </span>
        <AdminChevronIcon dir={open ? 'up' : 'down'} size={12} />
      </button>

      <div
        ref={panelRef}
        id={panelId}
        popover="auto"
        role="listbox"
        aria-labelledby={triggerId}
        data-align={align}
        className="ak-ad-pop ak-ad-sel-panel"
        style={panelStyle}
        onKeyDown={onListKeyDown}
      >
        {options.map((opt) => {
          const isSelected = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={isSelected}
              disabled={opt.disabled}
              className="ak-ad-sel-option"
              onClick={() => {
                onChange(opt.value);
                close(true);
              }}
            >
              <span className="ak-ad-sel-option-text">
                <span className="ak-ad-sel-option-label">{opt.label}</span>
                {opt.description ? <span className="ak-ad-sel-option-desc">{opt.description}</span> : null}
              </span>
              {isSelected ? <AdminCheckIcon size={13} /> : null}
            </button>
          );
        })}
      </div>
    </span>
  );
}

// ---- Accessible <AdminTabs /> & <AdminUntilFoundPanel /> --------------------------------------

export interface AdminTabItem<T extends string = string> {
  readonly id: T;
  readonly label: ReactNode;
  readonly badge?: number | string;
}

export function AdminTabs<T extends string = string>({
  ariaLabel,
  tabs,
  activeId,
  baseId,
  onChange,
}: {
  readonly ariaLabel: string;
  readonly tabs: readonly AdminTabItem<T>[];
  readonly activeId: T;
  readonly baseId: string;
  readonly onChange: (id: T) => void;
}): ReactNode {
  const listRef = useRef<HTMLDivElement | null>(null);

  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const btns = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])];
    if (btns.length === 0) return;
    const idx = btns.indexOf(document.activeElement as HTMLButtonElement);
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % btns.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + btns.length) % btns.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = btns.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      btns[nextIdx]?.focus();
      const nextTab = tabs[nextIdx];
      if (nextTab) onChange(nextTab.id);
    }
  }

  return (
    <div ref={listRef} role="tablist" aria-label={ariaLabel} className="ak-ad-tablist" onKeyDown={onKeyDown}>
      {tabs.map((tab) => {
        const selected = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${baseId}-tab-${tab.id}`}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className="ak-ad-tab"
            onClick={() => onChange(tab.id)}
          >
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== 0 ? (
              <span className="ak-ad-tab-badge">{tab.badge}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Searchable `hidden="until-found"` panel whose inner container avoids padding on hidden panels. */
export function AdminUntilFoundPanel({
  id,
  labelledBy,
  active,
  onReveal,
  children,
}: {
  readonly id: string;
  readonly labelledBy: string;
  readonly active: boolean;
  readonly onReveal: () => void;
  readonly children: ReactNode;
}): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (active) el.removeAttribute('hidden');
    else el.setAttribute('hidden', 'until-found');
  }, [active]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onMatch = () => onReveal();
    el.addEventListener('beforematch', onMatch);
    return () => el.removeEventListener('beforematch', onMatch);
  }, [onReveal]);

  return (
    <div
      ref={ref}
      role="tabpanel"
      id={id}
      aria-labelledby={labelledBy}
      tabIndex={active ? undefined : -1}
      {...(!active ? ({ hidden: 'until-found' } as Record<string, unknown>) : {})}
    >
      <div className="ak-ad-tabpanel-inner">{children}</div>
    </div>
  );
}

// ---- Segmented Control --------------------------------------------------------------------------

export function AdminSegmentedControl<T extends string = string>({
  ariaLabel,
  options,
  value,
  onChange,
  size = 'sm',
}: {
  readonly ariaLabel: string;
  readonly options: readonly { readonly value: T; readonly label: ReactNode }[];
  readonly value: T;
  readonly onChange: (v: T) => void;
  readonly size?: 'sm' | 'md';
}): ReactNode {
  return (
    <div role="group" aria-label={ariaLabel} className="ak-ad-seg" data-size={size}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className="ak-ad-seg-btn"
          aria-pressed={opt.value === value}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// ---- Native Modal <dialog> with Light Dismiss Fallback ------------------------------------------

export function AdminModalDialog({
  dialogRef,
  title,
  kicker,
  maxWidthPx = 560,
  dismissible = true,
  onDismiss,
  footer,
  children,
}: {
  readonly dialogRef: RefObject<HTMLDialogElement | null>;
  readonly title: ReactNode;
  readonly kicker?: ReactNode;
  readonly maxWidthPx?: number;
  readonly dismissible?: boolean;
  readonly onDismiss?: () => void;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}): ReactNode {
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    if (!dismissible) return;
    const dlg = dialogRef.current;
    if (!dlg || typeof HTMLDialogElement === 'undefined') return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutsideRef.current = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutsideRef.current && isOutside(e)) dlg.close();
      pressedOutsideRef.current = false;
    };
    dlg.addEventListener('pointerdown', onDown);
    dlg.addEventListener('pointerup', onUp);
    return () => {
      dlg.removeEventListener('pointerdown', onDown);
      dlg.removeEventListener('pointerup', onUp);
    };
  }, [dialogRef, dismissible]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="ak-ad-modal"
      style={{ '--ak-ad-modal-max-w': `${maxWidthPx}px` } as CSSProperties}
      onCancel={(e) => {
        if (!dismissible) e.preventDefault();
      }}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onDismiss?.();
      }}
      {...({ closedby: dismissible ? 'any' : 'none' } as Record<string, string>)}
    >
      <div className="ak-ad-modal-shell">
        <div className="ak-ad-modal-head">
          <div>
            {kicker ? <div className="ak-ad-modal-kicker">{kicker}</div> : null}
            <h2 id={titleId} className="ak-ad-modal-title">{title}</h2>
          </div>
          {dismissible ? (
            <button
              type="button"
              className="ak-ad-icon-btn"
              aria-label="Close dialog"
              onClick={() => dialogRef.current?.close()}
            >
              <AdminCloseIcon />
            </button>
          ) : null}
        </div>
        <div className="ak-ad-modal-body">{children}</div>
        {footer ? <div className="ak-ad-modal-foot">{footer}</div> : null}
      </div>
    </dialog>
  );
}

// ---- Viewport-Clamped Disclosure Popover (Headcount / Hover Info) -------------------------------

export function AdminPopoverDisclosure({
  trigger,
  triggerClassName,
  ariaLabel,
  align = 'start',
  children,
}: {
  readonly trigger: ReactNode;
  readonly triggerClassName?: string;
  readonly ariaLabel: string;
  readonly align?: 'start' | 'end';
  readonly children: (close: () => void) => ReactNode;
}): ReactNode {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const triggerId = `ak-pop-trg-${rawId}`;
  const panelId = `ak-pop-pnl-${rawId}`;
  const anchorName = `--ak-pop-anc-${rawId}`;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const useCssAnchor = useSyncExternalStore(emptySubscribe, supportsAnchorPositioning, getServerAnchorSupport);

  const syncGeometry = useCallback(() => {
    if (!triggerRef.current || !panelRef.current) return;
    if (!supportsAnchorPositioning()) positionFixedPopover(triggerRef.current, panelRef.current, align);
  }, [align]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const onToggle = (ev: Event) => {
      const te = ev as ToggleEvent;
      const nowOpen = te.newState === 'open' || (typeof panel.matches === 'function' && panel.matches(':popover-open'));
      setOpen(nowOpen);
      if (nowOpen) syncGeometry();
    };
    panel.addEventListener('toggle', onToggle);
    return () => panel.removeEventListener('toggle', onToggle);
  }, [syncGeometry]);

  const close = () => {
    try {
      if (panelRef.current?.matches(':popover-open')) panelRef.current.hidePopover();
    } catch {
      setOpen(false);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        popoverTarget={panelId}
        popoverTargetAction="toggle"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={ariaLabel}
        className={triggerClassName ?? 'ak-ad-btn-ghost'}
        style={useCssAnchor ? { anchorName } : undefined}
      >
        {trigger}
      </button>
      <div
        ref={panelRef}
        id={panelId}
        popover="auto"
        data-align={align}
        className="ak-ad-pop ak-ad-info-panel"
        style={useCssAnchor ? { positionAnchor: anchorName } : undefined}
      >
        {children(close)}
      </div>
    </>
  );
}
