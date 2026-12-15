import React, { useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { requestRegistration } from './auth';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function RegisterScreen({ onShowSignIn }) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);

  const handleRegister = async () => {
    if (submitting.current) return;
    const first = firstName.trim();
    const last = lastName.trim();
    const address = email.trim().toLowerCase();
    if (!first || !last || !address) {
      setError('Enter your first name, last name, and email.');
      return;
    }
    if (!EMAIL_PATTERN.test(address)) {
      setError('Enter a valid email address.');
      return;
    }

    submitting.current = true;
    setLoading(true);
    setError('');
    try {
      await requestRegistration(first, last, address);
      setSubmitted(true);
    } catch (registerError) {
      setError(registerError.message);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'android' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
        >
          <Image
            source={require('./assets/icon.png')}
            accessibilityLabel="Fitness for the Kingdom Food Journal"
            style={styles.logo}
          />
          <Text style={styles.title}>Create your account</Text>
          {submitted ? (
            <Text accessibilityRole="alert" style={styles.success}>
              Check your email. If your account needs a password, we sent a one-time setup link. After setup, sign in with your email and password.
            </Text>
          ) : (
            <>
              <Text style={styles.intro}>
                Register with your name and email address. If your account needs a password, we will email you a one-time setup link.
              </Text>
              <Text style={styles.label}>First name</Text>
              <TextInput
                accessibilityLabel="First name"
                autoComplete="given-name"
                value={firstName}
                onChangeText={setFirstName}
                editable={!loading}
                maxLength={255}
                style={styles.input}
              />
              <Text style={styles.label}>Last name</Text>
              <TextInput
                accessibilityLabel="Last name"
                autoComplete="family-name"
                value={lastName}
                onChangeText={setLastName}
                editable={!loading}
                maxLength={255}
                style={styles.input}
              />
              <Text style={styles.label}>Email</Text>
              <TextInput
                accessibilityLabel="Email"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
                editable={!loading}
                maxLength={180}
                onSubmitEditing={handleRegister}
                style={styles.input}
              />
              {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
              <TouchableOpacity
                accessibilityRole="button"
                disabled={loading}
                onPress={handleRegister}
                style={styles.button}
              >
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Create account</Text>}
              </TouchableOpacity>
              <Text style={styles.note}>
                Password setup links expire after one hour and can only be used once.
              </Text>
            </>
          )}
          <TouchableOpacity accessibilityRole="button" disabled={loading} onPress={onShowSignIn} style={styles.linkButton}>
            <Text style={styles.link}>Already have an account? Sign in</Text>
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
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 16 },
  intro: { fontSize: 14, color: '#333', marginBottom: 20 },
  label: { fontSize: 14, fontWeight: '600', marginBottom: 6 },
  input: { borderWidth: 1, color: '#000', borderColor: '#ccc', padding: 10, marginBottom: 16 },
  error: { color: '#b00020', marginBottom: 16 },
  success: { color: '#1b5e20', fontSize: 15, marginBottom: 16 },
  note: { color: '#666', fontSize: 13, marginTop: 16 },
  button: { backgroundColor: '#2196F3', padding: 14, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  linkButton: { marginTop: 20, alignItems: 'center', padding: 8 },
  link: { color: '#2196F3', fontWeight: '600' },
});
