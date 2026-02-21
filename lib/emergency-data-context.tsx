import { getEmergencyContacts, getProfile } from '@/lib/medical-records';
import type { EmergencyContact, Profile } from '@/lib/types';
import * as React from 'react';

type EmergencyDataContextValue = {
  loading: boolean;
  loaded: boolean;
  error: string | null;
  profileError: string | null;
  contactsError: string | null;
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
  const [profileError, setProfileError] = React.useState<string | null>(null);
  const [contactsError, setContactsError] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const [contacts, setContacts] = React.useState<EmergencyContact[]>([]);

  const refresh = React.useCallback(async () => {
    if (!isSignedIn || !userId) {
      setProfile(null);
      setContacts([]);
      setLoading(false);
      setLoaded(true);
      setError(null);
      setProfileError(null);
      setContactsError(null);
      return;
    }

    setLoading(true);
    setError(null);
    setProfileError(null);
    setContactsError(null);

    const [profileResult, contactsResult] = await Promise.allSettled([
      getProfile(userId),
      getEmergencyContacts(userId),
    ]);

    if (profileResult.status === 'fulfilled') {
      setProfile(profileResult.value);
    } else {
      const message =
        profileResult.reason instanceof Error
          ? profileResult.reason.message
          : String(profileResult.reason);
      setProfile(null);
      setProfileError(message);
      console.error(profileResult.reason);
    }

    if (contactsResult.status === 'fulfilled') {
      setContacts(contactsResult.value);
    } else {
      const message =
        contactsResult.reason instanceof Error
          ? contactsResult.reason.message
          : String(contactsResult.reason);
      setContacts([]);
      setContactsError(message);
      console.error(contactsResult.reason);
    }

    const mergedError =
      [profileResult, contactsResult]
        .filter((result) => result.status === 'rejected')
        .map((result) =>
          result.status === 'rejected'
            ? result.reason instanceof Error
              ? result.reason.message
              : String(result.reason)
            : ''
        )
        .join(' | ') || null;

    setError(mergedError);
    setLoading(false);
    setLoaded(true);
  }, [isSignedIn, userId]);

  React.useEffect(() => {
    refresh().catch(console.error);
  }, [refresh]);

  return (
    <EmergencyDataContext.Provider
      value={{
        loading,
        loaded,
        error,
        profileError,
        contactsError,
        profile,
        contacts,
        refresh,
      }}>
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
