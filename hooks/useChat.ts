import { useState, useCallback, useEffect } from 'react';
import { useUser } from '@clerk/clerk-expo';
import { getMedBotReply, ChatMessage } from '../lib/medbot';
import { getUserContext } from '../lib/queries';

const WELCOME: ChatMessage = {
  role: 'assistant',
  content: "Hi! I'm MedBot 👋 Ask me anything about your medications or health history.",
};

export function useChat() {
  const { user } = useUser();
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [isLoading, setIsLoading] = useState(false);
  const [userContext, setUserContext] = useState('');

  useEffect(() => {
    if (!user?.id) return;
    getUserContext(user.id).then(setUserContext).catch(console.error);
  }, [user?.id]);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || isLoading) return;

    const userMsg: ChatMessage = { role: 'user', content: text };
    setMessages(prev => [...prev, userMsg]);
    setIsLoading(true);

    try {
      const history = [...messages, userMsg];
      const reply = await getMedBotReply(text, history, userContext);
      setMessages(prev => [...prev, { role: 'assistant', content: reply }]);
    } catch (err: any) {
      console.log('GROQ ERROR:', err?.message);
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: "Sorry, something went wrong. Please try again.",
      }]);
    } finally {
      setIsLoading(false);
    }
  }, [messages, isLoading, userContext]);

  return { messages, isLoading, sendMessage };
}