export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'primary' | 'neutral' | 'purple';

export function getStatusTone(status: string): StatusTone {
  const normalizedStatus = status.trim().toLowerCase();

  switch (normalizedStatus) {
    case 'delivered':
    case 'completed':
    case 'fulfilled':
    case 'paid':
    case 'posted':
    case 'won':
    case 'active':
    case 'approved':
    case 'released':
    case 'converted':
      return 'success';
    case 'processing':
    case 'pending':
    case 'draft':
    case 'pending_approval':
      return 'warning';
    case 'cancelled':
    case 'lost':
    case 'rejected':
      return 'danger';
    case 'shipped':
    case 'in_transit':
    case 'dispatched':
      return 'primary';
    case 'new':
    case 'open':
      return 'info';
    default:
      return 'neutral';
  }
}
