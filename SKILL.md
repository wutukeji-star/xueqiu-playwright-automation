---
metadata:
  clawdbot:
    name: "xueqiu-playwright-automation"
    version: "1.0.0"
    description: "雪球自动化工具 - 支持登录态持久化、内容抓取与交互，基于 Playwright 实现。"
    author: "wutukeji-star"
    entry: "scripts/run_action.ts"
    tags: ["playwright", "xueqiu", "automation", "finance"]
---

# 雪球 Playwright 自动化

使用 Playwright 直接控制浏览器，通过保存的登录状态（Cookie）来执行各种操作，稳定可靠。

## 核心优势

1. **登录状态持久化** - 首次手动登录后自动保存 Cookie，后续操作无需重复登录
2. **UI 元素检测** - 自动检测登录成功（用户头像/用户名出现），无需手动确认
3. **脚本复用** - 支持多种操作类型，统一入口，易于扩展
4. **内容摘要** - 浏览/搜索后自动输出每篇帖子的摘要，包含作者、时间、互动数据和内容预览

## 登录状态检测

### 检测方式

脚本通过以下方式检测用户是否已登录：

1. **用户链接检测** - 雪球登录后会在页面顶部显示用户链接，格式为 `/u/数字`（如 `/u/3125826585`）
2. **Cookie 检测** - 检测 `xq_a_token` Cookie 是否存在

### 检测逻辑

```typescript
// 等待页面加载
await page.waitForLoadState('domcontentloaded');

// 循环检测（最多180秒）
while (未超时) {
  // 1. 查找用户链接 a[href*="/u/"]
  const userLink = page.locator('a[href*="/u/"]').first();
  if (await userLink.count() > 0) {
    const href = await userLink.getAttribute('href');
    // 确保是数字ID格式 /u/xxxxx
    if (href && href.includes('/u/')) {
      return 已登录;
    }
  }
  
  // 2. 检测 xq_a_token Cookie
  const cookies = await page.context().cookies('https://xueqiu.com');
  if (cookies.some(c => c.name === 'xq_a_token' && c.value)) {
    return 已登录;
  }
  
  await page.waitForTimeout(3000); // 每3秒检测一次
}
```

### 注意事项

- **未登录时**：页面顶部有"登录"按钮，用户链接不存在
- **登录后**：顶部显示用户名和头像，点击会跳转到 `/u/用户ID`
- **等待时间**：最长等待 180 秒（3分钟）
- **如果检测失败**：可以按 Enter 手动确认登录成功

### 手动确认模式

如果自动检测不灵敏，可以使用 `--wait-login-mode confirm` 参数：

```bash
npx ts-node scripts/run_action.ts --action login --wait-login-mode confirm
```

这种方式会等待用户按 Enter 确认，确保登录完成后再保存状态。

## 快速开始

### 1. 首次登录

```bash
cd skills/xueqiu-playwright-automation
npx ts-node scripts/run_action.ts --action login
```

流程：
- 自动打开浏览器窗口
- 在浏览器中完成雪球登录
- 脚本自动检测登录成功（用户头像出现）
- 自动保存登录状态到 `ops/xueqiu/cookies/xueqiu-state.json`

### 2. 执行操作

使用 `--storage-state ops/xueqiu/cookies/xueqiu-state.json` 加载登录状态：

```bash
# 浏览首页
npx ts-node scripts/run_action.ts --action browse --storage-state ops/xueqiu/cookies/xueqiu-state.json

# 搜索
npx ts-node scripts/run_action.ts --action search --keyword "特斯拉" --storage-state ops/xueqiu/cookies/xueqiu-state.json

# 点赞
npx ts-node scripts/run_action.ts --action like --post-url "https://xueqiu.com/123/456" --storage-state ops/xueqiu/cookies/xueqiu-state.json

# 评论
npx ts-node scripts/run_action.ts --action comment --post-url "https://xueqiu.com/123/456" --comment "写得真好！" --storage-state ops/xueqiu/cookies/xueqiu-state.json

# 发布讨论
npx ts-node scripts/run_action.ts --action post-discussion --content "今天市场行情不错" --storage-state ops/xueqiu/cookies/xueqiu-state.json
```

