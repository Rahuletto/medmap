import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { useEmergencyData } from '@/lib/emergency-data-context';
import { APP_FONTS } from '@/lib/fonts';
import { addEmergencyContact, upsertProfile } from '@/lib/medical-records';
import type { BloodGroup } from '@/lib/types';
import { useUser } from '@clerk/clerk-expo';
import { router } from 'expo-router';
import * as React from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const RELATIONSHIP_OPTIONS = [
  'Parent',
  'Mother',
  'Father',
  'Spouse',
  'Partner',
  'Sibling',
  'Brother',
  'Sister',
  'Friend',
  'Guardian',
  'Relative',
  'Caregiver',
];

type Step = 1 | 2 | 3 | 4 | 5 | 6;
const TOTAL_STEPS = 6;

type EmergencyContactDraft = {
  name: string;
  phone: string;
  relationship: string;
};

const STEP_CONTENT: Record<
  Step,
  {
    title: string;
    description: string;
  }
> = {
  1: {
    title: 'Personal Details',
    description: 'Full name and Aadhar number are required.',
  },
  2: {
    title: 'Blood Group',
    description: 'Select your blood type.',
  },
  3: {
    title: 'Allergies',
    description: 'Add each allergy as a separate item.',
  },
  4: {
    title: 'Medical History',
    description: 'Keep key conditions as separate entries.',
  },
  5: {
    title: 'Body Metrics',
    description: 'Add your current height and weight.',
  },
  6: {
    title: 'Emergency Contacts',
    description: 'Add one or more contacts. At least one name and phone is required.',
  },
};

function createContact(): EmergencyContactDraft {
  return { name: '', phone: '', relationship: '' };
}

function cleanListItems(items: string[]) {
  return items.map((item) => item.trim()).filter(Boolean);
}

function toAadharDigits(value: string) {
  return value.replace(/\D/g, '').slice(0, 12);
}

function formatAadhar(value: string) {
  const digits = toAadharDigits(value);
  const p1 = digits.slice(0, 4);
  const p2 = digits.slice(4, 8);
  const p3 = digits.slice(8, 12);
  return [p1, p2, p3].filter(Boolean).join('-');
}

function normalizeContact(contact: EmergencyContactDraft): EmergencyContactDraft {
  return {
    name: contact.name.trim(),
    phone: contact.phone.trim().replace(/\s+/g, ''),
    relationship: contact.relationship.trim(),
  };
}

function isContactComplete(contact: EmergencyContactDraft) {
  return Boolean(contact.name && contact.phone);
}

function dedupeContacts(contacts: EmergencyContactDraft[]) {
  const unique = new Map<string, EmergencyContactDraft>();
  for (const contact of contacts) {
    const key = `${contact.name.trim().toLowerCase()}::${contact.phone.trim().replace(/\s+/g, '')}`;
    if (!unique.has(key)) {
      unique.set(key, contact);
    }
  }
  return [...unique.values()];
}

