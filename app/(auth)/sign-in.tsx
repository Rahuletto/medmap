import { AuthHeroCard } from '@/components/auth-hero-card';
import { SignInForm } from '@/components/sign-in-form';
import * as React from 'react';
import { ScrollView, View } from 'react-native';

export default function SignInScreen() {
  return (
    <ScrollView
      className="bg-background"
      keyboardShouldPersistTaps="handled"
      contentContainerClassName="min-h-full p-4 pt-safe pb-8"
      keyboardDismissMode="interactive">
      <View className="w-full">
        <AuthHeroCard />
      </View>
      <View className="mt-5 max-w-sm px-2">
        <SignInForm />
      </View>
    </ScrollView>
  );
}
