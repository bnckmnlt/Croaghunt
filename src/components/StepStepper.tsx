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
      className="border-b border-[#1D2740] bg-[#0B101D] desktop-chrome"
    >
      <ol className="flex items-center overflow-x-auto px-4">
        {SESSION_STEPS.map(({ step, label }, idx) => {
          const isCurrent = currentStep === step;
          const isComplete = step < currentStep;
          const isReachable = step <= maxUnlockedStep;
          return (
            <li key={step} className="flex items-center shrink-0">
              {idx > 0 && (
                <span aria-hidden="true" className="mx-1 text-xs text-[#38476B] select-none">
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
                    ? 'bg-[#161F35] text-white'
                    : isReachable
                      ? 'text-[#C6D1EA] hover:bg-[#111728] hover:text-white'
                      : 'text-[#556384] cursor-not-allowed'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[11px] font-semibold tabular-nums ${
                    isCurrent
                      ? 'bg-[#4F7CFF] text-white'
                      : isComplete
                        ? 'border border-[#22C55E]/40 bg-[#22C55E]/15 text-[#22C55E]'
                        : 'border border-[#263352] text-[#6F7FA3]'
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
