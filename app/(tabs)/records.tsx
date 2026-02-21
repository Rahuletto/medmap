import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { getRecordsSearchItems } from '@/lib/medical-records';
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
