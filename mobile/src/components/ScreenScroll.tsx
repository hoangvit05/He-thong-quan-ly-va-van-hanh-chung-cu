import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, ScrollViewProps } from 'react-native';

import { colors } from './ResidentUI';

// Give every screen/modal a bounded scroll area and keep controls reachable with the keyboard open.
export function ScreenScroll({ style, ...props }: ScrollViewProps) {
  return <KeyboardAvoidingView style={{ flex: 1, minHeight: 0, backgroundColor: colors.background }}
    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      nestedScrollEnabled {...props} style={[{ flex: 1 }, style]} />
  </KeyboardAvoidingView>;
}
