import React from 'react';
import { GuidedFlowShell } from './GuidedFlowShell';
import type { UiLanguage } from '../../utils/api';

/** Bill a customer: who, what, how many, at what rate. */
export function NewBillFlow({ language, onDone, onClose }: {
  language: UiLanguage;
  onDone: () => void;
  onClose: () => void;
}) {
  return <GuidedFlowShell flowKey="new-bill" language={language} onDone={onDone} onClose={onClose} />;
}
