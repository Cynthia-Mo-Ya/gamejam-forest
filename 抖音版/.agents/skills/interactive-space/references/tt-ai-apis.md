# 互动空间平台开放能力 · AI 生成（`tt.callAI*`）

互动空间运行环境（基础库 `tic-core.js`）注入的平台 AI 能力与收藏、关注、分享、媒体、白名单网络同属互动空间 `tt.*` 开放能力体系。只有当用户明确要求作品调用某项平台能力，且该能力已确认属于互动空间运行环境契约时，才可以在作品中加入对应 `tt.*` 调用；不要根据普通浏览器能力、普通小游戏开放平台 API 或服务端接口自行猜测可用能力。

> 搭配使用的 `tt.chooseImage`、`tt.chooseVideo`、`tt.getRecorderManager` 等媒体接口完整参数见 [tt-open-apis-reference.md](tt-open-apis-reference.md)；其余社交、环境与白名单网络开放能力见 [tt-open-apis-guide.md](tt-open-apis-guide.md)。

---

## 1. 通用使用边界

- 这些 API 只适用于互动空间运行环境；普通浏览器本地预览时应提供能力不可用的兜底提示。
- 默认离线作品仍遵守“无网络请求、无外部资源依赖”的产物约束；只有用户明确要求平台能力时，才加入对应 `tt.*` 调用。
- 新增 `tt.*` 能力前，必须先确认互动空间基础库文档或运行环境契约；未确认前不要在作品中生成调用代码、占位参数或兼容分支。
- 需要平台服务能力时，优先使用基础库提供的 `tt.*` 封装；不要绕过基础库直接请求服务端接口，也不要把平台能力所需的临时文件上传、轮询或鉴权逻辑写成业务侧 HTTP 请求。
- `success`、`fail`、`complete` 都按异步接口处理。失败回调应展示 `errMsg`、`errorCode`、`errorType` 等关键信息，避免吞错。

---

## 2. AI 能力使用边界与前置追问门禁

- 当前已沉淀的 AI 能力包括 `tt.callAIChatCompletion`、`tt.callAIGenerateImage`、`tt.callAIGenerateVideo`。
- `model` 参数由开发者传入火山模型 ID 或 Endpoint，平台不做模型映射；**禁止臆造默认模型或用 `your-model-id` 占位符推进代码生成与打包**。
- **只要需求需要上述 AI 能力且本轮用户未提供对应 `model` / Endpoint**：必须立即暂停后续生成、改造或打包任务，并按以下模板追问；若项目内已有稳定模型常量，也必须先请用户确认复用或改填新模型 ID，拿到用户输入后才可继续：

> 请先到火山方舟模型页面选择可用模型 ID 或 Endpoint：`https://console.volcengine.com/ark/region:cn-beijing/model?view=DEFAULT_VIEW&groupType=ModelGroups`
>
> - 如果只使用文本对话能力，请回复：`chat_model=你的模型ID或Endpoint`
> - 如果还要生成图片，请同时回复：`image_model=你的模型ID或Endpoint`
> - 如果还要生成视频，请同时回复：`video_model=你的模型ID或Endpoint`

- 需要本地资源输入时，优先在当前交互链路内先调用 `tt.chooseImage`、`tt.chooseVideo` 或 `tt.getRecorderManager` 获取本地临时路径，再传给 AI API。
- AI 返回的图片或视频路径应通过作品内自绘按钮或预览区展示；不要自动加载大量生成资源造成内存压力。
- SSE 回调的 `event.data` 必须按字符串处理。即使内容看起来是 JSON，也应由前端业务按需自行 `JSON.parse`，不要假设基础库会返回对象。
- 流式结果展示到 H5 时，不要把原始 `event.data` JSON 直接展示给用户；文本流应在每次 `onSSE` 回调中解析 `choices[].delta.content` 并立即增量追加到展示区，不要等待 `success` 或 `complete` 后一次性刷新；图片流应解析出 `path` 后再更新作品内预览区。
- 推理模型流式输出时，思考阶段 `choices[].delta.content` 为空，思考内容位于 `choices[].delta.reasoning_content`，正式回答阶段才开始返回 `content`。

---

## 3. `tt.callAIChatCompletion(options)`

用于和指定模型对话，支持文本、图片、音频输入，支持流式和非流式输出。

