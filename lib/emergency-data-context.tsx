import { getEmergencyContacts, getProfile } from '@/lib/medical-records';
import type { EmergencyContact, Profile } from '@/lib/types';
import * as React from 'react';

type EmergencyDataContextValue = {
  loading: boolean;
  loaded: boolean;
  error: string | null;
  profile: Profile | null;
  contacts: EmergencyContact[];
  refresh: () => Promise<void>;
};

const EmergencyDataContext = React.createContext<EmergencyDataContextValue | null>(null);

export function EmergencyDataProvider({
  children,
  userId,
  isSignedIn,
}: {
  children: React.ReactNode;
  userId: string | null | undefined;
  isSignedIn: boolean | undefined;
}) {
  const [loading, setLoading] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const [contacts, setContacts] = React.useState<EmergencyContact[]>([]);

  const refresh = React.useCallback(async () => {
    if (!isSignedIn || !userId) {
      setProfile(null);
      setContacts([]);
      setLoading(false);
      setLoaded(true);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [loadedProfile, loadedContacts] = await Promise.all([
        getProfile(userId),
        getEmergencyContacts(userId),
      ]);
      setProfile(loadedProfile);
      setContacts(loadedContacts);
    } catch (error) {
      console.error(error);
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, [isSignedIn, userId]);

  React.useEffect(() => {
    refresh().catch(console.error);
  }, [refresh]);

  return (
    <EmergencyDataContext.Provider value={{ loading, loaded, error, profile, contacts, refresh }}>
      {children}
    </EmergencyDataContext.Provider>
  );
}

export function useEmergencyData() {
  const context = React.useContext(EmergencyDataContext);
  if (!context) {
    throw new Error('useEmergencyData must be used within EmergencyDataProvider');
  }
  return context;
}
