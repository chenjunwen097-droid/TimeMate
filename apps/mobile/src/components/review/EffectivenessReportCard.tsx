import { Pressable, StyleSheet, Text, View } from 'react-native';
import type {
  ReviewEffectivenessReport,
  ReviewFeedbackRating,
} from '../../contracts/conflictReview';
import { CircleMinus, Frown, Sparkles, ThumbsUp } from 'lucide-react-native';
import { useThemeMode, useThemeTokens } from '../../theme';
import { warmGlass } from '../../theme/warmGlass';
import { GlassSurface } from '../GlassSurface';

export interface EffectivenessReportCardProps {
  readOnly?: boolean;
  report: ReviewEffectivenessReport;
  myFeedback: ReviewFeedbackRating | null;
  onVote: (rating: ReviewFeedbackRating) => void;
}

const CHOICES = [
  { rating: 'helpful', label: '有帮助', Icon: ThumbsUp },
  { rating: 'neutral', label: '一般', Icon: CircleMinus },
  { rating: 'intrusive', label: '被打扰', Icon: Frown },
] as const;

/**
 * AI effectiveness report (strict ADR-0005 Option A — qualitative band cooldown, no relationship score).
 */
export function EffectivenessReportCard({
  readOnly,
  report,
  myFeedback,
  onVote,
}: EffectivenessReportCardProps) {
  const tokens = useThemeTokens();
  const dark = useThemeMode() === 'dark';
  const { guidanceAcceptedCount: adopted, guidanceOfferedCount: offered } = report;
  const tracked = Number.isInteger(offered) && offered > 0 &&
    Number.isInteger(adopted) && adopted >= 0 && adopted <= offered;
  return (
    <GlassSurface borderRadius={22} fillGradient={dark ? warmGlass.reading : undefined} contentStyle={styles.pearlCard}>
      <View style={styles.pearlHeading}>
        <Sparkles color={dark ? tokens.textAccent : '#E38A25'} size={19} />
        <Text style={[styles.pearlTitle, { color: tokens.textPrimary }]}>麦麦这次的引导</Text>
      </View>
      <View style={styles.summary}>
        <Text style={[styles.summaryLine, { color: tokens.textPrimary }]}>
          {tracked ? `${adopted} 条建议被采用 · ${offered - adopted} 条被跳过` : '暂无可统计的引导记录'}
        </Text>
        {tracked ? (
          <Text style={[styles.summaryLine, { color: tokens.textSecondary }]}>采纳不代表一定有效</Text>
        ) : null}
      </View>
      <View style={[styles.pearlVote, { borderTopColor: tokens.l1Border }]}>
        <Text style={[styles.votePrompt, { color: tokens.textPrimary }]}>这次引导对你有帮助吗？</Text>
        <View style={styles.voteRow}>
          {CHOICES.map(({ rating, label, Icon }) => {
            const selected = myFeedback === rating;
            const color = selected ? tokens.textAccent : tokens.textPrimary;
            return (
              <Pressable
                key={rating}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected, disabled: readOnly }}
                aria-pressed={selected}
                disabled={readOnly}
                hitSlop={5}
                onPress={() => onVote(rating)}
                style={[
                  styles.choice,
                  dark && styles.darkChoice,
                  selected && { borderColor: color, backgroundColor: tokens.tabBarActiveBg },
                ]}
              >
                <Icon size={16} color={color} />
                <Text style={[styles.voteText, { color, flexShrink: 1 }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  pearlCard: { paddingHorizontal: 15, paddingVertical: 12 },
  pearlHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pearlTitle: { fontSize: 16, fontWeight: '700', lineHeight: 22 },
  summary: { marginLeft: 24, marginTop: 4, marginBottom: 8 },
  summaryLine: { fontSize: 11.5, fontWeight: '500', lineHeight: 17 },
  pearlVote: { paddingTop: 10, gap: 9, borderTopWidth: 1 },
  choice: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    borderRadius: 19, minHeight: 34, borderWidth: 1, borderColor: '#FFF', backgroundColor: 'rgba(255,249,241,0.72)',
    shadowColor: '#A77A63', shadowOpacity: 0.16, shadowOffset: { width: 0, height: 4 }, shadowRadius: 6, elevation: 2,
  },
  darkChoice: {
    borderColor: warmGlass.color.rim + '73', backgroundColor: warmGlass.color.cocoaGlass + '94',
    shadowOpacity: 0, elevation: 0,
  },
  votePrompt: { fontSize: 13, fontWeight: '600' },
  voteRow: { flexDirection: 'row', gap: 8 },
  voteText: { fontSize: 12, fontWeight: '600' },
});
