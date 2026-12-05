export type DashboardDateRange = 'thisMonth' | 'lastMonth' | 'thisQuarter';

export function getDashboardDateBounds(range: DashboardDateRange, now = new Date()): { from?: string; to?: string } {
  const year = now.getFullYear();
  const month = now.getMonth();

  if (range === 'lastMonth') {
    return {
      from: new Date(year, month - 1, 1, 0, 0, 0, 0).toISOString(),
      to: new Date(year, month, 0, 23, 59, 59, 999).toISOString(),
    };
  }

  if (range === 'thisQuarter') {
    const quarterStartMonth = Math.floor(month / 3) * 3;
    return {
      from: new Date(year, quarterStartMonth, 1, 0, 0, 0, 0).toISOString(),
      to: now.toISOString(),
    };
  }

  return {
    from: new Date(year, month, 1, 0, 0, 0, 0).toISOString(),
    to: now.toISOString(),
  };
}
