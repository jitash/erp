import type { PlasmoCSConfig } from "plasmo"
import "../content/shared-panel.css"
import { validateFormula, calculatePrice, DEFAULT_FORMULA, previewPrices } from '../lib/formula-engine'
import { exportToExcel, exportToJson } from '../lib/excel-export'
import { collectMainImages, collectSkuImages, collectDetailImages, collectVideos, collectAllImages, CollectedImage } from '../lib/image-collector'
import { downloadImagesAsZip } from '../lib/image-downloader'
import { saveImageBlob } from '../lib/storage'

export const config: PlasmoCSConfig = {
  matches: ["https://detail.1688.com/*", "https://*.1688.com/*"],
  css: ["../content/shared-panel.css"],
  run_at: "document_idle",
  all_frames: false
}

// 类型定义
interface Product {
  id: string
  platform: string
  sourceUrl: string
  title: string
  price: number
  images: string[]
  skuProps: SkuProp[]
  skuList: SkuItem[]
  localImages: LocalImage[]
  description: string
  weight: string
  category: string
  shipping: Shipping
  createdAt: string
}

interface Shipping {
  cost: string
  description: string
}

interface SkuProp {
  name: string
  values: SkuValue[]
}

interface SkuValue {
  name: string
  imageUrl: string
}

interface SkuItem {
  spec: string
  price: number
  stock: number
  code: string
  discountPrice?: number
  imageUrl?: string
}

interface LocalImage {
  blobId: string
  originalUrl: string
  type: 'main' | 'sku' | 'detail'
  fileName: string
}

interface PriceRange {
  min: number
  max: number
  discountMin: number
  discountMax: number
}

interface ProductInfo {
  title: string
  skuTotal: number
  priceRange: { min: number; max: number }
  priceRangeText: string
  shipping: { cost: string; description: string }
  formula: string
  extractedAt: string
}

type ExportTab = 'cart' | 'export'

// 导出相关状态
let currentTab: ExportTab = 'cart'
let savedFormula = '原价'
let selectedSkuIndices = new Set<number>()
let productInfo: ProductInfo | null = null

// UUID 生成
function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0
    const v = c === 'x' ? r : (r & 0x3 | 0x8)
    return v.toString(16)
  })
}

// 判断是否为商品详情页
function isProductDetailPage(): boolean {
  const path = window.location.pathname
  const href = window.location.href
  return (
    /\/offer\/\d+/i.test(path) ||
    /\/offerdetail\/\d+/i.test(path) ||
    /[?&]offerId=\d+/i.test(href)
  )
}

// 悬浮按钮样式
const FLOATING_BTN_STYLE = [
  'position:fixed!important',
  'right:20px!important',
  'bottom:100px!important',
  'width:48px!important',
  'height:48px!important',
  'border-radius:50%!important',
  'background:linear-gradient(135deg,#FF6B00 0%,#FF8533 100%)!important',
  'box-shadow:0 4px 16px rgba(255,107,0,0.4)!important',
  'cursor:pointer!important',
  'z-index:2147483647!important',
  'display:flex!important',
  'visibility:visible!important',
  'opacity:1!important',
  'align-items:center!important',
  'justify-content:center!important',
  'border:none!important',
  'padding:0!important',
  'margin:0!important',
  'pointer-events:auto!important',
  'overflow:visible!important'
].join(';')

// 全局状态
let panelEl: HTMLElement | null = null
let btnEl: HTMLElement | null = null
let isPanelOpen = false
let productData: Product | null = null
let currentMode: 'add' | 'cart' = 'add'
let selectedSkuCodes = new Set<string>()

// 发送消息到 background
function sendMessage<T = unknown>(message: { type: string; payload?: unknown }, timeoutMs = 5000): Promise<{ success: boolean; data?: T; error?: string }> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      console.warn('[ERP] 消息发送超时:', message.type)
      resolve({ success: false, error: 'timeout' })
    }, timeoutMs)

    try {
      chrome.runtime.sendMessage(message, (response) => {
        clearTimeout(timer)
        if (chrome.runtime.lastError) {
          console.warn('[ERP] 消息发送失败:', chrome.runtime.lastError.message)
          resolve({ success: false, error: chrome.runtime.lastError.message })
        } else {
          resolve(response || { success: false, error: 'no response' })
        }
      })
    } catch (e) {
      clearTimeout(timer)
      resolve({ success: false, error: (e as Error).message })
    }
  })
}

// 获取图片状态
function getImageStatus(product: Product): { text: string; className: string } {
  const totalImages = product.images.length
  const localImages = product.localImages || []
  const localCount = localImages.length

  if (localCount === 0) {
    return { text: `🖼 ${totalImages} 张图片（远程）`, className: 'remote' }
  } else if (localCount === totalImages) {
    return { text: `🖼 ${localCount} 张图片（已下载）`, className: 'downloaded' }
  } else {
    return { text: `🖼 ${localCount}/${totalImages} 张图片`, className: 'partial' }
  }
}

