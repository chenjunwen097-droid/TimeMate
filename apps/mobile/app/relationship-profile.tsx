import { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useRouter } from 'expo-router';
import { PenLine, Plus } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { PearlReviewHeader, blushGlass } from '../src/components/review/ReviewOverview';
import {
  BackButton,
  GhostButton,
  GlassSurface,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '../src/components';
import { useAuth, useGuardReview } from '../src/providers';
import {
  PREFERENCE_CATEGORY_LABELS,
  PREFERENCE_MAX_COUNT,
  PREFERENCE_MAX_LENGTH,
  RELATIONSHIP_STATE_LABELS,
  type PersonalPreference,
  type PreferenceCategory,
} from '../src/state/guardReview';
import { useThemeMode, useThemeTokens } from '../src/theme';
import { pearl } from '../src/theme/pearl';
import { warmGlass } from '../src/theme/warmGlass';

const CATEGORIES: PreferenceCategory[] = [
  'communication_preference',
  'emotional_trigger',
  'soothing_style',
];

const { color } = warmGlass;
const FILTERS = {
  light: { active: ['#FFEAB5', '#FFD279'], idle: ['#FFFAF7', '#FCEDE5'] },
  dark: { active: [color.honeyGlass + 'BD', color.honeyGlass + '75'], idle: warmGlass.glass },
} as const;

/**
 * `/relationship-profile` — 相处档案 (`spec.md` §2.3.4, ADR-0005).
 *
 * - Full CRUD for user's private「个人沟通偏好」(3 categories, <=240 chars, cap 15).
 * - Neutral 30-day「关系阶段评估」summary using discrete states only (no numeric scores).
 */
export default function RelationshipProfileScreen() {
  const tokens = useThemeTokens();
  const mode = useThemeMode();
  const light = mode === 'light';
  const router = useRouter();
  const { tier, requestAccess } = useAuth();
  const {
    guardStatus,
    preferences,
    preferenceError,
    addPreference,
    updatePreference,
    deletePreference,
    evaluations,
  } = useGuardReview();

  const [filter, setFilter] = useState<'all' | PreferenceCategory>('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftCategory, setDraftCategory] =
    useState<PreferenceCategory>('communication_preference');
  const [draftSummary, setDraftSummary] = useState('');

  const filtered = useMemo(
    () =>
      filter === 'all'
        ? preferences
        : preferences.filter((item) => item.category === filter),
    [preferences, filter],
  );

  const openNewEditor = () => {
    setEditingId(null);
    setDraftCategory(filter === 'all' ? 'communication_preference' : filter);
    setDraftSummary('');
    setEditorOpen(true);
  };

  const openEditEditor = (item: PersonalPreference) => {
    setEditingId(item.id);
    setDraftCategory(item.category);
    setDraftSummary(item.summary);
    setEditorOpen(true);
  };

  const [saving, setSaving] = useState(false);
  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const ok = editingId
        ? await updatePreference(editingId, draftCategory, draftSummary)
        : await addPreference(draftCategory, draftSummary);
      if (ok) {
        setEditorOpen(false);
        setEditingId(null);
        setDraftSummary('');
      }
    } finally {
      setSaving(false);
    }
  };

  if (tier === 'guest') {
    return (
      <Screen safeAreaBottom>
        <View style={styles.gateWrap}>
          <BackButton onPress={() => router.back()} />
          <Text style={[styles.heading, { color: tokens.textPrimary }]}>相处档案</Text>
          <Text style={[styles.gateSub, { color: tokens.textSecondary }]}>
            登录后可维护仅归属你本人的沟通偏好，并在配对且开启沟通守护后查看阶段小结。
          </Text>
          <PrimaryButton
            label="去登录"
            onPress={() => requestAccess('mamai_preferences', '/relationship-profile')}
          />
        </View>
      </Screen>
    );
  }

  // Spec §2.3.4: show the 30-day neutral stage summary when available.
  const month = evaluations.find((ev) =>
    ev.windowLabel === '近 30 天' && ev.summary.trim() && !ev.summary.includes('暂无文字小结'),
  );
  const atLimit = preferences.length >= PREFERENCE_MAX_COUNT;
  const summary = guardStatus === 'active' ? month : null;

  return (
    <Screen safeAreaBottom>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <PearlReviewHeader />
        <GlassSurface fillGradient={light ? blushGlass : warmGlass.rose} contentStyle={styles.preferences}>
          <View style={styles.pearlHeading}>
            <View style={{ flexShrink: 1 }}>
              <Text style={[styles.pearlTitle, { color: tokens.textPrimary }]}>我的相处偏好</Text>
              <Text style={[styles.pearlLabel, { color: tokens.textSecondary }]}>已记录 {preferences.length} 条</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="新增偏好"
              accessibilityState={{ disabled: atLimit || editorOpen }}
              disabled={atLimit || editorOpen}
              hitSlop={7}
              onPress={openNewEditor}
              style={[styles.add, !light && styles.darkAdd, (atLimit || editorOpen) && styles.dim]}
            >
              <Plus size={16} color={tokens.textAccent} />
              <Text style={[styles.pearlLabel, { color: tokens.textPrimary }]}>新增</Text>
            </Pressable>
          </View>
          {atLimit ? (
            <Text style={[styles.pearlLabel, { color: tokens.textSecondary, marginHorizontal: 10 }]}>
              已达 {PREFERENCE_MAX_COUNT} 条上限，可先整理已有偏好。
            </Text>
          ) : null}

          {preferenceError && !editorOpen ? (
            <Text style={[styles.errorText, { color: tokens.danger }]}>
              {preferenceError}
            </Text>
          ) : null}

          {/* Category Filter chips */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pearlFilters}>
            {(['all', ...CATEGORIES] as const).map((category) => {
              const active = filter === category;
              return (
                <Pressable
                  key={category}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  aria-pressed={active}
                  onPress={() => setFilter(category)}
                  style={styles.chipTarget}
                >
                  <LinearGradient
                    colors={active ? FILTERS[mode].active : FILTERS[mode].idle}
                    style={[styles.filterChip, styles.pearlChip, !light && { borderColor: active ? color.action : tokens.l1Border, shadowOpacity: 0 }]}
                  >
                    <Text style={[styles.filterText, { color: active ? tokens.textAccent : tokens.textSecondary }]}>
                      {category === 'all' ? '全部' : PREFERENCE_CATEGORY_LABELS[category]}
                    </Text>
                  </LinearGradient>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Inline Editor Card (opaque Surface L2 background) */}
          {editorOpen ? (
            <View
              style={[
                styles.editorCard,
                {
                  backgroundColor: tokens.overlayOpaqueBg,
                  borderColor: light ? '#FFFFFF' : tokens.l1Border,
                },
              ]}
            >
              <Text style={[pearl.sectionTitle, { color: tokens.textPrimary }]}>
                {editingId ? '编辑个人沟通偏好' : '新增个人沟通偏好'}
              </Text>
              <View style={styles.filterRow}>
                {CATEGORIES.map((cat) => {
                  const selected = draftCategory === cat;
                  return (
                    <Pressable
                      key={cat}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      aria-pressed={selected}
                      hitSlop={4}
                      onPress={() => setDraftCategory(cat)}
                      style={[
                        styles.filterChip,
                        {
                          backgroundColor: selected
                            ? tokens.tabBarActiveBg
                            : tokens.surfaceL1Bg,
                        },
                        styles.pearlChip, styles.editorChip,
                        light ? selected && styles.selectedChip : { borderColor: selected ? tokens.textAccent : tokens.l1Border, shadowOpacity: 0 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterText,
                          { color: selected ? tokens.textAccent : tokens.textSecondary },
                        ]}
                      >
                        {PREFERENCE_CATEGORY_LABELS[cat]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                value={draftSummary}
                onChangeText={setDraftSummary}
                maxLength={PREFERENCE_MAX_LENGTH}
                multiline
                placeholder="例如：有分歧时先说感受，再慢慢找办法…"
                placeholderTextColor={tokens.textSecondary}
                style={[
                  styles.editorInput,
                  pearl.field, styles.pearlEditor,
                  !light && { color: tokens.textPrimary, borderColor: tokens.l1Border, backgroundColor: color.deepInset },
                ]}
              />
              <View style={styles.editorMetaRow}>
                <Text style={[styles.charCount, { color: tokens.textSecondary }]}>
                  {draftSummary.length}/{PREFERENCE_MAX_LENGTH}
                </Text>
                {preferenceError ? (
                  <Text style={[styles.errorText, { color: light ? tokens.textAccent : tokens.danger }]}>
                    {preferenceError}
                  </Text>
                ) : null}
              </View>
              <View style={styles.editorActions}>
                <SecondaryButton
                  flex
                  label="取消"
                  onPress={() => {
                    setEditorOpen(false);
                    setEditingId(null);
                  }}
                />
                <PrimaryButton
                  flex
                  label={saving ? '保存中…' : '保存'}
                  onPress={handleSave}
                />
              </View>
            </View>
          ) : null}

          {/* Preference list (Surface L1) */}
          <View style={styles.list}>
            {filtered.length === 0 ? (
              editorOpen ? null : preferences.length > 0 ? (
                <Text style={[styles.emptyText, { color: tokens.textSecondary, padding: 16 }]}>
                  这个分类还没有记录
                </Text>
              ) : !preferenceError ? <ArchiveExamples onAdd={openNewEditor} /> : null
            ) : (
              filtered.map((item) => (
                <GlassSurface key={item.id} level="L1" contentStyle={styles.prefCard}>
                  <View style={styles.prefTop}>
                    <View style={[styles.tagChip, { borderColor: tokens.l1Border }]}>
                      <Text style={[styles.tagText, { color: tokens.textAccent }]}>
                        {PREFERENCE_CATEGORY_LABELS[item.category]}
                        {item.source === 'auto' ? ' · 麦麦自动记住' : ''}
                      </Text>
                    </View>
                    <View style={styles.prefActions}>
                      {item.source !== 'auto' ? (
                        <GhostButton
                          compact
                          label="编辑"
                          onPress={() => openEditEditor(item)}
                        />
                      ) : null}
                      <GhostButton
                        compact
                        label="删除"
                        color={tokens.textSecondary}
                        onPress={() => deletePreference(item.id)}
                      />
                    </View>
                  </View>
                  <Text style={[styles.prefText, { color: tokens.textPrimary }]}>
                    {item.summary}
                  </Text>
                </GlassSurface>
              ))
            )}
          </View>
        </GlassSurface>
        <GlassSurface borderRadius={22} fillGradient={light ? undefined : warmGlass.honey} contentStyle={styles.month}>
          <View style={styles.evalHeader}>
            <Text style={[styles.pearlTitle, { color: tokens.textPrimary, flexShrink: 1 }]}>近 30 天相处小结</Text>
            <View style={[styles.statePill, light ? styles.pearlState : styles.darkState]}>
              <Text style={[styles.statePillText, { color: tokens.textAccent }]}>
                {summary ? RELATIONSHIP_STATE_LABELS[summary.state] : '暂无小结'}
              </Text>
            </View>
          </View>
          <Text style={[styles.pearlLabel, { color: tokens.textSecondary }]}>
            {summary ? summary.summary : guardStatus === 'active'
              ? '沟通守护已开启。授权对话足够后，麦麦会整理一份中性的相处小结。'
              : '双方开启沟通守护且授权对话足够后，麦麦会整理一份中性的相处小结。'}
          </Text>
          <Text style={[styles.pearlLabel, styles.monthFoot, { borderTopColor: tokens.l1Border, color: tokens.textSecondary }]}>
            不打分 · 不贴标签
          </Text>
        </GlassSurface>
      </ScrollView>
    </Screen>
  );
}

function ArchiveExamples({ onAdd }: { onAdd: () => void }) {
  const tokens = useThemeTokens();
  const dark = useThemeMode() === 'dark';
  return (
    <GlassSurface
      level={dark ? 'L1' : 'L2'}
      borderRadius={23}
      fillGradient={dark ? warmGlass.reading : ['rgba(255,248,243,0.78)', 'rgba(255,225,226,0.55)', 'rgba(255,248,240,0.62)']}
      contentStyle={styles.examples}
    >
      {dark ? (
        <Image source={require('../assets/home/amber-glow-soft.png')} tintColor={color.warmGlow} style={styles.diaryGlow} accessible={false} />
      ) : null}
      <Image
        source={dark
          ? require('../assets/dark/warm-glass/archive-diary-pen.png')
          : require('../assets/light/pearl-glow/archive-diary-pen.png')}
        accessible={false}
        style={[styles.diary, dark && styles.darkDiary]}
        resizeMode="contain"
      />
      <Text style={[styles.emptyTitle, { color: tokens.textPrimary }]}>从一个小习惯开始</Text>
      <Text style={[styles.explanation, { color: tokens.textSecondary }]}>
        你可以记下自己喜欢怎样被倾听、安慰，或需要独处的时刻。
      </Text>
      {['情绪上来时，我想先安静一会儿。', '比起建议，我有时候更想被听见。'].map(example => (
        <View key={example} style={[styles.exampleRow, dark && styles.darkExample]}>
          <Text style={[styles.exampleTag, dark && styles.darkTag, { color: tokens.textAccent }]}>举个例子</Text>
          <Text style={[styles.exampleText, { color: tokens.textPrimary }]}>{example}</Text>
        </View>
      ))}
      <PrimaryButton icon={PenLine} height={44} label="写下第一条偏好" style={styles.first} onPress={onAdd} />
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  scroll: {
    width: '100%', maxWidth: 630, alignSelf: 'center',
    paddingHorizontal: 15, paddingTop: 10, paddingBottom: 40, gap: 12,
  },
  preferences: { paddingTop: 16, paddingHorizontal: 6, paddingBottom: 8, gap: 6 },
  pearlHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginHorizontal: 10 },
  pearlTitle: { fontSize: 18, lineHeight: 26, fontWeight: '700' },
  pearlLabel: { fontSize: 12.5, lineHeight: 19, fontWeight: '500' },
  add: {
    borderRadius: 18, minHeight: 31, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 5,
    borderWidth: 1, borderColor: '#FFF', backgroundColor: 'rgba(255,232,218,0.70)',
  },
  darkAdd: { borderColor: color.rim + '8C', backgroundColor: color.cocoaGlass + 'BE' },
  dim: { opacity: 0.5 },
  pearlFilters: { paddingHorizontal: 8, gap: 7 },
  chipTarget: { minHeight: 44, justifyContent: 'center' },
  pearlChip: {
    borderColor: '#FFF', borderRadius: 18, paddingHorizontal: 11, minHeight: 30, justifyContent: 'center',
    shadowColor: '#BA7D56', shadowOpacity: 0.17, shadowOffset: { width: 0, height: 3 }, shadowRadius: 5,
  },
  examples: { paddingHorizontal: 14, paddingTop: 21, paddingBottom: 17, alignItems: 'center' },
  diary: { width: 104, height: 100, marginBottom: 5 },
  darkDiary: { transform: [{ scale: 1.28 }] },
  diaryGlow: { position: 'absolute', top: -14, width: 236, height: 178, opacity: 0.54 },
  darkExample: { backgroundColor: color.deepInset + 'B3', borderColor: color.rim + '59', shadowOpacity: 0 },
  darkTag: { backgroundColor: color.honeyGlass + 'CC' },
  explanation: { fontSize: 11.5, fontWeight: '500', lineHeight: 18, textAlign: 'center', marginTop: 3, marginBottom: 7 },
  exampleRow: {
    width: '100%', minHeight: 36, marginTop: 7, gap: 8, borderRadius: 17, paddingHorizontal: 10, paddingVertical: 5,
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#FFF', backgroundColor: 'rgba(255,250,246,0.48)',
    shadowColor: '#A77A63', shadowOpacity: 0.12, shadowOffset: { width: 0, height: 3 }, shadowRadius: 5,
  },
  exampleTag: { fontSize: 11.5, fontWeight: '600', lineHeight: 18, backgroundColor: '#FDE5C9', paddingHorizontal: 9, paddingVertical: 2, borderRadius: 11, overflow: 'hidden' },
  exampleText: { flex: 1, fontSize: 12, fontWeight: '500', lineHeight: 18 },
  first: { marginTop: 17, minWidth: 188 },
  month: { paddingHorizontal: 17, paddingVertical: 15, gap: 11 },
  pearlState: { borderColor: '#FFF', backgroundColor: '#FBECDD' },
  darkState: { borderColor: color.rim + '97', backgroundColor: color.deepInset + '80' },
  monthFoot: { borderTopWidth: 1, paddingTop: 11 },
  heading: { fontSize: 28, lineHeight: 36, fontWeight: '700' },
  evalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statePill: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  statePillText: { fontSize: 11, fontWeight: '600' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChip: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterText: { fontSize: 12, fontWeight: '600' },
  editorCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 10,
  },
  editorChip: { minHeight: 36, paddingHorizontal: 9 },
  selectedChip: { backgroundColor: '#FFDE96' },
  pearlEditor: { minHeight: 106, lineHeight: 23, backgroundColor: '#FFF8F1' },
  editorInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    lineHeight: 19,
    minHeight: 74,
    textAlignVertical: 'top',
  },
  editorMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  charCount: { fontSize: 11 },
  errorText: { fontSize: 12, flexShrink: 1, textAlign: 'right' },
  editorActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  list: { gap: 10 },
  emptyTitle: { fontSize: 18, lineHeight: 26, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 13, lineHeight: 20, textAlign: 'center' },
  prefCard: { padding: 16, gap: 8 },
  prefTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tagChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  tagText: { fontSize: 11, fontWeight: '600' },
  prefActions: { flexDirection: 'row', gap: 14 },
  prefText: { fontSize: 14, lineHeight: 20 },
  gateWrap: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    gap: 12,
  },
  gateSub: { fontSize: 14, lineHeight: 20 },
});
