import React, { createContext, useContext, useState, ReactNode, useCallback, useRef } from 'react';
import { ConfirmDialog, ConfirmDialogProps } from '../components/ConfirmDialog';

type ConfirmOptions = Omit<ConfirmDialogProps, 'visible' | 'onConfirm' | 'onCancel'>;
export type ConfirmFn = (options: ConfirmOptions & { onConfirm: () => void | Promise<void>; onCancel?: () => void }) => void;

interface ConfirmContextType {
  confirm: (options: ConfirmOptions & { onConfirm: () => void | Promise<void>; onCancel?: () => void }) => void;
  closeConfirm: () => void;
}

const ConfirmContext = createContext<ConfirmContextType | undefined>(undefined);

export const useConfirm = () => {
  const context = useContext(ConfirmContext);
  if (!context) throw new Error('useConfirm must be used within a ConfirmProvider');
  return context;
};

export const ConfirmProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<(ConfirmOptions & { onConfirm: () => void | Promise<void>; onCancel?: () => void }) | null>(null);
  const confirming = useRef(false);

  const confirm = useCallback((options: ConfirmOptions & { onConfirm: () => void | Promise<void>; onCancel?: () => void }) => {
    confirming.current = false;
    setConfig(options);
  }, []);

  const closeConfirm = useCallback(() => {
    if (confirming.current) return;
    setConfig(null);
  }, []);

  const handleConfirm = useCallback(async () => {
    if (!config || confirming.current) return;
    confirming.current = true;
    setConfig(prev => prev ? { ...prev, loading: true } : null);
    try {
      await config.onConfirm();
      confirming.current = false;
      setConfig(null);
    } catch {
      // Keep the dialog open after a failed action so the user can retry or cancel.
      confirming.current = false;
      setConfig(prev => prev ? { ...prev, loading: false } : null);
    }
  }, [config]);

  const handleCancel = useCallback(() => {
    if (confirming.current) return;
    try {
      config?.onCancel?.();
    } finally {
      setConfig(null);
    }
  }, [config]);

  return (
    <ConfirmContext.Provider value={{ confirm, closeConfirm }}>
      {children}
      {config ? (
        <ConfirmDialog
          visible
          title={config.title}
          description={config.description}
          confirmLabel={config.confirmLabel}
          cancelLabel={config.cancelLabel}
          destructive={config.destructive}
          loading={Boolean(config.loading)}
          iconName={config.iconName}
          onConfirm={handleConfirm}
          onCancel={handleCancel}
        />
      ) : null}
    </ConfirmContext.Provider>
  );
};