// 填充到拼多多
async function fillToPinduoduo(productId: string) {
  const response = await sendMessage<Product>('GET_PRODUCT', { payload: { id: productId } })

  if (!response.success || !response.data) {
    showToast('获取商品失败', 'error')
    return
  }

  const product = response.data as Product

  // 打开拼多多发布页
  window.open('https://mms.pinduoduo.com/goods/add', '_blank')

  showToast('拼多多发布页已打开，请手动填充', 'info')
}

// Toast 提示
function showToast(message: string, type: 'success' | 'error' | 'info' = 'info') {
  const existing = document.querySelector('.erp-toast')
  if (existing) existing.remove()

  const toast = document.createElement('div')
  toast.className = `erp-toast ${type}`
  toast.textContent = message
  document.body.appendChild(toast)

  setTimeout(() => toast.remove(), 3000)
}

// 创建悬浮按钮
function createFloatingButton() {
  if (btnEl) btnEl.remove()

  btnEl = document.createElement('button')
  btnEl.className = 'erp-floating-btn'
  btnEl.style.cssText = FLOATING_BTN_STYLE
  btnEl.innerHTML = '<span style="font-size:24px;line-height:1">🛒</span>'
  btnEl.title = '添加到购物车'
  btnEl.addEventListener('click', showMainMenu)

  document.body?.appendChild(btnEl)
  console.log('[ERP] 悬浮按钮已创建')
}

// 创建面板
function createPanel() {
  if (panelEl) panelEl.remove()

  panelEl = document.createElement('div')
  panelEl.className = 'erp-panel'
  panelEl.innerHTML = `
    <div class="erp-panel-header">
      <h3 id="erpPanelTitle">🛒 添加到购物车</h3>
      <button class="erp-panel-close">×</button>
    </div>

    <div class="erp-tabs">
      <button class="erp-tab active" data-tab="cart">🛒 添加购物车</button>
      <button class="erp-tab" data-tab="export">📊 导出SKU</button>
    </div>

    <div id="erpSelectedCount" class="erp-selected-count" style="display: none;">
      已选择 <span id="erpSelectedNum">0</span> 个规格
    </div>

    <div class="erp-panel-content" id="erpPanelContent">
      <div class="erp-preview" id="erpPreview">
        <p style="text-align: center; color: #999;">点击按钮加载商品信息...</p>
      </div>
    </div>

    <div class="erp-panel-footer" id="erpPanelFooter">
      <button class="erp-btn erp-btn-primary" id="erpAddBtn">添加到购物车</button>
      <button class="erp-btn erp-btn-secondary" id="erpCartBtn">查看购物车</button>
    </div>
  `

  document.body?.appendChild(panelEl)

  // 绑定事件
  panelEl.querySelector('.erp-panel-close')?.addEventListener('click', togglePanel)
  panelEl.querySelector('#erpAddBtn')?.addEventListener('click', addToCart)
  panelEl.querySelector('#erpCartBtn')?.addEventListener('click', showCart)

  // Tab 切换
  panelEl.querySelectorAll('.erp-tab').forEach(tab => {
    tab.addEventListener('click', (e) => {
      const target = e.target as HTMLElement
      const tabName = target.dataset.tab as ExportTab

      // 更新 Tab 状态
      panelEl?.querySelectorAll('.erp-tab').forEach(t => t.classList.remove('active'))
      target.classList.add('active')

      currentTab = tabName

      // 切换内容
      if (tabName === 'export') {
        showExportTab()
      } else {
        showCartTab()
      }
    })
  })

  console.log('[ERP] 面板已创建')
}

// 显示主菜单
function showMainMenu() {
  if (!panelEl) createPanel()
  panelEl?.classList.add('active')
  isPanelOpen = true

  // 加载保存的公式
  savedFormula = localStorage.getItem('erp_formula') || DEFAULT_FORMULA

  loadCartCount()
}

// 切换面板显示
function togglePanel() {
  isPanelOpen = !isPanelOpen
  panelEl?.classList.toggle('active', isPanelOpen)

  if (isPanelOpen && currentMode === 'add') {
    extractProductInfo()
  }
}

// 加载购物车数量
async function loadCartCount() {
  const response = await sendMessage<Product[]>('GET_CART')
  if (response.success) {
    const count = response.data?.length || 0
    const cartBtn = panelEl?.querySelector('#erpCartBtn') as HTMLButtonElement
    if (cartBtn) {
      cartBtn.textContent = count > 0 ? `查看购物车 (${count})` : '查看购物车'
    }
  }
}

// 显示购物车
async function showCart() {
  if (!panelEl) return
  currentMode = 'cart'

  const title = panelEl.querySelector('#erpPanelTitle')
  const content = panelEl.querySelector('#erpPanelContent')
  const footer = panelEl.querySelector('#erpPanelFooter')

  if (title) title.textContent = '🛒 购物车列表'
  if (content) content.innerHTML = '<p style="text-align: center; color: #999;">加载中...</p>'
  if (footer) {
    footer.innerHTML = `
      <button class="erp-btn erp-btn-secondary" id="erpBackBtn">返回</button>
      <button class="erp-btn erp-btn-danger" id="erpClearBtn">清空</button>
    `
    footer.querySelector('#erpBackBtn')?.addEventListener('click', showAddMode)
    footer.querySelector('#erpClearBtn')?.addEventListener('click', clearCart)
  }

  const response = await sendMessage<Product[]>('GET_CART')
  if (response.success && content) {
    const products = response.data || []
    renderCartList(products, content)
  }
}

