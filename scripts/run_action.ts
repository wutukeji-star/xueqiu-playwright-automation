#!/usr/bin/env ts-node
import { chromium, BrowserContext, Page, Locator } from 'playwright';
import playwright from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

type ActionKind =
  | 'browse'
  | 'like'
  | 'comment'
  | 'details'
  | 'post-article'
  | 'post-discussion'
  | 'login'
  | 'search';

interface CliOptions {
  action: ActionKind;
  url?: string;
  postUrl?: string;
  comment?: string;
  title?: string;
  content?: string;
  topics?: string[];
  storageState?: string;
  outDir?: string;
  scroll?: number;
  headless?: boolean;
  runId?: string;
  waitForLogin?: boolean;
  waitLoginMode?: 'manual' | 'cookie' | 'confirm' | 'ui';
  saveStorageState?: string;
  useChromeProfile?: boolean;
  useOpenclawProfile?: boolean;
  useEdge?: boolean;
  keyword?: string;
}

interface RunResult {
  action: ActionKind;
  success: boolean;
  message: string;
  artifacts?: Record<string, string>;
  details?: Record<string, unknown>;
  startedAt: string;
  finishedAt: string;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: Partial<CliOptions> = { scroll: 3, headless: false };
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.replace(/^--/, '');
    const next = argv[i + 1];
    switch (key) {
      case 'action':
        opts.action = next as ActionKind;
        i += 1;
        break;
      case 'url':
        opts.url = next;
        i += 1;
        break;
      case 'post-url':
        opts.postUrl = next;
        i += 1;
        break;
      case 'comment':
        opts.comment = next;
        i += 1;
        break;
      case 'title':
        opts.title = next;
        i += 1;
        break;
      case 'content':
        opts.content = next;
        i += 1;
        break;
      case 'topics':
        opts.topics = next
          .split(',')
          .map((token) => token.trim())
          .filter(Boolean);
        i += 1;
        break;
      case 'storage-state':
        opts.storageState = next;
        i += 1;
        break;
      case 'out':
        opts.outDir = next;
        i += 1;
        break;
      case 'scroll':
        opts.scroll = Number(next);
        i += 1;
        break;
      case 'headless':
        opts.headless = next !== 'false';
        i += 1;
        break;
      case 'run-id':
        opts.runId = next;
        i += 1;
        break;
      case 'wait-login':
        opts.waitForLogin = next !== 'false';
        i += 1;
        break;
      case 'wait-login-mode':
        if (next === 'cookie' || next === 'ui' || next === 'confirm') {
          opts.waitLoginMode = next;
        }
        i += 1;
        break;
      case 'save-storage':
        opts.saveStorageState = next;
        i += 1;
        break;
      case 'use-chrome-profile':
        opts.useChromeProfile = next !== 'false';
        break;
      case 'use-edge':
        opts.useEdge = next !== 'false';
        break;
      case 'keyword':
        opts.keyword = next;
        i += 1;
        break;
      case 'use-openclaw-profile':
        opts.useOpenclawProfile = next !== 'false';
        break;
      default:
        break;
    }
  }
  if (!opts.action) {
    throw new Error('--action is required (browse|like|comment|details|post-article|post-discussion|login|search)\n\n用法示例:\n  npx ts-node scripts/run_action.ts --action login\n  npx ts-node scripts/run_action.ts --action browse --storage-state ops/xueqiu/cookies/xueqiu-state.json\n  npx ts-node scripts/run_action.ts --action search --keyword "特斯拉" --storage-state ops/xueqiu/cookies/xueqiu-state.json\n  npx ts-node scripts/run_action.ts --action like --post-url "URL" --storage-state ops/xueqiu/cookies/xueqiu-state.json');
  }
  return opts as CliOptions;
}

async function ensureDir(dir: string) {
  await fs.promises.mkdir(dir, { recursive: true });
}

const CHROME_PROFILE_PATH = process.env.CHROME_PROFILE_PATH || 
  '/Users/user/Library/Application Support/Google/Chrome';
const EDGE_PROFILE_PATH = process.env.EDGE_PROFILE_PATH || 
  '/Users/user/Library/Application Support/Microsoft Edge';
const OPENCLAW_PROFILE_PATH = '/Users/user/.openclaw/browser/openclaw/user-data';

