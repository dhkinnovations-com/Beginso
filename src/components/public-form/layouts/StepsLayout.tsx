import type { CSSProperties } from 'react';
import { Stepper } from '@/components/ui/Stepper';
import { contrastRatio } from '@/lib/contrast';
import { cleanTheme } from '@/lib/formTheme';
import { FormBanner } from '../FormBanner';
import { Backdrop, cardClass, widthClass, type LayoutFrameProps } from './shared';

// Steps: every form page is a NAMED step (a bare percentage tells the respondent nothing about what
// is left). The stepper sits in its own bordered strip so it reads as the primary navigation. Below 768 the step
// list collapses to "Step N of M". Back never clears entered values — values live in the shell's RHF state, not here.
export function StepsLayout({ branding, title, previewMode, stepNames, currentPage, children, hideCover, hideProgress }: LayoutFrameProps) {
  const steps = stepNames.map((label, i) => ({ label: label || `Step ${i + 1}` }));
  // The owner's own colour for the strip; the step names turn black or white, whichever reads on it.
  const bar = cleanTheme(branding.theme)?.colors?.stepBar;
  const ink = bar && ((contrastRatio('#FFFFFF', bar) ?? 0) >= (contrastRatio('#000000', bar) ?? 0) ? '#FFFFFF' : '#000000');
  // A cover shown whole has the logo and name under it, with no space of their own below: keep the strip off them.
  const underMark = !hideCover && !!branding.coverImageUrl && branding.coverFit === 'original';
  return (
    <Backdrop branding={branding} previewMode={previewMode}>
      <div className={cardClass(branding, widthClass('steps', branding))}>
        {!hideCover && <FormBanner branding={branding} title={title} />}
        {!hideProgress && steps.length > 1 && (
          <div
            data-testid="step-bar"
            className={`border-b border-(--border-default) px-6 py-5 md:px-8 ${underMark ? 'mt-6 border-t' : ''} ${bar ? '[&_.bg-step-text_strong]:text-(--step-ink) [&>p]:text-(--step-ink)' : 'bg-(--bg-subtle)'}`}
            style={bar ? ({ backgroundColor: bar, '--step-ink': ink } as CSSProperties) : undefined}
          >
            <Stepper steps={steps} currentStep={currentPage} className="hidden md:flex" aria-label="Form steps" />
            <p className="md:hidden bg-body-sm font-semibold text-(--text-secondary)">
              Step {currentPage + 1} of {steps.length} · {steps[currentPage]?.label}
            </p>
            {/* Progress must be announced on change (wireframe a11y note). */}
            <p role="status" className="sr-only">
              Step {currentPage + 1} of {steps.length}: {steps[currentPage]?.label}
            </p>
          </div>
        )}
        {children}
      </div>
    </Backdrop>
  );
}
