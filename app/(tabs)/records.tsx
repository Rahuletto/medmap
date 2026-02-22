import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { addDoctorVisit, addMedication, deleteDoctorVisit, getRecordsSearchItems } from '@/lib/medical-records';
import type { MedicationChecklistPeriod, RecordsSearchItem } from '@/lib/types';
import { useUser } from '@clerk/clerk-expo';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as React from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const PERIODS: MedicationChecklistPeriod[] = ['Morning', 'Evening', 'Night'];

type PrescriptionRow = { name: string; dosage: string; period: MedicationChecklistPeriod; days: string };

const EMPTY_ROW = (): PrescriptionRow => ({ name: '', dosage: '', period: 'Morning', days: '' });

function calcEndDate(startDate: string, days: number): string | null {
  if (!startDate || isNaN(days) || days <= 0) return null;
  const d = new Date(startDate);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function RecordsScreen() {
  const { user } = useUser();
  const [query, setQuery] = React.useState('');
  const [items, setItems] = React.useState<RecordsSearchItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [showDoctorEntryForm, setShowDoctorEntryForm] = React.useState(false);
  const [savingDoctorEntry, setSavingDoctorEntry] = React.useState(false);

  const [visitDate, setVisitDate] = React.useState(new Date());
  const [doctorName, setDoctorName] = React.useState('');
  const [specialty, setSpecialty] = React.useState('');
  const [diagnosis, setDiagnosis] = React.useState('');
  const [notes, setNotes] = React.useState('');
  // Each row = one prescription with name, dosage and time-of-day period
  const [prescriptions, setPrescriptions] = React.useState<PrescriptionRow[]>([EMPTY_ROW()]);

  function updateRow(index: number, field: keyof PrescriptionRow, value: string) {
    setPrescriptions((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
  }

  function addRow() {
    setPrescriptions((prev) => [...prev, EMPTY_ROW()]);
  }

  function removeRow(index: number) {
    setPrescriptions((prev) => (prev.length === 1 ? [EMPTY_ROW()] : prev.filter((_, i) => i !== index)));
  }

  const userId = user?.id;

  const refresh = React.useCallback(async () => {
    if (!userId) {
      setItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await getRecordsSearchItems(userId);
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  React.useEffect(() => {
    refresh().catch(console.error);
  }, [refresh]);

  const onSaveDoctorEntry = React.useCallback(async () => {
    if (!userId) {
      setError('Please sign in to add doctor entries.');
      return;
    }

    const normalizedDiagnosis = diagnosis.trim();
    if (!normalizedDiagnosis) {
      setError('Diagnosis is required.');
      return;
    }

    const normalizedVisitDate = visitDate.toISOString().slice(0, 10);


    setSavingDoctorEntry(true);
    setError(null);
    try {
      const validPrescriptions = prescriptions.filter((row) => row.name.trim());

      await addDoctorVisit({
        user_id: userId,
        visit_date: normalizedVisitDate,
        data: {
          doctor_name: doctorName.trim(),
          specialty: specialty.trim(),
          diagnosis: normalizedDiagnosis,
          notes: notes.trim(),
          // Store names in the visit for search/display
          prescriptions: validPrescriptions.map((row) => row.name.trim()),
        },
      });

      // Save each prescription as a proper medication entry in the DB.
      // Notes format: "Diagnosis: X\n<doctor notes>" — the Diagnosis: prefix must
      // stay on the first line so the MedMap diagnosis extractor still works.
      const doctorNotes = notes.trim();
      await Promise.all(
        validPrescriptions.map((row) =>
          addMedication({
            user_id: userId,
            active: true,
            data: {
              name: row.name.trim(),
              dosage: row.dosage.trim(),
              frequency: row.period,
              start_date: normalizedVisitDate,
              end_date: row.days.trim() ? calcEndDate(normalizedVisitDate, parseInt(row.days.trim(), 10)) : null,
              notes: doctorNotes
                ? `Diagnosis: ${normalizedDiagnosis}\n${doctorNotes}`
                : `Diagnosis: ${normalizedDiagnosis}`,
            },
          })
        )
      );

      setDoctorName('');
      setSpecialty('');
      setDiagnosis('');
      setNotes('');
      setPrescriptions([EMPTY_ROW()]);
      setShowDoctorEntryForm(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingDoctorEntry(false);
    }
  }, [
    diagnosis,
    doctorName,
    notes,
    prescriptions,
    refresh,
    specialty,
    userId,
    visitDate,
  ]);

  const onDeleteRecord = React.useCallback(
    (item: RecordsSearchItem) => {
      Alert.alert(
        'Delete record',
        `Are you sure you want to delete "${item.title}"?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                // ID format is "dv-<uuid>"
                const visitId = item.id.replace(/^dv-/, '');
                await deleteDoctorVisit(visitId, userId ?? '');
                await refresh();
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              }
            },
          },
        ]
      );
    },
    [refresh, userId]
  );

  const filtered = React.useMemo(() => {
    const term = query.trim().toLowerCase();
    const doctorVisits = items.filter((item) => item.type === 'doctor_visit');
    if (!term) return doctorVisits;
    return doctorVisits.filter((item) => {
      const haystack = [item.title, item.subtitle, ...item.keywords].join(' ').toLowerCase();
      return haystack.includes(term);
    });
  }, [items, query]);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 120 }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}>
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder="Search reports..."
            returnKeyType="search"
          />

          <Button
            className="mt-3"
            variant="outline"
            onPress={() => {
              setError(null);
              setShowDoctorEntryForm(true);
            }}
          >
            <Text>Add doctor entry</Text>
          </Button>

          <Modal
            visible={showDoctorEntryForm}
            animationType="slide"
            presentationStyle="pageSheet"
            onRequestClose={() => setShowDoctorEntryForm(false)}
          >
            <View className="flex-1 bg-card">
              <View className="flex-row items-center justify-between px-5 pb-2 pt-5">
                <Text className="text-lg font-semibold text-foreground">New doctor entry</Text>
                <Pressable onPress={() => setShowDoctorEntryForm(false)}>
                  <Text className="text-base font-medium text-muted-foreground">Cancel</Text>
                </Pressable>
              </View>
              <ScrollView
                className="flex-1"
                contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                  <View className="gap-4 pb-4">
                    <View className="relative h-10 justify-center rounded-md border border-input bg-background px-3 shadow-sm shadow-black/5 dark:bg-input/30 sm:h-9">
                      <Text className="text-base text-foreground sm:text-sm">
                        {visitDate.toLocaleDateString()}
                      </Text>
                      <View className="absolute inset-0" style={{ opacity: 0.02 }}>
                        <DateTimePicker
                          value={visitDate}
                          mode="date"
                          display="compact"
                          onChange={(_event, selectedDate) => {
                            if (selectedDate) setVisitDate(selectedDate);
                          }}
                          style={{ flex: 1 }}
                        />
                      </View>
                    </View>
                    <Input
                      value={doctorName}
                      onChangeText={setDoctorName}
                      placeholder="Doctor name"
                      returnKeyType="next"
                    />
                    <Input
                      value={specialty}
                      onChangeText={setSpecialty}
                      placeholder="Specialty"
                      returnKeyType="next"
                    />
                    <Input
                      value={diagnosis}
                      onChangeText={setDiagnosis}
                      placeholder="Diagnosis (required)"
                      returnKeyType="next"
                    />
                    <View className="gap-3">
                      <Text className="text-xs text-muted-foreground">Prescriptions</Text>
                      {prescriptions.map((row, index) => (
                        <View key={index} className="gap-3 rounded-xl border border-border bg-background p-4">
                          <View className="flex-row items-center justify-between">
                            <View className="flex-row gap-2">
                              {PERIODS.map((period) => (
                                <Pressable
                                  key={period}
                                  onPress={() => updateRow(index, 'period', period)}
                                  className={`rounded-full border px-3 py-1.5 ${
                                    row.period === period
                                      ? 'border-foreground bg-foreground'
                                      : 'border-border'
                                  }`}>
                                  <Text
                                    className={`text-xs font-semibold ${
                                      row.period === period ? 'text-background' : ''
                                    }`}>
                                    {period}
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                            <Pressable onPress={() => removeRow(index)}>
                              <Text className="text-xs text-destructive">Remove</Text>
                            </Pressable>
                          </View>
                          <View className="flex-row items-center gap-2">
                            <View className="flex-1">
                              <Input
                                value={row.name}
                                onChangeText={(v) => updateRow(index, 'name', v)}
                                placeholder="Medicine name"
                                returnKeyType="next"
                              />
                            </View>
                            <View className="w-28">
                              <Input
                                value={row.dosage}
                                onChangeText={(v) => updateRow(index, 'dosage', v)}
                                placeholder="Dosage"
                                returnKeyType="next"
                              />
                            </View>
                          </View>
                          <Input
                            value={row.days}
                            onChangeText={(v) => updateRow(index, 'days', v)}
                            placeholder="No. of days (e.g. 7)"
                            keyboardType="number-pad"
                            returnKeyType="next"
                          />
                        </View>
                      ))}
                      <Button variant="outline" onPress={addRow}>
                        <Text className="text-sm">+ Add prescription</Text>
                      </Button>
                    </View>
                    <Input
                      value={notes}
                      onChangeText={setNotes}
                      placeholder="Notes"
                      returnKeyType="done"
                    />
                    <Button onPress={onSaveDoctorEntry} disabled={savingDoctorEntry}>
                      <Text>{savingDoctorEntry ? 'Saving...' : 'Save doctor entry'}</Text>
                    </Button>
                  </View>
              </ScrollView>
            </View>
          </Modal>

          {error ? <Text className="mt-3 text-sm text-destructive">{error}</Text> : null}

          <View className="mt-4 gap-2">
            {loading ? <Text className="text-sm text-muted-foreground">Loading records...</Text> : null}
            {!loading && filtered.length === 0 ? (
              <Text className="text-sm text-muted-foreground">No records found.</Text>
            ) : null}
            {filtered.map((item) => (
              <View key={item.id} className="rounded-xl border border-border bg-card px-3 py-2.5">
                <View className="flex-row items-start justify-between">
                  <View className="flex-1 mr-2">
                    <Text className="text-sm font-semibold">{item.title}</Text>
                    <Text className="text-xs text-muted-foreground">{item.subtitle}</Text>
                  </View>
                  <Pressable
                    onPress={() => onDeleteRecord(item)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text className="text-xs text-destructive font-medium">Delete</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

