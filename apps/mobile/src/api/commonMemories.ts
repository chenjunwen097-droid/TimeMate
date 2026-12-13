import type { AuthenticatedRequest } from './client';
import type {
  CommonMemoryCollection,
  CommonMemoryFilter,
  CommonMemoryTransport,
  SharedCommonMemory,
} from '@/commonMemories/types';
import type { MemoryKind } from '@/prototype/types';
import { capList } from '@/utils/listCap';

export async function getCommonMemories(
  request: AuthenticatedRequest,
  filter: CommonMemoryFilter = 'all',
): Promise<CommonMemoryCollection> {
  const collection = await request<CommonMemoryCollection>(
    `/api/v1/common-memories?filter=${encodeURIComponent(filter)}`,
  );
  return { items: capList(collection.items ?? []) };
}

export function createCommonMemoryTransport(
  request: AuthenticatedRequest,
): CommonMemoryTransport {
  return {
    load: (filter = 'all') => getCommonMemories(request, filter),
    setFavorite: (kind: MemoryKind, sourceId: string, favorite: boolean) =>
      request<SharedCommonMemory>(
        `/api/v1/common-memories/${kind}/${encodeURIComponent(sourceId)}/favorite`,
        {
          method: 'PATCH',
          body: JSON.stringify({ favorite }),
        },
      ),
    setCapsuleState: (
      sourceId: string,
      state: { opened?: boolean; archived?: boolean },
    ) =>
      request<SharedCommonMemory>(
        `/api/v1/common-memories/capsule/${encodeURIComponent(sourceId)}/state`,
        {
          method: 'PATCH',
          body: JSON.stringify(state),
        },
      ),
    remove: (kind: MemoryKind, sourceId: string) =>
      request<void>(
        `/api/v1/common-memories/${kind}/${encodeURIComponent(sourceId)}`,
        { method: 'DELETE' },
      ),
  };
}
