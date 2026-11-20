# 国产开源免费语音转文字方案调研

日期：2026-11-18

## 结论

推荐使用 **FunASR + SenseVoiceSmall** 作为 TimeMate 首版自托管语音转文字方案。

原因：

- 国内团队维护，项目和模型均可在国内模型平台获取。
- 支持普通话音识别，也支持粤语、英语、日语和韩语。
- SenseVoiceSmall 参数规模为 234M，官方提供 CPU 推理路径。
- 官方提供 Python、HTTP 服务和 Docker 部署路径。
- 项目级源码使用 MIT 许可证。
- 转写模型可完全部署在自有服务器，不要求把语音发送给第三方云服务。

首版只使用语音识别结果；表情、情绪标签和音频事件标签不作为产品依赖。

## 候选比较

| 方案 | 参数规模 | 语言能力 | 部署 | 适合 TimeMate 的原因 | 主要限制 |
| --- | ---: | --- | --- | --- | --- |
| SenseVoiceSmall | 234M | 普通话、粤语、英语、日语、韩语 | CPU 或 GPU，Python/Docker | 中文表现好、CPU 可运行、延迟较低 | 单次官方示例限制 30 秒，需要 VAD/分段处理 60 秒录音 |
| Paraformer-zh | 220M | 中文、英文 | CPU 或 GPU | 中文成熟，可输出时间戳，另有流式模型 | 首版只做整段转写，时间戳暂时不是必需 |
| Fun-ASR-Nano | 800M | 中文、英文、日文、方言和口音 | GPU 推荐，另有 CPU/GGUF 路径 | 方言和口音覆盖更广，模型更新 | 资源占用更高，首版没有必要 |
| Whisper 系列 | 多种规模 | 多语言 | CPU 或 GPU | 生态成熟 | 不属于国产项目，中文短音频不是首选，且模型更大 |

## SenseVoiceSmall 的一手资料

官方 README 说明：

- SenseVoice 包含语音识别、语言识别、情绪识别和音频事件检测。
- 已发布 SenseVoiceSmall checkpoint 支持普通话、粤语、英语、日语和韩语。
- 模型使用非自回归端到端结构，官方描述为低延迟推理。
- 官方提供 CPU/GPU 推理、Docker、ONNX、llama.cpp/GGUF 和多种运行时部署路径。
- 官方示例说明直接输入限制为 30 秒以内。

来源：

