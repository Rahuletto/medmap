import SheetSvg from '@/assets/sheet.svg';
import * as React from 'react';
import { View } from 'react-native';

export function AuthHeroCard() {
  return (
    <View className="w-full overflow-hidden rounded-3xl" style={{ aspectRatio: 373 / 468 }}>
      <SheetSvg width="100%" height="100%" />
    </View>
  );
}