// 渲染购物车列表
function renderCartList(products: Product[], container: HTMLElement) {
  if (products.length === 0) {
    container.innerHTML = `
      <div class="erp-empty">
        <div class="erp-empty-icon">📦</div>
        <div>购物车是空的</div>
      </div>
    `
    return
  }

  container.innerHTML = products.map(p => {
    const imageStatus = getImageStatus(p)
    return `
      <div class="erp-product-card" data-id="${p.id}">
        <div class="erp-product-title">${p.title.substring(0, 40)}${p.title.length > 40 ? '...' : ''}</div>
        <div class="erp-product-info">
          <span class="erp-product-price">¥${p.price}</span>
          ${p.skuList.length > 0 ? `<span>📋 ${p.skuList.length}个规格</span>` : ''}
        </div>
        <div class="erp-product-info">
          <span class="erp-image-status ${imageStatus.className}">${imageStatus.text}</span>
        </div>
        <button class="erp-fill-btn" data-id="${p.id}">填充到拼多多</button>
        <button class="erp-delete-btn" data-id="${p.id}">🗑</button>
      </div>
    `
  }).join('')

  // 绑定事件
  container.querySelectorAll('.erp-delete-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation()
      const id = (e.target as HTMLElement).dataset.id
      if (id) await deleteProduct(id)
    })
  })

  container.querySelectorAll('.erp-fill-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const id = (e.target as HTMLElement).dataset.id
      if (id) await fillToPinduoduo(id)
    })
  })
}

// 返回添加模式
function showAddMode() {
  currentMode = 'add'
  const title = panelEl?.querySelector('#erpPanelTitle')
  const footer = panelEl?.querySelector('#erpPanelFooter')

  if (title) title.textContent = '🛒 添加到购物车'
  if (footer) {
    footer.innerHTML = `
      <button class="erp-btn erp-btn-primary" id="erpAddBtn">添加到购物车</button>
      <button class="erp-btn erp-btn-secondary" id="erpCartBtn">查看购物车</button>
    `
    footer.querySelector('#erpAddBtn')?.addEventListener('click', addToCart)
    footer.querySelector('#erpCartBtn')?.addEventListener('click', showCart)
  }
  extractProductInfo()
}

// 删除商品
async function deleteProduct(id: string) {
  const response = await sendMessage('DELETE_PRODUCT', { payload: { id } })
  if (response.success) {
    showToast('商品已删除', 'success')
    showCart()
  } else {
    showToast('删除失败', 'error')
  }
}

// 清空购物车
async function clearCart() {
  if (!confirm('确定要清空购物车吗？')) return

  const response = await sendMessage('CLEAR_CART')
  if (response.success) {
    showToast('购物车已清空', 'success')
    showCart()
  } else {
    showToast('清空失败', 'error')
  }
}

// 从 1688 页面提取数据
async function extractProductInfo() {
  const preview = panelEl?.querySelector('#erpPreview')
  if (!preview) return

  preview.innerHTML = `
    <div class="erp-loading">
      <div class="erp-spinner"></div>
    </div>
    <p style="text-align: center; color: #666;">正在提取商品信息...</p>
  `

  // 延迟等待 1688 React 组件渲染
  await new Promise(resolve => setTimeout(resolve, 2000))

  try {
    // 提取标题
    const title = extractTitle()

    // 提取价格
    const price = extractPrice()

    // 提取图片
    const images = extractImages()

    // 提取 SKU
    const { skuList, skuProps } = extractSku()

    productData = {
      id: generateUUID(),
      platform: '1688',
      sourceUrl: window.location.href,
      title,
      price,
      images,
      skuProps,
      skuList,
      localImages: [],
      description: '',
      weight: '',
      category: '',
      shipping: extractShipping(),
      createdAt: new Date().toISOString()
    }

    renderProductPreview(productData)
  } catch (error) {
    console.error('[ERP] 提取失败:', error)
    preview.innerHTML = `
      <div class="erp-empty">
        <div>❌ 提取失败，请刷新页面重试</div>
      </div>
    `
  }
}

// 提取标题
function extractTitle(): string {
  const selectors = [
    '#mod-detail-title h1',
    '.ma-title-text',
    'h1[data-spm]',
    '.title-text',
    'h1.title'
  ]

  for (const selector of selectors) {
    const el = document.querySelector(selector)
    if (el?.textContent?.trim()) {
      return el.textContent.trim()
    }
  }
  return document.title.replace('_阿里巴巴', '').trim()
}

// 提取价格
function extractPrice(): number {
  const selectors = ['.ma-price-value', '.price-value', '[class*="price"] [class*="value"]']
  for (const selector of selectors) {
    const el = document.querySelector(selector)
    if (el) {
      const match = el.textContent?.match(/[\d.]+/)
      if (match) return parseFloat(match[0])
    }
  }
  return 0
}

