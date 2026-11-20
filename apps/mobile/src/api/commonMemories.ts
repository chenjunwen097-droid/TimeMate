import type { AuthenticatedRequest } from './client';
import type {
  CommonMemoryCollection,
  CommonMemoryFilter,
  CommonMemoryTransport,
  SharedCommonMemory,
} from '@/commonMemories/types';
import type { MemoryKind } from '@/prototype/types';

export function getCommonMemories(
  request: AuthenticatedRequest,
  filter: CommonMemoryFilter = 'all',
): Promise<CommonMemoryCollection> {
  return request<CommonMemoryCollection>(
    `/api/v1/common-memories?filter=${encodeURIComponent(filter)}`,
  );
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
    remove: (kind: MemoryKind, sourceId: string) =>
      request<void>(
        `/api/v1/common-memories/${kind}/${encodeURIComponent(sourceId)}`,
        { method: 'DELETE' },
      ),
  };
}
