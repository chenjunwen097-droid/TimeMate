import { describe, expect, it } from '@jest/globals';
import {
  buildPartnerChatDraftRoute,
  mergePartnerDraft,
  resolveMaMaiDraftDestination,
} from '../src/mamai/partnerDraft';

describe('MaMai draft card destination', () => {
  it('paired users take the suggested sentence to the partner chat, not the MaMai composer', () => {
    expect(resolveMaMaiDraftDestination('paired', true)).toBe('partner_chat');
  });

  it('unpaired users are told to pair first instead of filling the MaMai composer', () => {
    expect(resolveMaMaiDraftDestination('unpaired', true)).toBe('needs_pairing');
    expect(resolveMaMaiDraftDestination('guest', true)).toBe('needs_pairing');
  });

  it('a host without a partner-chat handler cannot silently swallow the draft', () => {
    expect(resolveMaMaiDraftDestination('paired', false)).toBe('unavailable');
  });

  it('builds the partner chat route with the draft encoded', () => {
    expect(buildPartnerChatDraftRoute('我想好好跟你聊聊这些事。')).toBe(
      `/conversation?draft=${encodeURIComponent('我想好好跟你聊聊这些事。')}`,
    );
  });

  it('fills an empty partner composer with the selected sentence', () => {
    expect(mergePartnerDraft('', '侧重委屈版')).toBe('侧重委屈版');
    expect(mergePartnerDraft('   ', '侧重委屈版')).toBe('侧重委屈版');
  });

  it('keeps an existing unsent partner draft instead of overwriting it', () => {
    expect(mergePartnerDraft('我先写了一半', '麦麦建议句')).toBe(
      '我先写了一半\n麦麦建议句',
    );
  });

  it('does not duplicate the same sentence when tapped twice', () => {
    expect(mergePartnerDraft('麦麦建议句', '麦麦建议句')).toBe('麦麦建议句');
  });
});
