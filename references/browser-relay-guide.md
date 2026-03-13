# 雪球 Browser Relay 操作指南

## 连接浏览器

1. 用户在 Chrome/Edge 打开雪球并登录
2. 点击 Browser Relay 插件连接
3. 我获取页面快照确认连接成功

## 常用操作步骤

### 浏览首页
```
1. snapshot 获取当前页面
2. 如未在首页，点击"首页"链接
3. 滚动页面 n 次
4. 解析 DOM 获取帖子列表
5. 保存截图和 posts.json
```

### 点赞
```
1. navigate 到帖子 URL
2. snapshot 获取页面
3. 查找点赞按钮 (button:has-text("赞"))
4. 点击点赞
5. 确认点赞成功（检查按钮变为已点赞状态）
```

### 评论
```
1. navigate 到帖子 URL
2. snapshot 获取页面
3. 滚动到评论区
4. 查找评论输入框
5. 点击输入框
6. type 输入评论内容
7. 查找发布按钮
8. 点击发布
9. 确认评论成功
```

### 搜索股票
```
1. snapshot 获取首页
2. 查找搜索框
3. type 输入股票代码/名称
4. 等待搜索结果
5. 点击第一个结果
```

## 选择器优先级

当一个选择器失败时，尝试备选选择器：

### 点赞按钮
1. `button:has-text("赞")`
2. `button[aria-label*="赞"]`
3. `[class*="like"] button`
4. `button[class*="icon"]`

### 评论输入
1. `div[contenteditable="true"]`
2. `textarea`
3. `input[placeholder*="评论"]`

### 发布按钮
1. `button:has-text("发布")`
2. `button:has-text("评论")`
3. `button[type="submit"]`

## 反爬处理

### 检测风控提示
- 页面出现"请滑动验证" → 停止操作
- 出现"操作过于频繁" → 等待后重试
- 出现验证码 → 停止并告知用户

### 随机延迟
- 每次点击后等待 500-1500ms
- 输入时每个字符等待 50-100ms
- 页面加载等待 1000-3000ms

## 调试

每次操作保存：
- `browse-view.png` - 页面截图
- `browse-dom.json` - DOM 结构
- `run-result.json` - 执行结果
