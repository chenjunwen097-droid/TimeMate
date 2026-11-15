import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/AppChrome';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, spacing } from '@/theme';

export default function MaMaiChatScreen() {
  const insets = useSafeAreaInsets();
  const { mamaiMessages, sendMaMaiMessage } = usePrototype();
  const [input, setInput] = useState('');

  const send = () => {
    if (!input.trim()) return;
    sendMaMaiMessage(input);
    setInput('');
  };

  return (
    <Screen scroll={false} padded={false} bottomInset={false}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <Pressable accessibilityLabel="返回" onPress={() => router.back()} style={styles.headerButton}>
            <Ionicons name="chevron-back" size={22} color={colors.ink} />
          </Pressable>
          <View style={styles.identity}>
            <View style={styles.mamaiAvatar}>
              <Ionicons name="sparkles" size={20} color={colors.lavenderDark} />
              <View style={styles.onlineDot} />
            </View>
            <View>
              <Text style={styles.name}>麦麦</Text>
              <Text style={styles.meta}>你的私密关系助手</Text>
            </View>
          </View>
          <View style={styles.headerButton}>
            <Ionicons name="ellipsis-horizontal" size={20} color={colors.ink} />
          </View>
        </View>

        <View style={styles.privateBanner}>
          <Ionicons name="lock-closed-outline" size={15} color={colors.lavenderDark} />
          <Text style={styles.privateText}>这段聊天只对你自己可见，不会自动通知林屿。</Text>
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.messages}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.dayLabel}>今天</Text>
          {mamaiMessages.map((message) => {
            const mine = message.author === 'me';
            return (
              <View key={message.id} style={[styles.messageRow, mine && styles.messageRowMine]}>
                {!mine ? (
                  <View style={styles.smallAvatar}>
                    <Ionicons name="sparkles" size={14} color={colors.lavenderDark} />
                  </View>
                ) : null}
                <View style={[styles.bubble, mine ? styles.myBubble : styles.mamaiBubble]}>
                  <Text style={[styles.messageText, mine && styles.myMessageText]}>{message.text}</Text>
                </View>
                <Text style={styles.time}>{message.time}</Text>
              </View>
            );
          })}
          <View style={styles.suggestions}>
            {['我想整理今晚的情绪', '帮我看看怎么回复', '陪我想清楚一件事'].map((suggestion) => (
              <Pressable key={suggestion} onPress={() => setInput(suggestion)} style={styles.suggestion}>
                <Text style={styles.suggestionText}>{suggestion}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>

        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom + 10, 18) }]}>
          <TextInput
            accessibilityLabel="麦麦聊天输入"
            multiline
            value={input}
            onChangeText={setInput}
            placeholder="和麦麦说说..."
            placeholderTextColor="rgba(102,99,126,0.52)"
            style={styles.input}
          />
          <Pressable
            accessibilityLabel="发送给麦麦"
            disabled={!input.trim()}
            onPress={send}
            style={[styles.sendButton, !input.trim() && styles.sendDisabled]}
          >
            <Ionicons name="arrow-up" size={20} color={colors.white} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    minHeight: 70,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.66)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  mamaiAvatar: {
    width: 44,
    height: 44,
    borderRadius: 17,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onlineDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#6DB38D',
    borderWidth: 2,
    borderColor: colors.white,
  },
  name: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  meta: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  privateBanner: {
    minHeight: 40,
    marginHorizontal: spacing.x5,
    borderRadius: 18,
    paddingHorizontal: spacing.x3,
    backgroundColor: 'rgba(238,237,255,0.82)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  privateText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  messages: {
    padding: spacing.x4,
    gap: spacing.x4,
    paddingBottom: spacing.x6,
  },
  dayLabel: {
    alignSelf: 'center',
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x2,
  },
  messageRowMine: {
    justifyContent: 'flex-end',
  },
  smallAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    maxWidth: '76%',
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x3,
    borderRadius: 20,
  },
  mamaiBubble: {
    backgroundColor: 'rgba(255,255,255,0.82)',
    borderBottomLeftRadius: 7,
  },
  myBubble: {
    backgroundColor: colors.lavender,
    borderBottomRightRadius: 7,
  },
  messageText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 22,
  },
  myMessageText: {
    color: colors.white,
  },
  time: {
    alignSelf: 'flex-end',
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  suggestions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
    marginTop: spacing.x2,
  },
  suggestion: {
    minHeight: 36,
    borderRadius: 18,
    paddingHorizontal: spacing.x3,
    backgroundColor: 'rgba(255,255,255,0.62)',
    justifyContent: 'center',
  },
  suggestionText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  composer: {
    paddingTop: spacing.x3,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x2,
    backgroundColor: 'rgba(250,249,255,0.93)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 108,
    borderRadius: 22,
    paddingHorizontal: spacing.x4,
    paddingVertical: 10,
    color: colors.ink,
    backgroundColor: colors.white,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 21,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.lavender,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: {
    opacity: 0.38,
  },
});
