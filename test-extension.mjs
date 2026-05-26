import { chromium } from 'playwright';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.join(__dirname, 'build/chrome-mv3-prod');

async function testExtension() {
  console.log('🔧 启动 Chrome 扩展测试...\n');

  const browser = await chromium.launch({
    headless: false,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ]
  });

  const page = await browser.newPage();

  console.log('✅ Chrome 启动成功');

  // 检查扩展是否加载
  const extensions = await page.evaluate(() => {
    return new Promise((resolve) => {
      chrome.management.getAll((exts) => {
        resolve(exts.map(e => ({ name: e.name, id: e.id })));
      });
    });
  });

  console.log('\n📦 已加载的扩展:');
  extensions.forEach(ext => {
    console.log(`  - ${ext.name} (${ext.id})`);
  });

  // 查找我们的扩展
  const erpExt = extensions.find(e => e.name.includes('1688'));
  if (erpExt) {
    console.log(`\n✅ ERP 扩展已加载: ${erpExt.id}`);
  } else {
    console.log('\n⚠️ 未找到 ERP 扩展');
  }

  // 测试 storage API
  console.log('\n💾 测试 Storage API:');
  const storageTest = await page.evaluate(() => {
    return new Promise((resolve) => {
      chrome.storage.local.set({ test: 'hello' }, () => {
        chrome.storage.local.get('test', (result) => {
          resolve(result.test === 'hello' ? '✅' : '❌');
        });
      });
    });
  });
  console.log('  Storage API:', storageTest);

  await browser.close();
  console.log('\n✨ 测试完成!');
}

testExtension().catch(console.error);
