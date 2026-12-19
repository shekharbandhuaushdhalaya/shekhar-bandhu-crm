import { Alert, Platform } from 'react-native';
import { api, Invoice } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import { useConfirm } from '../../utils/ConfirmContext';
import { useToast } from '../../utils/ToastContext';

export type InvoiceDocumentKind = 'sale' | 'purchase';

const COPY: Record<InvoiceDocumentKind, { attachHint: string; attachName: string; deleteDescription: string }> = {
  sale: {
    attachHint: 'Enter document or receiving copy URL:',
    attachName: 'Attached Receiving Copy',
    deleteDescription: 'Are you sure you want to delete this invoice?',
  },
  purchase: {
    attachHint: 'Enter document or receipt URL:',
    attachName: 'Attached Purchase Receipt',
    deleteDescription: 'Are you sure you want to delete this purchase invoice?',
  },
};

/**
 * The document and delete actions shared by the sale and purchase invoice dialogs.
 *
 * The two dialogs render different fields, so their markup stays apart, but these handlers were
 * copied between them and had already drifted in wording. One implementation keeps the upload,
 * attach and delete paths identical for both ledgers.
 */
export function useInvoiceDocumentActions({
  invoice,
  kind,
  onDeleted,
  onClose,
}: {
  invoice: Invoice | null;
  kind: InvoiceDocumentKind;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const copy = COPY[kind];

  const attachDocument = async () => {
    if (!invoice) return;

    if (Platform.OS === 'web') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*,application/pdf';
      input.onchange = async (e: Event) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (!file) return;
        try {
          const reader = new FileReader();
          reader.onload = async () => {
            try {
              const dataUrl = reader.result as string;
              const uploadRes = await api.uploadFile(dataUrl, file.name);
              await api.addDocument('invoice', invoice._id, { name: uploadRes.name, url: uploadRes.url });
              onDeleted();
              onClose();
            } catch (err) {
              showToast(messageOf(err, 'Failed to upload document'), 'error');
            }
          };
          reader.readAsDataURL(file);
        } catch {
          showToast('Failed to read file', 'error');
        }
      };
      input.click();
      return;
    }

    Alert.prompt('Attach Document', copy.attachHint, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Attach',
        onPress: async (url?: string) => {
          if (!url) return;
          try {
            await api.addDocument('invoice', invoice._id, { name: copy.attachName, url });
            onDeleted();
            onClose();
          } catch (err) {
            showToast(messageOf(err, 'Failed to attach document'), 'error');
          }
        },
      },
    ]);
  };

  const deleteDocument = (url: string) => {
    if (!invoice) return;
    confirm({
      title: 'Delete document',
      description: 'Are you sure you want to delete this document?',
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        try {
          await api.deleteDocument('invoice', invoice._id, url);
          onDeleted();
          onClose();
        } catch (err) {
          showToast(messageOf(err, 'Failed to delete document'), 'error');
        }
      },
    });
  };

  const deleteInvoice = () => {
    if (!invoice) return;
    confirm({
      title: 'Delete invoice',
      description: copy.deleteDescription,
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        try {
          const success = kind === 'sale'
            ? await api.deleteSaleInvoice(invoice._id)
            : await api.deletePurchaseInvoice(invoice._id);
          if (success) {
            onDeleted();
            onClose();
          }
        } catch (err) {
          showToast(messageOf(err, 'Failed to delete invoice'), 'error');
        }
      },
    });
  };

  return { attachDocument, deleteDocument, deleteInvoice };
}
