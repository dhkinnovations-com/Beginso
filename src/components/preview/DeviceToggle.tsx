// The three screens a preview can show, shared by every preview.
export type PreviewDevice = 'desktop' | 'tablet' | 'mobile';

export const DEVICE_WIDTH: Record<PreviewDevice, number> = {
  desktop: 1280,
  tablet: 768,
  mobile: 375,
};