async function createContext(headless: boolean, storageState?: string, useChromeProfile = false, useEdge = false, useOpenclawProfile = false) {
  const profilePath = useEdge ? EDGE_PROFILE_PATH : CHROME_PROFILE_PATH;
  const CDP_URL = 'http://127.0.0.1:18800';
  
  // 使用 OpenClaw 浏览器配置目录（通过CDP连接）
  if (useOpenclawProfile) {
    try {
      // 尝试通过CDP连接到已打开的浏览器
      const browser = await playwright.chromium.connectOverCDP(CDP_URL);
      const context = browser.contexts()[0] || await browser.newContext();
      return { browser, context };
    } catch (e) {
      // CDP连接失败，回退到launchPersistentContext
      console.log('CDP连接失败，使用launchPersistentContext...');
      const openclawPath = OPENCLAW_PROFILE_PATH;
      const options: any = {
        headless: false,
        args: ['--disable-blink-features=AutomationControlled'],
      };
      const context = await chromium.launchPersistentContext(openclawPath, options);
      return { browser: context.browser(), context };
    }
  }
  
  // 使用已登录的 Chrome/Edge 配置目录，保持登录状态
  if (useChromeProfile) {
    const options: any = {
      headless: false,
      args: ['--disable-blink-features=AutomationControlled'],
    };
    if (useEdge) {
      options.channel = 'msedge';
    }
    const context = await chromium.launchPersistentContext(profilePath, options);
    return { browser: context.browser(), context };
  }
  
  // 默认方式：启动新浏览器
  const launchOptions: any = {
    headless,
    args: ['--disable-blink-features=AutomationControlled'],
  };
  if (useEdge) {
    launchOptions.channel = 'msedge';
  }
  const browser = await chromium.launch(launchOptions);
  let context: BrowserContext;
  if (storageState && fs.existsSync(storageState)) {
    context = await browser.newContext({ storageState });
  } else {
    context = await browser.newContext();
  }
  return { browser, context };
}

function randomDelay(min = 400, max = 1600) {
  return min + Math.floor(Math.random() * (max - min));
}

async function humanType(page: Page, locator: Locator, text: string) {
  await locator.focus();
  await locator.fill('');
  for (const char of text.split('')) {
    await locator.type(char, { delay: 15 + Math.floor(Math.random() * 20) });
    if (Math.random() < 0.05) {
      await page.waitForTimeout(randomDelay(150, 400));
    }
  }
}

async function autoScroll(page: Page, steps: number) {
  for (let i = 0; i < steps; i += 1) {
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(1200 + Math.floor(Math.random() * 600));
  }
}