### 核心入参

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `type` | `'text' \| 'image' \| 'audio'` | 无 | 是 | `text` 文生文，`image` 图生文，`audio` 音频生文；无默认值，必填且需显式传入 |
| `stream` | `boolean` | `true` | 否 | 是否按 SSE 流式格式返回；文生文支持流式和非流式 |
| `model` | `string` | - | 是 | 开发者传入的火山模型 ID 或 Endpoint |
| `messages` | `Array<object>` | - | 是 | 对话输入内容；每项 `role` 仅支持 `'user' \| 'system'`，`content` 结构随 `type` 不同而变化 |
| `temperature` | number-like | - | 否 | 控制生成随机性，按白名单透传 |
| `maxTokens` | `number` | - | 否 | 限制最大输出 token 数，平台可按业务配置做上限保护 |
| `onSSE` | `Function` | - | 否 | `stream=true` 时有效，签名 `(event: { eventName: string, data: string }) => void`，`eventName` 默认 `'message'`；`event.data` 为 JSON 字符串，文本位于 `choices[].delta.content`，推理模型思考内容位于 `choices[].delta.reasoning_content`；Chat 流式回调不含 `id` |
| `success` | `Function` | - | 否 | 调用成功回调 |
| `fail` | `Function` | - | 否 | 调用失败回调 |
| `complete` | `Function` | - | 否 | 调用结束回调 |

### `messages` 结构约定

- `messages[].role`：只定义 `'user'` 与 `'system'` 两种入参取值；不要生成 `'assistant'`、`'developer'` 或其他未确认的 role。多轮对话由前端自行维护历史，助手上一轮回复需以 `user`/`system` 文本形式回填为后续上下文。
- `type='text'` 时：`{ role: 'user' | 'system', content: string }`。
- `type='image'` 时：`content` 为**数组**，元素为 `{ type: 'text', text: string }` 或 `{ type: 'image_url', image_url: { path: string, detail?: 'auto' | 'high' | 'low' } }`（`detail` 默认 `'auto'`），可在同一条消息里自由组合文本与图片片段。
- `type='audio'` 时：`content` 为**数组**，元素为 `{ type: 'text', text: string }` 或 `{ type: 'input_audio', input_audio: { path: string } }`。

### 调用示例

```javascript
// 非流式文生文
tt.callAIChatCompletion({
  type: 'text',
  stream: false,
  model: USER_CHAT_MODEL,
  messages: [
    { role: 'user', content: '请用一句话打招呼。' }
  ],
  success(res) {
    console.log(res.data);
  },
  fail(error) {
    console.log(error.errMsg, error.errorCode, error.errorType);
  }
});
```

```javascript
// 图片输入（先通过 tt.chooseImage 获取本地路径）
tt.chooseImage({
  count: 1,
  success(imageRes) {
    const imagePath = imageRes.tempFilePaths && imageRes.tempFilePaths[0];
    if (!imagePath) return;

    tt.callAIChatCompletion({
      type: 'image',
      stream: false,
      model: USER_VISION_MODEL,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: '描述这张图片的内容。' },
            {
              type: 'image_url',
              image_url: { path: imagePath, detail: 'auto' }
            }
          ]
        }
      ],
      success(res) {
        console.log(res.data);
      }
    });
  }
});
```

```javascript
// 音频输入（使用 RecorderManager.onStop 返回的 tempFilePath）
const recorder = tt.getRecorderManager();

recorder.onStop((recordRes) => {
  tt.callAIChatCompletion({
    type: 'audio',
    stream: false,
    model: USER_AUDIO_MODEL,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: '将这段语音转写成文字。' },
          {
            type: 'input_audio',
            input_audio: { path: recordRes.tempFilePath }
          }
        ]
      }
    ],
    success(res) {
      console.log(res.data);
    }
  });
});

recorder.start({ format: 'aac' });
```