// 提取图片
function extractImages(): string[] {
  const images: string[] = []
  const selectors = ['#dt-tab-gallery img', '.mod-detail-gallery img', '[class*="gallery"] img']

  for (const selector of selectors) {
    document.querySelectorAll<HTMLImageElement>(selector).forEach(img => {
      if (img.src && !img.src.includes('data:') && !images.includes(img.src)) {
        let url = img.src.replace('/64x64/', '/800x800/')
        url = url.replace('/summator/', '/')
        images.push(url)
      }
    })
  }
  return [...new Set(images)]
}

// 提取 SKU
function extractSku(): { skuList: SkuItem[]; skuProps: SkuProp[] } {
  const skuList: SkuItem[] = []
  const skuProps: SkuProp[] = []

  // 尝试从 window.context 提取
  try {
    // 定义复杂类型
    type SdkModel = {
      skuProps?: Array<{ prop?: string; value?: Array<{ name?: string; imageUrl?: string }> }>
      skuInfoMap?: Record<string, { price?: string; discountPrice?: string; canBookCount?: number; specAttrs?: string; skuId?: string }>
    }
    type DataJson = { skuModel?: SdkModel }
    type Fields = { dataJson?: DataJson }
    type Root = { fields?: Fields }
    type Data = { Root?: Root }
    type Result = { data?: Data }
    type Context = { result?: Result }
    type WindowExt = { context?: Context }

    const ext = window as unknown as WindowExt
    const skuModel = ext.context?.result?.data?.Root?.fields?.dataJson?.skuModel

    if (skuModel?.skuProps) {
      skuModel.skuProps.forEach(prop => {
        skuProps.push({
          name: prop.prop || '规格',
          values: (prop.value || []).map(v => ({
            name: v.name || '',
            imageUrl: v.imageUrl || ''
          }))
        })
      })
    }

    if (skuModel?.skuInfoMap) {
      Object.entries(skuModel.skuInfoMap).forEach(([key, sku]) => {
        const specAttrs = (sku.specAttrs || key).replace(/&gt;/g, '>')
        skuList.push({
          spec: specAttrs,
          price: parseFloat(sku.price || '0'),
          discountPrice: parseFloat(sku.discountPrice || sku.price || '0'),
          stock: sku.canBookCount || 999,
          code: String(sku.skuId || '')
        })
      })
    }
  } catch (e) {
    console.error('[ERP] SKU 提取失败:', e)
  }

  return { skuList, skuProps }
}

// 渲染商品预览
function renderProductPreview(product: Product) {
  const preview = panelEl?.querySelector('#erpPreview')
  if (!preview) return

  // 初始化全选
  selectedSkuCodes.clear()
  product.skuList.forEach(sku => selectedSkuCodes.add(sku.code || sku.spec))

  const priceText = product.price > 0 ? `¥${product.price}` : '价格待定'
  const imageCount = product.images.length
  const skuCount = product.skuList.length

  preview.innerHTML = `
    <div class="erp-product-preview">
      <div class="erp-preview-title">${product.title.substring(0, 50)}${product.title.length > 50 ? '...' : ''}</div>
      <div class="erp-preview-price">${priceText}</div>
      <div class="erp-preview-meta">
        <span>📷 ${imageCount} 张图片</span>
        <span>📋 ${skuCount} 个规格</span>
      </div>
      ${skuCount > 0 ? `
        <div class="erp-sku-preview">
          <div class="erp-sku-title">规格预览:</div>
          ${product.skuList.slice(0, 3).map(sku => `
            <div class="erp-sku-item">
              <span>${sku.spec}</span>
              <span>¥${sku.discountPrice || sku.price}</span>
            </div>
          `).join('')}
          ${skuCount > 3 ? `<div class="erp-sku-more">还有 ${skuCount - 3} 个规格...</div>` : ''}
        </div>
      ` : ''}
    </div>
  `
}

// 添加到购物车
async function addToCart() {
  if (!productData) {
    showToast('请先提取商品信息', 'error')
    return
  }

  // 筛选选中的 SKU
  const selectedSkus = productData.skuList.filter(
    sku => selectedSkuCodes.has(sku.code || sku.spec)
  )

  const btn = panelEl?.querySelector('#erpAddBtn') as HTMLButtonElement
  if (btn) {
    btn.disabled = true
    btn.textContent = '下载图片中...'
  }

  try {
    // 下载图片到 IndexedDB
    const localImages = await downloadImagesForCart(
      productData.images,
      selectedSkus,
      (progress) => {
        if (btn) btn.textContent = `下载图片... ${progress}/${productData.images.length + selectedSkus.filter(s => s.imageUrl).length}`
      }
    )

    const payload = {
      ...productData,
      skuList: selectedSkus.length > 0 ? selectedSkus : productData.skuList,
      localImages,
      price: selectedSkus.length > 0
        ? Math.min(...selectedSkus.map(s => s.discountPrice || s.price))
        : productData.price,
      shipping: extractShipping()
    }

    const response = await sendMessage('SAVE_PRODUCT', { payload })

    if (response.success) {
      showToast(`商品已添加到购物车！（含${localImages.length}张本地图片）`, 'success')
      setTimeout(togglePanel, 1000)
    } else {
      throw new Error(response.error)
    }
  } catch (error) {
    showToast('添加失败: ' + (error as Error).message, 'error')
  } finally {
    if (btn) {
      btn.disabled = false
      btn.textContent = '添加到购物车'
    }
  }
}

