#!/usr/bin/env ts-node
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const playwright_1 = require("playwright");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
function parseArgs(argv) {
    const opts = { scroll: 3, headless: false };
    for (let i = 2; i < argv.length; i += 1) {
        const arg = argv[i];
        if (!arg.startsWith('--'))
            continue;
        const key = arg.replace(/^--/, '');
        const next = argv[i + 1];
        switch (key) {
            case 'action':
                opts.action = next;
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
                opts.waitLoginMode = next === 'cookie' ? 'cookie' : 'manual';
                i += 1;
                break;
            case 'save-storage':
                opts.saveStorageState = next;
                i += 1;
                break;
            default:
                break;
        }
    }
    if (!opts.action) {
        throw new Error('--action is required (browse|like|comment|details|post-article|post-discussion)');
    }
    return opts;
}
async function ensureDir(dir) {
    await node_fs_1.default.promises.mkdir(dir, { recursive: true });
}
async function createContext(headless, storageState) {
    const launchOptions = {
        headless,
        args: ['--disable-blink-features=AutomationControlled'],
    };
    const browser = await playwright_1.chromium.launch(launchOptions);
    let context;
    if (storageState && node_fs_1.default.existsSync(storageState)) {
        context = await browser.newContext({ storageState });
    }
    else {
        context = await browser.newContext();
    }
    return { browser, context };
}
function randomDelay(min = 400, max = 1600) {
    return min + Math.floor(Math.random() * (max - min));
}
async function humanType(page, locator, text) {
    await locator.focus();
    await locator.fill('');
    for (const char of text.split('')) {
        await locator.type(char, { delay: 15 + Math.floor(Math.random() * 20) });
        if (Math.random() < 0.05) {
            await page.waitForTimeout(randomDelay(150, 400));
        }
    }
}
async function autoScroll(page, steps) {
    for (let i = 0; i < steps; i += 1) {
        await page.mouse.wheel(0, 1200);
        await page.waitForTimeout(1200 + Math.floor(Math.random() * 600));
    }
}
async function captureArtifacts(page, outDir, prefix) {
    await ensureDir(outDir);
    const screenshotPath = node_path_1.default.join(outDir, `${prefix}-view.png`);
    const domPath = node_path_1.default.join(outDir, `${prefix}-dom.json`);
    await page.screenshot({ path: screenshotPath, fullPage: true });
    const dom = await page.evaluate(() => ({
        url: window.location.href,
        title: document.title,
        timestamp: new Date().toISOString(),
        html: document.documentElement.outerHTML,
    }));
    await node_fs_1.default.promises.writeFile(domPath, JSON.stringify(dom, null, 2));
    return { screenshotPath, domPath };
}
async function waitForLogin(page, mode) {
    if (!mode)
        return;
    if (mode === 'cookie') {
        console.log('\n等待手动登录：我会检测 xq_a_token Cookie 是否出现（最多等 120 秒）...');
        const timeoutMs = 120_000;
        const pollMs = 2_000;
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
            const cookies = await page.context().cookies('https://xueqiu.com');
            if (cookies.some((cookie) => cookie.name === 'xq_a_token' && cookie.value)) {
                console.log('检测到登录 Cookie，继续执行脚本。');
                return;
            }
            await page.waitForTimeout(pollMs);
        }
        console.warn('120 秒内未检测到登录 Cookie，将以当前状态继续执行。');
        return;
    }
    console.log('\n等待手动登录：请在弹出的浏览器窗口完成登录，完成后回到终端按 Enter 继续...');
    await new Promise((resolve) => {
        process.stdin.resume();
        process.stdin.once('data', () => {
            process.stdin.pause();
            resolve();
        });
    });
}
async function extractPosts(page) {
    return page.$$eval('article[class*="timeline__item"]', (nodes) => nodes.slice(0, 10).map((node) => {
        const article = node;
        const author = article.querySelector('[data-screenname]');
        const timestamp = article.querySelector('[class*="date-and-source"]');
        const content = article.querySelector('[class*="timeline__item__content"]');
        const link = timestamp instanceof HTMLAnchorElement ? timestamp.href : undefined;
        return {
            author: author?.textContent?.trim() ?? '',
            timestamp: timestamp?.textContent?.trim() ?? '',
            url: link,
            text: content?.textContent?.trim() ?? '',
        };
    }));
}
async function likePost(page) {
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
async function commentOnPost(page, text) {
    const editorSelectors = [
        'div[contenteditable="true"][data-placeholder*="评论"]',
        'div[contenteditable="true"]',
        'textarea',
    ];
    for (const selector of editorSelectors) {
        const loc = page.locator(selector).first();
        if (await loc.count()) {
            await loc.click({ timeout: 5000 });
            await humanType(page, loc, text);
            await page.waitForTimeout(randomDelay());
            const submitSelectors = [
                'button:has-text("发布")',
                'button:has-text("评论")',
                'button[type="submit"]',
            ];
            for (const submitSelector of submitSelectors) {
                const submit = page.locator(submitSelector).first();
                if (await submit.count()) {
                    await submit.scrollIntoViewIfNeeded();
                    await page.waitForTimeout(randomDelay());
                    await submit.click();
                    return { editorSelector: selector, submitSelector };
                }
            }
            throw new Error('找到输入框但缺少提交按钮');
        }
    }
    throw new Error('未找到评论输入区域');
}
async function fetchDetails(page) {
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
async function fillArticleComposer(page, title, content) {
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
async function publishDiscussion(page, content, topics) {
    const composerTriggers = [
        'button:has-text("发讨论")',
        'button:has-text("发帖")',
        'a:has-text("发讨论")',
    ];
    for (const selector of composerTriggers) {
        const trigger = page.locator(selector).first();
        if (await trigger.count()) {
            await trigger.click();
            await page.waitForTimeout(randomDelay());
            break;
        }
    }
    const contentSelectors = [
        'textarea[placeholder*="分享"]',
        'textarea[placeholder*="讨论"]',
        'div[contenteditable="true"][data-placeholder*="讨论"]',
        'div[contenteditable="true"]',
    ];
    let contentSelectorUsed = '';
    for (const selector of contentSelectors) {
        const locator = page.locator(selector).first();
        if (await locator.count()) {
            await locator.scrollIntoViewIfNeeded();
            await humanType(page, locator, content);
            contentSelectorUsed = selector;
            break;
        }
    }
    if (!contentSelectorUsed) {
        throw new Error('未找到讨论正文输入框');
    }
    let topicSelectorUsed;
    if (topics?.length) {
        const topicSelectors = [
            'input[placeholder*="话题"]',
            'input[placeholder*="添加"]',
        ];
        for (const selector of topicSelectors) {
            const locator = page.locator(selector).first();
            if (await locator.count()) {
                await locator.click();
                await humanType(page, locator, topics.join(' '));
                topicSelectorUsed = selector;
                await page.waitForTimeout(randomDelay());
                break;
            }
        }
    }
    const publishSelectors = [
        'button:has-text("发布")',
        'button:has-text("发送")',
        'button:has-text("发表")',
    ];
    for (const selector of publishSelectors) {
        const locator = page.locator(selector).first();
        if (await locator.count()) {
            await locator.scrollIntoViewIfNeeded();
            await page.waitForTimeout(randomDelay());
            await locator.click();
            return { contentSelectorUsed, topicSelectorUsed, publishSelector: selector };
        }
    }
    throw new Error('未找到讨论发布按钮');
}
async function logResult(outDir, result) {
    await ensureDir(outDir);
    const logPath = node_path_1.default.join(outDir, 'run-result.json');
    await node_fs_1.default.promises.writeFile(logPath, JSON.stringify(result, null, 2));
    const cacheDir = node_path_1.default.join(process.cwd(), 'ops', 'xueqiu');
    await ensureDir(cacheDir);
    const cacheFile = node_path_1.default.join(cacheDir, 'script-cache.json');
    let cache = {};
    if (node_fs_1.default.existsSync(cacheFile)) {
        try {
            cache = JSON.parse(await node_fs_1.default.promises.readFile(cacheFile, 'utf-8'));
        }
        catch {
            cache = {};
        }
    }
    cache[result.action] = {
        lastRun: result.finishedAt,
        success: result.success,
        message: result.message,
        artifacts: result.artifacts ?? {},
    };
    await node_fs_1.default.promises.writeFile(cacheFile, JSON.stringify(cache, null, 2));
}
async function main() {
    const opts = parseArgs(process.argv);
    const startedAt = new Date().toISOString();
    const outDir = opts.outDir
        ? node_path_1.default.resolve(opts.outDir)
        : node_path_1.default.join(process.cwd(), 'ops', 'runs', opts.runId ?? `xueqiu-${Date.now()}`);
    await ensureDir(outDir);
    const { browser, context } = await createContext(Boolean(opts.headless), opts.storageState);
    const page = await context.newPage();
    page.setDefaultNavigationTimeout(45000);
    page.setDefaultTimeout(45000);
    const result = {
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
            await node_fs_1.default.promises.writeFile(node_path_1.default.join(outDir, 'posts.json'), JSON.stringify(posts, null, 2));
            result.success = true;
            result.message = `抓取 ${posts.length} 条帖子`;
            result.artifacts = artifacts;
            result.details = { postsCount: posts.length };
        }
        else if (opts.action === 'like') {
            if (!opts.storageState)
                throw new Error('点赞需要提供 --storage-state');
            if (!opts.postUrl)
                throw new Error('点赞需要 --post-url');
            await page.goto(opts.postUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
            await page.waitForTimeout(1500);
            await waitForLogin(page, opts.waitForLogin ? (opts.waitLoginMode ?? 'manual') : undefined);
            const selector = await likePost(page);
            result.success = true;
            result.message = `已尝试点赞 ${opts.postUrl}`;
            result.details = { selectorUsed: selector };
            await captureArtifacts(page, outDir, 'like');
        }
        else if (opts.action === 'comment') {
            if (!opts.storageState)
                throw new Error('评论需要提供 --storage-state');
            if (!opts.postUrl)
                throw new Error('评论需要 --post-url');
            if (!opts.comment)
                throw new Error('评论文案不能为空');
            await page.goto(opts.postUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
            await page.waitForTimeout(1500);
            await waitForLogin(page, opts.waitForLogin ? (opts.waitLoginMode ?? 'manual') : undefined);
            const selectors = await commentOnPost(page, opts.comment);
            result.success = true;
            result.message = `已尝试评论 ${opts.postUrl}`;
            result.details = selectors;
            await captureArtifacts(page, outDir, 'comment');
        }
        else if (opts.action === 'details') {
            if (!opts.postUrl)
                throw new Error('详情需要 --post-url');
            await page.goto(opts.postUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
            await page.waitForTimeout(1500);
            await waitForLogin(page, opts.waitForLogin ? (opts.waitLoginMode ?? 'manual') : undefined);
            const details = await fetchDetails(page);
            await node_fs_1.default.promises.writeFile(node_path_1.default.join(outDir, 'details.json'), JSON.stringify(details, null, 2));
            result.success = true;
            result.message = '已导出帖子详情';
            result.details = details;
            await captureArtifacts(page, outDir, 'details');
        }
        else if (opts.action === 'post-article') {
            if (!opts.storageState)
                throw new Error('发长文需要提供 --storage-state');
            if (!opts.title)
                throw new Error('发长文需要 --title');
            if (!opts.content)
                throw new Error('发长文需要 --content');
            await page.goto('https://xueqiu.com/write', { waitUntil: 'domcontentloaded', timeout: 45000 });
            await page.waitForTimeout(2000);
            await waitForLogin(page, opts.waitForLogin ? (opts.waitLoginMode ?? 'manual') : undefined);
            const composerSelectors = await fillArticleComposer(page, opts.title, opts.content);
            result.success = true;
            result.message = '已尝试发布长文';
            result.details = composerSelectors;
            result.details.topics = opts.topics;
            await captureArtifacts(page, outDir, 'post-article');
        }
        else if (opts.action === 'post-discussion') {
            if (!opts.storageState)
                throw new Error('发讨论需要提供 --storage-state');
            if (!opts.content)
                throw new Error('发讨论需要 --content');
            await page.goto(opts.url ?? 'https://xueqiu.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
            await page.waitForTimeout(2000);
            await waitForLogin(page, opts.waitForLogin ? (opts.waitLoginMode ?? 'manual') : undefined);
            const discussionSelectors = await publishDiscussion(page, opts.content, opts.topics);
            result.success = true;
            result.message = '已尝试发布讨论';
            result.details = { ...discussionSelectors, topics: opts.topics };
            await captureArtifacts(page, outDir, 'post-discussion');
        }
    }
    catch (error) {
        result.success = false;
        result.message = error instanceof Error ? error.message : String(error);
    }
    finally {
        result.finishedAt = new Date().toISOString();
        if (opts.saveStorageState) {
            try {
                const storagePath = node_path_1.default.resolve(opts.saveStorageState);
                await ensureDir(node_path_1.default.dirname(storagePath));
                await context.storageState({ path: storagePath });
                console.log(`已保存 storageState -> ${storagePath}`);
            }
            catch (err) {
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
