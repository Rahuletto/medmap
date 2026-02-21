import { SocialConnections } from '@/components/social-connections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { useSignUp } from '@clerk/clerk-expo';
import { Link, useRouter } from 'expo-router';
import * as React from 'react';
import { TextInput, View } from 'react-native';

export function SignUpForm() {
  const router = useRouter();
  const { signUp, isLoaded } = useSignUp();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [step, setStep] = React.useState<'email' | 'password'>('email');
  const passwordInputRef = React.useRef<TextInput>(null);
  const [error, setError] = React.useState<{ email?: string; password?: string }>({});

  async function onSubmit() {
    if (!isLoaded) return;

    // Start sign-up process using email and password provided
    try {
      await signUp.create({
        emailAddress: email,
        password,
      });

      // Send user an email with verification code
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });

      router.push(`/(auth)/sign-up/verify-email?email=${email}`);
    } catch (err) {
      // See https://go.clerk.com/mRUDrIe for more info on error handling
      if (err instanceof Error) {
        const isEmailMessage =
          err.message.toLowerCase().includes('identifier') ||
          err.message.toLowerCase().includes('email');
        setError(isEmailMessage ? { email: err.message } : { password: err.message });
        return;
      }
      console.error(JSON.stringify(err, null, 2));
    }
  }

  function onEmailNext() {
    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setError({ email: 'Email is required.' });
      return;
    }
    if (!/\S+@\S+\.\S+/.test(normalizedEmail)) {
      setError({ email: 'Please enter a valid email address.' });
      return;
    }

    setError((prev) => ({ ...prev, email: '' }));
    setEmail(normalizedEmail);
    setStep('password');

    requestAnimationFrame(() => {
      passwordInputRef.current?.focus();
    });
  }

  function onEmailSubmitEditing() {
    onEmailNext();
  }

  return (
    <View className="gap-4">
      <Text className="text-2xl font-semibold">Sign up</Text>
      {step === 'email' ? <SocialConnections /> : null}
      {step === 'email' ? (
        <View className="flex-row items-center">
          <Separator className="flex-1" />
          <Text className="px-4 text-sm text-muted-foreground">or</Text>
          <Separator className="flex-1" />
        </View>
      ) : null}
      <View className="gap-4">
        <View className="gap-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            placeholder="m@example.com"
            keyboardType="email-address"
            autoComplete="email"
            autoCapitalize="none"
            onChangeText={setEmail}
            onSubmitEditing={onEmailSubmitEditing}
            returnKeyType="next"
            submitBehavior="submit"
          />
          {error.email ? (
            <Text className="text-sm font-medium text-destructive">{error.email}</Text>
          ) : null}
        </View>
        {step === 'password' ? (
          <View className="gap-1.5">
            <View className="flex-row items-center">
              <Label htmlFor="password">Password</Label>
            </View>
            <Input
              ref={passwordInputRef}
              id="password"
              secureTextEntry
              onChangeText={setPassword}
              returnKeyType="send"
              onSubmitEditing={onSubmit}
            />
            {error.password ? (
              <Text className="text-sm font-medium text-destructive">{error.password}</Text>
            ) : null}
          </View>
        ) : null}
        {step === 'email' ? (
          <Button className="w-full" onPress={onEmailNext}>
            <Text>Next</Text>
          </Button>
        ) : (
          <View className="flex-row gap-2">
            <Button variant="outline" className="flex-1" onPress={() => setStep('email')}>
              <Text>Back</Text>
            </Button>
            <Button className="flex-1" onPress={onSubmit}>
              <Text>Continue</Text>
            </Button>
          </View>
        )}
      </View>
      <Text className="text-sm">
        Already have an account?{' '}
        <Link href="/(auth)/sign-in" dismissTo className="text-sm underline underline-offset-4">
          Sign in
        </Link>
      </Text>
    </View>
  );
}
