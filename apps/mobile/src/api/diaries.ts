import type { AuthenticatedRequest } from './client';
import { capList } from '@/utils/listCap';

export interface DiaryEntry {
  id: string;
  entry_date: string;
  title: string | null;
  mood: string | null;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface CreateDiaryInput {
  entry_date?: string;
  title?: string | null;
  mood?: string | null;
  content: string;
}

export interface UpdateDiaryInput {
  entry_date?: string;
  title?: string | null;
  mood?: string | null;
  content?: string;
}

export interface DiaryTransport {
  list: () => Promise<DiaryEntry[]>;
  create: (input: CreateDiaryInput) => Promise<DiaryEntry>;
  update: (id: string, input: UpdateDiaryInput) => Promise<DiaryEntry>;
  remove: (id: string) => Promise<void>;
}

export function createDiaryTransport(
  request: AuthenticatedRequest,
): DiaryTransport {
  return {
    async list() {
      const response = await request<{ items?: DiaryEntry[] }>('/api/v1/diaries');
      return Array.isArray(response?.items) ? capList(response.items) : [];
    },
    create(input) {
      return request<DiaryEntry>('/api/v1/diaries', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    update(id, input) {
      return request<DiaryEntry>(`/api/v1/diaries/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
    },
    remove(id) {
      return request<void>(`/api/v1/diaries/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    },
  };
}