// 导出 SKU Tab
function showExportTab() {
  const title = panelEl?.querySelector('#erpPanelTitle')
  const content = panelEl?.querySelector('#erpPanelContent')
  const footer = panelEl?.querySelector('#erpPanelFooter')

  if (title) title.textContent = '📊 导出 SKU'
  if (!productData) {
    if (content) content.innerHTML = '<p style="text-align: center; color: #999;">请先在「添加购物车」页面加载商品信息</p>'
    return
  }

  // 更新商品信息
  productInfo = {
    title: productData.title,
    skuTotal: productData.skuList.length,
    priceRange: {
      min: Math.min(...productData.skuList.map(s => s.price)),
      max: Math.max(...productData.skuList.map(s => s.price))
    },
    priceRangeText: `¥${Math.min(...productData.skuList.map(s => s.price))} - ¥${Math.max(...productData.skuList.map(s => s.price))}`,
    shipping: extractShipping(),
    formula: savedFormula,
    extractedAt: new Date().toLocaleString('zh-CN')
  }

  // 初始化全选
  selectedSkuIndices.clear()
  productData.skuList.forEach((_, i) => selectedSkuIndices.add(i))

  if (content) {
    content.innerHTML = `
      <div class="erp-export-section">
        <div class="erp-product-preview">
          <div class="erp-preview-title">${productData.title.substring(0, 50)}${productData.title.length > 50 ? '...' : ''}</div>
          <div class="erp-preview-meta">
            <span>📋 ${productInfo.skuTotal} 个规格</span>
            <span>💰 ${productInfo.priceRangeText}</span>
          </div>
          <div class="erp-preview-meta">
            <span>📦 ${productInfo.shipping.cost}（${productInfo.shipping.description}）</span>
          </div>
        </div>
      </div>

      <div class="erp-export-section">
        <div class="erp-section-title">计算公式</div>
        <div class="erp-formula-box">
          <input type="text" class="erp-formula-input" id="erpFormulaInput" value="${savedFormula}" placeholder="输入计算公式，如：(原价+10)*1.2-3">
          <div class="erp-formula-actions">
            <button class="erp-btn erp-btn-secondary" id="erpSaveFormula">保存公式</button>
            <button class="erp-btn erp-btn-secondary" id="erpResetFormula">重置</button>
          </div>
          <div class="erp-formula-preview" id="erpFormulaPreview">
            预览：点击「保存公式」查看计算结果
          </div>
        </div>
      </div>

      <div class="erp-export-section">
        <div class="erp-section-title">SKU 列表</div>
        <div class="erp-sku-actions">
          <button id="erpSelectAll">☑ 全选</button>
          <button id="erpSelectNone">☐ 全不选</button>
          <button id="erpSelectReverse">⇆ 反选</button>
        </div>
        <div class="erp-sku-list" id="erpSkuList" style="max-height: 150px; overflow-y: auto;">
          ${renderSkuTable()}
        </div>
      </div>

      <div class="erp-export-section">
        <button class="erp-btn erp-btn-primary" id="erpExportExcel" style="margin-bottom: 8px; width: 100%;">
          📊 导出 Excel
        </button>
        <button class="erp-btn erp-btn-secondary" id="erpCopyJson" style="width: 100%;">
          📋 复制 JSON
        </button>
      </div>

      <div class="erp-export-section">
        <div class="erp-section-title">下载素材</div>
        <div class="erp-download-section">
          <div class="erp-download-grid">
            <div class="erp-download-item">
              <span class="erp-download-icon">🖼</span>
              <span class="erp-download-count" id="erpMainCount">主图 0张</span>
              <button class="erp-download-btn" id="erpDownloadMain">下载</button>
            </div>
            <div class="erp-download-item">
              <span class="erp-download-icon">🎬</span>
              <span class="erp-download-count" id="erpVideoCount">视频 0个</span>
              <button class="erp-download-btn" id="erpDownloadVideo">下载</button>
            </div>
            <div class="erp-download-item">
              <span class="erp-download-icon">🎨</span>
              <span class="erp-download-count" id="erpSkuCount">SKU图 0张</span>
              <button class="erp-download-btn" id="erpDownloadSku">下载</button>
            </div>
            <div class="erp-download-item">
              <span class="erp-download-icon">📝</span>
              <span class="erp-download-count" id="erpDetailCount">详情 0张</span>
              <button class="erp-download-btn" id="erpDownloadDetail">下载</button>
            </div>
          </div>
          <button class="erp-download-all" id="erpDownloadAll">🗂 一键下载全部</button>
          <div class="erp-progress-container" id="erpProgressContainer" style="display: none;">
            <div class="erp-progress-text">
              <span id="erpProgressText">0/0</span>
              <span id="erpProgressPercent">0%</span>
            </div>
            <div class="erp-progress">
              <div class="erp-progress-bar" id="erpProgressBar" style="width: 0%"></div>
            </div>
          </div>
        </div>
      </div>
    `
  }

  if (footer) {
    footer.innerHTML = `
      <button class="erp-btn erp-btn-secondary" id="erpBackToCart">返回添加购物车</button>
    `
    footer.querySelector('#erpBackToCart')?.addEventListener('click', () => {
      panelEl?.querySelector('[data-tab="cart"]')?.dispatchEvent(new Event('click'))
    })
  }

  // 绑定事件
  bindExportEvents()

  // 更新图片计数
  updateImageCounts()
}

