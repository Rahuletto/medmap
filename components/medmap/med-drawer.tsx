import { Text } from '@/components/ui/text';
import { NodeIcon } from '@/components/medmap/node-icon';
import { THEME } from '@/lib/theme';
import type { GraphNode } from '@/lib/graph-layout';
import type { DrawerIllnessDetails, DrawerMedDetails } from '@/lib/medmap/types';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import { Animated, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';

const TAB_TOUCH_SAFE_SPACE = 84;
const DEFAULT_ACCENT = '#14B8A6';
const DEFAULT_WARN = '#DC2626';

type Props = {
  node: GraphNode | null;
  patientName: string;
  illnessDetails: Record<string, DrawerIllnessDetails>;
  medicationDetails: Record<string, DrawerMedDetails>;
  accent?: string;
  warnColor?: string;
  visible: boolean;
  onClose: () => void;
  onRestart?: (medicationId: string, days: number) => Promise<void>;
};

function parseScheduleSlots(frequency: string): { icon: string; label: string }[] {
  const value = frequency.toLowerCase();
  if (/three times/i.test(value)) {
    return [
      { icon: '☀️', label: 'Morning' },
      { icon: '🕛', label: 'Noon' },
      { icon: '🌙', label: 'Evening' },
    ];
  }
  if (/twice/i.test(value)) {
    return [
      { icon: '☀️', label: 'Morning' },
      { icon: '🌙', label: 'Evening' },
    ];
  }
  if (/once/i.test(value)) {
    return [{ icon: '☀️', label: 'Once daily' }];
  }
  if (/night|bedtime/i.test(value)) {
    return [{ icon: '🌛', label: 'Bedtime' }];
  }
  return [{ icon: '⏱', label: frequency }];
}

const DrawerRow = React.memo(function DrawerRow({
  label,
  value,
  isDark,
  warn,
  warnColor,
}: {
  label: string;
  value: string;
  isDark: boolean;
  warn?: boolean;
  warnColor?: string;
}) {
  const resolvedWarnColor = warnColor ?? DEFAULT_WARN;

  return (
    <View style={[styles.row, { backgroundColor: isDark ? '#ffffff06' : '#f8fafc' }]}>
      <Text style={{ color: isDark ? '#ffffff70' : '#64748b', fontSize: 11 }}>{label}</Text>
      <Text
        style={{
          color: warn ? resolvedWarnColor : isDark ? '#e4e4e7' : '#1e293b',
          flexShrink: 1,
          textAlign: 'right',
        }}>
        {value}
      </Text>
    </View>
  );
});

export const MedDrawer = React.memo(function MedDrawer({
  node,
  patientName,
  illnessDetails,
  medicationDetails,
  accent,
  warnColor,
  visible,
  onClose,
  onRestart,
}: Props) {
  const [restartDays, setRestartDays] = React.useState('');
  const [restarting, setRestarting] = React.useState(false);

  const nodeId = node?.id;
  React.useEffect(() => {
    setRestartDays('');
    setRestarting(false);
  }, [nodeId]);

  const { colorScheme } = useColorScheme();
  const theme = THEME[colorScheme === 'dark' ? 'dark' : 'light'];
  const isDark = colorScheme === 'dark';
  const slideY = React.useRef(new Animated.Value(420)).current;

  React.useEffect(() => {
    Animated.spring(slideY, {
      toValue: visible ? 0 : 420,
      damping: 18,
      mass: 0.8,
      stiffness: 120,
      useNativeDriver: true,
    }).start();
  }, [slideY, visible]);

  if (!node || !visible) return null;

  const nodeColor = node.color ?? accent ?? DEFAULT_ACCENT;
  const warn = warnColor ?? DEFAULT_WARN;
  const illnessInfo = node.type === 'illness' ? illnessDetails[node.id] : undefined;
  const medId =
    node.type === 'medication'
      ? node.id.startsWith('medication:')
        ? node.id.replace(/^medication:/, '')
        : node.medFull?.id ?? null
      : null;
  const medInfo = medId ? medicationDetails[medId] : undefined;

  return (
    <>
      <TouchableOpacity style={[styles.backdrop, { bottom: TAB_TOUCH_SAFE_SPACE }]} onPress={onClose} activeOpacity={1} />

      <Animated.View
        style={[
          styles.drawer,
          {
            bottom: TAB_TOUCH_SAFE_SPACE,
            transform: [{ translateY: slideY }],
            backgroundColor: isDark ? '#06080e' : theme.card,
            borderColor: isDark ? '#ffffff14' : theme.border,
          },
        ]}>
        <View style={[styles.handle, { backgroundColor: isDark ? '#ffffff20' : '#94a3b8' }]} />

        <View style={[styles.drawerHeader, { borderBottomColor: isDark ? '#ffffff10' : theme.border }]}> 
          <View style={[styles.iconBox, { borderColor: `${nodeColor}55`, backgroundColor: `${nodeColor}1f` }]}>
            <NodeIcon icon={node.icon} size={18} color={nodeColor} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.drawerTitle, { color: nodeColor }]}>{node.label}</Text>
            <Text style={[styles.drawerSub, { color: theme.mutedForeground }]}>{node.sub ?? ''}</Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.closeButton, { backgroundColor: isDark ? '#ffffff12' : theme.muted }]}>
            <Text style={{ color: theme.mutedForeground }}>✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          style={{ flex: 1, width: '100%' }}
          contentContainerStyle={[styles.drawerBody, { paddingBottom: TAB_TOUCH_SAFE_SPACE + 20 }]}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          showsVerticalScrollIndicator>
          {node.type === 'patient' ? (
            <>
              <DrawerRow label="Patient" value={patientName} isDark={isDark} />
              <DrawerRow
                label="Graph role"
                value="Root node connected to conditions, medicines, and doctors"
                isDark={isDark}
              />
            </>
          ) : null}

          {node.type === 'illness' && illnessInfo ? (
            <>
              <DrawerRow label="Diagnosed" value={illnessInfo.since} isDark={isDark} />
              <DrawerRow label="Doctor" value={illnessInfo.doctor} isDark={isDark} />
              <DrawerRow label="Specialty" value={illnessInfo.specialty} isDark={isDark} />
              <DrawerRow label="Notes" value={illnessInfo.notes} isDark={isDark} />
              <Text style={[styles.sectionLabel, { color: theme.mutedForeground }]}>💊 Mapped medications</Text>
              {(node.illnessFull?.medications ?? []).map((med) => (
                <View
                  key={med.id}
                  style={[
                    styles.medCard,
                    { borderColor: `${nodeColor}40`, backgroundColor: isDark ? '#ffffff06' : '#f8fafc' },
                  ]}>
                  <View style={styles.medRow}>
                    <Text style={[styles.medName, { color: nodeColor }]}>{med.name}</Text>
                    <Text style={{ color: theme.mutedForeground, fontSize: 12 }}>{med.dosage || 'N/A'}</Text>
                  </View>
                  <Text style={{ color: theme.mutedForeground }}>{med.frequency || 'No frequency'}</Text>
                </View>
              ))}
            </>
          ) : null}

          {node.type === 'doctor' ? (
            <>
              <DrawerRow
                label="Doctor"
                value={node.doctorFull?.name || node.label.replace(/^Dr\.\s*/i, '')}
                isDark={isDark}
              />
              <DrawerRow
                label="Specialty"
                value={node.doctorFull?.specialty || node.sub || 'General'}
                isDark={isDark}
              />
              <DrawerRow
                label="Mapped conditions"
                value={String(node.doctorFull?.illnessLabels.length ?? 0)}
                isDark={isDark}
              />
              {(node.doctorFull?.illnessLabels ?? []).map((illness) => (
                <View
                  key={illness}
                  style={[
                    styles.medCard,
                    { borderColor: `${nodeColor}40`, backgroundColor: isDark ? '#ffffff06' : '#f8fafc' },
                  ]}>
                  <Text style={[styles.medName, { color: nodeColor }]}>{illness}</Text>
                </View>
              ))}
            </>
          ) : null}

          {node.type === 'medication' && medInfo ? (
            <>
              <View style={[styles.heroBox, { borderColor: `${nodeColor}45`, backgroundColor: `${nodeColor}15` }]}>
                <Text style={[styles.heroLabel, { color: theme.mutedForeground }]}>Dosage</Text>
                <Text
                  style={[styles.heroValue, { color: nodeColor }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}>
                  {medInfo.dosage}
                </Text>
                <Text style={{ color: theme.mutedForeground }}>{medInfo.frequency}</Text>
              </View>

              <DrawerRow label="Started" value={medInfo.since} isDark={isDark} />
              <DrawerRow
                label="Adherence"
                value={medInfo.adherence}
                isDark={isDark}
                warn={medInfo.adherence !== 'Taken today'}
                warnColor={warn}
              />
              <DrawerRow label="Notes" value={medInfo.notes} isDark={isDark} />

              <Text style={[styles.sectionLabel, { color: theme.mutedForeground }]}>⏱ Intake schedule</Text>
              <View style={styles.scheduleRow}>
                {parseScheduleSlots(medInfo.frequency).map((slot) => (
                  <View
                    key={`${slot.icon}-${slot.label}`}
                    style={[
                      styles.scheduleChip,
                      { borderColor: `${nodeColor}45`, backgroundColor: `${nodeColor}15` },
                    ]}>
                    <Text>{slot.icon}</Text>
                    <Text style={{ color: nodeColor, fontWeight: '700' }}>{slot.label}</Text>
                  </View>
                ))}
              </View>

              {medInfo.interaction ? (
                <View style={[styles.warnPill, { backgroundColor: `${warn}1A` }]}>
                  <Text style={{ color: warn, fontWeight: '700' }}>⚠️ Potential interaction in notes</Text>
                </View>
              ) : null}

              {medInfo.expired ? (
                <View style={[styles.restartBox, { borderColor: `${nodeColor}55`, backgroundColor: `${nodeColor}12` }]}>
                  <Text style={{ color: nodeColor, fontWeight: '700', fontSize: 13, marginBottom: 2 }}>
                    🔄 Course ended{medInfo.end_date ? ` (${medInfo.end_date})` : ''}
                  </Text>
                  <Text style={{ color: isDark ? '#ffffff70' : '#64748b', fontSize: 12, marginBottom: 10 }}>
                    Restart this medicine from today for how many days?
                  </Text>
                  <View style={styles.restartRow}>
                    <TextInput
                      style={[
                        styles.restartInput,
                        {
                          borderColor: `${nodeColor}55`,
                          color: isDark ? '#e4e4e7' : '#1e293b',
                          backgroundColor: isDark ? '#ffffff08' : '#fff',
                        },
                      ]}
                      placeholder="No. of days"
                      placeholderTextColor={isDark ? '#ffffff40' : '#94a3b8'}
                      keyboardType="number-pad"
                      value={restartDays}
                      onChangeText={setRestartDays}
                    />
                    <TouchableOpacity
                      disabled={restarting}
                      style={[
                        styles.restartButton,
                        { backgroundColor: nodeColor, opacity: restarting ? 0.6 : 1 },
                      ]}
                      onPress={async () => {
                        const days = parseInt(restartDays, 10);
                        if (!days || days <= 0 || !medId || !onRestart) return;
                        setRestarting(true);
                        try {
                          await onRestart(medId, days);
                          setRestartDays('');
                          onClose();
                        } finally {
                          setRestarting(false);
                        }
                      }}>
                      <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>
                        {restarting ? 'Restarting…' : 'Restart'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      </Animated.View>
    </>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#00000070',
  },
  drawer: {
    position: 'absolute',
    left: 0,
    right: 0,
    minHeight: '60%',
    maxHeight: '86%',
    borderWidth: 1,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -10 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 12,
  },
  handle: {
    width: 34,
    height: 4,
    borderRadius: 4,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 10,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerTitle: { fontSize: 16, fontWeight: '700' },
  drawerSub: { fontSize: 11, marginTop: 1 },
  closeButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerBody: { padding: 14, gap: 8 },
  row: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  sectionLabel: { marginTop: 2, marginBottom: 2, fontSize: 11, fontWeight: '700' },
  medCard: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 5 },
  medRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  medName: { fontWeight: '700', fontSize: 13, flex: 1 },
  heroBox: {
    borderWidth: 1,
    borderRadius: 14,
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 12,
    gap: 3,
  },
  heroLabel: { fontSize: 11 },
  heroValue: { fontSize: 26, lineHeight: 30, fontWeight: '900', textAlign: 'center' },
  scheduleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  scheduleChip: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  warnPill: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#FF475715',
  },
  restartBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  restartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  restartInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  restartButton: {
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
