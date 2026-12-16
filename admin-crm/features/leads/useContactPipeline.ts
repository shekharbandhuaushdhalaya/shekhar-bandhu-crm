import { api, type Contact, type ContactSummary } from '../../utils/api';
import { unwrapPage } from '../../utils/api/core';
import { useRetainedList } from '../../utils/useRetainedList';

const PAGE_SIZE = 50;

const EMPTY_SUMMARY = (total: number): ContactSummary => ({ totalLeads: total, totalPipeline: 0, wonTotal: 0, byStage: {} });

/**
 * The contact pipeline both the leads board and the deals board draw: one page at a time,
 * kept across remounts, refreshed on focus, and appended as the reader scrolls.
 */
export function useContactPipeline(search: string, fallbackMessage: string) {
  const { rows, extras, ...rest } = useRetainedList<Contact, { summary: ContactSummary }>(
    `contacts:${search}`,
    async page => {
      const result = unwrapPage<Contact, { summary?: ContactSummary }>(
        await api.getContacts(search, 'all', page, PAGE_SIZE),
        page,
        PAGE_SIZE,
      );
      return {
        data: result.data,
        page: result.page,
        totalPages: result.totalPages,
        extras: { summary: result.summary || EMPTY_SUMMARY(result.total) },
      };
    },
    fallbackMessage,
  );

  return { contacts: rows, summary: extras.summary ?? EMPTY_SUMMARY(0), ...rest };
}
