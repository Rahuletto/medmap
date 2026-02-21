import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { ArrowUp, Square } from 'lucide-react-native';
import * as React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
};

export default function ChatbotScreen() {
  const insets = useSafeAreaInsets();
  const composerBottomPadding = insets.bottom + (Platform.OS === 'android' ? 88 : 50);
  const messagesBottomInset = Platform.OS === 'android' ? 56 : 32;
  const streamTimer = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const [messages, setMessages] = React.useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Hi! Ask me about medications, symptoms, or healthy habits.',
    },
  ]);
  const [value, setValue] = React.useState('');
  const [isStreaming, setIsStreaming] = React.useState(false);

  React.useEffect(() => {
    return () => {
      if (streamTimer.current) {
        clearInterval(streamTimer.current);
      }
    };
  }, []);

  function streamAssistantMessage(fullText: string) {
    const assistantId = `assistant-${Date.now() + 1}`;
    setMessages((prev) => [...prev, { id: assistantId, role: 'assistant', content: '' }]);
    setIsStreaming(true);

    let index = 0;
    if (streamTimer.current) clearInterval(streamTimer.current);

    streamTimer.current = setInterval(() => {
      index += 1;
      const next = fullText.slice(0, index);
      setMessages((prev) =>
        prev.map((message) =>
          message.id === assistantId ? { ...message, content: next } : message
        )
      );

      if (index >= fullText.length) {
        if (streamTimer.current) clearInterval(streamTimer.current);
        streamTimer.current = null;
        setIsStreaming(false);
      }
    }, 16);
  }

  function sendMessage() {
    if (isStreaming) return;
    const content = value.trim();
    if (!content) return;

    setMessages((prev) => [...prev, { id: `user-${Date.now()}`, role: 'user', content }]);
    setValue('');
    streamAssistantMessage('Noted. I can help you track this in your records.');
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={8}>
        <View className="flex-1 px-4">
          {/*<Text className="text-2xl font-semibold">Health Chatbot</Text>*/}
          {/*<Text className="mt-1 text-sm text-muted-foreground">
            Quick health notes and reminders.
          </Text>*/}

          <ScrollView
            className="mt-4 flex-1"
            contentContainerClassName="gap-2 pb-6"
            contentInset={{ bottom: messagesBottomInset }}
            scrollIndicatorInsets={{ bottom: messagesBottomInset }}>
            {messages.map((message) => (
              <View
                key={message.id}
                className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                  message.role === 'user'
                    ? 'self-end bg-signature'
                    : 'self-start border border-border bg-card/95'
                }`}>
                <Text className={message.role === 'user' ? 'text-white' : ''}>
                  {message.content}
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
                onSubmitEditing={sendMessage}
                returnKeyType="send"
                editable={!isStreaming}
              />

              <Button
                className={`h-10 w-10 rounded-full ${isStreaming ? 'bg-zinc-400' : 'bg-signature'}`}
                onPress={sendMessage}
                disabled={isStreaming}
                accessibilityLabel={isStreaming ? 'Stop streaming' : 'Send message'}>
                <Icon as={ArrowUp} className="size-6 text-background" />
              </Button>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