// 购物车 Tab
function showCartTab() {
  const title = panelEl?.querySelector('#erpPanelTitle')
  const content = panelEl?.querySelector('#erpPanelContent')
  const footer = panelEl?.querySelector('#erpPanelFooter')

  if (title) title.textContent = '🛒 添加到购物车'
  if (content) {
    content.innerHTML = `
      <div class="erp-preview" id="erpPreview">
        <p style="text-align: center; color: #999;">点击按钮加载商品信息...</p>
      </div>
    `
  }
  if (footer) {
    footer.innerHTML = `
      <button class="erp-btn erp-btn-primary" id="erpAddBtn">添加到购物车</button>
      <button class="erp-btn erp-btn-secondary" id="erpCartBtn">查看购物车</button>
    `
    footer.querySelector('#erpAddBtn')?.addEventListener('click', addToCart)
    footer.querySelector('#erpCartBtn')?.addEventListener('click', showCart)
  }
}

// 渲染 SKU 表格
function renderSkuTable(): string {
  if (!productData) return ''

  return `
    <table class="erp-sku-table">
      <thead>
        <tr>
          <th class="erp-sku-checkbox">
            <input type="checkbox" id="erpSkuSelectAll" checked>
          </th>
          <th>序号</th>
          <th>SKU名称</th>
          <th>原价</th>
          <th>计算价</th>
          <th>库存</th>
        </tr>
      </thead>
      <tbody>
        ${productData.skuList.map((sku, i) => {
          const calculated = calculatePrice(sku.price, savedFormula)
          return `
            <tr>
              <td class="erp-sku-checkbox">
                <input type="checkbox" class="erp-sku-check" data-index="${i}" ${selectedSkuIndices.has(i) ? 'checked' : ''}>
              </td>
              <td>${i + 1}</td>
              <td title="${sku.spec}">${sku.spec.length > 20 ? sku.spec.substring(0, 20) + '...' : sku.spec}</td>
              <td>¥${sku.price.toFixed(2)}</td>
              <td>¥${calculated.toFixed(2)}</td>
              <td>${sku.stock}</td>
            </tr>
          `
        }).join('')}
      </tbody>
    </table>
  `
}

// 提取运费信息
function extractShipping(): { cost: string; description: string } {
  const selectors = [
    '.moa-logisticsfee',
    '[class*="logistics"]',
    '[class*="freight"]',
    '[class*="shipping"]',
    '.price-info [class*="ship"]'
  ]

  for (const selector of selectors) {
    const el = document.querySelector(selector)
    if (el?.textContent) {
      const text = el.textContent.trim()
      const match = text.match(/[\d.]+/)
      if (match) {
        return {
          cost: `¥${match[0]}`,
          description: text.replace(/[\d.]+/, '').trim() || '按件计算'
        }
      }
    }
  }

  return { cost: '待查询', description: '请查看详情页' }
}

// 更新图片计数
function updateImageCounts() {
  const mainCount = panelEl?.querySelector('#erpMainCount')
  const skuCount = panelEl?.querySelector('#erpSkuCount')
  const detailCount = panelEl?.querySelector('#erpDetailCount')
  const videoCount = panelEl?.querySelector('#erpVideoCount')

  setTimeout(() => {
    const images = collectAllImages()
    if (mainCount) mainCount.textContent = `主图 ${images.main.length}张`
    if (skuCount) skuCount.textContent = `SKU图 ${images.sku.length}张`
    if (detailCount) detailCount.textContent = `详情 ${images.detail.length}张`
    if (videoCount) videoCount.textContent = `视频 ${images.video.length}个`
  }, 500)
}

