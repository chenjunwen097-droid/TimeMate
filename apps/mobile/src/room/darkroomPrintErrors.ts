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
  status?: number | null,
): string {
  const code = status ? `${STAGE_LABELS[stage]}/${status}` : STAGE_LABELS[stage];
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