## 支持的操作

| 操作 | 参数 | 说明 | 状态 |
|------|------|------|------|
| `login` | - | 登录并保存 Cookie | ✅ 已验证 |
| `browse` | `--scroll N` | 浏览首页，滚动 N 次抓取帖子，**完成后自动用AI总结帖子内容** | ✅ 已验证 |
| `search` | `--keyword "关键词"` | 搜索股票/用户/话题，**完成后自动用AI总结帖子内容** | ✅ 已验证 |
| `like` | `--post-url "URL"` | 点赞指定帖子 | ✅ 已验证 |
| `details` | `--post-url "URL"` | 获取帖子详情 | ✅ 已验证 |
| `comment` | `--post-url "URL" --comment "内容"` | 评论指定帖子 | ✅ 已验证（支持自动关注） |

> ⚠️ 注意：部分帖子需要先关注作者才能评论，脚本已支持自动关注功能。但如果显示"需关注满三天"，则无法评论。
| `post-discussion` | `--content "内容"` | 发布讨论 | ⚠️ 未测试 |
| `post-article` | `--title "标题" --content "正文"` | 发布长文 | ⚠️ 雪球有检测机制，建议用 Browser Relay |

> **AI总结功能**：browse 和 search 操作会自动调用 MiniMax AI 模型总结帖子内容。需要设置环境变量 `MINIMAX_API_KEY` 或 `OPENAI_API_KEY`。

> **注意**: 雪球对自动化有检测机制，发布功能建议使用 Browser Relay 接管你已登录的 Chrome 浏览器。

## 常用参数

| 参数 | 说明 |
|------|------|
| `--storage-state` | 登录状态文件路径 |
| `--headless` | 是否无头模式（默认 false） |
| `--scroll` | 滚动次数（默认 3） |
| `--out` | 输出目录（默认 ops/runs） |
| `--wait-login-mode` | 登录检测模式：`ui`（默认）/ `cookie` / `confirm` |

## 工作流程

```
1. 登录流程（首次）
   └── run_action.ts --action login
       ├── 打开浏览器
       ├── 用户手动登录
       ├── 检测 UI 元素（头像/用户名）
       └── 保存 Cookie 到 JSON

2. 后续操作
   └── run_action.ts --action [操作] --storage-state [Cookie文件]
       ├── 加载 Cookie
       ├── 执行操作
       └── 保存截图/DOM 到 ops/runs/
```

## 目录结构

```
skills/xueqiu-playwright-automation/
├── scripts/
│   └── run_action.ts     # 主脚本
├── ops/
│   ├── xueqiu/
│   │   └── cookies/
│   │       └── xueqiu-state.json  # 登录状态
│   └── runs/
│       └── xueqiu-xxx/    # 每次运行的输出
│           ├── *.png     # 截图
│           ├── *.json    # 数据
│           └── run-result.json  # 运行结果
└── SKILL.md
```

## 重要原则

### 1. 登录状态维护
- Cookie 有效期较长，但建议定期重新登录刷新
- 如遇登录失效，重新运行 `--action login`

### 2. 失败处理
- 选择器可能随页面更新变化
- 查看 `ops/runs/*/run-result.json` 获取错误详情
- 失败后检查截图 `*-view.png` 分析原因

### 3. 反爬注意事项
- 操作间隔添加随机延迟 (400-1600ms)
- 不建议频繁操作大量帖子
- 建议使用 `--scroll` 限制抓取数量

## 示例对话

**用户**: "帮我搜索特斯拉相关的帖子"

**我**:
```bash
npx ts-node scripts/run_action.ts --action search --keyword "特斯拉" --storage-state ops/xueqiu/cookies/xueqiu-state.json
```

---

**技术说明**：使用 Playwright 直接控制浏览器，比 Browser Relay 速度更快，但需要维护登录状态文件。选择器策略采用多重备选方案，提高兼容性。
