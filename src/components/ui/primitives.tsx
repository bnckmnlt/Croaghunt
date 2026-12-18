import React, { memo } from 'react';
import { Check, X } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogViewport,
} from '@ui-sdk/react/dialog';

export interface ChSelectOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface ChSelectProps<T extends string = string> {
  value: T;
  onChange: (next: T) => void;
  options: ReadonlyArray<ChSelectOption<T>>;
  ariaLabel?: string;
  id?: string;
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  variant?: 'surface' | 'ghost';
  size?: 'sm' | 'md';
  mono?: boolean;
  className?: string;
}

/**
 * Centralized headless Select powered by Vercel UI SDK (@ui-sdk/react/select).
 * - Eliminates native OS dropdown chrome and chevron-down arrows across all platforms.
 * - Uses a crisp optical dual-slot indicator that illuminates in Croagunk Petrol-Teal when active.
 * - Unmounts popup DOM while closed (keepMounted=false) so 200-row manifest tables keep zero idle popup nodes.
 */
function ChSelectInner<T extends string = string>({
  value,
  onChange,
  options,
  ariaLabel,
  id,
  name,
  placeholder = 'Select...',
  disabled = false,
  variant = 'surface',
  size = 'md',
  mono = true,
  className = '',
}: ChSelectProps<T>) {
  const sizeCls = size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-xs';
  const fontCls = mono ? 'font-mono' : 'font-sans';

  return (
    <Select<T>
      value={value}
      onValueChange={(next) => {
        if (next !== null && next !== value) {
          onChange(next);
        }
      }}
      items={options as ChSelectOption<T>[]}
      name={name}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        aria-label={ariaLabel}
        disabled={disabled}
        className={(state) => {
          const base =
            'group/sel inline-flex items-center justify-between gap-2.5 rounded-md transition-colors whitespace-nowrap select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent disabled:opacity-50 disabled:cursor-not-allowed';
          const surfaceStyle =
            variant === 'ghost'
              ? state.open
                ? 'border border-ch-accent bg-ch-surface text-ch-ink'
                : 'border border-transparent bg-transparent text-ch-body hover:border-ch-border hover:bg-ch-surface/75 hover:text-ch-ink'
              : state.open
                ? 'border border-ch-accent bg-ch-surface text-ch-ink'
                : 'border border-ch-border bg-ch-surface text-ch-ink hover:border-ch-border-strong';
          return `${base} ${sizeCls} ${fontCls} ${surfaceStyle} ${className}`.trim();
        }}
      >
        <SelectValue placeholder={placeholder} className="truncate" />
        {/* Architectural non-chevron optical slot marker */}
        <span
          aria-hidden="true"
          className="inline-flex flex-col items-end justify-center gap-[3px] shrink-0 opacity-75 group-hover/sel:opacity-100"
        >
          <span className="block h-[1.5px] w-2.5 rounded-full bg-ch-accent-text transition-transform duration-150 group-data-[popup-open]/sel:w-3" />
          <span className="block h-[1.5px] w-1.5 rounded-full bg-ch-muted transition-transform duration-150 group-data-[popup-open]/sel:w-3 group-data-[popup-open]/sel:bg-ch-amber-text" />
        </span>
      </SelectTrigger>

      <SelectContent
        sideOffset={6}
        align="start"
        collisionPadding={10}
        className="z-50 min-w-[10.5rem] rounded-lg border border-ch-border bg-ch-surface p-1 text-ch-ink shadow-[0_14px_34px_rgba(11,25,32,0.16)] dark:shadow-[0_18px_42px_rgba(0,0,0,0.68)] outline-none"
      >
        {options.map((opt) => (
          <SelectItem<T>
            key={opt.value}
            value={opt.value}
            label={opt.label}
            disabled={opt.disabled}
            className={(state) => {
              const rowTone = state.selected
                ? 'bg-ch-accent/14 text-ch-ink font-semibold'
                : state.highlighted
                  ? 'bg-ch-hover text-ch-ink'
                  : 'text-ch-body hover:bg-ch-hover hover:text-ch-ink';
              return `flex cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-xs ${fontCls} transition-colors select-none outline-none data-[disabled]:opacity-45 data-[disabled]:pointer-events-none ${rowTone}`;
            }}
          >
            <SelectItemText className="truncate">{opt.label}</SelectItemText>
            <SelectItemIndicator className="inline-flex items-center text-ch-accent-text shrink-0">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export const ChSelect = memo(ChSelectInner) as typeof ChSelectInner;

export interface ChSegmentOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface ChSegmentedControlProps<T extends string = string> {
  value: T;
  onChange: (next: T) => void;
  options: ReadonlyArray<ChSegmentOption<T>>;
  ariaLabel: string;
  size?: 'xs' | 'sm';
  variant?: 'accent' | 'surface';
  className?: string;
}

/**
 * Centralized Segmented Control powered by Vercel UI SDK (@ui-sdk/react/segmented-control).
 * Provides full roving-tabindex arrow-key accessibility and crisp Croagunk active states.
 */
function ChSegmentedControlInner<T extends string = string>({
  value,
  onChange,
  options,
  ariaLabel,
  size = 'sm',
  variant = 'accent',
  className = '',
}: ChSegmentedControlProps<T>) {
  const padCls = size === 'xs' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1 text-xs';

  return (
    <SegmentedControl<T>
      value={value}
      onValueChange={(next) => {
        if (next && next !== value) {
          onChange(next);
        }
      }}
      aria-label={ariaLabel}
      className={`inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-ch-border bg-ch-well p-1 shrink-0 ${className}`.trim()}
    >
      {options.map((opt) => (
        <SegmentedControlItem
          key={opt.value}
          value={opt.value}
          disabled={opt.disabled}
          className={(state) => {
            const activeCls =
              variant === 'surface'
                ? 'bg-ch-surface text-ch-ink shadow-2xs'
                : 'bg-ch-accent text-white';
            const idleCls = 'text-ch-secondary hover:text-ch-ink';
            return `inline-flex items-center gap-1.5 rounded-md ${padCls} font-medium transition-colors whitespace-nowrap select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent disabled:opacity-45 ${
              state.checked ? activeCls : idleCls
            }`;
          }}
        >
          {opt.icon}
          <span>{opt.label}</span>
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

export const ChSegmentedControl = memo(
  ChSegmentedControlInner
) as typeof ChSegmentedControlInner;

export interface ChSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel?: string;
  id?: string;
  name?: string;
  disabled?: boolean;
}

/**
 * Centralized Switch toggle powered by Vercel UI SDK (@ui-sdk/react/switch).
 * Uses compositor-only transform translation on the thumb for zero-jank 60fps feedback.
 */
export const ChSwitch = memo(function ChSwitch({
  checked,
  onChange,
  ariaLabel,
  id,
  name,
  disabled = false,
}: ChSwitchProps) {
  return (
    <Switch
      id={id}
      name={name}
      checked={checked}
      onCheckedChange={(next) => onChange(Boolean(next))}
      disabled={disabled}
      aria-label={ariaLabel}
      className={(state) =>
        `relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent disabled:opacity-50 disabled:cursor-not-allowed ${
          state.checked
            ? 'border-ch-accent bg-ch-accent'
            : 'border-ch-border-strong bg-ch-well hover:border-ch-secondary'
        }`
      }
    >
      <SwitchThumb
        className={(state) =>
          `pointer-events-none block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform duration-150 ${
            state.checked ? 'translate-x-[17px]' : 'translate-x-[2px]'
          }`
        }
      />
    </Switch>
  );
});

export interface ChDialogProps {
  open: boolean;
  onClose: () => void;
  kicker?: string;
  title: string;
  description?: React.ReactNode;
  maxWidthClassName?: string;
  children: React.ReactNode;
}

/**
 * Centralized accessible modal Dialog powered by Vercel UI SDK (@ui-sdk/react/dialog).
 * Handles focus trapping, Escape dismissal, backdrop click dismissal, and top-layer portal unmounting when closed.
 */
export const ChDialog = memo(function ChDialog({
  open,
  onClose,
  kicker,
  title,
  description,
  maxWidthClassName = 'max-w-4xl',
  children,
}: ChDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogBackdrop className="fixed inset-0 z-50 bg-[#060E14]/55 dark:bg-[#03070A]/80 backdrop-blur-sm" />
      <DialogViewport className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4">
        <DialogContent
          className={`relative w-full ${maxWidthClassName} max-h-[90vh] overflow-y-auto rounded-2xl border border-ch-border bg-ch-surface p-6 text-ch-ink shadow-2xl outline-none`}
        >
          <div className="flex items-start justify-between gap-4 border-b border-ch-border pb-4">
            <div className="min-w-0">
              {kicker && (
                <p className="font-mono text-xs font-medium text-ch-amber-text">
                  {kicker}
                </p>
              )}
              <DialogTitle className="mt-1 text-xl font-bold tracking-tight text-ch-ink">
                {title}
              </DialogTitle>
              {description && (
                <DialogDescription render={<div />} className="mt-2">
                  {description}
                </DialogDescription>
              )}
            </div>
            <DialogClose
              aria-label="Close dialog"
              className="rounded-lg p-1.5 text-ch-secondary hover:bg-ch-hover hover:text-ch-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent shrink-0"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </DialogClose>
          </div>
          {children}
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
});
