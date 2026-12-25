import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from '@jest/globals';
import { darkroomPrintFailureMessage } from '../src/room/darkroomPrintErrors';
import {
  createDarkroomSession,
  darkroomMemoryChoices,
  reduceDarkroomSession,
} from '../src/state/darkroomSession';
import { imageExtensionForUpload } from '../src/state/room';

/**
 * Darkroom T1 (2026-12-24 device feedback): print failure honesty,
 * common-memory thumbnails, entry naming, TA/MaMai capsules.
 */
const readApp = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

describe('darkroom print failure messages are stage-honest', () => {
  test('read failure does not blame the network', () => {
    const msg = darkroomPrintFailureMessage('read');
    expect(msg).toContain('没读出来');
    expect(msg).not.toContain('检查网络');
  });

  test('presign 4xx vs 5xx are distinguished with a short code', () => {
    expect(darkroomPrintFailureMessage('presign', 400)).toContain('预签名/400');
    expect(darkroomPrintFailureMessage('presign', 503)).toContain('预签名/503');
    expect(darkroomPrintFailureMessage('presign', 400)).not.toBe(
      darkroomPrintFailureMessage('presign', 503),
    );
  });

  test('only the upload stage mentions the network', () => {
    expect(darkroomPrintFailureMessage('upload', 502)).toContain('检查网络');
    expect(darkroomPrintFailureMessage('upload')).toContain('上传');
    expect(darkroomPrintFailureMessage('write_wall', 422)).not.toContain('检查网络');
  });

  test('write-wall verify failure asks for a reprint with a short code', () => {
    expect(darkroomPrintFailureMessage('write_wall', 422)).toContain('校验没通过');
    expect(darkroomPrintFailureMessage('write_wall', 410)).toContain('写墙/410');
  });

  test('unknown failure keeps the draft and carries the stage code', () => {
    const msg = darkroomPrintFailureMessage('write_wall');
    expect(msg).toContain('草稿已保留');
    expect(msg).toContain('写墙');
  });
});

describe('failed commit keeps the draft for retry', () => {
  test('photo, note and source survive a failed commit', () => {
    let s = createDarkroomSession();
    s = reduceDarkroomSession(s, {
      type: 'selectUpload',
      photoUrl: 'file:///cache/a.jpg',
      width: 1200,
      height: 900,
    });
    s = reduceDarkroomSession(s, { type: 'setNote', note: '海边那天' });
    s = reduceDarkroomSession(s, { type: 'beginCommit' });
    const generation = s.commitGeneration;
    s = reduceDarkroomSession(s, {
      type: 'setError',
      message: darkroomPrintFailureMessage('upload', 502),
    });
    s = reduceDarkroomSession(s, { type: 'endCommit', generation });
    expect(s.photoUrl).toBe('file:///cache/a.jpg');
    expect(s.note).toBe('海边那天');
    expect(s.sourceType).toBe('upload');
    expect(s.developing).toBe(false);
    expect(s.errorHint).toContain('上传/502');
  });
});

describe('album upload extension resolution (file uri path)', () => {
  test('blob mime wins when present', () => {
    expect(imageExtensionForUpload('image/png', 'file:///cache/a.jpg')).toBe('png');
  });

  test('falls back to the file uri extension when blob type is empty', () => {
    expect(imageExtensionForUpload('', 'file:///cache/ImagePicker/abc.jpeg')).toBe('jpg');
    expect(imageExtensionForUpload(null, 'file:///cache/abc.PNG?x=1')).toBe('png');
    expect(imageExtensionForUpload(undefined, 'content://media/123.webp')).toBe('webp');
  });

  test('never guesses for heic or extensionless uris', () => {
    expect(imageExtensionForUpload('image/heic', 'file:///cache/a.heic')).toBeNull();
    expect(imageExtensionForUpload('', 'content://media/external/images/123')).toBeNull();
  });
});

describe('darkroom sheet picks by file uri, never base64', () => {
  const sheet = readApp('src/components/DarkroomPrintSheet.tsx');

  test('image picker does not request base64 or build a data url', () => {
    expect(sheet).not.toContain('base64: true');
    expect(sheet).not.toContain('data:${mime};base64');
    expect(sheet).toContain('photoUrl: asset.uri');
  });

  test('common-memory rows render a thumbnail with three states and re-sign', () => {
    expect(sheet).toContain('choiceThumb');
    expect(sheet).toContain('onError');
    expect(sheet).toContain('refreshCardPhotoUrl');
    expect(sheet).toContain('照片暂时读不到');
  });
});

describe('common-memory choices carry a subtitle for the thumbnail row', () => {
  test('subtitle names the owner and date', () => {
    const choices = darkroomMemoryChoices(
      [
        {
          sourceId: 'card-1',
          body: '开心',
          photoUrl: 'https://example.com/a.jpg',
          title: 'TA的状态卡片',
          createdAt: '2026-12-24T04:00:00.000Z',
        },
      ],
      [],
    );
    expect(choices).toHaveLength(1);
    expect(choices[0].subtitle).toContain('TA的状态卡');
    expect(choices[0].subtitle).toContain('12月24日');
  });
});

describe('entry naming is unified as 暗房冲印', () => {
  test('old entry names never reappear in app/src', () => {
    const root = join(__dirname, '..');
    const banned = ['显影冲印胶片', '冲印新相纸', '胶片冲印', '翻看晾片手记'];
    for (const file of [...sourceFiles(join(root, 'app')), ...sourceFiles(join(root, 'src'))]) {
      const text = readFileSync(file, 'utf8');
      for (const name of banned) {
        expect({ file, name, found: text.includes(name) }).toEqual({
          file,
          name,
          found: false,
        });
      }
    }
  });

  test('room entries use the unified names', () => {
    const host = readApp('app/room.tsx');
    expect(host).toContain('翻看手记');
    expect(host.match(/暗房冲印/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe('room top-right TA / MaMai capsules', () => {
  const host = readApp('app/room.tsx');

  test('bare film/chat icons are replaced by labelled capsules', () => {
    expect(host).not.toContain('accessibilityLabel="胶片暗盒"');
    expect(host).not.toContain('accessibilityLabel="去聊天"');
    expect(host).toContain('accessibilityLabel="和 TA 聊天"');
    expect(host).toContain('accessibilityLabel="和麦麦聊天"');
    expect(host).toContain('麦麦');
  });

  test('capsules show partner avatar/name and MaMai avatar, no fake unread', () => {
    expect(host).toContain('partnerAvatarUrl');
    expect(host).toContain('partnerNickname');
    expect(host).toContain('mamai-avatar');
    expect(host).not.toContain('unreadCount');
  });
});
