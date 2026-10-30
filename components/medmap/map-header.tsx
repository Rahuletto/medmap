import { Text } from '@/components/ui/text';
import * as React from 'react';
import { StyleSheet, View } from 'react-native';

type Props = {
  title: string;
  foreground: string;
  border: string;
};

export const MapHeader = ({ title, foreground, border: _border }: Props) => {
  return (
    <View style={[styles.wrapper]}>
      <Text className="text-2xl font-semibold" style={{ color: foreground, letterSpacing: -0.4 }}>
        {title}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
  },
});