```javascript
// 流式输出（实时解析 reasoning_content 与 content）
function parseStreamData(rawData) {
  const text = String(rawData || '').trim().replace(/^data:\s*/, '');
  if (!text || text === '[DONE]') return null;

  try {
    return JSON.parse(text);
  } catch (error) {
    console.log('Unable to parse stream data', error);
    return null;
  }
}

tt.callAIChatCompletion({
  type: 'text',
  stream: true,
  model: USER_CHAT_MODEL,
  messages: [
    { role: 'system', content: '你是一个有帮助的助手。' },
    { role: 'user', content: '请简述下雨是怎么形成的。' }
  ],
  onSSE(event) {
    const payload = parseStreamData(event.data);
    const delta = payload && payload.choices &&
      payload.choices[0] &&
      payload.choices[0].delta;
    const reasoning = delta && delta.reasoning_content;
    const content = delta && delta.content;
    const output = document.querySelector('[data-stream-output]');
    if (output && reasoning) {
      output.textContent += reasoning;
    }
    if (output && content) {
      output.textContent += content;
    }
  },
  complete(res) {
    console.log(res.errMsg);
  }
});
```

### 回调参数

成功回调：

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `errMsg` | `string` | `callAIChatCompletion:ok` |
| `data` | `string` | 仅当 `stream=false` 时返回的完整文本 |

失败回调：

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `errMsg` | `string` | 错误信息 |
| `errNo` | `number` | 旧错误码字段，兼容旧 API |
| `errCode` | unknown | 旧错误码字段，兼容旧 API |
| `errorCode` | `number` | 新错误码 |
| `errorType` | `'D' \| 'U' \| 'F' \| 'I'` | `D` 开发者错误，`U` 用户行为，`F` 框架内部错误，`I` 过程信息 |

---

## 4. `tt.callAIGenerateImage(options)`

用于调用模型生成图片。生成提示词会先经过 LLMShield / AIGC 输入治理。返回图片是本地路径，适合在作品内提供“预览图片”按钮后再加载。

### 核心入参

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `model` | `string` | - | 是 | 开发者传入的火山模型 ID 或 Endpoint |
| `prompt` | `string` | - | 是 | 图片生成提示词 |
| `size` | `string` | - | 是 | 输出图片尺寸或规格，例如 `2K`，以模型支持范围为准 |
| `watermark` | `boolean` | - | 是 | 是否添加水印 |
| `seed` | `number` | - | 否 | 随机种子，用于稳定生成内容 |
| `stream` | `boolean` | `true` | 否 | 部分图片模型支持流式返回，平台按模型能力透传 |
| `outputFormat` | model-specific | - | 否 | 输出图片格式，例如 `png` |
| `sequentialImageGeneration` | model-specific | - | 否 | 组图生成模式，按模型能力支持 |
| `onSSE` | `Function` | - | 否 | `stream=true` 时有效，接收 `{ eventName: string, data: string, id: string }`；`message` 事件的 `data` 是 JSON 字符串，例如 `{"path":"..."}` |
| `timeout` | `number` | `300000` | 否 | 请求超时时间，单位毫秒，默认 5 分钟 |
| `success` | `Function` | - | 否 | 调用成功回调 |
| `fail` | `Function` | - | 否 | 调用失败回调 |
| `complete` | `Function` | - | 否 | 调用结束回调 |

### 示例

```javascript
// 非流式生图
tt.callAIGenerateImage({
  model: USER_IMAGE_MODEL,
  prompt: '水彩插画风格：清晨阳光照射下的宁静城市街角。',
  size: '2K',
  watermark: true,
  stream: false,
  success(res) {
    const firstImage = res.data && res.data[0];
    if (!firstImage) return;
    console.log(firstImage.path, firstImage.size);
  },
  fail(error) {
    console.log(error.errMsg, error.errorCode, error.errorType);
  }
});
```

```javascript
// 流式生图
tt.callAIGenerateImage({
  model: USER_IMAGE_MODEL,
  prompt: '柔和光影下提着灯笼的小机器人，简洁卡通插画。',
  size: '2K',
  watermark: true,
  stream: true,
  onSSE(event) {
    const payload = parseStreamData(event.data);
    if (payload && payload.path) {
      const preview = document.querySelector('[data-image-preview]');
      if (preview) {
        preview.src = payload.path;
        preview.hidden = false;
      }
    }
  },
  success(res) {
    console.log(res.created, res.data);
  }
});
```

图片流式 `event.data` 解析后的对象可能类似 `{"type":"image_generation.partial_succeeded","model":"xxxx","created":1782812298,"image_index":0,"size":"1600x2848","path":"ttfile://temp/DUjNuLGEdDRrJDu.jpeg"}`。作品内展示时应优先取 `path` 渲染预览，并可按需展示 `size` 或生成状态；不要把完整事件 JSON 当作图片结果文案。

