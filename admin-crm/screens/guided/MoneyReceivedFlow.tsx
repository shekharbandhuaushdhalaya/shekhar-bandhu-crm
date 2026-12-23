import React from 'react';
import { GuidedFlowShell } from './GuidedFlowShell';
import type { UiLanguage } from '../../utils/api';

/** Money received: who paid, how much, and how. */
export function MoneyReceivedFlow({ language, onDone, onClose }: {
  language: UiLanguage;
  onDone: () => void;
  onClose: () => void;
}) {
  return <GuidedFlowShell flowKey="money-received" language={language} onDone={onDone} onClose={onClose} />;
}
