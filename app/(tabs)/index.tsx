import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { useEmergencyData } from '@/lib/emergency-data-context';
import { APP_FONTS } from '@/lib/fonts';
import {
  addMedication,
  getDoctorVisits,
  getMedicationChecklist,
  setMedicationTaken,
} from '@/lib/medical-records';
import type {
  MedicationChecklistItem,
  MedicationChecklistPeriod,
  Vital,
  VitalType,
} from '@/lib/types';
import { addVital, getLatestVitals } from '@/lib/vitals';
import { useUser } from '@clerk/clerk-expo';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  CalendarClockIcon,
  ChartNoAxesCombinedIcon,
  CheckIcon,
  FlameIcon,
  FootprintsIcon,
  HeartPulseIcon,
  MessageCircleIcon,
  MoonStarIcon,
  PlusIcon,
  ScaleIcon,
  SunIcon,
  UserRoundIcon,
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

const PERIODS: MedicationChecklistPeriod[] = ['Morning', 'Evening', 'Night'];

function getCurrentPeriod(): MedicationChecklistPeriod {
  const hour = new Date().getHours();
  if (hour < 12) return 'Morning';
  if (hour < 18) return 'Evening';
  return 'Night';
}

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useUser();
  const { profile } = useEmergencyData();
  const { colorScheme, toggleColorScheme } = useColorScheme();
  const userId = user?.id;

  const [vitals, setVitals] = React.useState<Record<VitalType, Vital | null>>({
    bpm: null,
    weight: null,
    calories: null,
    steps: null,
  });
  const [tasks, setTasks] = React.useState<MedicationChecklistItem[]>([]);
  const [checklistError, setChecklistError] = React.useState<string | null>(null);
  const [activeShelf, setActiveShelf] = React.useState<'vital' | 'medication' | null>(null);
  const [activeVitalType, setActiveVitalType] = React.useState<Exclude<VitalType, 'weight'>>('bpm');
  const [inputValue, setInputValue] = React.useState('');
  const [medicationName, setMedicationName] = React.useState('');
  const [medicationDose, setMedicationDose] = React.useState('');
  const [medicationDiagnosis, setMedicationDiagnosis] = React.useState('');
  const [diagnosisOptions, setDiagnosisOptions] = React.useState<string[]>([]);
  const [medicationPeriod, setMedicationPeriod] =
    React.useState<MedicationChecklistPeriod>(getCurrentPeriod());
  const [saving, setSaving] = React.useState(false);
  const [currentPeriod, setCurrentPeriod] =
    React.useState<MedicationChecklistPeriod>(getCurrentPeriod());
  const [selectedPeriod, setSelectedPeriod] =
    React.useState<MedicationChecklistPeriod>(getCurrentPeriod());
  const [togglingMedicationId, setTogglingMedicationId] = React.useState<string | null>(null);

  const refreshVitals = React.useCallback(async () => {
    if (!userId) return;
    const nextVitals = await getLatestVitals(userId);
    setVitals(nextVitals);
  }, [userId]);

  const refreshChecklist = React.useCallback(async () => {
    if (!userId) return;
    try {
      setChecklistError(null);
      const result = await getMedicationChecklist(userId, getTodayDateString());
      setTasks(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setChecklistError(message);
      setTasks([]);
    }
  }, [userId]);

  const refreshDiagnosisOptions = React.useCallback(async () => {
    if (!userId) {
      setDiagnosisOptions([]);
      setMedicationDiagnosis('');
      return;
    }

    try {
      const visits = await getDoctorVisits(userId);
      const unique = new Set<string>();
      for (const visit of visits) {
        const diagnosis = visit.data.diagnosis?.trim();
        if (diagnosis) unique.add(diagnosis);
      }

      const nextOptions = [...unique];
      setDiagnosisOptions(nextOptions);
      setMedicationDiagnosis((prev) => {
        if (prev && nextOptions.includes(prev)) return prev;
        return nextOptions[0] ?? '';
      });
    } catch (error) {
      console.error(error);
      setDiagnosisOptions([]);
      setMedicationDiagnosis('');
    }
  }, [userId]);

  React.useEffect(() => {
    refreshVitals().catch(console.error);
    refreshChecklist().catch(console.error);
    refreshDiagnosisOptions().catch(console.error);
  }, [refreshChecklist, refreshDiagnosisOptions, refreshVitals]);

  useFocusEffect(
    React.useCallback(() => {
      void refreshVitals();
      void refreshChecklist();
      void refreshDiagnosisOptions();
      return undefined;
    }, [refreshChecklist, refreshDiagnosisOptions, refreshVitals])
  );

  React.useEffect(() => {
    setCurrentPeriod(getCurrentPeriod());
    const timer = setInterval(() => {
      setCurrentPeriod(getCurrentPeriod());
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  function openVitalShelf(type: Exclude<VitalType, 'weight'>) {
    setActiveVitalType(type);
    setInputValue('');
    setActiveShelf('vital');
  }

  function openMedicationShelf() {
    setMedicationName('');
    setMedicationDose('');
    setMedicationDiagnosis((prev) => {
      if (prev && diagnosisOptions.includes(prev)) return prev;
      return diagnosisOptions[0] ?? '';
    });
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
      await refreshVitals();
      closeShelf();
    } catch (error) {
      console.error(error);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddMedication() {
    if (!userId) return;
    const name = medicationName.trim();
    const dose = medicationDose.trim();
    const diagnosis = medicationDiagnosis.trim();
    if (!name || !dose) return;
    if (!diagnosisOptions.length || !diagnosis) return;

    setSaving(true);
    try {
      await addMedication({
        user_id: userId,
        active: true,
        data: {
          name,
          dosage: dose,
          frequency: medicationPeriod,
          start_date: getTodayDateString(),
          end_date: null,
          notes: `Diagnosis: ${diagnosis}`,
        },
      });
      await refreshChecklist();
      closeShelf();
    } catch (error) {
      console.error(error);
    } finally {
      setSaving(false);
    }
  }

  async function toggleTask(task: MedicationChecklistItem) {
    if (!userId) return;
    setTogglingMedicationId(task.medication_id);
    try {
      await setMedicationTaken(userId, task.medication_id, getTodayDateString(), !task.taken);
      await refreshChecklist();
    } catch (error) {
      console.error(error);
    } finally {
      setTogglingMedicationId(null);
    }
  }

  function formatVitalValue(vital: Vital | null): string {
    if (!vital) return '--';
    return vital.value >= 1000 ? vital.value.toLocaleString() : String(vital.value);
  }

  function formatWeightValue(): string {
    const value = profile?.data.weight_kg;
    if (typeof value !== 'number' || Number.isNaN(value)) return '--';
    return value >= 1000 ? value.toLocaleString() : String(value);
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
              <Text className="text-3xl font-semibold" style={{ fontFamily: APP_FONTS.semibold }}>
                Hello, {user?.firstName ?? 'there'}
              </Text>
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
              <Pressable className="flex-[1.35]">
                <View className="min-h-52 justify-between rounded-3xl bg-zinc-900 p-5 dark:bg-zinc-800">
                  <View className="flex-row items-center justify-between">
                    <Text
                      className="text-sm text-white/85"
                      style={{ fontFamily: APP_FONTS.regular }}>
                      Current Weight
                    </Text>
                    <Icon as={ScaleIcon} className="size-4 text-white" />
                  </View>
                  <View>
                    <Text
                      className="text-5xl font-semibold text-white"
                      style={{ fontFamily: APP_FONTS.semibold }}>
                      {formatWeightValue()}
                    </Text>
                    <Text className="text-xs text-white/75">kg</Text>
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
                    <Text
                      className="text-3xl font-semibold text-white"
                      style={{ fontFamily: APP_FONTS.semibold }}>
                      {formatVitalValue(vitals.calories)}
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
                    <Text
                      className="text-3xl font-semibold text-white"
                      style={{ fontFamily: APP_FONTS.semibold }}>
                      {formatVitalValue(vitals.bpm)}
                    </Text>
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
                    <Text
                      className="text-3xl font-semibold text-sky-950"
                      style={{ fontFamily: APP_FONTS.semibold }}>
                      {formatVitalValue(vitals.steps)}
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
                  <Text className="mt-3 text-sm font-semibold">Records</Text>
                  <Text className="text-xs text-muted-foreground">
                    Medical history and timelines
                  </Text>
                </View>
              </Pressable>

              <Pressable className="flex-1" onPress={() => router.push('/(tabs)/map')}>
                <View className="rounded-2xl border border-border bg-card p-4">
                  <View className="size-10 items-center justify-center rounded-xl bg-indigo-500/15">
                    <Icon as={ChartNoAxesCombinedIcon} className="size-5 text-indigo-500" />
                  </View>
                  <Text className="mt-3 text-sm font-semibold">Graph</Text>
                  <Text className="text-xs text-muted-foreground">View trends and charts</Text>
                </View>
              </Pressable>
            </View>

            <View className="flex-row gap-3">
              <Pressable className="flex-1" onPress={() => router.push('/(tabs)/chatbot')}>
                <View className="rounded-2xl border border-border bg-card p-4">
                  <View className="size-10 items-center justify-center rounded-xl bg-amber-500/15">
                    <Icon as={MessageCircleIcon} className="size-5 text-amber-500" />
                  </View>
                  <Text className="mt-3 text-sm font-semibold">Chat</Text>
                  <Text className="text-xs text-muted-foreground">Ask health questions</Text>
                </View>
              </Pressable>

              <Pressable className="flex-1" onPress={() => router.push('/(tabs)/profile')}>
                <View className="rounded-2xl border border-border bg-card p-4">
                  <View className="size-10 items-center justify-center rounded-xl bg-rose-500/15">
                    <Icon as={UserRoundIcon} className="size-5 text-rose-500" />
                  </View>
                  <Text className="mt-3 text-sm font-semibold">Profile</Text>
                  <Text className="text-xs text-muted-foreground">Emergency details</Text>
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
                className="rounded-full"
                onPress={openMedicationShelf}>
                <Icon as={PlusIcon} className="size-4" />
              </Button>
            </View>

            <View className="rounded-3xl border border-border bg-card p-4">
              <View className="mb-4 flex-row gap-2">
                {PERIODS.map((entry) => {
                  const isSelected = entry === selectedPeriod;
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

              {checklistError ? (
                <Text className="mb-2 text-xs text-destructive">
                  Checklist unavailable: {checklistError}
                </Text>
              ) : null}

              <View className="mb-2">
                <Text className="text-xs text-muted-foreground">
                  {selectedPeriodDone}/{selectedPeriodTasks.length} completed in {selectedPeriod}
                </Text>
              </View>

              <View className="gap-2">
                {selectedPeriodTasks.length === 0 ? (
                  <Text className="text-sm text-muted-foreground">
                    No medications in this period.
                  </Text>
                ) : null}
                {selectedPeriodTasks.map((task) => (
                  <Pressable
                    key={task.medication_id}
                    onPress={() => toggleTask(task)}
                    disabled={
                      togglingMedicationId === task.medication_id || Boolean(checklistError)
                    }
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
                <View className="gap-2">
                  <Text className="text-sm text-muted-foreground">Diagnosis</Text>
                  {diagnosisOptions.length === 0 ? (
                    <Text className="text-xs text-muted-foreground">
                      Add at least one doctor entry in Records to map this medication.
                    </Text>
                  ) : (
                    <View className="flex-row flex-wrap gap-2">
                      {diagnosisOptions.map((entry) => {
                        const isSelected = medicationDiagnosis === entry;
                        return (
                          <Pressable
                            key={`dx-${entry}`}
                            onPress={() => setMedicationDiagnosis(entry)}
                            className={`rounded-full border px-4 py-2 ${
                              isSelected
                                ? 'border-foreground bg-foreground'
                                : 'border-border bg-muted'
                            }`}>
                            <Text
                              className={`text-xs font-semibold ${
                                isSelected ? 'text-background' : 'text-foreground'
                              }`}>
                              {entry}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
                <Button
                  onPress={handleAddMedication}
                  disabled={
                    saving ||
                    !medicationName.trim() ||
                    !medicationDose.trim() ||
                    !medicationDiagnosis.trim() ||
                    diagnosisOptions.length === 0
                  }>
                  <Text>{saving ? 'Saving...' : 'Add medication'}</Text>
                </Button>
              </View>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
