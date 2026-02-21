import { Text } from '@/components/ui/text';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function RecordsScreen() {
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <View className="flex-1 items-center justify-center p-4">
        <Text className="text-lg font-semibold">Records</Text>
        <Text className="text-sm text-muted-foreground">Coming soon</Text>
      </View>
    </SafeAreaView>
  );
}