// 绑定导出相关事件
function bindExportEvents() {
  // 公式保存
  panelEl?.querySelector('#erpSaveFormula')?.addEventListener('click', () => {
    const input = panelEl?.querySelector('#erpFormulaInput') as HTMLInputElement
    const preview = panelEl?.querySelector('#erpFormulaPreview')
    const formula = input?.value || '原价'

    const result = validateFormula(formula)

    if (!result.valid) {
      showToast(result.error || '公式格式错误', 'error')
      return
    }

    savedFormula = formula
    localStorage.setItem('erp_formula', formula)

    // 更新预览
    if (preview && productData) {
      const prices = productData.skuList.slice(0, 2).map(s => {
        const calc = calculatePrice(s.price, formula)
        return `原价 ${s.price} → 计算价 ${calc}`
      })
      preview.textContent = prices.join('\n') + (productData.skuList.length > 2 ? '\n...' : '')
    }

    // 重新渲染表格
    const skuList = panelEl?.querySelector('#erpSkuList')
    if (skuList) skuList.innerHTML = renderSkuTable()

    showToast('公式已保存', 'success')
  })

  // 公式重置
  panelEl?.querySelector('#erpResetFormula')?.addEventListener('click', () => {
    savedFormula = DEFAULT_FORMULA
    localStorage.setItem('erp_formula', DEFAULT_FORMULA)
    const input = panelEl?.querySelector('#erpFormulaInput') as HTMLInputElement
    if (input) input.value = DEFAULT_FORMULA

    const skuList = panelEl?.querySelector('#erpSkuList')
    if (skuList) skuList.innerHTML = renderSkuTable()

    showToast('公式已重置', 'success')
  })

  // SKU 选择
  panelEl?.querySelector('#erpSelectAll')?.addEventListener('click', () => {
    productData?.skuList.forEach((_, i) => selectedSkuIndices.add(i))
    panelEl?.querySelectorAll('.erp-sku-check').forEach(cb => (cb as HTMLInputElement).checked = true)
    panelEl?.querySelector('#erpSkuSelectAll')?.setAttribute('checked', 'true')
  })

  panelEl?.querySelector('#erpSelectNone')?.addEventListener('click', () => {
    selectedSkuIndices.clear()
    panelEl?.querySelectorAll('.erp-sku-check').forEach(cb => (cb as HTMLInputElement).checked = false)
    panelEl?.querySelector('#erpSkuSelectAll')?.removeAttribute('checked')
  })

  panelEl?.querySelector('#erpSelectReverse')?.addEventListener('click', () => {
    productData?.skuList.forEach((_, i) => {
      if (selectedSkuIndices.has(i)) {
        selectedSkuIndices.delete(i)
      } else {
        selectedSkuIndices.add(i)
      }
    })
    panelEl?.querySelectorAll('.erp-sku-check').forEach((cb, i) => {
      (cb as HTMLInputElement).checked = selectedSkuIndices.has(i)
    })
  })

  // SKU 行点击选择
  panelEl?.querySelectorAll('.erp-sku-check').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const index = parseInt((e.target as HTMLInputElement).dataset.index || '0')
      if ((e.target as HTMLInputElement).checked) {
        selectedSkuIndices.add(index)
      } else {
        selectedSkuIndices.delete(index)
      }
    })
  })

  // 全选复选框
  panelEl?.querySelector('#erpSkuSelectAll')?.addEventListener('change', (e) => {
    const checked = (e.target as HTMLInputElement).checked
    productData?.skuList.forEach((_, i) => {
      if (checked) selectedSkuIndices.add(i)
      else selectedSkuIndices.clear()
    })
    panelEl?.querySelectorAll('.erp-sku-check').forEach(cb => (cb as HTMLInputElement).checked = checked)
  })

  // 导出 Excel
  panelEl?.querySelector('#erpExportExcel')?.addEventListener('click', async () => {
    if (!productData) return

    const skuList = Array.from(selectedSkuIndices).map((i, realIndex) => ({
      index: realIndex + 1,
      skuId: productData.skuList[i].code || '',
      skuName: productData.skuList[i].spec,
      skuImage: productData.skuList[i].imageUrl || '',
      originalPrice: productData.skuList[i].price,
      calculatedPrice: calculatePrice(productData.skuList[i].price, savedFormula),
      stock: productData.skuList[i].stock
    }))

    exportToExcel({
      productInfo: {
        title: productInfo!.title,
        skuTotal: productInfo!.skuTotal,
        priceRange: productInfo!.priceRangeText,
        shipping: `${productInfo!.shipping.cost}（${productInfo!.shipping.description}）`,
        formula: savedFormula,
        extractedAt: productInfo!.extractedAt
      },
      skuList
    })

    showToast('Excel 导出成功！', 'success')
  })

  // 复制 JSON
  panelEl?.querySelector('#erpCopyJson')?.addEventListener('click', async () => {
    if (!productData) return

    const skuList = Array.from(selectedSkuIndices).map((i, realIndex) => ({
      index: realIndex + 1,
      skuId: productData.skuList[i].code || '',
      skuName: productData.skuList[i].spec,
      skuImage: productData.skuList[i].imageUrl || '',
      originalPrice: productData.skuList[i].price,
      calculatedPrice: calculatePrice(productData.skuList[i].price, savedFormula),
      stock: productData.skuList[i].stock
    }))

    const json = exportToJson({
      productInfo: {
        title: productInfo!.title,
        skuTotal: productInfo!.skuTotal,
        priceRange: productInfo!.priceRangeText,
        shipping: `${productInfo!.shipping.cost}（${productInfo!.shipping.description}）`,
        formula: savedFormula,
        extractedAt: productInfo!.extractedAt
      },
      skuList
    })

    try {
      await navigator.clipboard.writeText(json)
      showToast('JSON 已复制到剪贴板！', 'success')
    } catch {
      showToast('复制失败，请手动复制', 'error')
    }
  })

  // 下载按钮
  setupDownloadButtons()
}

