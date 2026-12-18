import { Check } from 'lucide-react';

export type SessionStep = 1 | 2 | 3 | 4 | 5;

export interface SessionStepMeta {
  step: SessionStep;
  label: string;
  shortLabel: string;
  description: string;
}

export const SESSION_STEPS: readonly SessionStepMeta[] = [
  {
    step: 1,
    label: 'Order Source',
    shortLabel: 'Order',
    description: 'Mask address and lock Expected Manifest',
  },
  {
    step: 2,
    label: 'Video Input',
    shortLabel: 'Video',
    description: 'Record or import Unboxing and Count Phase',
  },
  {
    step: 3,
    label: 'Card Verification',
    shortLabel: 'Identify',
    description: 'Match revealed crops against catalog',
  },
  {
    step: 4,
    label: 'Post-Count Review',
    shortLabel: 'Review',
    description: 'Resolve Unidentified or mismatched cards',
  },
  {
    step: 5,
    label: 'Evidence Bundle',
    shortLabel: 'Export',
    description: 'Render 1080p video, summary, and certificate',
  },
] as const;

interface StepStepperProps {
  currentStep: SessionStep;
  maxUnlockedStep: SessionStep;
  onSelectStep: (step: SessionStep) => void;
}

export function StepStepper({
  currentStep,
  maxUnlockedStep,
  onSelectStep,
}: StepStepperProps) {
  return (
    <nav
      aria-label="Verification Session Steps"
      className="border-b border-ch-border bg-ch-surface desktop-chrome"
    >
      <ol className="flex items-center overflow-x-auto px-4">
        {SESSION_STEPS.map(({ step, label }, idx) => {
          const isCurrent = currentStep === step;
          const isComplete = step < currentStep;
          const isReachable = step <= maxUnlockedStep;
          return (
            <li key={step} className="flex items-center shrink-0">
              {idx > 0 && (
                <span aria-hidden="true" className="mx-1 text-xs text-ch-muted select-none">
                  /
                </span>
              )}
              <button
                type="button"
                disabled={!isReachable}
                aria-label={`Step ${step}: ${label}`}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => isReachable && onSelectStep(step)}
                className={`flex items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isCurrent
                    ? 'bg-ch-elevated text-ch-ink'
                    : isReachable
                      ? 'text-ch-body hover:bg-ch-hover hover:text-ch-ink'
                      : 'text-ch-muted/60 cursor-not-allowed'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[11px] font-semibold tabular-nums ${
                    isCurrent
                      ? 'bg-ch-accent text-white'
                      : isComplete
                        ? 'border border-ch-emerald/40 bg-ch-emerald/15 text-ch-emerald-text'
                        : 'border border-ch-border text-ch-muted'
                  }`}
                >
                  {isComplete ? <Check className="h-3 w-3" /> : step}
                </span>
                <span>{label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
