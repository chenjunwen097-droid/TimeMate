import { useMemo, useState } from 'react';
import {
  Image,
  Platform,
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
  GUARD_STATUS_LABELS,
  PREFERENCE_CATEGORY_LABELS,
  PREFERENCE_MAX_COUNT,
  PREFERENCE_MAX_LENGTH,
  RELATIONSHIP_STATE_LABELS,
  type PersonalPreference,
  type PreferenceCategory,
} from '../src/state/guardReview';
import { useThemeMode, useThemeTokens } from '../src/theme';
import { pearl } from '../src/theme/pearl';

const CATEGORIES: PreferenceCategory[] = [
  'communication_preference',
  'emotional_trigger',
  'soothing_style',
];

const ARCHIVE_DIARY_PEN_ART = require('../assets/light/pearl-glow/archive-diary-pen.png');

/**
 * `/relationship-profile` — 相处档案 (`spec.md` §2.3.4, ADR-0005).
 *
 * - Full CRUD for user's private「个人沟通偏好」(3 categories, <=240 chars, cap 15).
 * - Neutral 30-day「关系阶段评估」summary using discrete states only (no numeric scores).
 */
export default function RelationshipProfileScreen() {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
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
  const latestEval = month ?? evaluations[0];
  const atLimit = preferences.length >= PREFERENCE_MAX_COUNT;
  const summary = guardStatus === 'active' ? month : null;

  const intro = light ? <PearlReviewHeader /> : (
      <>
        <View style={styles.topRow}>
          <BackButton onPress={() => router.back()} />
          <SecondaryButton
            compact
            label="麦麦守护与偏好"
            accessibilityLabel="打开麦麦守护与偏好"
            onPress={() => router.push('/profile/mamai-settings' as never)}
          />
        </View>

        <Text style={[styles.heading, { color: tokens.textPrimary }]}>相处档案</Text>
        <Text style={[styles.subheading, { color: tokens.textSecondary }]}>
          个人沟通偏好仅你本人可见；关系阶段评估不打分、不贴标签
        </Text>

        {/* 30-day discrete Relationship Stage Evaluation */}
        <GlassSurface level="L2" contentStyle={styles.evalCard}>
          <View style={styles.evalHeader}>
            <Text style={[styles.sectionTitle, { color: tokens.textPrimary }]}>
              关系阶段评估
            </Text>
            <View
              style={[
                styles.statePill,
                {
                  borderColor:
                    guardStatus === 'active' ? tokens.textAccent : tokens.l1Border,
                  backgroundColor:
                    guardStatus === 'active' ? tokens.tabBarActiveBg : tokens.surfaceL1Bg,
                },
              ]}
            >
              <Text style={[styles.statePillText, { color: tokens.textAccent }]}>
                {guardStatus === 'active' && latestEval
                  ? RELATIONSHIP_STATE_LABELS[latestEval.state]
                  : GUARD_STATUS_LABELS[guardStatus]}
              </Text>
            </View>
          </View>
          <Text style={[styles.evalBody, { color: tokens.textSecondary }]}>
            {guardStatus === 'active' && latestEval
              ? latestEval.summary
              : guardStatus === 'active'
                ? '沟通守护已生效，阶段评估尚未生成；授权对话积累到足够证据后，这里会出现中性、克制的 30 天关系氛围小结。'
                : '双方同时开启「沟通守护」后，这里会定期更新中性、克制的 30 天关系氛围小结。'}
          </Text>
          <Text style={[styles.evalFoot, { color: tokens.textSecondary }]}>
            仅展示离散状态参考（平稳 / 留意 / 紧绷），绝不输出亲密度分数或百分比。
          </Text>
        </GlassSurface>

      </>
  );

  const content = (
    <>
      {light ? (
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
            style={[styles.add, (atLimit || editorOpen) && styles.dim]}
          >
            <Plus size={16} color={tokens.textAccent} />
            <Text style={[styles.pearlLabel, { color: tokens.textPrimary }]}>新增</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.prefHeader}>
          <Text style={[styles.sectionTitle, { color: tokens.textPrimary }]}>
            个人沟通偏好（{preferences.length}/{PREFERENCE_MAX_COUNT}）
          </Text>
          <SecondaryButton
            compact
            label="新增"
            icon={Plus}
            accessibilityLabel="新增偏好"
            onPress={openNewEditor}
          />
        </View>
      )}
      {light && atLimit ? (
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
        {light ? (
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
                    colors={active ? ['#FFEAB5', '#FFD279'] : ['#FFFAF7', '#FCEDE5']}
                    style={[styles.filterChip, styles.pearlChip]}
                  >
                    <Text style={[styles.filterText, { color: active ? tokens.textAccent : tokens.textSecondary }]}>
                      {category === 'all' ? '全部' : PREFERENCE_CATEGORY_LABELS[category]}
                    </Text>
                  </LinearGradient>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : <View style={styles.filterRow}>
          <Pressable
            onPress={() => setFilter('all')}
            style={[
              styles.filterChip,
              {
                borderColor: filter === 'all' ? tokens.textAccent : tokens.l1Border,
                backgroundColor:
                  filter === 'all' ? tokens.tabBarActiveBg : tokens.surfaceL1Bg,
              },
            ]}
          >
            <Text
              style={[
                styles.filterText,
                { color: filter === 'all' ? tokens.textAccent : tokens.textSecondary },
              ]}
            >
              全部
            </Text>
          </Pressable>
          {CATEGORIES.map((cat) => {
            const active = filter === cat;
            return (
              <Pressable
                key={cat}
                onPress={() => setFilter(cat)}
                style={[
                  styles.filterChip,
                  {
                    borderColor: active ? tokens.textAccent : tokens.l1Border,
                    backgroundColor: active ? tokens.tabBarActiveBg : tokens.surfaceL1Bg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: active ? tokens.textAccent : tokens.textSecondary },
                  ]}
                >
                  {PREFERENCE_CATEGORY_LABELS[cat]}
                </Text>
              </Pressable>
            );
          })}
        </View>}

        {/* Inline Editor Card (opaque Surface L2 background) */}
        {editorOpen ? (
          <View
            style={[
              styles.editorCard,
              {
                backgroundColor: tokens.overlayOpaqueBg,
                borderColor: light ? '#FFFFFF' : tokens.textAccent,
              },
            ]}
          >
            <Text style={[styles.editorTitle, { color: tokens.textPrimary }, light && pearl.sectionTitle]}>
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
                    hitSlop={light ? 4 : undefined}
                    onPress={() => setDraftCategory(cat)}
                    style={[
                      styles.filterChip,
                      {
                        borderColor: selected ? tokens.textAccent : tokens.l1Border,
                        backgroundColor: selected
                          ? tokens.tabBarActiveBg
                          : tokens.surfaceL1Bg,
                      },
                      light && [styles.pearlChip, styles.editorChip, selected && styles.selectedChip],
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
                { color: tokens.textPrimary, borderColor: tokens.l1Border },
                light && [pearl.field, styles.pearlEditor],
              ]}
            />
            <View style={styles.editorMetaRow}>
              <Text style={[styles.charCount, { color: tokens.textSecondary }]}>
                {draftSummary.length}/{PREFERENCE_MAX_LENGTH}
              </Text>
              {preferenceError ? (
                <Text style={[styles.errorText, { color: tokens.textAccent }]}>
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
          {filtered.length === 0 && light ? (
            editorOpen ? null : preferences.length > 0 ? (
              <Text style={[styles.emptyText, { color: tokens.textSecondary, padding: 16 }]}>
                这个分类还没有记录
              </Text>
            ) : !preferenceError ? <ArchiveExamples onAdd={openNewEditor} /> : null
          ) : filtered.length === 0 ? (
            <GlassSurface level="L1" contentStyle={styles.emptyCard}>
              <Image
                source={ARCHIVE_DIARY_PEN_ART}
                style={styles.emptyArt}
                resizeMode="contain"
            accessible={false}
            {...(Platform.OS === 'ios' ? { accessibilityElementsHidden: true } : {})}
            {...(Platform.OS === 'android' ? { importantForAccessibility: 'no' as const } : {})}
              />
              <Text style={[styles.emptyTitle, { color: tokens.textPrimary }]}>
                从一个小习惯开始
              </Text>
              <Text style={[styles.emptyText, { color: tokens.textSecondary }]}>
                记录你喜欢如何被倾听、安慰，或什么时候想独处。
              </Text>
              <PrimaryButton label="写下第一条偏好" onPress={openNewEditor} />
            </GlassSurface>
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
    </>
  );
  return (
    <Screen safeAreaBottom>
      <ScrollView
        contentContainerStyle={light ? styles.pearlScroll : styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {intro}
        {light ? (
          <>
            <GlassSurface fillGradient={blushGlass} contentStyle={styles.preferences}>
              {content}
            </GlassSurface>
            <GlassSurface borderRadius={22} contentStyle={styles.month}>
              <View style={styles.evalHeader}>
                <Text style={[styles.pearlTitle, { color: tokens.textPrimary, flexShrink: 1 }]}>近 30 天相处小结</Text>
                <View style={[styles.statePill, styles.pearlState]}>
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
          </>
        ) : content}
      </ScrollView>
    </Screen>
  );
}

function ArchiveExamples({ onAdd }: { onAdd: () => void }) {
  const tokens = useThemeTokens();
  return (
    <GlassSurface
      borderRadius={23}
      fillGradient={['rgba(255,248,243,0.78)', 'rgba(255,225,226,0.55)', 'rgba(255,248,240,0.62)']}
      contentStyle={styles.examples}
    >
      <Image source={ARCHIVE_DIARY_PEN_ART} accessible={false} style={styles.diary} resizeMode="contain" />
      <Text style={[styles.emptyTitle, { color: tokens.textPrimary }]}>从一个小习惯开始</Text>
      <Text style={[styles.explanation, { color: tokens.textSecondary }]}>
        你可以记下自己喜欢怎样被倾听、安慰，或需要独处的时刻。
      </Text>
      {['情绪上来时，我想先安静一会儿。', '比起建议，我有时候更想被听见。'].map(example => (
        <View key={example} style={styles.exampleRow}>
          <Text style={[styles.exampleTag, { color: tokens.textAccent }]}>举个例子</Text>
          <Text style={[styles.exampleText, { color: tokens.textPrimary }]}>{example}</Text>
        </View>
      ))}
      <PrimaryButton icon={PenLine} height={44} label="写下第一条偏好" style={styles.first} onPress={onAdd} />
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  pearlScroll: {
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
  dim: { opacity: 0.5 },
  pearlFilters: { paddingHorizontal: 8, gap: 7 },
  chipTarget: { minHeight: 44, justifyContent: 'center' },
  pearlChip: {
    borderColor: '#FFF', borderRadius: 18, paddingHorizontal: 11, minHeight: 30, justifyContent: 'center',
    shadowColor: '#BA7D56', shadowOpacity: 0.17, shadowOffset: { width: 0, height: 3 }, shadowRadius: 5,
  },
  examples: { paddingHorizontal: 14, paddingTop: 21, paddingBottom: 17, alignItems: 'center' },
  diary: { width: 104, height: 100, marginBottom: 5 },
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
  monthFoot: { borderTopWidth: 1, paddingTop: 11 },
  scroll: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 48,
    gap: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: { fontSize: 28, lineHeight: 36, fontWeight: '700' },
  subheading: { fontSize: 13, lineHeight: 20, marginTop: -4 },
  evalCard: { padding: 18, gap: 10 },
  evalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  statePill: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  statePillText: { fontSize: 11, fontWeight: '600' },
  evalBody: { fontSize: 13, lineHeight: 20 },
  evalFoot: { fontSize: 11, lineHeight: 16 },
  prefHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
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
  editorTitle: { fontSize: 14, fontWeight: '700' },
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
  emptyCard: { padding: 18, alignItems: 'center', gap: 10 },
  emptyArt: { width: 108, height: 108, alignSelf: 'center' },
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
