import { restartMedication } from '@/lib/medical-records';
import { FilterPills, type FilterKey } from '@/components/medmap/filter-pills';
import { GraphCanvas } from '@/components/medmap/graph-canvas';
import { MapHeader } from '@/components/medmap/map-header';
import { MedDrawer } from '@/components/medmap/med-drawer';
import { Text } from '@/components/ui/text';
import { useMedMapData } from '@/hooks/use-medmap-data';
import type { GraphNode } from '@/lib/graph-layout';
import { THEME } from '@/lib/theme';
import { useClerk } from '@clerk/clerk-expo';
import { useFocusEffect } from 'expo-router';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function MapScreen() {
  const { signOut } = useClerk();
  const { colorScheme } = useColorScheme();
  const theme = THEME[colorScheme === 'dark' ? 'dark' : 'light'];
  const isDark = colorScheme === 'dark';
  const accent = isDark ? '#14B8A6' : '#0F766E';
  const warnColor = isDark ? '#FB7185' : '#DC2626';

  const { payload, loading, error, refetch } = useMedMapData();
  const [selectedNode, setSelectedNode] = React.useState<GraphNode | null>(null);
  const [activeFilter, setActiveFilter] = React.useState<FilterKey>('all');

  useFocusEffect(
    React.useCallback(() => {
      void refetch();
      return undefined;
    }, [refetch])
  );

  const onRestart = React.useCallback(
    async (medicationId: string, days: number) => {
      await restartMedication(medicationId, days);
      await refetch();
    },
    [refetch]
  );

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
          <ActivityIndicator color={accent} size="large" />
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
        accent={accent}
        accentForeground={isDark ? '#05211B' : '#ECFEFF'}
        onSignOut={() => void signOut()}
      />

      <FilterPills
        active={activeFilter}
        onChange={setActiveFilter}
        foreground={theme.foreground}
        mutedForeground={theme.mutedForeground}
        border={theme.border}
        accent={accent}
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
            accent,
            warn: warnColor,
          }}
          isDark={isDark}
        />
      )}

      <MedDrawer
        node={selectedNode}
        patientName={payload.patientName}
        illnessDetails={payload.illnessDetails}
        medicationDetails={payload.medicationDetails}
        accent={accent}
        warnColor={warnColor}
        visible={Boolean(selectedNode)}
        onClose={() => setSelectedNode(null)}
        onRestart={onRestart}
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
