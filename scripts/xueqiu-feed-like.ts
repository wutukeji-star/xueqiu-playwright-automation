/**
 * 雪球热门帖子浏览和点赞脚本
 * 
 * 使用方法：
 * npx ts-node scripts/xueqiu-feed-like.ts --action browse --scroll 3
 * npx ts-node scripts/xueqiu-feed-like.ts --action like --count 2
 */

import { chromium, BrowserContext, Page } from 'playwright';
import fs from 'fs';
import path from 'path';

const OPS_DIR = path.join(process.cwd(), 'ops', 'runs');

interface CliOptions {
  action: string;
  scroll?: number;
  count?: number;
  headless?: boolean;
}

function parseArgs(): CliOptions {
  const opts: CliOptions = { action: 'browse' };
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    switch (arg) {
      case '--action':
        opts.action = args[i + 1];
        i++;
        break;
      case '--scroll':
        opts.scroll = parseInt(args[i + 1]) || 3;
        i++;
        break;
      case '--count':
        opts.count = parseInt(args[i + 1]) || 2;
        i++;
        break;
      case '--headless':
        opts.headless = args[i + 1] !== 'false';
        i++;
        break;
    }
  }
  return opts;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

async function createContext(headless: boolean) {
  const browser = await chromium.launch({
    headless,
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const context = await browser.newContext();
  return { browser, context };
}

async function browseFeed(page: Page, scrollTimes: number) {
  console.log('正在打开雪球首页...');
  await page.goto('https://xueqiu.com/', { waitUntil: 'networkidle', timeout: 30000 });
  await sleep(2000);
  
  // 点击"热门"标签
  console.log('点击热门标签...');
  try {
    await page.click('text=热门');
    await sleep(2000);
  } catch (e) {
    console.log('点击热门失败，可能已经在热门页面');
  }
  
  const posts: any[] = [];
  
  for (let i = 0; i < scrollTimes; i++) {
    console.log(`第 ${i + 1} 次滚动...`);
    await page.evaluate(() => window.scrollBy(0, 800));
    await sleep(1500);
    
    // 抓取帖子
    const pagePosts = await page.evaluate(() => {
      const results: any[] = [];
      const items = document.querySelectorAll('.timeline__item, .article_item, .status-item, .feed-item');
      
      items.forEach((item, idx) => {
        const titleEl = item.querySelector('.title, .content-title, h3 a');
        const authorEl = item.querySelector('.author-name, .user-name, .name');
        const linkEl = item.querySelector('a[href*="/status"]');
        
        let title = titleEl?.textContent?.trim();
        if (!title) {
          const contentEl = item.querySelector('.content, .text');
          title = contentEl?.textContent?.trim()?.substring(0, 80);
        }
        
        if (title) {
          results.push({
            index: idx + 1,
            title: title.substring(0, 60),
            author: authorEl?.textContent?.trim() || '未知',
            link: linkEl?.getAttribute('href') || '',
          });
        }
      });
      return results;
    });
    
    posts.push(...pagePosts);
    console.log(`当前共获取 ${posts.length} 条`);
  }
  
  // 去重
  const unique = posts.filter((p, i, arr) => arr.findIndex(x => x.link === p.link) === i);
  return unique.slice(0, 20);
}

async function likePosts(page: Page, count: number) {
  console.log(`正在打开雪球热门页面并点赞 ${count} 条...`);
  await page.goto('https://xueqiu.com/', { waitUntil: 'networkidle', timeout: 30000 });
  await sleep(2000);
  
  try {
    await page.click('text=热门');
    await sleep(2000);
  } catch (e) {
    console.log('已经在热门页面');
  }
  
  const liked: string[] = [];
  
  for (let i = 0; i < 10 && liked.length < count; i++) {
    console.log(`第 ${i + 1} 次滚动...`);
    await page.evaluate(() => window.scrollBy(0, 600));
    await sleep(1200);
    
    const buttons = await page.locator('.like-btn, .like-button, button[aria-label*="赞"]').all();
    
    for (const btn of buttons) {
      if (liked.length >= count) break;
      
      try {
        const isLiked = await btn.evaluate(el => 
          el.classList.contains('liked') || el.classList.contains('active')
        );
        
        if (!isLiked) {
          await btn.click();
          await sleep(800);
          
          const postTitle = await btn.evaluate(el => {
            const article = el.closest('.timeline__item, .article_item, .status-item');
            const titleEl = article?.querySelector('.title, .content-title, h3');
            return titleEl?.textContent?.trim() || '未知帖子';
          });
          
          liked.push(postTitle);
          console.log(`点赞成功: ${postTitle?.substring(0, 30)}`);
        }
      } catch (e) {
        console.log('跳过');
      }
    }
  }
  
  return liked;
}

async function main() {
  const opts = parseArgs();
  const headless = opts.headless === undefined ? false : opts.headless;
  console.log('Headless:', headless);
  
  const { browser, context } = await createContext(headless);
  const page = await context.newPage();
  
  try {
    let result: any;
    
    if (opts.action === 'browse') {
      result = await browseFeed(page, opts.scroll || 3);
      console.log(`\n共抓取 ${result.length} 条`);
      
      const runId = `xueqiu-${Date.now()}`;
      const runDir = path.join(OPS_DIR, runId);
      ensureDir(runDir);
      
      fs.writeFileSync(path.join(runDir, 'posts.json'), JSON.stringify(result, null, 2));
      await page.screenshot({ path: path.join(runDir, 'browse-view.png'), fullPage: true });
      console.log(`结果保存到: ${runDir}`);
      
    } else if (opts.action === 'like') {
      result = await likePosts(page, opts.count || 2);
      console.log(`\n点赞 ${result.length} 条`);
    }
    
  } catch (e) {
    console.error('错误:', e);
  } finally {
    await browser.close();
  }
}

main();
