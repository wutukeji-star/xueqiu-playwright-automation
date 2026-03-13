/**
 * 雪球 Browser Relay 自动化辅助工具
 * 
 * 使用方法：
 * 1. 用户在浏览器打开雪球并登录
 * 2. 点击 Browser Relay 插件连接
 * 3. 运行脚本执行操作
 */

import fs from 'fs';
import path from 'path';

const OPS_DIR = path.join(process.cwd(), 'ops', 'runs');
const CACHE_FILE = path.join(process.cwd(), 'ops', 'xueqiu', 'script-cache.json');

// 确保目录存在
function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// 读取脚本缓存
function getCache(): Record<string, any> {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
    }
  } catch (e) {
    console.error('读取缓存失败:', e);
  }
  return {};
}

// 保存脚本缓存
function saveCache(cache: Record<string, any>) {
  ensureDir(path.dirname(CACHE_FILE));
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
}

// 记录运行结果
function logResult(action: string, success: boolean, message: string, details?: any) {
  const cache = getCache();
  cache[action] = {
    lastRun: new Date().toISOString(),
    success,
    message,
    ...details
  };
  saveCache(cache);
  
  // 同时写入 run 目录
  const runId = `xueqiu-${Date.now()}`;
  const runDir = path.join(OPS_DIR, runId);
  ensureDir(runDir);
  
  fs.writeFileSync(
    path.join(runDir, 'run-result.json'),
    JSON.stringify({ action, success, message, details, timestamp: new Date().toISOString() }, null, 2)
  );
  
  return runId;
}

export { ensureDir, getCache, saveCache, logResult, OPS_DIR, CACHE_FILE };