- [SenseVoice 官方 GitHub 仓库](https://github.com/FunAudioLLM/SenseVoice)
- [SenseVoiceSmall 官方模型页](https://huggingface.co/FunAudioLLM/SenseVoiceSmall)
- [SenseVoiceSmall ModelScope 模型页](https://www.modelscope.cn/models/iic/SenseVoiceSmall)
- [SenseVoice 论文](https://arxiv.org/abs/2407.04051)

## FunASR 的一手资料

官方 README 说明：

- FunASR 是面向离线、流式和边缘部署的语音识别工具包。
- 提供 SenseVoiceSmall、Paraformer-zh、Paraformer-zh-streaming、VAD、标点和说话人模型。
- 提供 CPU-only PyPI 安装路径。
- 提供 `AutoModel`、HTTP 服务和 Docker 部署方式。
- 官方 CPU 示例使用 `iic/SenseVoiceSmall`、`fsmn-vad`，设备为 `cpu`。

来源：

- [FunASR 官方 GitHub 仓库](https://github.com/modelscope/FunASR)
- [FunASR 官方安装与模型文档](https://github.com/modelscope/FunASR#installation)
- [FSMN-VAD 模型](https://modelscope.cn/models/iic/speech_fsmn_vad_zh-cn-16k-common-pytorch)

## 许可证

项目代码：

- FunASR 仓库使用 MIT License。
- SenseVoice 仓库使用 MIT License。

模型权重：

- SenseVoiceSmall 权重按 FunASR Model Open Source License Agreement 发布，不自动等同于代码仓库的 MIT 许可。
- 官方说明允许商业使用，但使用方需要遵守模型许可证中的署名和模型命名要求。
- 修改、转换或第三方打包的模型可能采用不同条款，发布前必须再次核对具体权重。

来源：

- [FunASR MIT License](https://github.com/modelscope/FunASR/blob/main/LICENSE)
- [SenseVoice MIT License](https://github.com/FunAudioLLM/SenseVoice/blob/main/LICENSE)
- [FunASR Model Open Source License Agreement](https://github.com/modelscope/FunASR/blob/main/MODEL_LICENSE)
- [SenseVoiceSmall 商用条款澄清](https://github.com/QwenAudio/SenseVoice/issues/334)

“免费”指当前无需按调用量购买云服务，但 GPU/CPU、内存、存储和带宽仍由自托管服务器承担。

## 推荐部署

### 接入方式

不要让 FastAPI 进程在请求线程里直接加载 PyTorch 模型。采用独立 STT 服务：

```text
TimeMate API Provider
    -> HTTP localhost / private network
    -> FunASR SenseVoiceSmall CPU service
```

API 侧新增 `FunAsrSpeechToTextProvider`，通过环境变量配置：

```text
TIMEMATE_STT_BASE_URL=http://stt:8000
TIMEMATE_STT_MODEL=sensevoice
TIMEMATE_STT_LANGUAGE=zh
TIMEMATE_STT_TIMEOUT_SECONDS=90
TIMEMATE_STT_API_KEY=
```

模型路径、镜像标签和地址可以配置；API Key 不属于自托管首版。

### 音频处理

移动端当前录制容器为 m4a。服务入口需要：

1. 校验 MIME 类型和大小。
2. 使用 ffmpeg 转为 16kHz、单声道、PCM/WAV。
3. 使用 FSMN-VAD 或等价分段，把 60 秒录音切为不超过 30 秒的片段。
4. 对每个片段固定使用中文 `language="zh"`。
5. 拼接转写文本并移除模型控制标签。
6. 返回纯文本。

SenseVoiceSmall 的情绪和事件标签在首版丢弃，不写入聊天消息或用户画像。

### 数据生命周期

现有转写服务在成功后删除原始转写音频对象。该策略应保留：

- 转文字入口：原始音频上传、转写成功后立即删除。
- 录音消息入口：用户正常发送的语音消息仍作为消息附件保留，因为它是用户明确发送的内容。

### 性能目标

官方文档没有给出 TimeMate 目标硬件上的固定延迟。SenseVoiceSmall 有 CPU 路径不代表任意 CPU 都能满足聊天体验。

工程验收建议：

- 先用 4 vCPU / 8 GB 作为开发环境初始基线。
- 用 5、15、30、60 秒普通话样本测首次加载和热请求延迟。
- 热请求 P95 目标先定为 60 秒音频 8 秒内完成；未达标时再增加 CPU 或改用 GPU/GGUF。
- 在基准结果出来前，不向用户承诺固定转写时间。

项目在 2 vCPU / 2 GB Linux 服务器上的最终实测选择了 SenseVoiceSmall Q8 GGUF：

- 15 秒音频：2.96 秒。
- 30 秒音频：6.02 秒。
- 60 秒音频：12.09 秒。

该结果证明 GGUF 比同机 PyTorch 明显更适合低内存 CPU；但 60 秒仍未达到 8 秒目标，生产并发或更低延迟需要更多 CPU 或 GPU。

## 失败与降级

- STT 不可用时返回明确错误，不返回模拟文本。
- 用户已录制的本地音频在移动端保留，允许重试转写。
- 弱网分两阶段失败：
  - 音频上传失败：保留本地录音并可重试上传。
  - 服务转写失败：保留已上传 attempt，可调用重试接口。
- 超时、服务崩溃和模型加载失败统一映射为可重试错误。

## 测试建议

- 普通话自然对话。
- 情绪明显、语速快、停顿长的表达。
- 5、15、30、60 秒时长。
- 安静环境、背景音乐、街道噪声。
- 粤语/英文混说。
- m4a、webm、wav 输入。
- 空白音频、无声录音、损坏音频。
- CPU 并发 1、2、4 请求。
- 服务重启后模型加载与健康检查。
- 转写成功后原始对象被删除。

## 结论等级

- “FunASR 与 SenseVoice 官方支持 CPU、Docker 和中文识别”：高置信度，有官方 README 与源码支持。
- “SenseVoiceSmall 是首版最合适的国产免费方案”：高置信度，但需要在本项目目标主机上完成延迟基准。
- “任意配置下都能获得实时级转写”：不成立，必须实测。
