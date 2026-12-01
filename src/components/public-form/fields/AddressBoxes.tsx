'use client';

import { useEffect, useState } from 'react';
import { ADDRESS_PARTS, addressParts } from '@/lib/fieldDisplay';
import { loadCountries, visitorCountry, type Country } from '@/lib/countries';
import { cn } from '@/lib/utils';

const STATE = 3;
const COUNTRY = 5;
const AUTOCOMPLETE = ['address-line1', 'address-line2', 'address-level2', 'address-level1', 'postal-code', 'country-name'];

interface AddressBoxesProps {
  id: string;
  labelledBy?: string;
  /** Six lines in the order of ADDRESS_PARTS, '' when nothing is answered. Older four-line answers are read too. */
  value: unknown;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  inputClassName: string;
  /** Pre-select the visitor's own country (not wanted where a saved answer is being corrected). */
  suggest?: boolean;
}

/** The boxes of an address question: typed lines, and lists for the country and its states. */
export function AddressBoxes({ id, labelledBy, value, onChange, onBlur, disabled, inputClassName, suggest = false }: AddressBoxesProps) {
  const parts = addressParts(value);
  const [countries, setCountries] = useState<Country[] | null>(null);
  const [visitor, setVisitor] = useState('');
  // Once the person has chosen (even "no country"), nothing is suggested any more.
  const [chose, setChose] = useState(false);

  useEffect(() => {
    let on = true;
    // Without the lists, country and state stay boxes to type in.
    loadCountries().then((list) => on && setCountries(list), () => {});
    if (suggest) visitorCountry().then((code) => on && setVisitor(code));
    return () => {
      on = false;
    };
  }, [suggest]);

  const suggested = chose ? '' : (countries?.find((c) => c.code === visitor)?.name ?? '');
  const country = parts[COUNTRY] || suggested;
  const typed = parts.slice(0, COUNTRY).some((p) => p.trim() !== '');

  // A suggestion that arrives after the person started typing is part of the answer they can see.
  useEffect(() => {
    if (typed && !parts[COUNTRY] && suggested) onChange([...parts.slice(0, COUNTRY), suggested].join('\n'));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when one of these three changes
  }, [typed, parts[COUNTRY], suggested]);

  const update = (index: number, text: string) => {
    const next = parts.map((p, i) => (i === index ? text.replace(/\n/g, ' ') : p));
    if (index !== COUNTRY) next[COUNTRY] = country;
    else {
      setChose(true);
      if (text !== country) next[STATE] = ''; // another country's state would be wrong
    }
    // A suggested country on its own is not an answer.
    const answered = next.slice(0, COUNTRY).some((p) => p.trim() !== '') || ((chose || index === COUNTRY) && next[COUNTRY] !== '');
    onChange(answered ? next.join('\n') : '');
  };

  const options: Record<number, string[]> = {
    [STATE]: countries?.find((c) => c.name === country)?.regions ?? [],
    [COUNTRY]: countries?.map((c) => c.name) ?? [],
  };

  return (
    <div id={id} role="group" aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : 'Address'} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {ADDRESS_PARTS.map((part, i) => {
        const current = i === COUNTRY ? country : parts[i];
        const shared = { 'aria-label': part, autoComplete: AUTOCOMPLETE[i], disabled, onBlur, value: current };
        const wide = i < 2 && 'sm:col-span-2';
        const list = options[i] ?? [];
        return list.length > 0 ? (
          <select key={part} {...shared} onChange={(e) => update(i, e.target.value)} className={cn(inputClassName, wide, !current && 'text-(--text-muted)')}>
            <option value="">{part}</option>
            {/* what was saved or typed before stays choosable even if the list does not have it */}
            {current && !list.includes(current) && (
              <option value={current} className="text-(--text-primary)">
                {current}
              </option>
            )}
            {list.map((name) => (
              // its own colour: an empty box is grey, and the list would be grey with it
              <option key={name} value={name} className="text-(--text-primary)">
                {name}
              </option>
            ))}
          </select>
        ) : (
          <input key={part} {...shared} type="text" placeholder={part} maxLength={120} onChange={(e) => update(i, e.target.value)} className={cn(inputClassName, wide)} />
        );
      })}
    </div>
  );
}
