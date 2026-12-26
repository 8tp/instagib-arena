import { useEffect, type RefObject } from 'react';

// After an error the cursor goes to the field it is about.
export function useWrongField(form: RefObject<HTMLFormElement | null>, wrong: unknown) {
  useEffect(() => {
    if (wrong) form.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
  }, [form, wrong]);
}
