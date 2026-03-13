# 雪球 Playwright 选择器备忘

| 场景 | 选择器 | 说明 |
| --- | --- | --- |
| 帖子列表 | `article[class*="timeline__item"]` | Home Feed 的每条卡片。首选用于提取作者/时间/内容。 |
| 作者昵称 | `[data-screenname]` | 头像和用户名都带该属性；如遇空文本，向内再找 `.style_user-name`。 |
| 时间/来源 | `[class*="date-and-source"]` | 每条卡片的时间 + 来源链接，同时提供帖子 URL。 |
| 正文 | `[class*="timeline__item__content"]` | 包含纯文本 + 媒体的容器。 |
| 点赞按钮 | `button:has-text("赞")` / `button[aria-label*="赞"]` / `[class*="interactions"] button:nth-of-type(3)` | 依次尝试，前三者命中率最高；若全失效，打开 DevTools 找最新类名后更新脚本。 |
| 评论输入框 | `div[contenteditable="true"][data-placeholder*="评论"]` → 任意 `div[contenteditable]` → `textarea` | 先定位带 placeholder 的输入，再降级到通用 contenteditable。 |
| 评论提交 | `button:has-text("发布")` / `button:has-text("评论")` / `button[type="submit"]` | “发布”“评论”按钮存在多个状态，依次尝试。 |

## 调试步骤

1. `npx playwright open https://xueqiu.com/` 登录后用 DevTools 复制最新 selector。
2. 将新的 selector 追加到表格 + `scripts/run_action.ts` 中对应数组（`selectors`, `editorSelectors`, `submitSelectors`）。
3. 记录改动：`ops/xueqiu/selectors-log.md`（若不存在可新建）。

## 复用策略

- 成功运行一次 `run_action.ts --action <type>` 后，会在 `ops/xueqiu/script-cache.json` 写入 `lastRun/success/message`。
- 下次再跑同类操作，先查看 cache：若 `success: true` 且时间在 7 天内，则直接复用脚本，不必重新调用 API 或再生成脚本逻辑。
- 只有在 cache 标记 `success: false` 或最新 DOM 发生变化时，才进入“selector 调整 → 重试”流程。
