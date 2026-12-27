import { PEARL_GLOW_TOKENS, THEME_TOKENS } from './tokens';

const light = THEME_TOKENS.light;

/** Shared by light-mode detail screens. Keep the main tabs' art-directed fills. */
export const pearl = {
  // Lift the amber midtones without washing out the translucent shell or heart.
  capsuleArt: { filter: 'brightness(1.04) saturate(1.14)' },
  blush: ['rgba(255,251,245,0.90)', 'rgba(255,242,234,0.76)', 'rgba(251,215,210,0.74)'],
  warm: ['rgba(255,252,246,0.90)', 'rgba(255,244,229,0.80)', 'rgba(255,229,194,0.74)'],
  reading: ['rgba(255,253,249,0.94)', 'rgba(255,247,239,0.89)'],
  scrim: { backgroundColor: 'rgba(61,39,26,0.36)' },
  paper: {
    backgroundColor: '#FFFCF7',
    borderColor: '#FFFFFF',
  },
  paperShadow: {
    borderRadius: 24,
    shadowColor: light.shadowColor, shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18, shadowRadius: 10, elevation: 4,
  },
  photo: { borderWidth: 1, borderColor: '#FFFFFF' },
  halo: { backgroundColor: 'rgba(255,255,255,0.50)', borderWidth: 1, borderColor: '#FFFFFF' },
  signature: { borderTopColor: light.l1Border, borderTopWidth: 1, paddingTop: 10 },
  back: { borderRadius: 22, borderColor: '#FFF', backgroundColor: light.surfaceL1Bg },
  pageTitle: { color: light.textPrimary, fontSize: 24, lineHeight: 34, fontWeight: '700' },
  sectionTitle: { color: light.textPrimary, fontSize: 18, lineHeight: 26, fontWeight: '700' },
  description: { color: light.textSecondary, fontSize: 13, lineHeight: 20 },
  field: {
    // Web inputs are static by default. Paint them above the positioned frosted layers.
    position: 'relative',
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: 16,
    borderColor: PEARL_GLOW_TOKENS.border,
    backgroundColor: light.surfaceL1Bg,
    color: light.textPrimary,
    fontSize: 15,
  },
} as const;
