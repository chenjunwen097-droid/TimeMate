import type { AvatarKey } from '@/auth/types';
import type { MemoryKind } from '@/prototype/types';

export type CommonMemoryFilter = 'all' | 'status' | 'capsule' | 'favorite';

export interface SharedCommonMemory {
  id: string;
  source_id: string;
  kind: MemoryKind;
  title: string;
  body: string;
  owner_id: string;
  owner_name: string;
  owner_avatar_key: AvatarKey;
  created_at: string;
  favorite: boolean;
  has_photo: boolean;
  media: Record<string, unknown> | null;
  capsule_opened?: boolean;
  capsule_opened_at?: string | null;
  capsule_archived?: boolean;
}

export interface CommonMemoryCollection {
  items: SharedCommonMemory[];
}

export interface CommonMemoryTransport {
  load: (filter?: CommonMemoryFilter) => Promise<CommonMemoryCollection>;
  setFavorite: (
    kind: MemoryKind,
    sourceId: string,
    favorite: boolean,
  ) => Promise<SharedCommonMemory>;
  remove: (kind: MemoryKind, sourceId: string) => Promise<void>;
  setCapsuleState?: (
    sourceId: string,
    state: { opened?: boolean; archived?: boolean },
  ) => Promise<SharedCommonMemory>;
}
