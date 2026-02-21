import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Text } from '@/components/ui/text';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useUser } from '@clerk/clerk-expo';
import { useTheme } from '@react-navigation/native';
import { BlurView } from 'expo-blur';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const PILL_INSET = 4;
const BAR_PADDING = 6;

export function LiquidTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { colorScheme } = useColorScheme();
  const { user } = useUser();
  const isDark = colorScheme === 'dark';
  const [barWidth, setBarWidth] = React.useState(0);
  const translateX = React.useRef(new Animated.Value(PILL_INSET)).current;

  const tabCount = state.routes.length;
  const slotWidth = barWidth > 0 ? (barWidth - BAR_PADDING * 2) / tabCount : 0;
  const pillWidth = Math.max(slotWidth - PILL_INSET * 2, 0);

  const animateToIndex = React.useCallback(
    (index: number) => {
      if (!slotWidth) return;
      const target = BAR_PADDING + index * slotWidth + PILL_INSET;
      Animated.spring(translateX, {
        toValue: target,
        useNativeDriver: true,
        stiffness: 260,
        damping: 24,
        mass: 0.9,
      }).start();
    },
    [slotWidth, translateX]
  );

  React.useEffect(() => {
    if (!slotWidth) return;
    translateX.setValue(BAR_PADDING + state.index * slotWidth + PILL_INSET);
  }, [slotWidth, state.index, translateX]);

  const navigateToIndex = React.useCallback(
    (index: number) => {
      const route = state.routes[index];
      if (!route) return;
      const isFocused = state.index === index;
      const event = navigation.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });

      if (!isFocused && !event.defaultPrevented) {
        navigation.navigate(route.name, route.params);
      }
    },
    [navigation, state.index, state.routes]
  );

  function onBarLayout(event: LayoutChangeEvent) {
    setBarWidth(event.nativeEvent.layout.width);
  }

  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        paddingBottom: Math.max(insets.bottom, 8),
        paddingHorizontal: 14,
      }}
      pointerEvents="box-none"
      className="bg-transparent pt-2"
    >
      <View className="flex-row items-end gap-3">
        <View
          onLayout={onBarLayout}
          className={`flex-1 overflow-hidden rounded-full border ${
            isDark ? 'border-white/15 bg-zinc-900/35' : 'border-zinc-300 bg-zinc-100/35'
          }`}
        >
          <BlurView
            intensity={isDark ? 45 : 55}
            tint={isDark ? 'dark' : 'light'}
            experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : 'none'}
            style={StyleSheet.absoluteFillObject}
          />
          <View
            style={StyleSheet.absoluteFillObject}
            className={isDark ? 'bg-zinc-900/35' : 'bg-zinc-100/35'}
          />

          {barWidth > 0 ? (
            <Animated.View
              style={{
                width: pillWidth,
                transform: [{ translateX }],
              }}
              className={`absolute bottom-1 top-1 z-10 rounded-full border ${
                isDark ? 'border-white/15 bg-zinc-700/95' : 'border-zinc-200 bg-white/95'
              }`}
            />
          ) : null}

          <View className="flex-row px-[6px] py-[6px]">
            {state.routes.map((route, index) => {
              const isFocused = state.index === index;
              const options = descriptors[route.key].options;
              const label =
                typeof options.tabBarLabel === 'string'
                  ? options.tabBarLabel
                  : typeof options.title === 'string'
                    ? options.title
                    : route.name;

              const color = isFocused ? (isDark ? '#f4f4f5' : '#111827') : colors.text + '99';

              return (
                <Pressable
                  key={route.key}
                  onPress={() => {
                    navigateToIndex(index);
                    animateToIndex(index);
                  }}
                  onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
                  style={{ flex: 1 }}
                  className="z-20 items-center justify-center gap-1 rounded-full py-2"
                >
                  {options.tabBarIcon
                    ? options.tabBarIcon({ focused: isFocused, color, size: 18 })
                    : null}
                  <Text className="text-[11px] font-medium" style={{ color }}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Pressable
          onPress={() => {
            const parent = navigation.getParent();
            if (parent) {
              parent.navigate('profile' as never);
            }
          }}
          className={`size-12 items-center justify-center rounded-full border ${
            isDark ? 'border-white/15 bg-zinc-900/65' : 'border-zinc-300 bg-zinc-100/85'
          }`}
          accessibilityLabel="Open profile"
        >
          <Avatar alt="User avatar" className="size-9">
            <AvatarImage source={user?.imageUrl ? { uri: user.imageUrl } : undefined} />
            <AvatarFallback>
              <Text className="text-xs font-semibold">
                {(user?.firstName?.[0] ?? user?.emailAddresses?.[0]?.emailAddress?.[0] ?? 'U').toUpperCase()}
              </Text>
            </AvatarFallback>
          </Avatar>
        </Pressable>
      </View>
    </View>
  );
}
