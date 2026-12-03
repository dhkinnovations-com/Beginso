/** The Steps layout's step strip: the owner's own colour, and room under a logo shown below a whole cover picture. */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StepsLayout } from '@/components/public-form/layouts/StepsLayout';
import { cleanTheme } from '@/lib/formTheme';
import type { PublicFormBranding } from '@/types/publicForm';

const strip = (branding: Partial<PublicFormBranding>, hideCover = false) => {
  render(
    <StepsLayout layout="steps" branding={{ primaryColor: '#112233', ...branding }} title="Survey" stepNames={['One', 'Two']} currentPage={0} hideCover={hideCover}>
      <p>BODY</p>
    </StepsLayout>
  );
  return screen.getByTestId('step-bar');
};

describe('Steps layout step strip', () => {
  it('keeps the usual background when no colour is chosen', () => {
    const el = strip({});
    expect(el.className).toContain('bg-(--bg-subtle)');
    expect(el.getAttribute('style')).toBeNull();
  });

  it.each([['#1F2937', '#FFFFFF'], ['#FDF2F8', '#000000']])('paints %s and writes the step names in %s', (bar, ink) => {
    const el = strip({ theme: { v: 1, colors: { stepBar: bar } } });
    expect(el.className).not.toContain('bg-(--bg-subtle)');
    expect(el.style.backgroundColor).not.toBe('');
    expect(el.style.getPropertyValue('--step-ink')).toBe(ink);
  });

  it('leaves space above only when the logo and name sit under a whole cover picture', () => {
    expect(strip({ coverImageUrl: '/c.jpg', coverFit: 'original' }).className).toContain('mt-6');
  });

  it('adds no space under a banner cover', () => {
    expect(strip({ coverImageUrl: '/c.jpg' }).className).not.toContain('mt-6');
  });

  it('keeps a hex colour and drops anything else', () => {
    expect(cleanTheme({ v: 1, colors: { stepBar: '#abcdef' } })?.colors?.stepBar).toBe('#abcdef');
    expect(cleanTheme({ v: 1, colors: { stepBar: 'red; x' } })?.colors?.stepBar).toBeUndefined();
  });
});
