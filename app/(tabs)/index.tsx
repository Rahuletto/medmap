import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import type { Vital, VitalType } from '@/lib/types';
import { addVital, getLatestVitals } from '@/lib/vitals';
import { useUser } from '@clerk/clerk-expo';
import { useRouter } from 'expo-router';
import {
  CalendarClockIcon,
  CheckIcon,
  FlameIcon,
  FootprintsIcon,
  HeartPulseIcon,
  MoonStarIcon,
  PillIcon,
  PlusIcon,
  ScaleIcon,
  SunIcon,
  XIcon,
} from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const VITAL_CONFIG = {
  bpm: {
    label: 'Heart Rate',
    unit: 'bpm',
    icon: HeartPulseIcon,
    placeholder: '72',
    cardClassName: 'bg-teal-700',
  },
  weight: {
    label: 'Current Weight',
    unit: 'kg',
    icon: ScaleIcon,
    placeholder: '70',
    cardClassName: 'bg-zinc-900 dark:bg-zinc-800',
  },
  calories: {
    label: 'Calories',
    unit: 'kcal',
    icon: FlameIcon,
    placeholder: '2000',
    cardClassName: 'bg-signature',
  },
  steps: {
    label: 'Steps',
    unit: 'steps',
    icon: FootprintsIcon,
    placeholder: '10000',
    cardClassName: 'bg-sky-400',
  },
} as const;

type MedicationPeriod = 'Morning' | 'Evening' | 'Night';

type MedicationTask = {
  id: string;
  name: string;
  dose: string;
  period: MedicationPeriod;
  taken: boolean;
};

const MEDICATION_TASKS_INITIAL: MedicationTask[] = [
  { id: 'm1', name: 'Metformin', dose: '500 mg', period: 'Morning', taken: false },
  { id: 'm2', name: 'Vitamin D3', dose: '1000 IU', period: 'Morning', taken: true },
  { id: 'm3', name: 'Omega 3', dose: '1 capsule', period: 'Evening', taken: false },
  { id: 'm4', name: 'Atorvastatin', dose: '20 mg', period: 'Night', taken: false },
  { id: 'm5', name: 'Magnesium', dose: '250 mg', period: 'Night', taken: true },
];

const PERIODS: MedicationPeriod[] = ['Morning', 'Evening', 'Night'];

