import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

describe('night batch A honesty guards', () => {
  it('login consent does not bundle guard authorization', () => {
    const modal = read('src/components/PrivacyConsentModal.tsx');
    expect(modal).not.toContain('授权开启沟通守护');
    expect(modal).toContain('不会随登录开启');
  });

  it('guard and vocal toggles are explicit switches in settings', () => {
    const settings = read('app/profile/mamai-settings.tsx');
    expect(settings).toContain('toggleMyGuard');
    expect(settings).toContain('toggleVocalEmotion');
    expect(settings).not.toContain('随条款默认开启');
    expect(settings).not.toContain('已默认同意');
  });

  it('push provider never unbinds after tokens are cleared', () => {
    const provider = read('src/providers/PushProvider.tsx');
    expect(provider).not.toContain('removePushRegistration');
  });

  it('common memories use the unified favorite_message key', () => {
    const provider = read('src/providers/CommonMemoriesProvider.tsx');
    expect(provider).not.toContain('`fav:');
    expect(provider).toContain('favorite_message:${m.id}');
    expect(provider).toContain('/api/v1/me/memory-removals');
  });
});
