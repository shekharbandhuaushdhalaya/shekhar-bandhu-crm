import { useEffect, useState } from 'react';
import { api, type Customer } from '../../utils/api';
import { unwrapList } from '../../utils/api/core';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import type { SelectOption } from '../../components/ResponsiveSelect';

const PAGE = 20;

/**
 * The customers a guided flow can name, narrowed by what the person types. The list
 * starts on the first page so a clerk with a walk-in sees names before touching the
 * field, and a failed read leaves an empty list rather than a stale one.
 */
export function useCustomerOptions(search: string) {
  const term = useDebouncedValue(search.trim(), 250);
  // The answer carries the term it answers, so "still loading" is a comparison rather
  // than a second state a stale response could leave stuck.
  const [answer, setAnswer] = useState<{ term: string; options: SelectOption[] }>({ term: '\u0000', options: [] });

  useEffect(() => {
    let cancelled = false;
    api.getCustomers(term, 'all', 1, PAGE)
      .then(result => {
        if (cancelled) return;
        const rows = unwrapList<Customer>(result as Customer[]);
        setAnswer({
          term,
          options: rows.map((row: Customer) => ({
            value: String(row._id),
            label: row.company || row.name || row.email || String(row._id),
            description: row.phone || undefined,
          })),
        });
      })
      .catch(() => { if (!cancelled) setAnswer({ term, options: [] }); });
    return () => { cancelled = true; };
  }, [term]);

  return { options: answer.options, loading: answer.term !== term };
}
