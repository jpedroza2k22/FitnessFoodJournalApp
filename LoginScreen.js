import React, { useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { authenticate } from './auth';
import RegisterScreen from './RegisterScreen';

export default function LoginScreen({ onSignIn }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [registering, setRegistering] = useState(false);
  const submitting = useRef(false);

  const handleSignIn = async () => {
    if (submitting.current) return;
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }

    submitting.current = true;
    setLoading(true);
    setError('');
    try {
      const user = await authenticate(email.trim(), password);
      setPassword('');
      onSignIn(user);
    } catch (signInError) {
      setError(signInError.message);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  if (registering) {
    return <RegisterScreen onShowSignIn={() => setRegistering(false)} />;
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Image
            source={require('./assets/icon.png')}
            accessibilityLabel="Fitness for the Kingdom Food Journal"
            style={styles.logo}
          />
          <Text style={styles.title}>Sign In</Text>
          <Text style={styles.label}>Email</Text>
          <TextInput
            accessibilityLabel="Email"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            editable={!loading}
            style={styles.input}
          />
          <Text style={styles.label}>Password</Text>
          <TextInput
            accessibilityLabel="Password"
            autoCapitalize="none"
            autoComplete="current-password"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            editable={!loading}
            onSubmitEditing={handleSignIn}
            style={styles.input}
          />
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <TouchableOpacity
            accessibilityRole="button"
            disabled={loading}
            onPress={handleSignIn}
            style={styles.button}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Sign In</Text>}
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={loading}
            onPress={() => { setError(''); setRegistering(true); }}
            style={styles.linkButton}
          >
            <Text style={styles.link}>New here? Create an account</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  content: { flexGrow: 1, justifyContent: 'flex-start', padding: 24, paddingTop: 50 },
  logo: { width: 160, height: 160, alignSelf: 'center', resizeMode: 'contain', marginBottom: 24 },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 24 },
  label: { fontSize: 14, fontWeight: '600', marginBottom: 6 },
  input: { borderWidth: 1, color: '#000', borderColor: '#ccc', padding: 10, marginBottom: 16 },
  error: { color: '#b00020', marginBottom: 16 },
  button: { backgroundColor: '#2196F3', padding: 14, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  linkButton: { marginTop: 20, alignItems: 'center', padding: 8 },
  link: { color: '#2196F3', fontWeight: '600' },
});