### 成功回调参数

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `created` | `number` | 生成完成时间的 Unix 时间戳；仅 `stream=false` 时返回 |
| `data` | `object[]` | 最后生成的一组图片，数组项 `{ path: string, size: number }`，`path` 为本地 `ttfile://` 路径（可直接给 `<img>` 使用）；仅 `stream=false` 时返回，`stream=true` 时图片经 `onSSE` 分片下发、`success` 仅返回 `errMsg` |

---

## 5. `tt.callAIGenerateVideo(options)`

用于调用模型生成视频。接口返回一个带 `abort()` 的任务对象，可用于取消视频生成任务。成功回调返回本地视频路径，适合通过作品内按钮触发 `<video>` 预览。

### 核心入参

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `model` | `string` | - | 是 | 开发者传入的视频生成模型 ID 或 Endpoint |
| `content` | `object[]` | - | 是 | 生成内容输入数组，支持文本、图片路径、视频路径、音频路径等内容项 |
| `resolution` | `string` | - | 是 | 输出分辨率，如 `480p`、`720p`、`1080p`，按模型能力支持 |
| `ratio` | `string` | - | 是 | 输出宽高比，如 `16:9`、`9:16`、`1:1`，按模型能力支持 |
| `duration` | `number` | - | 否 | 输出时长，单位秒；与 `frames` 二选一 |
| `frames` | `number` | - | 否 | 输出帧数；与 `duration` 二选一 |
| `seed` | `number` | - | 否 | 随机种子，用于稳定生成内容 |
| `cameraFixed` | `boolean` | - | 否 | 是否固定镜头，按模型能力支持 |
| `watermark` | `boolean` | - | 是 | 是否添加水印 |
| `generateAudio` | `boolean` | - | 否 | 是否生成有声视频，按模型能力支持 |
| `serviceTier` | `string` | - | 否 | 推理服务等级，按模型支持范围开放 |
| `maxPollTime` | `number` | `3600000` | 否 | 视频生成任务最大轮询时长，单位毫秒，默认 1 小时；轮询间隔固定为 10 秒 |
| `success` | `Function` | - | 否 | 调用成功回调 |
| `fail` | `Function` | - | 否 | 调用失败回调 |
| `complete` | `Function` | - | 否 | 调用结束回调 |

`content` 数组项类型（各媒体项无需传入 `role`，基础库会自动为其标注 `reference_<type>` 角色）：

```typescript
{
  type: 'text';
  text: string;
} | {
  type: 'image';
  path: string;
} | {
  type: 'video';
  path: string;
} | {
  type: 'audio';
  path: string;
}
```

### 示例

```javascript
// 文生视频
const task = tt.callAIGenerateVideo({
  model: USER_VIDEO_MODEL,
  content: [
    {
      type: 'text',
      text: '日落时分，一只折纸小船在平静湖面上缓缓漂流。'
    }
  ],
  resolution: '720p',
  ratio: '16:9',
  duration: 5,
  watermark: true,
  success(res) {
    console.log(res.videoPath);
  },
  fail(error) {
    console.log(error.errMsg, error.errorCode, error.errorType);
  }
});

// 需要取消时由用户显式操作触发：
// task.abort();
```

```javascript
// 图生视频
tt.chooseImage({
  count: 1,
  success(imageRes) {
    const imagePath = imageRes.tempFilePaths && imageRes.tempFilePaths[0];
    if (!imagePath) return;

    tt.callAIGenerateVideo({
      model: USER_VIDEO_MODEL,
      content: [
        {
          type: 'image',
          path: imagePath
        }
      ],
      resolution: '720p',
      ratio: '9:16',
      duration: 5,
      watermark: true,
      success(res) {
        console.log(res.videoPath);
      }
    });
  }
});
```

### 返回值与回调

- 函数返回值：`{ abort: Function }`（用于取消视频生成任务）
- 成功回调参数：`{ videoPath: string }`（生成视频的本地路径）

视频生成任务按平台策略轮询，默认最大轮询时长由 `maxPollTime` 控制，当前说明中的轮询间隔固定为 10 秒；开发者侧不要自行实现额外轮询。