export default function OnboardingScreen() {
  const { user } = useUser();
  const { refresh, profile, contacts, loading } = useEmergencyData();
  const insets = useSafeAreaInsets();
  const hydratedRef = React.useRef(false);

  const [step, setStep] = React.useState<Step>(1);
  const [saving, setSaving] = React.useState(false);

  const [fullName, setFullName] = React.useState('');
  const [aadharNumber, setAadharNumber] = React.useState('');
  const [phoneNumber, setPhoneNumber] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [bloodGroup, setBloodGroup] = React.useState<BloodGroup | null>(null);
  const [allergies, setAllergies] = React.useState<string[]>(['']);
  const [medicalHistory, setMedicalHistory] = React.useState<string[]>(['']);
  const [heightCm, setHeightCm] = React.useState<number | null>(null);
  const [weightKg, setWeightKg] = React.useState<number | null>(null);
  const [emergencyContacts, setEmergencyContacts] = React.useState<EmergencyContactDraft[]>([
    createContact(),
  ]);
  const [activeRelationshipIndex, setActiveRelationshipIndex] = React.useState<number | null>(null);

  const progressWidth = `${(step / TOTAL_STEPS) * 100}%` as const;
  const currentStepContent = STEP_CONTENT[step];

  React.useEffect(() => {
    if (hydratedRef.current || loading) return;

    if (!profile && contacts.length === 0) {
      if (user?.fullName) {
        setFullName(user.fullName);
      }
      if (user?.phoneNumbers?.[0]?.phoneNumber) {
        setPhoneNumber(user.phoneNumbers[0].phoneNumber);
      }
      hydratedRef.current = true;
      return;
    }

    if (profile) {
      setFullName(profile.data.full_name ?? user?.fullName ?? '');
      setAadharNumber(profile.data.aadhar_number ?? '');
      setPhoneNumber(profile.data.phone_number ?? user?.phoneNumbers?.[0]?.phoneNumber ?? '');
      setAddress(profile.data.address ?? '');
      setBloodGroup(profile.blood_group ?? null);
      setAllergies(profile.data.allergies?.length ? profile.data.allergies : ['']);
      setMedicalHistory(profile.data.medical_history?.length ? profile.data.medical_history : ['']);
      setHeightCm(profile.data.height_cm ?? null);
      setWeightKg(profile.data.weight_kg ?? null);
    } else {
      if (user?.fullName) setFullName(user.fullName);
      if (user?.phoneNumbers?.[0]?.phoneNumber) {
        setPhoneNumber(user.phoneNumbers[0].phoneNumber);
      }
    }

    if (contacts.length > 0) {
      setEmergencyContacts(
        contacts.map((contact) => ({
          name: contact.name,
          phone: contact.phone,
          relationship: contact.relationship,
        }))
      );
    }

    hydratedRef.current = true;
  }, [contacts, loading, profile, user?.fullName, user?.phoneNumbers]);

  function updateListItem(
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    index: number,
    value: string
  ) {
    setter((prev) => prev.map((item, idx) => (idx === index ? value : item)));
  }

  function addListItem(setter: React.Dispatch<React.SetStateAction<string[]>>) {
    setter((prev) => [...prev, '']);
  }

  function removeListItem(setter: React.Dispatch<React.SetStateAction<string[]>>, index: number) {
    setter((prev) => (prev.length === 1 ? [''] : prev.filter((_, idx) => idx !== index)));
  }

  function updateContact(index: number, updates: Partial<EmergencyContactDraft>) {
    setEmergencyContacts((prev) =>
      prev.map((contact, idx) => (idx === index ? { ...contact, ...updates } : contact))
    );
  }

  function addContact() {
    setEmergencyContacts((prev) => [...prev, createContact()]);
  }

  function removeContact(index: number) {
    setEmergencyContacts((prev) => {
      if (prev.length === 1) return [createContact()];
      return prev.filter((_, idx) => idx !== index);
    });
    setActiveRelationshipIndex((prev) => {
      if (prev === null) return null;
      if (prev === index) return null;
      if (prev > index) return prev - 1;
      return prev;
    });
  }

  function getRelationshipSuggestions(value: string) {
    const term = value.trim().toLowerCase();
    const filtered = RELATIONSHIP_OPTIONS.filter((option) => option.toLowerCase().includes(term));
    return (term ? filtered : RELATIONSHIP_OPTIONS).slice(0, 6);
  }

  function hasValidContact() {
    return emergencyContacts.map(normalizeContact).some(isContactComplete);
  }

  function isStepValid(targetStep: Step) {
    if (targetStep === 1) {
      return Boolean(
        fullName.trim() && toAadharDigits(aadharNumber).length === 12 && phoneNumber.trim()
      );
    }
    if (targetStep === 2) return Boolean(bloodGroup);
    if (targetStep === 5) {
      return Boolean(heightCm && weightKg);
    }
    if (targetStep === 6) return hasValidContact();
    return true;
  }

  function nextStep() {
    if (!isStepValid(step)) return;
    setStep((prev) => (prev < TOTAL_STEPS ? ((prev + 1) as Step) : prev));
  }

  function previousStep() {
    setStep((prev) => (prev > 1 ? ((prev - 1) as Step) : prev));
  }

  async function finishOnboarding() {
    if (!user?.id) return;
    if (!fullName.trim() || toAadharDigits(aadharNumber).length !== 12 || !phoneNumber.trim()) return;
    if (!hasValidContact()) return;
    if (!heightCm || !weightKg) return;

    setSaving(true);

    try {
      const cleanedAllergies = cleanListItems(allergies);
      const cleanedMedicalHistory = cleanListItems(medicalHistory);
      const cleanedContacts = emergencyContacts
        .map(normalizeContact)
        .filter((contact) => contact.name && contact.phone);
      const uniqueContacts = dedupeContacts(cleanedContacts);

      await upsertProfile(user.id, bloodGroup, {
        full_name: fullName.trim(),
        aadhar_number: formatAadhar(aadharNumber),
        phone_number: phoneNumber.trim(),
        address: address.trim() || null,
        allergies: cleanedAllergies,
        medical_history: cleanedMedicalHistory,
        height_cm: heightCm,
        weight_kg: weightKg,
      });

      for (const contact of uniqueContacts) {
        await addEmergencyContact({
          user_id: user.id,
          name: contact.name,
          phone: contact.phone,
          relationship: contact.relationship || 'Emergency contact',
        });
      }

      await refresh();
      router.replace('/(tabs)');
    } catch (error) {
      console.error(error);
    } finally {
      setSaving(false);
    }
  }

  const canContinue = isStepValid(step);
  const canFinish = !saving && hasValidContact();

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-5 pb-52 pt-12"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View className="gap-8">
          <View className="gap-1">
            <Text
              className="text-4xl font-semibold text-foreground"
              style={{ fontFamily: APP_FONTS.semibold }}>
              {currentStepContent.title}
            </Text>

            <Text className="mb-4 text-sm leading-6 text-muted-foreground">
              {currentStepContent.description}
            </Text>

            <View className="h-1 overflow-hidden rounded-full bg-muted/70">
              <View className="h-1 rounded-full bg-signature" style={{ width: progressWidth }} />
            </View>
          </View>

          {step === 1 ? (
            <PersonalDetailsStep
              fullName={fullName}
              aadharNumber={aadharNumber}
              phoneNumber={phoneNumber}
              address={address}
              onChangeFullName={setFullName}
              onChangeAadharNumber={setAadharNumber}
              onChangePhoneNumber={setPhoneNumber}
              onChangeAddress={setAddress}
            />
          ) : null}

          {step === 2 ? <BloodGroupStep bloodGroup={bloodGroup} onSelect={setBloodGroup} /> : null}

          {step === 3 ? (
            <EditableListStep
              items={allergies}
              labelPrefix="Allergy"
              onChangeItem={(index, value) => updateListItem(setAllergies, index, value)}
              onAddItem={() => addListItem(setAllergies)}
              onRemoveItem={(index) => removeListItem(setAllergies, index)}
            />
          ) : null}

          {step === 4 ? (
            <EditableListStep
              items={medicalHistory}
              labelPrefix="Condition"
              onChangeItem={(index, value) => updateListItem(setMedicalHistory, index, value)}
              onAddItem={() => addListItem(setMedicalHistory)}
              onRemoveItem={(index) => removeListItem(setMedicalHistory, index)}
            />
          ) : null}

          {step === 5 ? (
            <BodyMetricsStep
              heightCm={heightCm}
              weightKg={weightKg}
              onChangeHeight={setHeightCm}
              onChangeWeight={setWeightKg}
            />
          ) : null}

          {step === 6 ? (
            <EmergencyContactsStep
              contacts={emergencyContacts}
              activeRelationshipIndex={activeRelationshipIndex}
              onFocusRelationship={(index) => setActiveRelationshipIndex(index)}
              onCloseRelationshipSuggestions={() => setActiveRelationshipIndex(null)}
              getSuggestions={getRelationshipSuggestions}
              onChangeContact={updateContact}
              onAddContact={addContact}
              onRemoveContact={removeContact}
            />
          ) : null}
        </View>
      </ScrollView>

      <View
        style={{ paddingBottom: Math.max(insets.bottom, 12) }}
        className="absolute inset-x-0 bottom-1 flex items-center justify-center px-4 pt-3">
        <View className="flex-row gap-2">
          {step > 1 ? (
            <Button
              variant="outline"
              className="h-12 max-w-[120px] flex-1 rounded-full"
              onPress={previousStep}>
              <Text className="text-lg">Back</Text>
            </Button>
          ) : null}

          {step < TOTAL_STEPS ? (
            <Button
              className="h-12 rounded-2xl bg-signature px-16 active:bg-signature/80"
              onPress={nextStep}
              disabled={!canContinue}>
              <Text className="text-lg font-semibold text-background">Continue</Text>
            </Button>
          ) : (
            <Button
              className="h-12 rounded-2xl bg-signature px-16 active:bg-signature/80"
              onPress={finishOnboarding}
              disabled={!canFinish}>
              <Text className="text-lg font-semibold text-background">
                {saving ? 'Saving...' : 'Finish setup'}
              </Text>
            </Button>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

function PersonalDetailsStep({
  fullName,
  aadharNumber,
  phoneNumber,
  address,
  onChangeFullName,
  onChangeAadharNumber,
  onChangePhoneNumber,
  onChangeAddress,
}: {
  fullName: string;
  aadharNumber: string;
  phoneNumber: string;
  address: string;
  onChangeFullName: (value: string) => void;
  onChangeAadharNumber: (value: string) => void;
  onChangePhoneNumber: (value: string) => void;
  onChangeAddress: (value: string) => void;
}) {
  const aadharRef1 = React.useRef<TextInput>(null);
  const aadharRef2 = React.useRef<TextInput>(null);
  const aadharRef3 = React.useRef<TextInput>(null);
  const aadharDigits = toAadharDigits(aadharNumber);
  const aadharChunks = [
    aadharDigits.slice(0, 4),
    aadharDigits.slice(4, 8),
    aadharDigits.slice(8, 12),
  ];
  const refs = [aadharRef1, aadharRef2, aadharRef3] as const;

  function setDigits(nextDigits: string) {
    onChangeAadharNumber(toAadharDigits(nextDigits));
  }

  function handleChunkChange(index: number, value: string) {
    const digits = toAadharDigits(value);

    if (digits.length > 4) {
      const merged = [...aadharChunks];
      const concatenated = (aadharChunks.join('') + digits).slice(0, 12);
      merged[0] = concatenated.slice(0, 4);
      merged[1] = concatenated.slice(4, 8);
      merged[2] = concatenated.slice(8, 12);
      setDigits(merged.join(''));
      const focusIndex = Math.min(Math.floor(concatenated.length / 4), 2);
      refs[focusIndex].current?.focus();
      return;
    }

    const next = [...aadharChunks];
    next[index] = digits;
    setDigits(next.join(''));

    if (digits.length === 4 && index < 2) {
      refs[index + 1].current?.focus();
    }
  }

  function handleChunkKeyPress(index: number, e: { nativeEvent: { key: string } }) {
    if (e.nativeEvent.key === 'Backspace' && !aadharChunks[index] && index > 0) {
      refs[index - 1].current?.focus();
    }
  }

  return (
    <View className="gap-3">
      <Input value={fullName} onChangeText={onChangeFullName} placeholder="Full name" />

      <View className="gap-1.5">
        <Text className="text-xs text-muted-foreground">Aadhar Number</Text>
        <View className="">
          <View className="flex-row items-center justify-between gap-2">
            <Input
              ref={aadharRef1}
              value={aadharChunks[0]}
              onChangeText={(value) => handleChunkChange(0, value)}
              onKeyPress={(e) => handleChunkKeyPress(0, e)}
              keyboardType="number-pad"
              maxLength={4}
              placeholder="XXXX"
              className="flex-1 rounded-l-2xl rounded-r-md bg-background text-center font-mono"
            />
            <Input
              ref={aadharRef2}
              value={aadharChunks[1]}
              onChangeText={(value) => handleChunkChange(1, value)}
              onKeyPress={(e) => handleChunkKeyPress(1, e)}
              keyboardType="number-pad"
              maxLength={4}
              placeholder="XXXX"
              className="flex-1 rounded-md bg-background text-center font-mono"
            />
            <Input
              ref={aadharRef3}
              value={aadharChunks[2]}
              onChangeText={(value) => handleChunkChange(2, value)}
              onKeyPress={(e) => handleChunkKeyPress(2, e)}
              keyboardType="number-pad"
              maxLength={4}
              placeholder="XXXX"
              className="flex-1 rounded-l-md rounded-r-2xl bg-background text-center font-mono"
            />
          </View>
        </View>
      </View>

      <Input
        value={phoneNumber}
        onChangeText={onChangePhoneNumber}
        placeholder="Phone number"
        keyboardType="phone-pad"
      />

      <Input
        value={address}
        onChangeText={onChangeAddress}
        placeholder="Address (optional)"
        multiline
        numberOfLines={4}
        textAlignVertical="top"
        className="h-28 py-3"
      />
    </View>
  );
}

function BloodGroupStep({
  bloodGroup,
  onSelect,
}: {
  bloodGroup: BloodGroup | null;
  onSelect: (group: BloodGroup) => void;
}) {
  return (
    <View className="flex-row flex-wrap gap-3">
      {BLOOD_GROUPS.map((group) => {
        const active = group === bloodGroup;
        return (
          <Pressable
            key={group}
            onPress={() => onSelect(group)}
            className={`min-w-[22%] items-center rounded-2xl border px-4 py-3 ${
              active ? 'border-signature bg-signature' : 'border-border/70 bg-card/70'
            }`}>
            <Text
              className={`text-base font-semibold ${active ? 'text-white' : 'text-foreground'}`}>
              {group}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function BodyMetricsStep({
  heightCm,
  weightKg,
  onChangeHeight,
  onChangeWeight,
}: {
  heightCm: number | null;
  weightKg: number | null;
  onChangeHeight: (value: number | null) => void;
  onChangeWeight: (value: number | null) => void;
}) {
  return (
    <View className="gap-3">
      <MetricStepper
        label="Height"
        unit="cm"
        value={heightCm}
        min={120}
        max={230}
        step={1}
        onChange={onChangeHeight}
      />
      <MetricStepper
        label="Weight"
        unit="kg"
        value={weightKg}
        min={25}
        max={220}
        step={1}
        onChange={onChangeWeight}
      />
    </View>
  );
}

function MetricStepper({
  label,
  unit,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  unit: string;
  value: number | null;
  min: number;
  max: number;
  step: number;
  onChange: (next: number | null) => void;
}) {
  const [editing, setEditing] = React.useState(false);
  const [draftValue, setDraftValue] = React.useState(value === null ? '' : String(value));
  const inputRef = React.useRef<TextInput>(null);

  React.useEffect(() => {
    if (!editing) {
      setDraftValue(value === null ? '' : String(value));
    }
  }, [value, editing]);

  const canDecrease = value !== null && value > min;
  const canIncrease = value === null || value < max;

  function decrease() {
    if (value === null) {
      onChange(min);
      return;
    }
    onChange(Math.max(min, value - step));
  }

  function increase() {
    if (value === null) {
      onChange(min);
      return;
    }
    onChange(Math.min(max, value + step));
  }

  function startEditing() {
    setEditing(true);
    setDraftValue(value === null ? '' : String(value));
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function commitEdit() {
    const normalized = draftValue.replace(/[^0-9]/g, '');
    if (!normalized) {
      setEditing(false);
      return;
    }
    const next = Number(normalized);
    if (!Number.isNaN(next)) {
      onChange(Math.min(max, Math.max(min, next)));
    }
    setEditing(false);
  }

  return (
    <View className="rounded-2xl border border-border/70 bg-card/70 px-4 py-4">
      <View className="mb-3 flex-row items-center justify-between">
        <Text className="text-sm font-semibold text-foreground">{label}</Text>
        {/*<Text className="text-xs text-muted-foreground">
          {min}-{max} {unit}
        </Text>*/}
      </View>

      <View className="flex-row items-center justify-center">
        {/*<Pressable
          onPress={decrease}
          disabled={!canDecrease}
          className={`h-11 w-11 items-center justify-center rounded-full border ${
            canDecrease ? 'border-border bg-muted/50' : 'border-border/50 bg-muted/20'
          }`}>
          <Text className={`${canDecrease ? 'text-foreground' : 'text-muted-foreground/60'}`}>
            -
          </Text>
        </Pressable>*/}

        <View className="items-center">
          {editing ? (
            <Input
              ref={inputRef}
              value={draftValue}
              onChangeText={(text) => setDraftValue(text)}
              keyboardType="number-pad"
              onBlur={commitEdit}
              onSubmitEditing={commitEdit}
              className="font-semibold! border-0 text-3xl text-foreground shadow-none"
            />
          ) : (
            <Pressable onPress={startEditing} className="items-center px-3 py-1">
              <Text className="text-3xl font-semibold text-foreground">
                {value === null ? '--' : value}
              </Text>
            </Pressable>
          )}
          <Text className="text-sm text-muted-foreground">{unit}</Text>
        </View>

        {/*<Pressable
          onPress={increase}
          disabled={!canIncrease}
          className={`h-11 w-11 items-center justify-center rounded-full border ${
            canIncrease ? 'border-signature/50 bg-signature/10' : 'border-border/50 bg-muted/20'
          }`}>
          <Text className={`${canIncrease ? 'text-signature' : 'text-muted-foreground/60'}`}>
            +
          </Text>
        </Pressable>*/}
      </View>
    </View>
  );
}

function EditableListStep({
  items,
  labelPrefix,
  onChangeItem,
  onAddItem,
  onRemoveItem,
}: {
  items: string[];
  labelPrefix: string;
  onChangeItem: (index: number, value: string) => void;
  onAddItem: () => void;
  onRemoveItem: (index: number) => void;
}) {
  return (
    <View className="overflow-hidden rounded-2xl border border-border/70 bg-card/70">
      <View className="flex-row items-center border-b border-border/60 bg-muted/30 px-4 py-2.5">
        <Text className="flex-1 text-xs font-semibold text-muted-foreground">{labelPrefix}</Text>
      </View>

      {items.map((item, index) => (
        <View
          key={`${labelPrefix}-${index}`}
          className="flex-row items-center border-b border-border/50 bg-background/60 px-3">
          <TextInput
            value={item}
            onChangeText={(value) => onChangeItem(index, value)}
            placeholder={`${labelPrefix} ${index + 1}`}
            className="flex-1 px-0 py-2 text-foreground"
            placeholderTextColor="rgba(120,120,120,0.8)"
            style={{ fontFamily: APP_FONTS.regular }}
          />
          <Pressable onPress={() => onRemoveItem(index)} className="ml-2 rounded-xl px-3 py-1.5">
            <Text className="text-xs text-signature opacity-80">X</Text>
          </Pressable>
        </View>
      ))}

      <Pressable onPress={onAddItem} className="bg-muted/45 px-4 py-3">
        <Text className="text-sm font-semibold text-signature">+ Add item</Text>
      </Pressable>
    </View>
  );
}

function EmergencyContactsStep({
  contacts,
  activeRelationshipIndex,
  onFocusRelationship,
  onCloseRelationshipSuggestions,
  getSuggestions,
  onChangeContact,
  onAddContact,
  onRemoveContact,
}: {
  contacts: EmergencyContactDraft[];
  activeRelationshipIndex: number | null;
  onFocusRelationship: (index: number) => void;
  onCloseRelationshipSuggestions: () => void;
  getSuggestions: (value: string) => string[];
  onChangeContact: (index: number, updates: Partial<EmergencyContactDraft>) => void;
  onAddContact: () => void;
  onRemoveContact: (index: number) => void;
}) {
  return (
    <View className="gap-4">
      {contacts.map((contact, index) => {
        const suggestions = getSuggestions(contact.relationship);
        const showSuggestions = activeRelationshipIndex === index;

        return (
          <View key={`contact-${index}`} className="gap-3 rounded-2xl border border-border/70 p-3">
            <View className="flex-row items-center justify-between">
              <Text className="text-sm font-semibold text-foreground">Contact {index + 1}</Text>
              <Pressable
                onPress={() => onRemoveContact(index)}
                className="rounded-lg px-2.5 py-1.5"
                disabled={contacts.length === 1}>
                <Text
                  className={`text-xs ${
                    contacts.length === 1 ? 'text-muted-foreground/50' : 'text-signature'
                  }`}>
                  Remove
                </Text>
              </Pressable>
            </View>

            <Input
              value={contact.name}
              onChangeText={(name) => onChangeContact(index, { name })}
              onFocus={onCloseRelationshipSuggestions}
              placeholder="Full name"
            />

            <Input
              value={contact.phone}
              onChangeText={(phone) => onChangeContact(index, { phone })}
              onFocus={onCloseRelationshipSuggestions}
              placeholder="Phone number"
              keyboardType="phone-pad"
            />

            <View className="relative gap-2">
              <Input
                className={`${showSuggestions ? 'rounded-b-none border-b-0' : ''}`}
                value={contact.relationship}
                onChangeText={(relationship) => {
                  onChangeContact(index, { relationship });
                  onFocusRelationship(index);
                }}
                onFocus={() => onFocusRelationship(index)}
                onBlur={() => {
                  setTimeout(() => onCloseRelationshipSuggestions(), 120);
                }}
                placeholder="Relationship (e.g. Parent, Spouse)"
              />

              {showSuggestions ? (
                <View className="absolute top-10 z-10 w-full overflow-hidden rounded-b-2xl border border-border/70 bg-card">
                  {suggestions.map((item) => (
                    <Pressable
                      key={`${index}-${item}`}
                      className="border-b border-border/40 px-3 py-3 last:border-b-0"
                      onPress={() => {
                        onChangeContact(index, { relationship: item });
                        onCloseRelationshipSuggestions();
                      }}>
                      <Text className="text-sm text-foreground">{item}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          </View>
        );
      })}

      <Pressable
        onPress={onAddContact}
        className="items-center rounded-2xl border border-dashed border-signature/60 bg-signature/10 px-4 py-3">
        <Text className="text-sm font-semibold text-signature">+ Add another contact</Text>
      </Pressable>
    </View>
  );
}
