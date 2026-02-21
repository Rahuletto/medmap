import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const REPORT_ITEMS = [
  'Blood test - Jan 2026',
  'Doctor visit summary - Dec 2025',
  'Medication plan - Cardiology',
  'MRI report - Spine',
  'Vaccination record',
];

export default function RecordsScreen() {
  const [query, setQuery] = React.useState('');

  const filtered = React.useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return REPORT_ITEMS;
    return REPORT_ITEMS.filter((item) => item.toLowerCase().includes(term));
  }, [query]);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <View className="flex-1 px-4 pt-4">
        <Input
          value={query}
          onChangeText={setQuery}
          placeholder="Search reports..."
          returnKeyType="search"
        />
        <ScrollView className="mt-4" contentContainerClassName="gap-2 pb-24">
          {filtered.map((item) => (
            <View key={item} className="rounded-xl border border-border bg-card px-3 py-2.5">
              <Text className="text-sm">{item}</Text>
            </View>
          ))}
          {filtered.length === 0 ? (
            <Text className="text-sm text-muted-foreground">No reports found.</Text>
          ) : null}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
