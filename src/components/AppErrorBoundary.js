import React, { Component } from 'react';
import { Pressable, SafeAreaView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemeContext } from '../theme';

class AppErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static contextType = ThemeContext; // outside the provider, so always light
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    const { colors: C, styles } = this.context;
    if (this.state.error) return <SafeAreaView style={styles.errorScreen}><View style={styles.errorCard}><Ionicons name="alert-circle-outline" size={32} color={C.red} /><Text style={styles.errorTitle}>Morrow needs a refresh</Text><Text style={styles.errorCopy}>The app hit an unexpected error. Reload it once to continue.</Text><Pressable style={styles.errorButton} onPress={() => this.setState({ error: null })}><Text style={styles.errorButtonText}>Try again</Text></Pressable></View></SafeAreaView>;
    return this.props.children;
  }
}

export { AppErrorBoundary };
