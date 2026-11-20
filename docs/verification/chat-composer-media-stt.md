# Chat composer, media, and STT verification

日期：2026-11-18

## 自动检查

运行：

```powershell
.\scripts\verify.ps1
```

覆盖：

- 后端 Provider、上传、转写和原有消息测试。
- 输入栏空态、输入态、Unicode 表情插入。
- 长按录音、松手发送、滑入取消区域不中断、最终松手才执行动作。
- 应用内语音和视频播放。
- 相册多选顺序、失败媒体独立重试与移除。
- 相机 20 秒视频上限和媒体描述。
- TypeScript、Expo lint、Web production export。

## FunASR CPU 服务

首次拉取模型和构建镜像时间较长。Docker Compose 将服务放在可选 `stt` profile 中：

```powershell
docker compose --profile stt up -d --build funasr
```

服务监听宿主机 `http://127.0.0.1:8002`，提供 OpenAI-compatible：

```text
POST /v1/audio/transcriptions
```

模型缓存保存在 `funasr_models` volume。首次启动需要下载 SenseVoiceSmall。

### 2 vCPU / 2 GB 服务器使用 GGUF

标准 PyTorch 版本可以运行，但实测 4.2 秒音频约需 35 秒，不适合聊天场景。低内存服务器应使用官方 FunASR AVX2 GGUF 二进制与 Q8 模型：

```text
llama-funasr-sensevoice
sensevoice-small-q8.gguf
fsmn-vad.gguf
server/funasr_gguf_server.py
```

GGUF 二进制的 glibc 要求高于 Ubuntu 22.04 自带版本，因此服务运行在 Debian trixie 容器中，而不是直接运行在宿主机。

当前部署实测：

| 音频时长 | 热请求耗时 |
| ---: | ---: |
| 4.2 秒 | 1.74 秒 |
| 15 秒 | 2.96 秒 |
| 30 秒 | 6.02 秒 |
| 60 秒 | 12.09 秒 |

常驻容器约 60 MB；推理子进程峰值约 12 MB（不含共享库映射）。2 vCPU 机器可稳定运行，但 60 秒音频无法达到原先建议的 8 秒目标。

FunASR 容器只绑定服务器 `127.0.0.1:8002`。开发机通过 SSH 本地转发使用它：

```powershell
ssh -i $env:USERPROFILE\.ssh\timemate_stt_ed25519 `
  -N -L 8002:127.0.0.1:8002 root@服务器地址
```

不要把未认证的 FunASR 端口开放到公网。

API 进程配置：

```text
TIMEMATE_STT_BASE_URL=http://127.0.0.1:8002
TIMEMATE_STT_MODEL=sensevoice
TIMEMATE_STT_LANGUAGE=zh
TIMEMATE_STT_TIMEOUT_SECONDS=90
```

如果 FunASR 在另一台服务器，当前 API 需要能访问它的 HTTP 地址。不要把无认证的 FunASR 端口直接暴露到公网；使用内网、SSH 隧道或带认证的反向代理。

## 真机手测

1. 登录并进入伴侣聊天。
2. 空输入时确认右侧为语音、表情、加号。
3. 输入文字后确认语音和加号消失，保留表情和发送。
4. 打开表情，确认只竖向滚动，点选插入光标位置。
5. 点加号，确认只有相册、拍照、文件、沟通状态。
6. 相册多选图片和视频，确认系统选择器显示选择序号，返回聊天后直接发送。
7. 点拍照，确认相机页；点击快门拍照片，按住快门录视频，前后摄像头切换在拍摄页。
8. 照片和视频均进入预览，右下角发送。
9. 长按语音按钮录音：
   - 移动进入左上取消区时录音不停止，松手才取消。
   - 移动进入右上转文字区时录音不停止，松手才转写。
   - 普通松手立即发送。
10. 点击聊天中的语音气泡，确认应用内播放/暂停且不跳外部 App。
11. 点击图片和视频，确认应用内预览/播放；文件仍由系统应用打开。
12. 键盘打开时输入栏紧贴键盘，切换表情/加号时输入栏位置不跳动。
13. 来电或切后台时录音直接丢弃，不显示提示。
14. 用不同键盘高度和手势导航手机重复第 12 步。

## 2026-11-18 真机回归

- Android 系统图片选择器返回受保护的 `content://` URI。原生上传现在先通过 Expo FileSystem 复制到应用缓存，再使用 `uploadAsync(BINARY_CONTENT)` 上传，上传完成后清理临时文件。
- 聊天语音、右上滑转文字和情感胶囊语音转写使用同一原生文件准备与上传逻辑。
- 真机发布带照片的状态卡片后，MinIO 对象大小为 358,630 字节；首页状态卡可直接显示该照片缩略图。
- Android 键盘避让改为读取本次键盘实际高度并手动上移输入栏，不再依赖 Expo Go 中未生效的 `KeyboardAvoidingView` 高度调整。
- 真机确认输入态、表情面板和加号面板下，输入栏均保持在键盘或面板顶部。

最终完整验证：

- 后端：100 passed
- 移动端：32 suites / 96 passed
- TypeScript、Expo lint、Web production export、Ruff check/format：通过

## 延迟基准

至少测试 5、15、30、60 秒普通话录音。记录：

- 音频上传耗时。
- FunASR 热请求耗时。
- 首字与完整转写结果。
- CPU、内存和并发数。

推荐先以 4 vCPU / 8 GB 开发环境为基线，热请求 P95 目标为 60 秒音频 8 秒内完成；未达标时再调整 CPU、量化/GGUF 或 GPU。
