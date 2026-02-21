import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { SendIcon } from 'lucide-react-native';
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
        <View className="flex-1 px-4 pt-6">
          <Text className="text-2xl font-bold">Health Chatbot</Text>
          <Text className="mt-1 text-sm text-muted-foreground">
            Quick health notes and reminders.
          </Text>

          <ScrollView
            className="mt-4 flex-1"
            contentContainerClassName="gap-2 pb-6"
            contentInset={{ bottom: 32 }}
            scrollIndicatorInsets={{ bottom: 32 }}>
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

          <View style={{ paddingBottom: insets.bottom + 56 }}>
            <View className="flex-row items-center gap-3 rounded-3xl border border-border/60 bg-card px-3 py-2 shadow-sm shadow-black/10">
              <TextInput
              className="h-12 flex-1 px-2 text-base text-foreground"
              value={value}
              onChangeText={setValue}
              placeholder="Message your health assistant..."
              placeholderTextColor="#A1A1AA"
              onSubmitEditing={sendMessage}
              returnKeyType="send"
              editable={!isStreaming}
              />
              <Button
                size="icon"
                className={`rounded-2xl ${isStreaming ? 'bg-zinc-400' : 'bg-signature'}`}
                onPress={sendMessage}
                disabled={isStreaming}
                accessibilityLabel="Send message">
                <Icon as={SendIcon} className="size-4 text-white" />
              </Button>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
