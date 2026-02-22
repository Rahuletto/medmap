import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { addDoctorVisit, getRecordsSearchItems } from '@/lib/medical-records';
import type { RecordsSearchItem } from '@/lib/types';
import { useUser } from '@clerk/clerk-expo';
import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function RecordsScreen() {
  const { user } = useUser();
  const [query, setQuery] = React.useState('');
  const [items, setItems] = React.useState<RecordsSearchItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [showDoctorEntryForm, setShowDoctorEntryForm] = React.useState(false);
  const [savingDoctorEntry, setSavingDoctorEntry] = React.useState(false);

  const [visitDate, setVisitDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [doctorName, setDoctorName] = React.useState('');
  const [specialty, setSpecialty] = React.useState('');
  const [diagnosis, setDiagnosis] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [prescriptionsText, setPrescriptionsText] = React.useState('');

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

    const normalizedVisitDate = visitDate.trim();
    if (!normalizedVisitDate) {
      setError('Visit date is required.');
      return;
    }

    setSavingDoctorEntry(true);
    setError(null);
    try {
      await addDoctorVisit({
        user_id: userId,
        visit_date: normalizedVisitDate,
        data: {
          doctor_name: doctorName.trim(),
          specialty: specialty.trim(),
          diagnosis: normalizedDiagnosis,
          notes: notes.trim(),
          prescriptions: prescriptionsText
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean),
        },
      });

      setDoctorName('');
      setSpecialty('');
      setDiagnosis('');
      setNotes('');
      setPrescriptionsText('');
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
    prescriptionsText,
    refresh,
    specialty,
    userId,
    visitDate,
  ]);

  const filtered = React.useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return items;
    return items.filter((item) => {
      const haystack = [item.title, item.subtitle, ...item.keywords].join(' ').toLowerCase();
      return haystack.includes(term);
    });
  }, [items, query]);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <View className="flex-1 px-4 pt-4">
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
            setShowDoctorEntryForm((prev) => !prev);
          }}
        >
          <Text>{showDoctorEntryForm ? 'Hide doctor entry form' : 'Add doctor entry'}</Text>
        </Button>

        {showDoctorEntryForm ? (
          <View className="mt-3 gap-2 rounded-xl border border-border bg-card p-3">
            <Input
              value={visitDate}
              onChangeText={setVisitDate}
              placeholder="Visit date (YYYY-MM-DD)"
              returnKeyType="done"
            />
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
            <Input
              value={prescriptionsText}
              onChangeText={setPrescriptionsText}
              placeholder="Prescriptions (comma separated)"
              returnKeyType="next"
            />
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
        ) : null}

        {error ? <Text className="mt-3 text-sm text-destructive">{error}</Text> : null}

        <ScrollView className="mt-4" contentContainerClassName="gap-2 pb-24">
          {loading ? <Text className="text-sm text-muted-foreground">Loading records...</Text> : null}
          {!loading && filtered.length === 0 ? (
            <Text className="text-sm text-muted-foreground">No records found.</Text>
          ) : null}
          {filtered.map((item) => (
            <View key={item.id} className="rounded-xl border border-border bg-card px-3 py-2.5">
              <Text className="text-sm font-semibold">{item.title}</Text>
              <Text className="text-xs text-muted-foreground">{item.subtitle}</Text>
            </View>
          ))}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
