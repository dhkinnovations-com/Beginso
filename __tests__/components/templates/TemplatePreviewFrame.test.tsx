import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { TemplatePreviewFrame } from '@/components/templates/TemplatePreviewFrame';

describe('TemplatePreviewFrame', () => {
  it("points the iframe at the template's own bare preview route, see-through", () => {
    const { container } = render(<TemplatePreviewFrame slug="job-application" device="desktop" title="Job Application preview" />);
    const iframe = container.querySelector('iframe');
    expect(iframe).toHaveAttribute('src', '/discover-templates/job-application/preview?embed=1&bg=0');
    expect(iframe).toHaveAttribute('title', 'Job Application preview');
  });

  it('draws a framed device for a tablet and a phone, like the form editor, and the whole box for a desktop', () => {
    for (const device of ['desktop', 'tablet', 'mobile'] as const) {
      const { container, unmount } = render(<TemplatePreviewFrame slug="s" device={device} title="t" />);
      const screen = container.querySelector(`[data-device="${device}"]`) as HTMLElement;
      expect(screen.querySelector('iframe')).not.toBeNull();
      expect(screen.style.borderWidth).toBe({ desktop: '0px', tablet: '14px', mobile: '10px' }[device]);
      unmount();
    }
  });

  it("draws the form's own page behind the frame, and the controls it is given over it", () => {
    const { container, getByText } = render(
      <TemplatePreviewFrame slug="s" device="mobile" title="t" branding={{ backgroundStyle: 'gradient', primaryColor: '#16A34A' }}>
        <button type="button">control</button>
      </TemplatePreviewFrame>,
    );
    expect((container.querySelector('[data-form-page]') as HTMLElement).style.backgroundImage).toContain('gradient');
    expect(getByText('control')).toBeInTheDocument();
  });
});
