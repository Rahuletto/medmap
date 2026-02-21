import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { getEmergencyContacts, getProfile } from '@/lib/medical-records';
import type { EmergencyContact, Profile } from '@/lib/types';
import { useAuth, useUser } from '@clerk/clerk-expo';
import { useRouter } from 'expo-router';
import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ProfileScreen() {
  const router = useRouter();
  const { user } = useUser();
  const { signOut } = useAuth();
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const [contacts, setContacts] = React.useState<EmergencyContact[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    async function load() {
      if (!user?.id) {
        setLoading(false);
        return;
      }

      try {
        const [loadedProfile, loadedContacts] = await Promise.all([
          getProfile(user.id),
          getEmergencyContacts(user.id),
        ]);
        setProfile(loadedProfile);
        setContacts(loadedContacts);
      } catch (error) {
        console.error(error);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [user?.id]);

  const userName = user?.fullName || user?.emailAddresses[0]?.emailAddress || 'Unknown User';
  const userInitials = userName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-5 px-4 pb-32 pt-6"
        showsVerticalScrollIndicator={false}
      >
        <View className="items-center gap-3">
          <Avatar alt={`${userName}'s avatar`} className="size-24">
            <AvatarImage source={user?.imageUrl ? { uri: user.imageUrl } : undefined} />
            <AvatarFallback>
              <Text className="text-lg font-semibold">{userInitials}</Text>
            </AvatarFallback>
          </Avatar>
          <View className="items-center gap-1">
            <Text className="text-2xl font-bold text-center">{userName}</Text>
            <Text className="text-sm text-muted-foreground text-center">
              {user?.emailAddresses[0]?.emailAddress}
            </Text>
          </View>
        </View>

        <View className="rounded-2xl border border-border bg-card p-4 gap-3">
          <Text className="text-lg font-semibold">Emergency Details</Text>
          <DetailRow label="Full Name" value={userName} />
          <DetailRow label="Blood Group" value={profile?.blood_group ?? 'Not set'} />
          <DetailRow
            label="Height"
            value={
              typeof profile?.data?.height_cm === 'number' ? `${profile.data.height_cm} cm` : 'Not set'
            }
          />
          <DetailRow
            label="Weight"
            value={
              typeof profile?.data?.weight_kg === 'number' ? `${profile.data.weight_kg} kg` : 'Not set'
            }
          />
          <DetailRow
            label="Allergies"
            value={profile?.data?.allergies?.length ? profile.data.allergies.join(', ') : 'None listed'}
          />
          <DetailRow
            label="Medical History"
            value={
              profile?.data?.medical_history?.length
                ? profile.data.medical_history.join(', ')
                : 'None listed'
            }
          />
          <DetailRow
            label="Primary Phone"
            value={user?.phoneNumbers?.[0]?.phoneNumber ?? 'Not set'}
          />
        </View>

        <View className="rounded-2xl border border-border bg-card p-4 gap-3">
          <Text className="text-lg font-semibold">Emergency Contacts</Text>
          {loading ? <Text className="text-sm text-muted-foreground">Loading...</Text> : null}
          {!loading && contacts.length === 0 ? (
            <Text className="text-sm text-muted-foreground">No emergency contacts added yet.</Text>
          ) : null}
          {contacts.map((contact) => (
            <View key={contact.id} className="rounded-xl border border-border bg-background px-3 py-2.5">
              <Text className="font-semibold">{contact.name}</Text>
              <Text className="text-sm text-muted-foreground">{contact.relationship}</Text>
              <Text className="text-sm">{contact.phone}</Text>
            </View>
          ))}
        </View>

        <View className="gap-2">
          <Button variant="outline" onPress={() => router.back()}>
            <Text>Back</Text>
          </Button>
          <Button
            variant="destructive"
            onPress={async () => {
              await signOut();
            }}
          >
            <Text>Sign Out</Text>
          </Button>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="gap-1">
      <Text className="text-xs uppercase tracking-wide text-muted-foreground">{label}</Text>
      <Text className="text-sm">{value}</Text>
    </View>
  );
}