// 设置下载按钮
function setupDownloadButtons() {
  const downloadWithProgress = async (type: 'main' | 'sku' | 'detail' | 'video' | 'all') => {
    const progressContainer = panelEl?.querySelector('#erpProgressContainer')
    const progressBar = panelEl?.querySelector('#erpProgressBar')
    const progressText = panelEl?.querySelector('#erpProgressText')
    const progressPercent = panelEl?.querySelector('#erpProgressPercent')

    if (progressContainer) progressContainer.style.display = 'block'

    let images: CollectedImage[] = []

    if (type === 'main') images = collectMainImages()
    else if (type === 'sku') images = collectSkuImages()
    else if (type === 'detail') images = collectDetailImages()
    else if (type === 'video') images = collectVideos()
    else images = [...collectMainImages(), ...collectSkuImages(), ...collectDetailImages(), ...collectVideos()]

    if (images.length === 0) {
      showToast('没有找到可下载的内容', 'info')
      return
    }

    const zipName = `【${productInfo?.title?.substring(0, 20) || '商品'}】_images_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`

    await downloadImagesAsZip(images, zipName, {
      total: images.length,
      completed: 0,
      failed: 0,
      onProgress: (p) => {
        const percent = Math.round((p.completed / p.total) * 100)
        if (progressBar) progressBar.style.width = `${percent}%`
        if (progressText) progressText.textContent = `${p.completed}/${p.total}`
        if (progressPercent) progressPercent.textContent = `${percent}%`
      }
    })

    showToast(`下载完成！共 ${images.length} 个文件`, 'success')

    setTimeout(() => {
      if (progressContainer) progressContainer.style.display = 'none'
      if (progressBar) progressBar.style.width = '0%'
    }, 2000)
  }

  panelEl?.querySelector('#erpDownloadMain')?.addEventListener('click', () => downloadWithProgress('main'))
  panelEl?.querySelector('#erpDownloadSku')?.addEventListener('click', () => downloadWithProgress('sku'))
  panelEl?.querySelector('#erpDownloadDetail')?.addEventListener('click', () => downloadWithProgress('detail'))
  panelEl?.querySelector('#erpDownloadVideo')?.addEventListener('click', () => downloadWithProgress('video'))
  panelEl?.querySelector('#erpDownloadAll')?.addEventListener('click', () => downloadWithProgress('all'))
}

// 下载图片到 IndexedDB (用于添加到购物车)
async function downloadImagesForCart(
  mainImages: string[],
  skus: SkuItem[],
  onProgress?: (current: number) => void
): Promise<LocalImage[]> {
  const localImages: LocalImage[] = []
  const urlsToDownload: Array<{ url: string; type: 'main' | 'sku'; name: string }> = []

  // 收集主图
  mainImages.forEach((url, i) => {
    urlsToDownload.push({ url, type: 'main', name: `主图_${i + 1}.jpg` })
  })

  // 收集 SKU 图
  skus.forEach(sku => {
    if (sku.imageUrl) {
      urlsToDownload.push({
        url: sku.imageUrl,
        type: 'sku',
        name: `SKU_${sku.spec}.jpg`
      })
    }
  })

  let completed = 0
  const concurrency = 3

  // 并发下载
  while (completed < urlsToDownload.length) {
    const batch = urlsToDownload.slice(completed, completed + concurrency)

    const results = await Promise.all(
      batch.map(async ({ url, type, name }) => {
        try {
          const response = await fetch(url, { mode: 'cors', credentials: 'include' })
          if (!response.ok) return null
          const blob = await response.blob()

          const blobId = await saveImageBlob(
            `${Date.now()}_${Math.random().toString(36).slice(2)}`,
            blob,
            url
          )

          return { blobId, originalUrl: url, type: type as 'main' | 'sku', fileName: name } as LocalImage
        } catch {
          return null
        }
      })
    )

    results.forEach(result => {
      if (result) localImages.push(result)
    })

    completed += batch.length
    onProgress?.(completed)
  }

  return localImages
}

// UI 监控器
function startUIWatcher() {
  const observer = new MutationObserver(() => {
    if (!isProductDetailPage()) return

    if (!btnEl && document.body) {
      createFloatingButton()
    }
    if (!panelEl && document.body) {
      createPanel()
    }
  })

  observer.observe(document.documentElement, { childList: true, subtree: true })
  setInterval(() => {
    if (!isProductDetailPage()) return
    if (!btnEl && document.body) createFloatingButton()
    if (!panelEl && document.body) createPanel()
  }, 2000)
}

// 初始化
function init() {
  if (!isProductDetailPage()) {
    console.log('[ERP] 非商品详情页，跳过')
    return
  }

  console.log('[ERP] 1688 内容脚本初始化')

  // 等待 DOM 准备好
  if (document.body) {
    createFloatingButton()
    createPanel()
    startUIWatcher()
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      createFloatingButton()
      createPanel()
      startUIWatcher()
    })
  }

  // 监听 SPA 路由变化
  let lastUrl = location.href
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href
      console.log('[ERP] URL 变化:', lastUrl)
      setTimeout(() => {
        productData = null
        if (isPanelOpen && currentMode === 'add') {
          extractProductInfo()
        }
      }, 2000)
    }
  }).observe(document, { subtree: true, childList: true })
}

// 启动
init()
