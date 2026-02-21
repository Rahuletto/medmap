import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { useEmergencyData } from '@/lib/emergency-data-context';
import { upsertProfile } from '@/lib/medical-records';
import type { BloodGroup } from '@/lib/types';
import { useAuth, useUser } from '@clerk/clerk-expo';
import { PencilIcon, XIcon } from 'lucide-react-native';
import * as React from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function ProfileScreen() {
  const { user } = useUser();
  const { signOut } = useAuth();
  const { profile, contacts, loading, contactsError, refresh } = useEmergencyData();
  const [editing, setEditing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [fullName, setFullName] = React.useState('');
  const [phoneNumber, setPhoneNumber] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [bloodGroup, setBloodGroup] = React.useState<BloodGroup | null>(null);
  const [heightCm, setHeightCm] = React.useState('');
  const [weightKg, setWeightKg] = React.useState('');
  const [allergiesText, setAllergiesText] = React.useState('');
  const [medicalHistoryText, setMedicalHistoryText] = React.useState('');

  React.useEffect(() => {
    if (editing) return;
    setFullName(profile?.data.full_name ?? user?.fullName ?? '');
    setPhoneNumber(profile?.data.phone_number ?? user?.phoneNumbers?.[0]?.phoneNumber ?? '');
    setAddress(profile?.data.address ?? '');
    setBloodGroup(profile?.blood_group ?? null);
    setHeightCm(profile?.data.height_cm == null ? '' : String(profile.data.height_cm));
    setWeightKg(profile?.data.weight_kg == null ? '' : String(profile.data.weight_kg));
    setAllergiesText(profile?.data.allergies?.join(', ') ?? '');
    setMedicalHistoryText(profile?.data.medical_history?.join(', ') ?? '');
  }, [editing, profile, user?.fullName, user?.phoneNumbers]);

  const userName = user?.fullName || user?.emailAddresses[0]?.emailAddress || 'Unknown User';
  const userInitials = userName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  function parseOptionalNumber(value: string): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  function splitCsv(value: string): string[] {
    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  function toDialablePhone(phone: string): string {
    return phone.replace(/[^\d+]/g, '');
  }

  async function openDialer(phone: string) {
    const dialablePhone = toDialablePhone(phone);
    if (!dialablePhone) return;
    const dialerUrl = `tel:${dialablePhone}`;
    const supported = await Linking.canOpenURL(dialerUrl);
    if (!supported) return;
    await Linking.openURL(dialerUrl);
  }

  async function handleSaveProfile() {
    if (!user?.id) return;
    setSaving(true);
    try {
      await upsertProfile(user.id, bloodGroup, {
        full_name: fullName.trim() || null,
        aadhar_number: profile?.data.aadhar_number ?? null,
        phone_number: phoneNumber.trim() || null,
        address: address.trim() || null,
        allergies: splitCsv(allergiesText),
        medical_history: splitCsv(medicalHistoryText),
        height_cm: parseOptionalNumber(heightCm),
        weight_kg: parseOptionalNumber(weightKg),
      });

      await refresh();
      setEditing(false);
    } catch (error) {
      console.error(error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SafeAreaView className="flex-1 bg-background" edges={['top']}>
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-5 px-4 pb-32 pt-6"
          showsVerticalScrollIndicator={false}>
          <View className="items-center gap-3">
            <Avatar alt={`${userName}'s avatar`} className="size-24">
              <AvatarImage source={user?.imageUrl ? { uri: user.imageUrl } : undefined} />
              <AvatarFallback>
                <Text className="text-lg font-semibold">{userInitials}</Text>
              </AvatarFallback>
            </Avatar>
            <View className="items-center gap-1">
              <Text className="text-center text-2xl font-semibold">{userName}</Text>
              <Text className="text-center text-sm text-muted-foreground">
                {user?.emailAddresses[0]?.emailAddress}
              </Text>
            </View>
          </View>

          <View className="gap-3 rounded-2xl border border-border bg-card p-4">
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-semibold">Emergency Details</Text>
              <Button
                variant="outline"
                size="icon"
                className="h-fit w-fit rounded-full !border-none border-transparent shadow-none outline-none"
                onPress={() => setEditing(true)}
                accessibilityLabel="Edit profile">
                <PencilIcon className="size-2 text-foreground" />
              </Button>
            </View>
            <DetailRow label="Full Name" value={userName} />
            <DetailRow label="Aadhar Number" value={profile?.data.aadhar_number ?? 'Not set'} />
            <DetailRow label="Blood Group" value={profile?.blood_group ?? 'Not set'} />
            <DetailRow
              label="Height"
              value={
                typeof profile?.data?.height_cm === 'number'
                  ? `${profile.data.height_cm} cm`
                  : 'Not set'
              }
            />
            <DetailRow
              label="Weight"
              value={
                typeof profile?.data?.weight_kg === 'number'
                  ? `${profile.data.weight_kg} kg`
                  : 'Not set'
              }
            />
            <DetailRow
              label="Allergies"
              value={
                profile?.data?.allergies?.length ? profile.data.allergies.join(', ') : 'None listed'
              }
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
              value={
                profile?.data.phone_number ?? user?.phoneNumbers?.[0]?.phoneNumber ?? 'Not set'
              }
            />
          </View>

          <View className="gap-3">
            <Text className="text-lg font-semibold">Emergency Contacts</Text>
            {loading ? <Text className="text-sm text-muted-foreground">Loading...</Text> : null}
            {!loading && contactsError ? (
              <Text className="text-sm text-destructive">
                Contacts unavailable right now. Check Supabase permissions.
              </Text>
            ) : null}
            {!loading && contacts.length === 0 ? (
              <Text className="text-sm text-muted-foreground">
                No emergency contacts added yet.
              </Text>
            ) : null}
            {contacts.map((contact) => (
              <Pressable
                key={contact.id}
                onPress={() => {
                  void openDialer(contact.phone);
                }}
                className="rounded-xl border border-border bg-background px-3 py-2.5">
                <Text className="font-semibold">{contact.name}</Text>
                <Text className="text-sm text-muted-foreground">{contact.relationship}</Text>
                <Text className="text-sm">{contact.phone}</Text>
              </Pressable>
            ))}
          </View>

          <View className="flex items-center justify-center gap-2">
            <Button
              className="h-auto w-fit rounded-3xl px-12"
              variant="destructive"
              onPress={async () => {
                await signOut();
              }}>
              <Text className="text-lg font-semibold">Sign Out</Text>
            </Button>
          </View>
        </ScrollView>
      </SafeAreaView>

      <Modal
        visible={editing}
        transparent
        animationType="slide"
        onRequestClose={() => setEditing(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          className="flex-1 justify-end">
          <Pressable className="flex-1" onPress={() => setEditing(false)} />
          <View className="rounded-t-3xl border-t border-border bg-background px-5 pb-10 pt-6">
            <View className="mb-4 flex-row items-center justify-between">
              <Text className="text-lg font-semibold">Edit Profile</Text>
              <Button
                variant="ghost"
                size="icon"
                className="rounded-full"
                onPress={() => setEditing(false)}>
                <XIcon className="size-5 text-foreground" />
              </Button>
            </View>

            <ScrollView contentContainerClassName="gap-3 pb-4" keyboardShouldPersistTaps="handled">
              <Input value={fullName} onChangeText={setFullName} placeholder="Full name" />
              <Input
                value={phoneNumber}
                onChangeText={setPhoneNumber}
                placeholder="Phone number"
                keyboardType="phone-pad"
              />
              <Input value={address} onChangeText={setAddress} placeholder="Address" />
              <View className="gap-2">
                <Text className="text-sm text-muted-foreground">Blood Group</Text>
                <View className="flex-row flex-wrap gap-2">
                  {BLOOD_GROUPS.map((group) => (
                    <Pressable
                      key={group}
                      onPress={() => setBloodGroup(group)}
                      className={`rounded-full border px-3 py-1.5 ${
                        bloodGroup === group ? 'border-foreground bg-foreground' : 'border-border'
                      }`}>
                      <Text className={bloodGroup === group ? 'text-background' : ''}>{group}</Text>
                    </Pressable>
                  ))}
                  <Pressable
                    onPress={() => setBloodGroup(null)}
                    className={`rounded-full border px-3 py-1.5 ${
                      bloodGroup === null ? 'border-foreground bg-foreground' : 'border-border'
                    }`}>
                    <Text className={bloodGroup === null ? 'text-background' : ''}>Clear</Text>
                  </Pressable>
                </View>
              </View>
              <Input
                value={heightCm}
                onChangeText={setHeightCm}
                keyboardType="numeric"
                placeholder="Height (cm)"
              />
              <Input
                value={weightKg}
                onChangeText={setWeightKg}
                keyboardType="numeric"
                placeholder="Weight (kg)"
              />
              <Input
                value={allergiesText}
                onChangeText={setAllergiesText}
                placeholder="Allergies (comma separated)"
              />
              <Input
                value={medicalHistoryText}
                onChangeText={setMedicalHistoryText}
                placeholder="Medical history (comma separated)"
              />
            </ScrollView>

            <Button onPress={handleSaveProfile} disabled={saving}>
              <Text>{saving ? 'Saving...' : 'Save changes'}</Text>
            </Button>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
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