async function captureArtifacts(page: Page, outDir: string, prefix: string) {
  await ensureDir(outDir);
  const screenshotPath = path.join(outDir, `${prefix}-view.png`);
  const domPath = path.join(outDir, `${prefix}-dom.json`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  const dom = await page.evaluate(() => ({
    url: window.location.href,
    title: document.title,
    timestamp: new Date().toISOString(),
    html: document.documentElement.outerHTML,
  }));
  await fs.promises.writeFile(domPath, JSON.stringify(dom, null, 2));
  return { screenshotPath, domPath };
}

async function waitForLogin(page: Page, mode?: 'manual' | 'cookie' | 'confirm' | 'ui') {
  if (!mode) return;
  if (mode === 'ui' || mode === 'cookie') {
    const waitMs = mode === 'ui' ? 180000 : 120000; // UI 检测等待 3 分钟，Cookie 等待 2 分钟
    const pollMs = 3000;
    console.log(`\n等待手动登录：${mode === 'ui' ? '检测用户链接 /u/数字 出现' : '检测 xq_a_token Cookie'}（最多等 ${waitMs / 1000} 秒）...`);
    const start = Date.now();
    
    // 等待页面加载完成
    await page.waitForLoadState('domcontentloaded');
    
    while (Date.now() - start < waitMs) {
      // 方式1: 检测 UI 元素 - 使用更精确的选择器
      if (mode === 'ui') {
        try {
          // 检查用户链接 /u/数字 格式（最可靠）
          const userLink = page.locator('a[href*="/u/"]').first();
          if (await userLink.count() > 0) {
            const href = await userLink.getAttribute('href');
            // 确保是数字ID格式
            if (href && href.includes('/u/')) {
              console.log('检测到用户链接 /u/xxxx，已登录！');
              await page.waitForTimeout(3000);
              return;
            }
          }
          
          // 额外检查：确保登录按钮不存在
          // 查找真正的登录链接（不是注册、忘记密码等）
          const realLoginBtn = page.locator('a[href*="login"], button:has-text(\"登录\")').first();
          if (await realLoginBtn.count() > 0) {
            const isVisible = await realLoginBtn.isVisible();
            if (isVisible) {
              // 登录按钮可见，说明未登录
              console.log('登录按钮仍可见，等待中...');
            }
          }
        } catch (e) {
          // 检测过程中出错，继续等待
          console.log('检测出错，继续等待...');
        }
      }
      // 方式2: 检测 Cookie
      if (mode === 'cookie') {
        const cookies = await page.context().cookies('https://xueqiu.com');
        if (cookies.some((cookie) => cookie.name === 'xq_a_token' && cookie.value)) {
          console.log('检测到登录 Cookie，继续执行脚本。');
          return;
        }
      }
      await page.waitForTimeout(pollMs);
    }
    console.warn(`${waitMs / 1000} 秒内未检测到登录，将以当前状态继续执行。`);
    return;
  }
  if (mode === 'confirm') {
    console.log('\n========== 等待确认登录 ==========');
    console.log('1. 请在浏览器窗口中完成登录');
    console.log('2. 登录成功后，回到终端按 Enter 确认');
    console.log('================================\n');
    await new Promise<void>((resolve) => {
      process.stdin.resume();
      process.stdin.once('data', () => {
        process.stdin.pause();
        resolve();
      });
    });
    // 按 Enter 后等待 2 秒确保 cookie 写入完成
    await page.waitForTimeout(2000);
    console.log('已确认，正在保存登录状态...');
    return;
  }
  // mode === 'manual' 或默认
  console.log('\n等待手动登录：请在弹出的浏览器窗口完成登录，完成后回到终端按 Enter 继续...');
  await new Promise<void>((resolve) => {
    process.stdin.resume();
    process.stdin.once('data', () => {
      process.stdin.pause();
      resolve();
    });
  });
}

async function extractPosts(page: Page) {
  return page.$$eval('.home-timeline .timeline__item, .home-timeline > div:not([class*="tabs"]):not([class*="sticky"])', (nodes) => {
    const seen = new Set();
    return nodes.slice(0, 10).map((node) => {
      const article = node as HTMLElement;
      
      // 查找作者 - 在链接的 data-screenname 属性中
      const authorEl = article.querySelector('a[data-screenname]');
      let author = authorEl?.getAttribute('data-screenname') ?? '';
      
      // 如果没找到，尝试从用户区域获取
      if (!author) {
        const userArea = article.querySelector('[class*="user"], [class*="author"]');
        author = userArea?.textContent?.trim() ?? '';
      }
      
      // 清理作者名中的时间等信息
      if (author && author.includes('前')) {
        author = '';
      }
      
      // 查找时间/帖子链接 - 应该是 /数字/数字 格式
      const allLinks = Array.from(article.querySelectorAll('a[href]'));
      let postLink = '';
      let timestamp = '';
      
      for (const link of allLinks) {
        const href = link.getAttribute('href') ?? '';
        const text = link.textContent?.trim() ?? '';
        
        // 匹配帖子URL格式：/数字/数字（如 /5243796549/337274392）
        if (href.match(/\/\d+\/\d+/)) {
          postLink = href;
          // 如果包含时间信息
          if (text.includes('前') || text.includes('日') || text.includes(':') || text.includes('修改')) {
            timestamp = text;
          }
          break;
        }
      }
      
      // 内容
      const content = article.querySelector('[class*="content"], [class*="text"], p');
      let text = content?.textContent?.trim() ?? '';
      // 移除"展开"等按钮文字
      text = text.replace(/展开.*/g, '').trim();
      
      // 获取完整URL
      const link = postLink ? 'https://xueqiu.com' + postLink : '';
      
      // 提取互动数据
      const interactionsText = article.textContent ?? '';
      const likes = interactionsText.match(/赞[：:\s]*(\d+[万kK]?)/)?.[1] ?? '0';
      const comments = interactionsText.match(/评论[：:\s]*(\d+[万kK]?)/)?.[1] ?? 
                      interactionsText.match(/讨论[：:\s]*(\d+[万kK]?)/)?.[1] ?? '0';
      const reposts = interactionsText.match(/转发[：:\s]*(\d+[万kK]?)/)?.[1] ?? '0';
      
      // 去重
      const key = link + author + text.substring(0, 50);
      if (seen.has(key)) {
        return null;
      }
      seen.add(key);
      
      return {
        author,
        timestamp,
        url: link,
        text,
        stats: { likes, comments, reposts },
      };
    }).filter(Boolean);
  });
}

// 生成帖子摘要 - 使用AI大模型总结 (MiniMax)
const MINIMAX_API_KEY = 'sk-cp-GX-sJBPXrVPReQhcqGlrg_BHEEPtXEdCL7FyEdqPO9joSrR84Jub-A8w1-lg2uE-CZzPIyd3ULjFJmU-s_hlvx_g89p5SCJWK2E8avy9-DDXPF7enxVZ6sg';

async function summarizeWithAI(post: any, index: number): Promise<string> {
  const { author, timestamp, text, stats, url } = post;
  
  if (!text || text.trim() === '') {
    return `
📝 帖子 ${index + 1}
👤 作者: ${author || '未知'}
⏰ ${timestamp || '未知'}
👍 ${stats.likes} | 💬 ${stats.comments} | 🔄 ${stats.reposts}
内容为空
${url ? `🔗 ${url}` : ''}
`.trim();
  }
  
  // 使用fetch直接调用MiniMax API
  const prompt = `请用50-80字简洁总结以下雪球帖子的核心内容，不需要介绍作者信息，直接输出总结：

${text}`;

  try {
    const response = await fetch('https://api.minimax.chat/v1/text/chatcompletion_v2', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${MINIMAX_API_KEY}`
      },
      body: JSON.stringify({
        model: 'MiniMax-M2.5',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 200,
        temperature: 0.7
      })
    });
    
    const data = await response.json();
    const summary = data?.choices?.[0]?.message?.content?.trim() || '';
    
    if (summary) {
      return `
📝 帖子 ${index + 1}
👤 作者: ${author || '未知'}
⏰ ${timestamp || '未知'}
👍 ${stats.likes} | 💬 ${stats.comments} | 🔄 ${stats.reposts}
${summary}
${url ? `🔗 ${url}` : ''}
`.trim();
    }
    throw new Error('Empty response');
  } catch (e) {
    // 如果AI总结失败，使用原始文本
    const fallback = text.length > 150 ? text.substring(0, 150) + '...' : text;
    return `
📝 帖子 ${index + 1}
👤 作者: ${author || '未知'}
⏰ ${timestamp || '未知'}
👍 ${stats.likes} | 💬 ${stats.comments} | 🔄 ${stats.reposts}
${fallback}
${url ? `🔗 ${url}` : ''}
`.trim();
  }
}

async function likePost(page: Page) {
  const selectors = [
    'button:has-text("赞")',
    'button[aria-label*="赞"]',
    '[class*="interactions"] button:nth-of-type(3)',
    '[class*="interactions"] span:has-text("赞")',
    '[class*="widget-interaction_like"]',
    'div[role="button"]:has-text("赞")',
  ];
  for (const selector of selectors) {
    const loc = page.locator(selector).first();
    if (await loc.count()) {
      await loc.scrollIntoViewIfNeeded();
      await loc.click({ timeout: 5000 });
      return selector;
    }
  }
  throw new Error('未找到可用的点赞按钮');
}

// 关注作者
async function followAuthor(page: Page) {
  // 查找关注按钮 - 支持多种选择器
  const followButtons = [
    'button:has-text("关注"):visible',
    'a:has-text("关注"):visible',
    'button:has-text("+关注"):visible',
    '.follow-btn:visible',
    '[class*="follow"]:visible',
  ];
  
  for (const selector of followButtons) {
    const btn = page.locator(selector).first();
    if (await btn.count()) {
      await btn.scrollIntoViewIfNeeded();
      await page.waitForTimeout(randomDelay(500, 800));
      await btn.click();
      console.log('✅ 已点击关注按钮');
      
      // 等待关注弹窗出现并关闭
      await page.waitForTimeout(randomDelay(800, 1200));
      
      // 查找弹窗中的"确定"按钮
      const confirmBtn = page.locator('button:has-text("确定"):visible, a:has-text("确定"):visible').first();
      if (await confirmBtn.count()) {
        await confirmBtn.click();
        console.log('✅ 已确认关注');
      }
      
      // 等待弹窗关闭
      await page.waitForTimeout(randomDelay(500, 800));
      return;
    }
  }
  
  // 如果没找到关注按钮，尝试在作者头像附近找
  const avatarArea = page.locator('[class*="user"]:visible, [class*="author"]:visible').first();
  if (await avatarArea.count()) {
    await avatarArea.click();
    await page.waitForTimeout(randomDelay(500, 800));
  }
  
  console.log('⚠️ 未找到关注按钮');
}

async function commentOnPost(page: Page, text: string) {
  // 滚动到页面底部找到评论区
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(randomDelay(800, 1600));

  // 检查是否需要关注作者才能评论
  // 注意：区分"需关注满三天"（无法评论）和普通"需关注"（可以先关注）
  const needFollowLongTime = page.locator('text=需关注作者满').first();
  if (await needFollowLongTime.count()) {
    throw new Error('作者开启了评论限流（需关注满三天），当前账号无法评论');
  }

  // 检查是否需要先关注（不是满三天的情况）
  const needFollowNow = page.locator('text=需先关注作者才能参与讨论').first();
  if (await needFollowNow.count()) {
    console.log('⚠️ 需要先关注作者，正在自动关注...');
    await followAuthor(page);
    // 等待关注成功，刷新页面
    await page.waitForTimeout(randomDelay(1000, 1500));
    await page.reload();
    await page.waitForTimeout(randomDelay(1500, 2500));
  }

  // 点击"讨论"按钮展开评论框
  const commentTriggers = [
    'a:has-text("讨论")',
    'a:has-text("评论")',
    'button:has-text("评论")',
  ];
  for (const selector of commentTriggers) {
    const trigger = page.locator(`${selector}:visible`).first();
    if (await trigger.count()) {
      await trigger.scrollIntoViewIfNeeded();
      await page.waitForTimeout(randomDelay());
      try {
        await trigger.click({ timeout: 3000 });
        await page.waitForTimeout(randomDelay(1500, 2500));
      } catch {
        // continue to next selector
      }
      break;
    }
  }

  // 再次检查关注限制（点击讨论后可能出现）
  const needFollowAfterClick = page.locator('text=需先关注作者才能参与讨论').first();
  if (await needFollowAfterClick.count()) {
    console.log('⚠️ 点击讨论后需要关注，正在自动关注...');
    await followAuthor(page);
    await page.waitForTimeout(randomDelay(1000, 1500));
  }

  // 查找评论输入框 - 支持多种选择器
  const editorSelectors = [
    // 先点击 placeholder 激活编辑器
    '.fake-placeholder:visible',
    // 新的页面结构：textarea
    'textarea[placeholder*="说"]',
    'textarea[placeholder*="评"]',
    'textarea:visible',
    // 旧的结构：contenteditable
    'div[class*="comment"] div[contenteditable="true"]:visible',
    'div[contenteditable="true"][data-placeholder*="说点"]:visible',
    'div[contenteditable="true"][data-placeholder*="发表"]:visible',
  ];
  let editorUsed = '';
  for (const selector of editorSelectors) {
    const loc = page.locator(selector).first();
    if (await loc.count()) {
      await loc.scrollIntoViewIfNeeded();
      await page.waitForTimeout(randomDelay());
      await loc.click({ timeout: 5000 });
      // 如果点击的是 placeholder，等待编辑器激活
      if (selector.includes('fake-placeholder')) {
        await page.waitForTimeout(randomDelay(1000, 1500));
      }
      // 输入内容 - 找到实际的输入框
      const actualEditor = page.locator('div.medium-editor-element:visible, textarea:visible').first();
      if (await actualEditor.count()) {
        await humanType(page, actualEditor, text);
      } else {
        await humanType(page, loc, text);
      }
      editorUsed = selector;
      break;
    }
  }
  if (!editorUsed) throw new Error('未找到评论输入框');

  await page.waitForTimeout(randomDelay());

  // 查找发布按钮 - 支持多种选择器
  const submitSelectors = [
    // 新页面结构：link "发布"
    'a:has-text("发布")',
    // 旧页面结构：button
    'button:has-text("发布"):visible',
    'button:has-text("评论"):visible',
    'button:has-text("发送"):visible',
    'button[type="submit"]:visible',
  ];
  let submitUsed = '';
  for (const selector of submitSelectors) {
    const submit = page.locator(selector).first();
    if (await submit.count()) {
      await submit.scrollIntoViewIfNeeded();
      await page.waitForTimeout(randomDelay());
      await submit.click();
      
      // 等待评论发布成功 - 检查输入框是否被清空或者页面是否有成功提示
      await page.waitForTimeout(randomDelay(1500, 2500));
      
      // 确认评论已发布：检查输入框是否被清空
      const inputCleared = await page.locator('textarea:visible, div.medium-editor-element:visible').first().inputValue().then(v => !v).catch(() => false);
      if (!inputCleared) {
        // 输入框还没清空，再等一会儿
        await page.waitForTimeout(randomDelay(1000, 1500));
      }
      
      submitUsed = selector;
      break;
    }
  }
  if (!submitUsed) throw new Error('找到输入框但缺少提交按钮');

  return { editorSelector: editorUsed, submitSelector: submitUsed };
}

async function fetchDetails(page: Page) {
  return page.evaluate(() => {
    const stats = Array.from(document.querySelectorAll('[class*="interactions"] span'))
      .map((el) => el.textContent?.trim())
      .filter(Boolean);
    const title = document.title;
    const h1 = document.querySelector('h1, h2');
    const article = document.querySelector('[class*="timeline__item__content"]');
    return {
      title,
      heading: h1?.textContent?.trim() ?? '',
      text: article?.textContent?.trim() ?? '',
      stats,
    };
  });
}

async function fillArticleComposer(page: Page, title: string, content: string) {
  const titleSelectors = [
    'input[placeholder*="标题"]',
    'textarea[placeholder*="标题"]',
    'div[contenteditable="true"][data-placeholder*="标题"]',
  ];
  const bodySelectors = [
    'div[contenteditable="true"][data-placeholder*="正文"]',
    'div[contenteditable="true"]',
    'textarea[placeholder*="正文"]',
  ];
  let titleSelectorUsed = '';
  for (const selector of titleSelectors) {
    const locator = page.locator(selector).first();
    if (await locator.count()) {
      await locator.scrollIntoViewIfNeeded();
      await humanType(page, locator, title);
      titleSelectorUsed = selector;
      break;
    }
  }
  if (!titleSelectorUsed) {
    throw new Error('未找到长文标题输入框');
  }
  let bodySelectorUsed = '';
  for (const selector of bodySelectors) {
    const locator = page.locator(selector).first();
    if (await locator.count()) {
      await locator.scrollIntoViewIfNeeded();
      await humanType(page, locator, content);
      bodySelectorUsed = selector;
      break;
    }
  }
  if (!bodySelectorUsed) {
    throw new Error('未找到长文正文输入框');
  }
  const publishSelectors = [
    'button:has-text("发布")',
    'button:has-text("发长文")',
    'button:has-text("发表")',
  ];
  for (const selector of publishSelectors) {
    const locator = page.locator(selector).first();
    if (await locator.count()) {
      await locator.scrollIntoViewIfNeeded();
      await page.waitForTimeout(randomDelay());
      await locator.click();
      return { titleSelectorUsed, bodySelectorUsed, publishSelector: selector };
    }
  }
  throw new Error('未找到长文发布按钮');
}

async function publishDiscussion(page: Page, content: string, topics?: string[]) {
  // 步骤1: 关闭弹窗
  await page.evaluate(() => {
    document.querySelectorAll('.modal, .dimmer').forEach(m => (m as HTMLElement).style.display = 'none');
  });
  await page.waitForTimeout(500);

  // 步骤2: 点击发帖按钮
  const clickPostBtn = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find(b => b.textContent?.trim() === '发帖');
    if (btn) {
      (btn as HTMLElement).click();
      return { success: true };
    }
    return { success: false };
  });
  if (!clickPostBtn.success) throw new Error('未找到发帖按钮');
  await page.waitForTimeout(3000);

  // 步骤3: 模拟真实点击激活输入框
  await page.evaluate(() => {
    const liteEditor = document.querySelector('.lite-editor');
    if (!liteEditor) return;
    const placeholder = liteEditor.querySelector('.fake-placeholder');
    const textareaWrap = liteEditor.querySelector('.lite-editor__textarea');
    const toClick = placeholder || textareaWrap || liteEditor;
    if (toClick) {
      const rect = (toClick as HTMLElement).getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const opts = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y };
      (toClick as HTMLElement).dispatchEvent(new MouseEvent('mousedown', opts));
      (toClick as HTMLElement).dispatchEvent(new MouseEvent('mouseup', opts));
      (toClick as HTMLElement).dispatchEvent(new MouseEvent('click', opts));
    }
  });
  await page.waitForTimeout(2500);

  // 步骤4: 在 <p> 标签中填入内容
  const inputResult = await page.evaluate((text: string) => {
    const editor = document.querySelector('.medium-editor-element') as HTMLElement;
    if (!editor) return { success: false };
    editor.focus();
    const textareaWrap = editor.closest('.lite-editor__textarea') as HTMLElement;
    if (textareaWrap) {
      const ph = textareaWrap.querySelector('.fake-placeholder') as HTMLElement;
      if (ph) ph.style.display = 'none';
    }
    let pEl = editor.querySelector('p') as HTMLElement;
    if (!pEl) {
      pEl = document.createElement('p');
      editor.appendChild(pEl);
    }
    pEl.innerHTML = text.replace(/\n/g, '<br>');
    const dispatchEvents = (el: any) => {
      el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
    };
    dispatchEvents(editor);
    if (pEl !== editor) dispatchEvents(pEl);
    return { success: true };
  }, content);

  if (!inputResult.success) throw new Error('未找到编辑器区域');
  await page.waitForTimeout(3000);

  // 步骤5: 等待发布按钮启用
  await page.waitForFunction(() => {
    const liteEditor = document.querySelector('.lite-editor');
    const submitBtn = liteEditor?.querySelector('.lite-editor__submit') as HTMLElement;
    return submitBtn && !submitBtn.classList.contains('disabled');
  }, { timeout: 10000 }).catch(() => {});

  await page.waitForTimeout(1000);

  // 步骤6: 点击发布按钮
  const clickPublish = await page.evaluate(() => {
    const liteEditor = document.querySelector('.lite-editor') as HTMLElement;
    const submitBtn = liteEditor?.querySelector('.lite-editor__submit') as HTMLElement;
    if (submitBtn && !submitBtn.classList.contains('disabled')) {
      submitBtn.click();
      return { success: true };
    }
    return { success: false };
  });

  if (!clickPublish.success) {
    throw new Error('发布按钮未启用');
  }

  await page.waitForTimeout(3000);

  return { success: true };
}

async function logResult(outDir: string, result: RunResult) {
  await ensureDir(outDir);
  const logPath = path.join(outDir, 'run-result.json');
  await fs.promises.writeFile(logPath, JSON.stringify(result, null, 2));
  const cacheDir = path.join(process.cwd(), 'ops', 'xueqiu');
  await ensureDir(cacheDir);
  const cacheFile = path.join(cacheDir, 'script-cache.json');
  let cache: Record<string, unknown> = {};
  if (fs.existsSync(cacheFile)) {
    try {
      cache = JSON.parse(await fs.promises.readFile(cacheFile, 'utf-8'));
    } catch {
      cache = {};
    }
  }
  (cache as Record<string, unknown>)[result.action] = {
    lastRun: result.finishedAt,
    success: result.success,
    message: result.message,
    artifacts: result.artifacts ?? {},
  };
  await fs.promises.writeFile(cacheFile, JSON.stringify(cache, null, 2));
}

async function main() {
  const opts = parseArgs(process.argv);
  const startedAt = new Date().toISOString();
  const outDir = opts.outDir
    ? path.resolve(opts.outDir)
    : path.join(process.cwd(), 'ops', 'runs', opts.runId ?? `xueqiu-${Date.now()}`);
  await ensureDir(outDir);
  const { browser, context } = await createContext(Boolean(opts.headless), opts.storageState, opts.useChromeProfile, opts.useEdge, opts.useOpenclawProfile);
  const page = await context.newPage();
  page.setDefaultNavigationTimeout(45000);
  page.setDefaultTimeout(45000);
  const result: RunResult = {
    action: opts.action,
    success: false,
    message: '',
    startedAt,
    finishedAt: '',
  };
  try {
    if (opts.action === 'browse') {
      await page.goto(opts.url ?? 'https://xueqiu.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(2000);
      await waitForLogin(page, opts.waitForLogin ? (opts.waitLoginMode ?? 'manual') : undefined);
      await autoScroll(page, opts.scroll ?? 3);
      const artifacts = await captureArtifacts(page, outDir, 'browse');
      const posts = await extractPosts(page);
      
      // 过滤有效的帖子URL
      const validPosts = posts.filter((p: any) => p.url && p.url.includes('xueqiu.com/'));
      
      // 逐个点击进入帖子获取详细内容
      console.log(`\n正在获取 ${validPosts.length} 个帖子的详细内容...`);
      for (let i = 0; i < Math.min(validPosts.length, 5); i++) {
        const post = validPosts[i];
        try {
          console.log(`\n[${i+1}/${Math.min(validPosts.length, 5)}] 正在获取: ${post.url}`);
          await page.goto(post.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await page.waitForTimeout(2000);
          
          // 获取帖子详细内容
          const detail = await page.evaluate(() => {
            // 帖子主要内容在 article 元素中
            const article = document.querySelector('article');
            if (!article) return { text: '', title: '' };
            
            // 获取标题
            const titleEl = article.querySelector('h1, [class*="title"]');
            const title = titleEl?.textContent?.trim() ?? '';
            
            // 获取所有段落内容
            const paragraphs = article.querySelectorAll('p, [class*="content"]');
            let text = '';
            paragraphs.forEach(p => {
              text += p.textContent?.trim() ?? '';
              text += '\n';
            });
            
            // 如果没有获取到，尝试获取整个article的textContent
            if (!text.trim()) {
              text = article.textContent?.trim() ?? '';
            }
            
            return { text: text.trim(), title };
          });
          
          // 更新帖子的完整内容
          if (detail.text && detail.text.length > post.text.length) {
            post.text = detail.text;
          }
          
          // 随机延迟避免请求过快
          await page.waitForTimeout(1000 + Math.random() * 1000);
        } catch (e) {
          console.log(`获取失败: ${e}`);
        }
      }
      
      // 回到首页
      await page.goto('https://xueqiu.com/', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1000);
      
      await fs.promises.writeFile(path.join(outDir, 'posts.json'), JSON.stringify(posts, null, 2));
      
      // 输出每篇帖子的摘要（使用AI大模型总结）
      console.log('\n========== 帖子摘要（AI总结） ==========');
      if (posts.length === 0) {
        console.log('未抓取到帖子');
      } else {
        for (let i = 0; i < posts.length; i++) {
          const summary = await summarizeWithAI(posts[i], i);
          console.log(summary);
          console.log('---');
        }
      }
      console.log('==============================\n');
      
      result.success = true;
      result.message = `抓取 ${posts.length} 条帖子`;
      result.artifacts = artifacts;
      result.details = { postsCount: posts.length, posts };
    } else if (opts.action === 'like') {
      if (!opts.storageState) throw new Error('点赞需要提供 --storage-state');
      if (!opts.postUrl) throw new Error('点赞需要 --post-url');
      await page.goto(opts.postUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(1500);
      await waitForLogin(page, opts.waitForLogin ? (opts.waitLoginMode ?? 'manual') : undefined);
      const selector = await likePost(page);
      result.success = true;
      result.message = `已尝试点赞 ${opts.postUrl}`;
      result.details = { selectorUsed: selector };
      await captureArtifacts(page, outDir, 'like');
    } else if (opts.action === 'comment') {
      if (!opts.storageState) throw new Error('评论需要提供 --storage-state');
      if (!opts.postUrl) throw new Error('评论需要 --post-url');
      if (!opts.comment) throw new Error('评论文案不能为空');
      await page.goto(opts.postUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(1500);
      await waitForLogin(page, opts.waitForLogin ? (opts.waitLoginMode ?? 'manual') : undefined);
      const selectors = await commentOnPost(page, opts.comment);
      result.success = true;
      result.message = `已尝试评论 ${opts.postUrl}`;
      result.details = selectors;
      await captureArtifacts(page, outDir, 'comment');
    } else if (opts.action === 'details') {
      if (!opts.postUrl) throw new Error('详情需要 --post-url');
      await page.goto(opts.postUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(1500);
      await waitForLogin(page, opts.waitForLogin ? (opts.waitLoginMode ?? 'manual') : undefined);
      const details = await fetchDetails(page);
      await fs.promises.writeFile(path.join(outDir, 'details.json'), JSON.stringify(details, null, 2));
      result.success = true;
      result.message = '已导出帖子详情';
      result.details = details;
      await captureArtifacts(page, outDir, 'details');
    } else if (opts.action === 'post-article') {
      if (!opts.storageState) throw new Error('发长文需要提供 --storage-state');
      if (!opts.title) throw new Error('发长文需要 --title');
      if (!opts.content) throw new Error('发长文需要 --content');
      await page.goto('https://xueqiu.com/write', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(2000);
      await waitForLogin(page, opts.waitForLogin ? (opts.waitLoginMode ?? 'manual') : undefined);
      const composerSelectors = await fillArticleComposer(page, opts.title, opts.content);
      result.success = true;
      result.message = '已尝试发布长文';
      result.details = composerSelectors;
      result.details.topics = opts.topics;
      await captureArtifacts(page, outDir, 'post-article');
    } else if (opts.action === 'post-discussion') {
      if (!opts.storageState) throw new Error('发讨论需要提供 --storage-state');
      if (!opts.content) throw new Error('发讨论需要 --content');
      await page.goto(opts.url ?? 'https://xueqiu.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(2000);
      await waitForLogin(page, opts.waitForLogin ? (opts.waitLoginMode ?? 'manual') : undefined);
      const discussionSelectors = await publishDiscussion(page, opts.content, opts.topics);
      result.success = true;
      result.message = '已尝试发布讨论';
      result.details = { ...discussionSelectors, topics: opts.topics };
      await captureArtifacts(page, outDir, 'post-discussion');
    } else if (opts.action === 'login') {
      // 登录流程：打开浏览器，让用户手动登录，然后自动保存 storageState
      console.log('\n=== 雪球登录流程 ===');
      console.log('1. 浏览器窗口已打开');
      console.log('2. 请在浏览器中完成登录');
      console.log('3. 登录成功后，按 Enter 确认保存登录状态\n');
      
      await page.goto('https://xueqiu.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(2000);
      
      // 等待用户按 Enter 确认登录成功（更可靠）
      const waitMode = opts.waitLoginMode ?? 'ui';
      await waitForLogin(page, waitMode);
      
      // 登录成功后，保存 storageState
      const storagePath = opts.saveStorageState 
        ? path.resolve(opts.saveStorageState)
        : path.join(process.cwd(), 'ops', 'xueqiu', 'cookies', 'xueqiu-state.json');
      
      await ensureDir(path.dirname(storagePath));
      await context.storageState({ path: storagePath });
      
      result.success = true;
      result.message = `登录成功！已保存登录状态到: ${storagePath}`;
      result.details = { storagePath };
      await captureArtifacts(page, outDir, 'login');
    } else if (opts.action === 'search') {
      if (!opts.keyword) throw new Error('搜索需要 --keyword');
      console.log(`\n搜索: ${opts.keyword}`);
      
      // 访问雪球搜索页面
      const searchUrl = `https://xueqiu.com/k/${encodeURIComponent(opts.keyword)}`;
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(2000);
      
      // 等待搜索结果加载
      await page.waitForSelector('article, .timeline_item', { timeout: 10000 }).catch(() => {
        console.log('未找到帖子列表，继续尝试抓取...');
      });
      
      await autoScroll(page, opts.scroll ?? 2);
      const artifacts = await captureArtifacts(page, outDir, 'search');
      const posts = await extractPosts(page);
      await fs.promises.writeFile(path.join(outDir, 'posts.json'), JSON.stringify(posts, null, 2));
      
      // 输出每篇帖子的摘要（使用AI大模型总结）
      console.log('\n========== 搜索结果摘要（AI总结） ==========');
      if (posts.length === 0) {
        console.log('未找到相关帖子');
      } else {
        for (let i = 0; i < posts.length; i++) {
          const summary = await summarizeWithAI(posts[i], i);
          console.log(summary);
          console.log('---');
        }
      }
      console.log('==================================\n');
      
      result.success = true;
      result.message = `搜索「${opts.keyword}」找到 ${posts.length} 条帖子`;
      result.artifacts = artifacts;
      result.details = { keyword: opts.keyword, postsCount: posts.length, posts };
    }
  } catch (error) {
    result.success = false;
    result.message = error instanceof Error ? error.message : String(error);
  } finally {
    result.finishedAt = new Date().toISOString();
    if (opts.saveStorageState) {
      try {
        const storagePath = path.resolve(opts.saveStorageState);
        await ensureDir(path.dirname(storagePath));
        await context.storageState({ path: storagePath });
        console.log(`已保存 storageState -> ${storagePath}`);
      } catch (err) {
        console.warn(`保存 storageState 失败: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    await logResult(outDir, result);
    await context.close();
    await browser.close();
  }
  if (!result.success) {
    console.error(result.message);
    process.exit(1);
  }
  console.log(result.message);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
