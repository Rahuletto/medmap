import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { ArrowUp } from 'lucide-react-native';
import * as React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChat } from '../../hooks/useChat';

type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
};

export default function ChatbotScreen() {
  const insets = useSafeAreaInsets();
  const composerBottomPadding = insets.bottom + (Platform.OS === 'android' ? 88 : 50);
  const messagesBottomInset = Platform.OS === 'android' ? 56 : 32;
  const scrollRef = React.useRef<ScrollView>(null);
  const [value, setValue] = React.useState('');
  const { messages, isLoading, sendMessage } = useChat();

  React.useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    return () => clearTimeout(t);
  }, [messages]);
  function handleSend() {
    const content = value.trim();
    if (!content || isLoading) return;
    setValue('');
    sendMessage(content);
  }


  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={8}>
        <View className="flex-1 px-4">
          <ScrollView
            ref={scrollRef}
            className="mt-4 flex-1"
            contentContainerClassName="gap-2 pb-6"
            contentInset={{ bottom: messagesBottomInset }}
            scrollIndicatorInsets={{ bottom: messagesBottomInset }}>
            {messages.map((msg, i) => (
              <View
                key={i}
                className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                  msg.role === 'user'
                    ? 'self-end bg-signature'
                    : 'self-start border border-border bg-card/95'
                }`}>
                <Text className={msg.role === 'user' ? 'text-white' : ''}>
                  {msg.content}
                </Text>
              </View>
            ))}
          </ScrollView>

          <View style={{ paddingBottom: composerBottomPadding }}>
            <View className="mb-4 flex-row items-center rounded-[30px] border border-border/70 bg-card p-1">
              <TextInput
                className="flex-1 px-3 text-foreground"
                value={value}
                onChangeText={setValue}
                placeholder="Message"
                placeholderTextColor="#9CA3AF"
                onSubmitEditing={handleSend}
                returnKeyType="send"
                editable={!isLoading}
              />
              <Button
                className={`h-10 w-10 rounded-full ${isLoading ? 'bg-zinc-400' : 'bg-signature'}`}
                onPress={handleSend}
                disabled={isLoading}
                accessibilityLabel={isLoading ? 'Loading...' : 'Send message'}>
                <Icon as={ArrowUp} className="size-6 text-background" />
              </Button>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>

  );
}
