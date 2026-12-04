'use client';

import { useId, useState } from 'react';
import { Check } from 'lucide-react';
import { Drawer } from '@/components/ui/Drawer';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Tabs } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { ImageUploadZone } from '@/components/form-builder/BrandingPanel';
import { LookCard } from '@/components/form-builder/LooksDialog';
import { useFormLooks } from '@/hooks/useFormLooks';
import { currentLook, sameLook, snapshotStyle, styleUpdates, visibleLooks, type GalleryStyle } from '@/lib/formStyles';
import { useBuilderStore } from '@/store/builderStore';
import { useNarrow } from '@/hooks/useNarrow';
import { FORM_FONT_OPTIONS } from '@/lib/formTheme';
import { normaliseLayout } from '@/lib/layoutPresets';
import { putImage, type ImageKey } from '@/lib/guest/guestDraft';
import { trackFunnel } from '@/lib/guest/funnel';
import { cn } from '@/lib/utils';
import type { ButtonRadius, ButtonStyle, FormBranding, FormFont, LayoutPreset } from '@/types/form';

const PRESET_COLORS = ['#1D4ED8', '#0F172A', '#16A34A', '#DC2626', '#9333EA'];
const HEX = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;

// Only commits a valid hex; anything else reverts on blur. Remounted (key) when the colour changes elsewhere.
function HexField({ value, onCommit }: { value: string; onCommit: (hex: string) => void }) {
  const [text, setText] = useState(value);
  const [bad, setBad] = useState(false);
  return (
    <Input
      id="guest-hex"
      label="Colour code"
      value={text}
      error={bad ? 'Use a hex colour, like #1D4ED8' : undefined}
      onChange={(e) => { setText(e.target.value); setBad(false); }}
      onBlur={() => {
        const v = text.trim();
        if (HEX.test(v)) onCommit(v);
        else { setBad(true); setText(value); }
      }}
    />
  );
}

function Group({ title, first, children }: { title: string; first?: boolean; children: React.ReactNode }) {
  return (
    <section className={cn('flex flex-col gap-3', !first && 'border-t border-(--border-default) pt-5')}>
      <h3 className="bg-h5 text-(--text-primary)">{title}</h3>
      {children}
    </section>
  );
}

