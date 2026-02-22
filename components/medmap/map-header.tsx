import { Text } from '@/components/ui/text';
import * as React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

type Props = {
  title: string;
  subtitle: string;
  patientName: string;
  foreground: string;
  mutedForeground: string;
  border: string;
  card: string;
  accent: string;
  accentForeground: string;
  onSignOut?: () => void;
};

export const MapHeader = ({
  title,
  subtitle,
  patientName,
  foreground,
  mutedForeground,
  border,
  card,
  accent,
  accentForeground,
  onSignOut,
}: Props) => {
  const initials = patientName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  return (
    <View style={[styles.wrapper, { borderBottomColor: border, backgroundColor: `${card}E6` }]}> 
      <View>
        <Text style={[styles.title, { color: foreground }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: mutedForeground }]}>{subtitle}</Text>
      </View>

      <View style={styles.rightCluster}>
        <View style={[styles.avatarCircle, { backgroundColor: accent }]}>
          <Text style={[styles.avatarText, { color: accentForeground }]}>{initials || 'P'}</Text>
        </View>
        {onSignOut ? (
          <Pressable style={[styles.signOutButton, { borderColor: border }]} onPress={onSignOut}>
            <Text style={[styles.signOutText, { color: mutedForeground }]}>Sign out</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 12,
    opacity: 0.65,
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  avatarCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontWeight: '800',
    fontSize: 11,
  },
  signOutButton: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  signOutText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
