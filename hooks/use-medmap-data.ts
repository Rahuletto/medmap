import { loadMedMapPayload } from '@/lib/medmap/data';
import { INITIAL_PAYLOAD } from '@/lib/medmap/types';
import type { MedMapPayload } from '@/lib/medmap/types';
import { useAuth } from '@clerk/clerk-expo';
import * as React from 'react';

export function useMedMapData() {
  const { userId } = useAuth();
  const [payload, setPayload] = React.useState<MedMapPayload>(INITIAL_PAYLOAD);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const refetch = React.useCallback(async () => {
    if (!userId) {
      setLoading(false);
      setError('Please sign in to view MedMap');
      setPayload(INITIAL_PAYLOAD);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const nextPayload = await loadMedMapPayload(userId);
      setPayload(nextPayload);
    } catch (fetchError) {
      const message =
        typeof fetchError === 'object' && fetchError && 'message' in fetchError
          ? String((fetchError as { message?: unknown }).message ?? 'Failed to load graph')
          : 'Failed to load graph';
      setError(message);
      setPayload(INITIAL_PAYLOAD);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  React.useEffect(() => {
    void refetch();
  }, [refetch]);

  return {
    payload,
    loading,
    error,
    refetch,
  };
}