/** The ready-made Looks of the form builder, newest first. One click wears a Look; Undo puts the previous one back. */
function LooksList({ onLook }: { onLook?: () => void }) {
  const looks = visibleLooks(useFormLooks()).reverse();
  const branding = useBuilderStore((s) => s.branding);
  const layout = normaliseLayout(useBuilderStore((s) => s.settings.layout));
  const [before, setBefore] = useState<{ name: string; layout: LayoutPreset; branding: Partial<FormBranding> } | null>(null);
  const { setBranding, setSettings } = useBuilderStore.getState();
  const worn = snapshotStyle(layout, branding);

  const use = (look: GalleryStyle) => {
    setBefore({ name: look.name, layout, branding: currentLook(branding) });
    setSettings({ layout: look.layout });
    setBranding(styleUpdates(look, branding));
    trackFunnel('guest_look_chosen', { layout: look.layout });
    onLook?.();
  };
  const undo = () => {
    setSettings({ layout: before!.layout });
    setBranding(before!.branding);
    setBefore(null);
    onLook?.();
  };

  return (
    <div className="flex flex-col gap-3">
      {before && (
        <p role="status" className="flex items-center justify-between gap-2 rounded-lg bg-(--bg-subtle) px-3 py-1 bg-body-sm text-(--text-secondary)">
          Using {before.name}
          <Button size="small" variant="ghost" onClick={undo}>Undo</Button>
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {looks.map((g) => (
          <LookCard key={g.id} name={g.name} note={g.note} look={g} selected={sameLook(worn, snapshotStyle(g.layout, g.branding))} onUse={() => use(g)} />
        ))}
      </ul>
    </div>
  );
}

// The small changes on top of a Look. Every control writes the same branding fields the full builder uses.
function CustomiseControls() {
  const { toast } = useToast();
  const branding = useBuilderStore((s) => s.branding);
  const { setBranding } = useBuilderStore.getState();
  const primary = branding.primaryColor ?? '#1D4ED8';

  const upload = (key: ImageKey) => async (file: File) => {
    const r = await putImage(key, file);
    if ('error' in r) toast(r.error, 'error');
    else setBranding({ [key]: r.url, ...(key === 'coverImageUrl' ? { coverFit: branding.coverFit ?? 'original' } : {}) });
  };

  return (
    <div className="flex flex-col gap-5">
      <Group title="Primary colour" first>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Preset colours">
          {PRESET_COLORS.map((c) => {
            const on = primary.toLowerCase() === c.toLowerCase();
            return (
              <button key={c} type="button" aria-label={`Use ${c}`} aria-pressed={on} onClick={() => setBranding({ primaryColor: c, backgroundColor: undefined })} className={cn('flex size-9 items-center justify-center rounded-full border-2 text-white', on ? 'border-(--text-primary)' : 'border-(--border-default)')} style={{ backgroundColor: c }}>
                {on && <Check size={14} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        <HexField key={primary} value={primary} onCommit={(hex) => setBranding({ primaryColor: hex, backgroundColor: undefined })} />
      </Group>

      <Group title="Font">
        <Select id="guest-font" aria-label="Font" value={branding.fontFamily ?? 'dm_sans'} onChange={(e) => setBranding({ fontFamily: e.target.value as FormFont })}>
          {FORM_FONT_OPTIONS.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </Select>
      </Group>

      <Group title="Buttons">
        <div className="grid grid-cols-2 gap-3">
          <Select id="guest-btn-style" label="Style" value={branding.buttonStyle ?? 'solid'} onChange={(e) => setBranding({ buttonStyle: e.target.value as ButtonStyle })}>
            <option value="solid">Solid</option>
            <option value="outline">Outline</option>
          </Select>
          <Select id="guest-btn-radius" label="Corners" value={branding.buttonRadius ?? '8px'} onChange={(e) => setBranding({ buttonRadius: e.target.value as ButtonRadius })}>
            <option value="4px">Sharp</option>
            <option value="8px">Rounded</option>
            <option value="16px">Pill</option>
          </Select>
        </div>
      </Group>

      <Group title="Logo (optional)">
        <ImageUploadZone label="Logo" aspect="square" compact imageUrl={branding.logoUrl} onUpload={upload('logoUrl')} onRemove={() => setBranding({ logoUrl: undefined })} />
      </Group>

      <Group title="Cover image (optional)">
        <ImageUploadZone label="Cover image" aspect="banner" compact imageUrl={branding.coverImageUrl} onUpload={upload('coverImageUrl')} onRemove={() => setBranding({ coverImageUrl: undefined })} />
      </Group>
    </div>
  );
}

const TABS = [
  { id: 'looks', label: 'Looks' },
  { id: 'custom', label: 'Customise' },
];

/** Everything a guest can change about how the form looks: the left panel on a wide screen, a drawer below that. */
export function DesignPanel({ onLook }: { onLook?: () => void }) {
  const [tab, setTab] = useState('looks');
  const panelId = useId();
  return (
    <div className="flex flex-col gap-4">
      <Tabs tabs={TABS} activeId={tab} onChange={setTab} ariaLabel="Design" panelId={panelId} />
      <div role="tabpanel" id={panelId} aria-labelledby={`tab-${tab}`}>
        {tab === 'looks' ? <LooksList onLook={onLook} /> : <CustomiseControls />}
      </div>
    </div>
  );
}

// Below the wide layout there is no room for the left panel, so the same panel opens from the header's Design button.
export function DesignDrawer({ isOpen, onClose, onLook }: { isOpen: boolean; onClose: () => void; onLook?: () => void }) {
  const narrow = useNarrow();
  return (
    <Drawer isOpen={isOpen} onClose={onClose} title="Design" description="Choose how this form looks to people who fill it in." placement={narrow ? 'bottom' : 'right'}>
      <div className="flex flex-col gap-5">
        <DesignPanel onLook={onLook} />
        <Button onClick={onClose} className="self-start">Done</Button>
      </div>
    </Drawer>
  );
}
