/**
 * Stage-honest darkroom print failure copy.
 *
 * The old catch-all blamed the network for every failure, including a
 * local read error. Each stage now names itself with a short code
 * (stage/status) so a device report can be matched to server logs,
 * and only the actual upload stage mentions the network.
 */
export type DarkroomPrintStage = 'read' | 'presign' | 'upload' | 'write_wall';

const STAGE_LABELS: Record<DarkroomPrintStage, string> = {
  read: '读图',
  presign: '预签名',
  upload: '上传',
  write_wall: '写墙',
};

export function darkroomPrintFailureMessage(
  stage: DarkroomPrintStage,
  status?: number | 'timeout' | null,
): string {
  const code =
    status === 'timeout'
      ? `${STAGE_LABELS[stage]}/超时`
      : status
        ? `${STAGE_LABELS[stage]}/${status}`
        : STAGE_LABELS[stage];
  if (status === 'timeout') {
    switch (stage) {
      case 'read':
        return `这张照片读太久了，换一张试试（${code}）`;
      case 'presign':
        return `服务器准备上传通道太久了，稍后再试（${code}）`;
      case 'upload':
        return `照片传太久了，请检查网络后重试（${code}）`;
      case 'write_wall':
        return `冲印等太久了，草稿已保留，可重试（${code}）`;
    }
  }
  switch (stage) {
    case 'read':
      return `这张照片没读出来，换一张试试（${code}）`;
    case 'presign':
      if (status && status >= 400 && status < 500) {
        return `上传通道被拒绝，稍后再试（${code}）`;
      }
      return `服务器暂时没准备好上传通道，稍后再试（${code}）`;
    case 'upload':
      return `照片没传上去，请检查网络后重试（${code}）`;
    case 'write_wall':
      if (status === 422 || status === 410) {
        return `照片校验没通过，请重新冲印一次（${code}）`;
      }
      return `冲印失败，草稿已保留，可重试（${code}）`;
  }
}

/**
 * Per-stage commit budgets. The 2026-12-25 device hang sat in commit
 * with no bound on any stage: a stalled read/presign/PUT/write_wall
 * kept `developing` true forever and the sheet's skip was a dead
 * button. Every stage now fails honestly inside its budget; the
 * draft stays and retry is offered. Upload gets the long budget
 * (up to 10MB on a slow uplink), the rest are small JSON/file ops.
 */
export const DARKROOM_STAGE_TIMEOUT_MS: Record<DarkroomPrintStage, number> = {
  read: 15000,
  presign: 20000,
  upload: 60000,
  write_wall: 20000,
};

export class DarkroomStageTimeoutError extends Error {
  readonly stage: DarkroomPrintStage;

  constructor(stage: DarkroomPrintStage) {
    super(`darkroom stage timed out: ${stage}`);
    this.name = 'DarkroomStageTimeoutError';
    this.stage = stage;
  }
}

/**
 * Run one commit stage inside its budget. The AbortSignal lets real
 * fetches cancel; for calls that cannot abort (apiClient), the race
 * still unblocks the UI and the late result is discarded by the
 * caller — never applied as a fake success.
 */
export async function withDarkroomStageTimeout<T>(
  stage: DarkroomPrintStage,
  run: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number = DARKROOM_STAGE_TIMEOUT_MS[stage],
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      run(controller.signal),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new DarkroomStageTimeoutError(stage));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
