import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import PublicPackVerificationScreen from '../../../components/PublicPackVerificationScreen';

export default function PublicPackVerificationRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  return <PublicPackVerificationScreen token={String(token || '')} />;
}