function getCurrentPeriod(): MedicationPeriod {
  const hour = new Date().getHours();
  if (hour < 12) return 'Morning';
  if (hour < 18) return 'Evening';
  return 'Night';
}

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useUser();
  const { colorScheme, toggleColorScheme } = useColorScheme();
  const [vitals, setVitals] = React.useState<Record<VitalType, Vital | null>>({
    bpm: null,
    weight: null,
    calories: null,
    steps: null,
  });
  const [activeShelf, setActiveShelf] = React.useState<'vital' | 'medication' | null>(null);
  const [activeVitalType, setActiveVitalType] = React.useState<VitalType>('bpm');
  const [inputValue, setInputValue] = React.useState('');
  const [medicationName, setMedicationName] = React.useState('');
  const [medicationDose, setMedicationDose] = React.useState('');
  const [medicationPeriod, setMedicationPeriod] =
    React.useState<MedicationPeriod>(getCurrentPeriod());
  const [saving, setSaving] = React.useState(false);
  const [currentPeriod, setCurrentPeriod] = React.useState<MedicationPeriod>(getCurrentPeriod());
  const [selectedPeriod, setSelectedPeriod] = React.useState<MedicationPeriod>(getCurrentPeriod());
  const [tasks, setTasks] = React.useState(MEDICATION_TASKS_INITIAL);
  const userId = user?.id;

  React.useEffect(() => {
    if (userId) {
      getLatestVitals(userId).then(setVitals).catch(console.error);
    }
  }, [userId]);

  React.useEffect(() => {
    setCurrentPeriod(getCurrentPeriod());
    const timer = setInterval(() => {
      setCurrentPeriod(getCurrentPeriod());
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  function openVitalShelf(type: VitalType) {
    setActiveVitalType(type);
    setInputValue('');
    setActiveShelf('vital');
  }

  function openMedicationShelf() {
    setMedicationName('');
    setMedicationDose('');
    setMedicationPeriod(selectedPeriod);
    setActiveShelf('medication');
  }

  function closeShelf() {
    setActiveShelf(null);
    setInputValue('');
    setMedicationName('');
    setMedicationDose('');
  }

  async function handleSaveVital() {
    if (!userId || !inputValue.trim()) return;
    setSaving(true);
    try {
      await addVital({ user_id: userId, type: activeVitalType, value: parseFloat(inputValue) });
      const updated = await getLatestVitals(userId);
      setVitals(updated);
      closeShelf();
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  function handleAddMedication() {
    const name = medicationName.trim();
    const dose = medicationDose.trim();
    if (!name || !dose) return;

    setTasks((prev) => [
      {
        id: `m-${Date.now()}`,
        name,
        dose,
        period: medicationPeriod,
        taken: false,
      },
      ...prev,
    ]);
    closeShelf();
  }

  function formatValue(vital: Vital | null): string {
    if (!vital) return '--';
    return vital.value >= 1000 ? vital.value.toLocaleString() : String(vital.value);
  }

  function toggleTask(id: string) {
    setTasks((prev) =>
      prev.map((task) => (task.id === id ? { ...task, taken: !task.taken } : task))
    );
  }
  const selectedPeriodTasks = tasks.filter((task) => task.period === selectedPeriod);
  const selectedPeriodDone = selectedPeriodTasks.filter((task) => task.taken).length;

  return (
    <>
      <SafeAreaView className="flex-1 bg-background" edges={['top']}>
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-5 px-4 pb-32 pt-6"
          showsVerticalScrollIndicator={false}>
          <View className="flex-row items-center justify-between">
            <View className="gap-1">
              <Text className="text-3xl font-bold">Hello, {user?.firstName ?? 'there'}</Text>
              <Text className="text-sm text-muted-foreground">
                Let&apos;s keep your routine on track.
              </Text>
            </View>
            <Button
              onPress={toggleColorScheme}
              size="icon"
              variant="ghost"
              className="rounded-full">
              <Icon as={colorScheme === 'dark' ? MoonStarIcon : SunIcon} className="size-5" />
            </Button>
          </View>

          <View className="gap-3">
            <View className="flex-row gap-3">
              <Pressable className="flex-[1.35]" onPress={() => openVitalShelf('weight')}>
                <View
                  className={`min-h-52 justify-between rounded-3xl p-5 ${VITAL_CONFIG.weight.cardClassName}`}>
                  <View className="flex-row items-center justify-between">
                    <Text className="text-sm text-white/85">{VITAL_CONFIG.weight.label}</Text>
                    <Icon as={ScaleIcon} className="size-4 text-white" />
                  </View>
                  <View>
                    <Text className="text-5xl font-bold text-white">
                      {formatValue(vitals.weight)}
                    </Text>
                    <Text className="text-xs text-white/75">{VITAL_CONFIG.weight.unit}</Text>
                  </View>
                </View>
              </Pressable>

              <View className="flex-1 gap-3">
                <Pressable onPress={() => openVitalShelf('calories')}>
                  <View
                    className={`min-h-24 justify-between rounded-3xl p-4 ${VITAL_CONFIG.calories.cardClassName}`}>
                    <View className="flex-row items-center justify-between">
                      <Text className="text-sm text-fuchsia-100">
                        {VITAL_CONFIG.calories.label}
                      </Text>
                      <Icon as={FlameIcon} className="size-4 text-white" />
                    </View>
                    <Text className="text-3xl font-bold text-white">
                      {formatValue(vitals.calories)}
                    </Text>
                  </View>
                </Pressable>

                <Pressable onPress={() => openVitalShelf('bpm')}>
                  <View
                    className={`min-h-24 justify-between rounded-3xl p-4 ${VITAL_CONFIG.bpm.cardClassName}`}>
                    <View className="flex-row items-center justify-between">
                      <Text className="text-sm text-white/90">{VITAL_CONFIG.bpm.label}</Text>
                      <Icon as={HeartPulseIcon} className="size-4 text-white" />
                    </View>
                    <Text className="text-3xl font-bold text-white">{formatValue(vitals.bpm)}</Text>
                  </View>
                </Pressable>
              </View>
            </View>

            <View className="flex-row gap-3">
              <Pressable className="flex-1" onPress={() => openVitalShelf('steps')}>
                <View
                  className={`min-h-28 justify-between rounded-3xl p-4 ${VITAL_CONFIG.steps.cardClassName}`}>
                  <Text className="text-sm text-sky-950/80">{VITAL_CONFIG.steps.label}</Text>
                  <View className="flex-row items-end justify-between">
                    <Text className="text-3xl font-bold text-sky-950">
                      {formatValue(vitals.steps)}
                    </Text>
                    <Text className="text-xs text-sky-950/70">steps</Text>
                  </View>
                </View>
              </Pressable>

              <Pressable className="flex-1" onPress={() => openVitalShelf('bpm')}>
                <View className="min-h-28 justify-between rounded-3xl border border-border bg-card p-4">
                  <View className="size-10 items-center justify-center rounded-xl bg-emerald-500/15">
                    <Icon as={PlusIcon} className="size-5 text-emerald-500" />
                  </View>
                  <View>
                    <Text className="text-sm font-semibold">Record Vitals</Text>
                    <Text className="text-xs text-muted-foreground">Tap to log new values</Text>
                  </View>
                </View>
              </Pressable>
            </View>
            <View className="flex-row gap-2">
              <Button
                variant="outline"
                className="flex-1 rounded-full"
                onPress={() => openVitalShelf('calories')}>
                <Text>Add calorie</Text>
              </Button>
              <Button
                variant="outline"
                className="flex-1 rounded-full"
                onPress={() => openVitalShelf('bpm')}>
                <Text>Add heart rate</Text>
              </Button>
              <Button
                variant="outline"
                className="flex-1 rounded-full"
                onPress={() => openVitalShelf('steps')}>
                <Text>Add steps</Text>
              </Button>
            </View>
          </View>

          <View className="gap-3">
            <Text className="text-lg font-semibold">Quick Links</Text>
            <View className="flex-row gap-3">
              <Pressable className="flex-1" onPress={() => router.push('/(tabs)/records')}>
                <View className="rounded-2xl border border-border bg-card p-4">
                  <View className="size-10 items-center justify-center rounded-xl bg-sky-500/15">
                    <Icon as={CalendarClockIcon} className="size-5 text-sky-500" />
                  </View>
                  <Text className="mt-3 text-sm font-semibold">Doctor Visits</Text>
                  <Text className="text-xs text-muted-foreground">Upcoming and past records</Text>
                </View>
              </Pressable>

              <Pressable className="flex-1" onPress={() => openVitalShelf('bpm')}>
                <View className="rounded-2xl border border-border bg-card p-4">
                  <View className="size-10 items-center justify-center rounded-xl bg-emerald-500/15">
                    <Icon as={PlusIcon} className="size-5 text-emerald-500" />
                  </View>
                  <Text className="mt-3 text-sm font-semibold">Record Vitals</Text>
                  <Text className="text-xs text-muted-foreground">Add measurements quickly</Text>
                </View>
              </Pressable>
            </View>
          </View>

          <View className="gap-3">
            <View className="flex-row items-center justify-between">
              <Pressable onPress={openMedicationShelf}>
                <Text className="text-lg font-semibold">Medication Checklist</Text>
              </Pressable>
              <Button
                variant="outline"
                size="icon"
                className="rounded-full border-0 border-none shadow-none"
                onPress={openMedicationShelf}>
                <Icon as={PlusIcon} className="size-6" />
              </Button>
            </View>

            <View className="rounded-3xl border border-border bg-card p-4">
              <View className="mb-4 flex-row gap-2">
                {PERIODS.map((entry) => {
                  const isSelected = entry === selectedPeriod;
                  const isCurrent = entry === currentPeriod;
                  return (
                    <Pressable
                      key={entry}
                      onPress={() => setSelectedPeriod(entry)}
                      className={`rounded-full border px-4 py-2 ${
                        isSelected ? 'border-foreground bg-foreground' : 'border-border bg-muted'
                      }`}>
                      <Text
                        className={`text-xs font-semibold ${isSelected ? 'text-background' : 'text-foreground'}`}>
                        {entry}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View className="mb-2">
                <Text className="text-xs text-muted-foreground">
                  {selectedPeriodDone}/{selectedPeriodTasks.length} completed in {selectedPeriod}
                </Text>
              </View>

              <View className="gap-2">
                {selectedPeriodTasks.map((task) => (
                  <Pressable
                    key={task.id}
                    onPress={() => toggleTask(task.id)}
                    className={`rounded-xl border px-3 py-2.5 ${
                      task.taken
                        ? 'border-emerald-400/40 bg-emerald-500/10'
                        : 'border-border bg-background'
                    }`}>
                    <View className="flex-row items-center justify-between gap-3">
                      <View className="flex-1">
                        <Text className="text-sm font-semibold">{task.name}</Text>
                        <Text className="text-xs text-muted-foreground">{task.dose}</Text>
                      </View>

                      <View
                        className={`flex-row items-center gap-1 rounded-full px-2.5 py-1 ${
                          task.taken ? 'bg-emerald-500/20' : 'bg-zinc-500/15 dark:bg-zinc-400/15'
                        }`}>
                        {task.taken ? (
                          <Icon as={CheckIcon} className="size-3.5 text-emerald-500" />
                        ) : null}
                        <Text
                          className={`text-xs font-medium ${
                            task.taken
                              ? 'text-emerald-600 dark:text-emerald-300'
                              : 'text-muted-foreground'
                          }`}>
                          {task.taken ? 'Taken' : 'Pending'}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>

      <Modal
        visible={activeShelf !== null}
        transparent
        animationType="slide"
        onRequestClose={closeShelf}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          className="flex-1 justify-end">
          <Pressable className="flex-1" onPress={closeShelf} />
          <View className="rounded-t-3xl border-t border-border bg-background px-5 pb-10 pt-6">
            <View className="mb-6 flex-row items-center justify-between">
              <Text className="text-lg font-semibold">
                {activeShelf === 'vital'
                  ? `Record ${VITAL_CONFIG[activeVitalType].label}`
                  : 'Add Medication'}
              </Text>
              <Button variant="ghost" size="icon" className="rounded-full" onPress={closeShelf}>
                <Icon as={XIcon} className="size-5" />
              </Button>
            </View>
            {activeShelf === 'vital' ? (
              <>
                <View className="mb-5 gap-2">
                  <Text className="text-sm text-muted-foreground">
                    Value ({VITAL_CONFIG[activeVitalType].unit})
                  </Text>
                  <Input
                    value={inputValue}
                    onChangeText={setInputValue}
                    placeholder={VITAL_CONFIG[activeVitalType].placeholder}
                    keyboardType="numeric"
                    autoFocus
                  />
                </View>
                <Button onPress={handleSaveVital} disabled={saving || !inputValue.trim()}>
                  <Text>{saving ? 'Saving...' : 'Save'}</Text>
                </Button>
              </>
            ) : null}

            {activeShelf === 'medication' ? (
              <View className="gap-4">
                <View className="gap-2">
                  <Text className="text-sm text-muted-foreground">Medication name</Text>
                  <Input
                    value={medicationName}
                    onChangeText={setMedicationName}
                    placeholder="Metformin"
                    autoFocus
                  />
                </View>
                <View className="gap-2">
                  <Text className="text-sm text-muted-foreground">Dose</Text>
                  <Input
                    value={medicationDose}
                    onChangeText={setMedicationDose}
                    placeholder="500 mg"
                  />
                </View>
                <View className="gap-2">
                  <Text className="text-sm text-muted-foreground">Period</Text>
                  <View className="flex-row gap-2">
                    {PERIODS.map((entry) => (
                      <Pressable
                        key={`shelf-${entry}`}
                        onPress={() => setMedicationPeriod(entry)}
                        className={`rounded-full border px-4 py-2 ${
                          medicationPeriod === entry
                            ? 'border-foreground bg-foreground'
                            : 'border-border bg-muted'
                        }`}>
                        <Text
                          className={`text-xs font-semibold ${
                            medicationPeriod === entry ? 'text-background' : 'text-foreground'
                          }`}>
                          {entry}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
                <Button
                  onPress={handleAddMedication}
                  disabled={!medicationName.trim() || !medicationDose.trim()}>
                  <View className="flex-row items-center gap-2">
                    <Text>Add medication</Text>
                  </View>
                </Button>
              </View>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
