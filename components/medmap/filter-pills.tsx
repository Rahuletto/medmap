import { Text } from '@/components/ui/text';
import * as React from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, View } from 'react-native';

type FilterKey = 'all' | 'conditions' | 'medications' | 'critical';

type FilterOption = {
  key: FilterKey;
  label: string;
};

type Props = {
  active: FilterKey;
  onChange: (key: FilterKey) => void;
  foreground: string;
  mutedForeground: string;
  border: string;
  accent: string;
};

const OPTIONS: FilterOption[] = [
  { key: 'all', label: 'All' },
  { key: 'conditions', label: 'Conditions' },
  { key: 'medications', label: 'Medications' },
  { key: 'critical', label: 'Critical' },
];

export const FilterPills = ({
  active,
  onChange,
  foreground,
  mutedForeground,
  border,
  accent,
}: Props) => {
  const anim = React.useRef<Record<FilterKey, Animated.Value>>({
    all: new Animated.Value(active === 'all' ? 1 : 0),
    conditions: new Animated.Value(active === 'conditions' ? 1 : 0),
    medications: new Animated.Value(active === 'medications' ? 1 : 0),
    critical: new Animated.Value(active === 'critical' ? 1 : 0),
  }).current;

  React.useEffect(() => {
    OPTIONS.forEach((option) => {
      Animated.timing(anim[option.key], {
        toValue: option.key === active ? 1 : 0,
        duration: 160,
        useNativeDriver: false,
      }).start();
    });
  }, [active, anim]);

  return (
    <View style={styles.wrapper}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
        decelerationRate="fast"
        snapToAlignment="start">
        {OPTIONS.map((option) => {
          const bg = anim[option.key].interpolate({
            inputRange: [0, 1],
            outputRange: ['transparent', `${accent}26`],
          });
          const bd = anim[option.key].interpolate({
            inputRange: [0, 1],
            outputRange: [border, accent],
          });
          const textOpacity = anim[option.key].interpolate({
            inputRange: [0, 1],
            outputRange: [0.62, 1],
          });

          return (
            <Pressable key={option.key} onPress={() => onChange(option.key)}>
              <Animated.View style={[styles.pill, { backgroundColor: bg, borderColor: bd }]}>
                <Animated.Text
                  className={'font-semibold'}
                  style={[
                    styles.label,
                    {
                      color: option.key === active ? foreground : mutedForeground,
                      opacity: textOpacity,
                    },
                  ]}>
                  {option.label}
                </Animated.Text>
              </Animated.View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    paddingTop: 10,
    paddingBottom: 8,
  },
  content: {
    paddingHorizontal: 14,
    gap: 8,
    alignItems: 'center',
  },
  pill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minWidth: 76,
    alignItems: 'center',
  },
  label: {
    fontSize: 12,
    letterSpacing: 0.2,
  },
});

export type { FilterKey };
