# 1688 → 拼多多 ERP 插件

使用 Plasmo Framework 构建的 Chrome 扩展插件，从 1688 采集商品，一键填充到拼多多发布页。

## 功能

- 1688 商品采集（标题、价格、图片、SKU）
- 图片自动转存到本地 IndexedDB
- 拼多多发布页表单自动填充
- 购物车管理

## 安装

```bash
# 安装依赖
pnpm install

# 开发模式（热重载）
pnpm dev

# 构建生产版本
pnpm build
```

## 项目结构

```
src/
├── background.ts          # 后台服务脚本
├── contents/
│   ├── 1688.ts          # 1688 内容脚本
│   └── pinduoduo.ts     # 拼多多内容脚本
├── content/
│   └── shared-panel.css  # 共享面板样式
├── lib/
│   ├── uuid.ts           # UUID 生成
│   ├── storage.ts        # IndexedDB 存储
│   ├── image-downloader.ts  # 图片下载
│   └── form-filler.ts   # 表单填充
└── assets/
    └── icon.png         # 插件图标
```

## 从原生扩展迁移到 Plasmo

| 原有 | Plasmo |
|------|--------|
| manifest.json | package.json 中的 manifest 字段 |
| background.js | background.ts |
| content/*.js | contents/*.ts |
| lib/*.js | lib/*.ts |

## 加载扩展

1. 运行 `pnpm build`
2. 打开 `chrome://extensions/`
3. 开启"开发者模式"
4. 点击"加载已解压的扩展程序"
5. 选择 `build/chrome-mv3-prod/` 目录
