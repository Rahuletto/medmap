import { FilterPills, type FilterKey } from '@/components/medmap/filter-pills';
import { GraphCanvas } from '@/components/medmap/graph-canvas';
import { MapHeader } from '@/components/medmap/map-header';
import { MedDrawer } from '@/components/medmap/med-drawer';
import { Text } from '@/components/ui/text';
import { useMedMapData } from '@/hooks/use-medmap-data';
import type { GraphNode } from '@/lib/graph-layout';
import { THEME } from '@/lib/theme';
import { useClerk } from '@clerk/clerk-expo';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const ACCENT = '#00C9A7';

export default function MapScreen() {
  const { signOut } = useClerk();
  const { colorScheme } = useColorScheme();
  const theme = THEME[colorScheme === 'dark' ? 'dark' : 'light'];
  const isDark = colorScheme === 'dark';

  const { payload, loading, error, refetch } = useMedMapData();
  const [selectedNode, setSelectedNode] = React.useState<GraphNode | null>(null);
  const [activeFilter, setActiveFilter] = React.useState<FilterKey>('all');

  const filteredIllnesses = React.useMemo(() => {
    switch (activeFilter) {
      case 'medications':
        return payload.illnesses.filter((illness) => illness.medications.length > 0);
      case 'critical':
        return payload.illnesses.filter((illness) => illness.medications.some((med) => med.interaction));
      case 'conditions':
      case 'all':
      default:
        return payload.illnesses;
    }
  }, [activeFilter, payload.illnesses]);

  React.useEffect(() => {
    setSelectedNode(null);
  }, [activeFilter]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
        <View style={styles.center}>
          <ActivityIndicator color={ACCENT} size="large" />
          <Text style={[styles.loadingText, { color: theme.mutedForeground }]}>Loading MedMap…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
        <View style={styles.center}>
          <Text style={[styles.errorText, { color: theme.destructive }]}>{error}</Text>
          <Pressable style={[styles.retryButton, { borderColor: theme.border }]} onPress={() => void refetch()}>
            <Text style={{ color: theme.foreground }}>Retry</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <MapHeader
        title="Med Graph"
        subtitle={`${payload.patientName} • Illness • Medication`}
        patientName={payload.patientName}
        foreground={theme.foreground}
        mutedForeground={theme.mutedForeground}
        border={theme.border}
        card={theme.card}
        onSignOut={() => void signOut()}
      />

      <FilterPills
        active={activeFilter}
        onChange={setActiveFilter}
        foreground={theme.foreground}
        mutedForeground={theme.mutedForeground}
        border={theme.border}
        accent={ACCENT}
      />

      {!payload.hasData ? (
        <View style={styles.emptyState}>
          <Text style={{ color: theme.foreground, fontSize: 16, fontWeight: '700' }}>
            No records to visualize yet
          </Text>
          <Text style={{ color: theme.mutedForeground, marginTop: 8, textAlign: 'center' }}>
            Add doctor visits and medications to generate your MedMap network.
          </Text>
        </View>
      ) : (
        <GraphCanvas
          illnesses={filteredIllnesses}
          selectedNode={selectedNode}
          onSelectNode={setSelectedNode}
          activeFilter={activeFilter}
          theme={{
            border: theme.border,
            card: theme.card,
            foreground: theme.foreground,
            chart1: theme.chart1,
          }}
          isDark={isDark}
        />
      )}

      <MedDrawer
        node={selectedNode}
        patientName={payload.patientName}
        illnessDetails={payload.illnessDetails}
        medicationDetails={payload.medicationDetails}
        visible={Boolean(selectedNode)}
        onClose={() => setSelectedNode(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 20 },
  loadingText: { fontSize: 13 },
  errorText: { textAlign: 'center' },
  retryButton: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 8 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
});
