import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { DiaryEntry, DiaryTransport } from '@/api/diaries';
import DiaryScreen from '@/app/emotion/diary';
import DiaryEditorScreen from '@/app/emotion/diary-editor';

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

const sampleEntry: DiaryEntry = {
  id: 'diary-1',
  entry_date: '2026-11-22',
  title: '深夜写信纸',
  mood: '平静',
  content: '台灯亮着的时候，心里慢慢静下来了。',
  created_at: '2026-11-22T15:00:00Z',
  updated_at: '2026-11-22T15:00:00Z',
};

function createDiaryMockTransport(
  overrides: Partial<DiaryTransport> = {},
): DiaryTransport {
  return {
    list: jest.fn(async () => [sampleEntry]),
    create: jest.fn(async (input) => ({
      ...sampleEntry,
      id: 'diary-new',
      entry_date: input.entry_date ?? '2026-11-22',
      title: input.title ?? null,
      mood: input.mood ?? null,
      content: input.content,
    })),
    update: jest.fn(async (id, input) => ({
      ...sampleEntry,
      id,
      entry_date: input.entry_date ?? sampleEntry.entry_date,
      title: input.title !== undefined ? input.title : sampleEntry.title,
      mood: input.mood !== undefined ? input.mood : sampleEntry.mood,
      content: input.content ?? sampleEntry.content,
    })),
    remove: jest.fn(async () => undefined),
    ...overrides,
  };
}

describe('Private Diary Library & Fountain-Pen Paper Editor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('lists persisted diaries without legacy mock tags/assets shortcuts and opens editor', async () => {
    const transport = createDiaryMockTransport();
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <DiaryScreen transport={transport} />
      </SafeAreaProvider>,
    );

    expect(await screen.findByText('深夜写信纸')).toBeTruthy();
    expect(screen.getByText('2026-11-22')).toBeTruthy();
    expect(screen.getByText('台灯亮着的时候，心里慢慢静下来了。')).toBeTruthy();
    expect(screen.queryByText('情绪标签')).toBeNull();
    expect(screen.queryByText('我的素材')).toBeNull();

    await fireEvent.press(screen.getByLabelText('写日记'));
    expect(router.push).toHaveBeenCalledWith('/emotion/diary-editor');
  });

  it('creates a new fountain-pen paper diary entry with prefilled date and optional metadata', async () => {
    const create = jest.fn(async (input) => ({
      ...sampleEntry,
      id: 'diary-created',
      entry_date: input.entry_date ?? '2026-11-22',
      title: input.title ?? null,
      mood: input.mood ?? null,
      content: input.content,
    }));
    const transport = createDiaryMockTransport({ create });

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <DiaryEditorScreen transport={transport} initialDate="2026-11-22" />
      </SafeAreaProvider>,
    );

    expect(screen.getByLabelText('日记日期').props.value).toBe('2026-11-22');
    const bodyInput = screen.getByLabelText('日记正文');
    expect(bodyInput.props.style.fontFamily).toBe('DiaryPen');

    for (const moodLabel of [
      '开心',
      '兴奋',
      '想念',
      '平静',
      '期待',
      '惬意',
      '疲惫',
      '委屈',
      '伤心',
      '焦虑',
      '生气',
      '迷茫',
    ]) {
      expect(screen.getByLabelText(`心情 ${moodLabel}`)).toBeTruthy();
    }

    await fireEvent.press(screen.getByText('想念'));
    await fireEvent.changeText(
      screen.getByLabelText('日记标题（可选）'),
      '睡前一页',
    );
    await fireEvent.changeText(bodyInput, '今天突然有点想拥抱一下。');
    await fireEvent.press(screen.getByText('存档入日记抽屉'));

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        entry_date: '2026-11-22',
        title: '睡前一页',
        mood: '想念',
        content: '今天突然有点想拥抱一下。',
      }),
    );
    expect(router.back).toHaveBeenCalled();
  });

  it('updates and deletes an existing diary entry safely', async () => {
    const update = jest.fn(async (id, input) => ({
      ...sampleEntry,
      id,
      entry_date: input.entry_date ?? sampleEntry.entry_date,
      title: input.title ?? sampleEntry.title,
      mood: input.mood ?? sampleEntry.mood,
      content: input.content ?? sampleEntry.content,
    }));
    const remove = jest.fn(async () => undefined);
    const transport = createDiaryMockTransport({ update, remove });

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <DiaryEditorScreen
          transport={transport}
          entryId="diary-1"
          initialDate="2026-11-22"
          initialTitle="旧标题"
          initialMood="平静"
          initialContent="旧正文"
        />
      </SafeAreaProvider>,
    );

    await fireEvent.changeText(screen.getByLabelText('日记正文'), '改写后的正文');
    await fireEvent.press(screen.getByText('更新这一页'));

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith('diary-1', {
        entry_date: '2026-11-22',
        title: '旧标题',
        mood: '平静',
        content: '改写后的正文',
      }),
    );

    await fireEvent.press(screen.getByLabelText('删除这页日记'));
    await fireEvent.press(await screen.findByText('确认删除'));

    await waitFor(() => expect(remove).toHaveBeenCalledWith('diary-1'));
    expect(router.back).toHaveBeenCalled();
  });
});
