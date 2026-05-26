import type { PlasmoCSConfig } from "plasmo"
import "../content/shared-panel.css"

export const config: PlasmoCSConfig = {
  matches: ["https://*.pinduoduo.com/*"],
  css: ["../content/shared-panel.css"],
  run_at: "document_end"
}

// 类型定义
interface Product {
  id: string
  title: string
  price: number
  skuList: SkuItem[]
  localImages: LocalImage[]
}

interface SkuItem {
  spec: string
  price: number
  stock: number
  code: string
}

interface LocalImage {
  originalUrl: string
  blobId: string
}

// 全局状态
let panelEl: HTMLElement | null = null
let btnEl: HTMLElement | null = null
let isPanelOpen = false
let selectedProductIds = new Set<string>()
let cartProducts: Product[] = []

// 悬浮按钮样式
const FLOATING_BTN_STYLE = [
  'position:fixed!important',
  'right:20px!important',
  'bottom:80px!important',
  'width:56px!important',
  'height:56px!important',
  'border-radius:50%!important',
  'background:linear-gradient(135deg,#FF6B00 0%,#FF8C00 100%)!important',
  'box-shadow:0 4px 12px rgba(255,107,0,0.4)!important',
  'cursor:pointer!important',
  'z-index:2147483647!important',
  'display:flex!important',
  'visibility:visible!important',
  'opacity:1!important',
  'align-items:center!important',
  'justify-content:center!important',
  'border:none!important',
  'padding:0!important',
  'pointer-events:auto!important'
].join(';')

// 发送消息
function sendMessage<T = unknown>(message: { type: string; payload?: unknown }, timeoutMs = 5000): Promise<{ success: boolean; data?: T; error?: string }> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve({ success: false, error: 'timeout' })
    }, timeoutMs)

    try {
      chrome.runtime.sendMessage(message, (response) => {
        clearTimeout(timer)
        if (chrome.runtime.lastError) {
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

// 查找输入框
function findInput(selectors: string[]): HTMLInputElement | HTMLTextAreaElement | null {
  for (const selector of selectors) {
    const el = document.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement
    if (el) return el
  }
  return null
}

// 填充文本
function fillTextInput(input: HTMLInputElement | HTMLTextAreaElement, value: string): boolean {
  input.focus()
  const nativeSetter = Object.getOwnPropertyDescriptor(
    input.tagName === 'INPUT' ? window.HTMLInputElement.prototype : window.HTMLTextAreaElement.prototype,
    'value'
  )?.set
  if (nativeSetter) nativeSetter.call(input, value)
  else input.value = value

  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  input.blur()
  return true
}

// 填充商品
async function fillProduct(product: Product): Promise<boolean> {
  let success = true

  // 填充标题
  const titleInput = findInput([
    'input[placeholder*="标题"]',
    'input[placeholder*="商品名称"]',
    'input[class*="title"]',
    'input[class*="goodsName"]',
    '#goodsName'
  ])
  if (titleInput) {
    fillTextInput(titleInput, product.title)
  } else {
    success = false
  }

  // 填充价格
  const priceInput = findInput([
    'input[placeholder*="价格"]',
    'input[placeholder*="售价"]',
    'input[placeholder*="拼单价"]',
    'input[class*="price"]'
  ])
  if (priceInput) {
    fillTextInput(priceInput, String(product.price))
  }

  return success
}

// 创建悬浮按钮
function createFloatingButton() {
  if (btnEl) btnEl.remove()

  btnEl = document.createElement('button')
  btnEl.className = 'erp-float-btn'
  btnEl.style.cssText = FLOATING_BTN_STYLE
  btnEl.innerHTML = '🛒'
  btnEl.title = '从购物车填充'
  btnEl.addEventListener('click', togglePanel)

  document.body?.appendChild(btnEl)
}

// 创建面板
function createPanel() {
  if (panelEl) panelEl.remove()

  panelEl = document.createElement('div')
  panelEl.className = 'erp-panel'
  panelEl.innerHTML = `
    <div class="erp-panel-header">
      <h3>🛒 填充到拼多多</h3>
      <button class="erp-panel-close">×</button>
    </div>
    <div id="erpSelectedCount" style="display: none; padding: 8px 16px; background: #fff3e0; font-size: 13px;">
      已选择 <span id="erpSelectedNum">0</span> 个商品
    </div>
    <div class="erp-panel-content" id="erpPanelContent">
      <div class="erp-empty">
        <div class="erp-empty-icon">📦</div>
        <div>购物车是空的</div>
      </div>
    </div>
    <div class="erp-actions" id="erpPanelFooter">
      <button class="erp-btn erp-btn-primary" id="erpFillBtn" disabled>填充到发布页</button>
      <button class="erp-btn erp-btn-secondary" id="erpClearBtn">清空</button>
    </div>
  `

  document.body?.appendChild(panelEl)

  // 绑定事件
  panelEl.querySelector('.erp-panel-close')?.addEventListener('click', togglePanel)
  panelEl.querySelector('#erpFillBtn')?.addEventListener('click', fillToPage)
  panelEl.querySelector('#erpClearBtn')?.addEventListener('click', clearCart)
}

// 切换面板
function togglePanel() {
  isPanelOpen = !isPanelOpen
  panelEl?.classList.toggle('active', isPanelOpen)

  if (isPanelOpen) {
    loadCartProducts()
  }
}

// 加载购物车
async function loadCartProducts() {
  const response = await sendMessage<Product[]>('GET_CART')
  if (response.success) {
    cartProducts = response.data || []
    renderProductList()
  }
}

// 渲染商品列表
function renderProductList() {
  const content = panelEl?.querySelector('#erpPanelContent')
  const selectedCount = panelEl?.querySelector('#erpSelectedCount')
  const selectedNum = panelEl?.querySelector('#erpSelectedNum')
  const fillBtn = panelEl?.querySelector('#erpFillBtn') as HTMLButtonElement

  if (!content) return

  if (cartProducts.length === 0) {
    content.innerHTML = `
      <div class="erp-empty">
        <div class="erp-empty-icon">📦</div>
        <div>购物车是空的</div>
        <div style="font-size: 12px; color: #999; margin-top: 8px;">去1688添加商品吧！</div>
      </div>
    `
    if (selectedCount) selectedCount.style.display = 'none'
    if (fillBtn) fillBtn.disabled = true
    return
  }

  content.innerHTML = cartProducts.map(product => `
    <div class="erp-product-card ${selectedProductIds.has(product.id) ? 'selected' : ''}" data-id="${product.id}">
      <label class="erp-checkbox">
        <input type="checkbox" ${selectedProductIds.has(product.id) ? 'checked' : ''} data-id="${product.id}">
        <div>
          <div class="erp-product-title">${product.title.substring(0, 35)}${product.title.length > 35 ? '...' : ''}</div>
          <div class="erp-product-info">
            <span class="erp-product-price">¥${product.price}</span>
            ${product.skuList?.length > 0 ? `<span>${product.skuList.length}个规格</span>` : ''}
          </div>
        </div>
      </label>
    </div>
  `).join('')

  // 绑定复选框事件
  content.querySelectorAll('input[type="checkbox"]').forEach(checkbox => {
    checkbox.addEventListener('change', (e) => {
      const target = e.target as HTMLInputElement
      const id = target.dataset.id
      if (id) {
        if (target.checked) {
          selectedProductIds.add(id)
        } else {
          selectedProductIds.delete(id)
        }
        // 更新样式
        const card = target.closest('.erp-product-card')
        card?.classList.toggle('selected', target.checked)
      }
      updateSelectedCount()
    })
  })

  updateSelectedCount()
}

// 更新选中数量
function updateSelectedCount() {
  const count = selectedProductIds.size
  const selectedCount = panelEl?.querySelector('#erpSelectedCount')
  const selectedNum = panelEl?.querySelector('#erpSelectedNum')
  const fillBtn = panelEl?.querySelector('#erpFillBtn') as HTMLButtonElement

  if (count > 0) {
    if (selectedCount) selectedCount.style.display = 'block'
    if (selectedNum) selectedNum.textContent = String(count)
    if (fillBtn) fillBtn.disabled = false
  } else {
    if (selectedCount) selectedCount.style.display = 'none'
    if (fillBtn) fillBtn.disabled = true
  }
}

// 填充到发布页
async function fillToPage() {
  if (selectedProductIds.size === 0) {
    showToast('请先选择商品', 'error')
    return
  }

  const fillBtn = panelEl?.querySelector('#erpFillBtn') as HTMLButtonElement
  if (fillBtn) {
    fillBtn.disabled = true
    fillBtn.textContent = '填充中...'
  }

  try {
    const selectedProducts = cartProducts.filter(p => selectedProductIds.has(p.id))

    for (const product of selectedProducts) {
      await fillProduct(product)
      await new Promise(resolve => setTimeout(resolve, 500))
    }

    showToast(`成功填充 ${selectedProducts.length} 个商品！`, 'success')
    setTimeout(togglePanel, 1500)
  } catch (error) {
    showToast('填充失败: ' + (error as Error).message, 'error')
  } finally {
    if (fillBtn) {
      fillBtn.disabled = false
      fillBtn.textContent = '填充到发布页'
    }
  }
}

// 清空购物车
async function clearCart() {
  if (!confirm('确定要清空购物车吗？')) return

  const response = await sendMessage('CLEAR_CART')
  if (response.success) {
    selectedProductIds.clear()
    showToast('购物车已清空', 'success')
    loadCartProducts()
  } else {
    showToast('清空失败', 'error')
  }
}

// UI 监控器
function startUIWatcher() {
  const observer = new MutationObserver(() => {
    if (!btnEl && document.body) createFloatingButton()
    if (!panelEl && document.body) createPanel()
  })

  observer.observe(document.documentElement, { childList: true, subtree: true })

  setInterval(() => {
    if (!btnEl && document.body) createFloatingButton()
    if (!panelEl && document.body) createPanel()
  }, 3000)
}

// 初始化
function init() {
  console.log('[ERP] 拼多多内容脚本初始化')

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

  // 监听路由变化
  let lastUrl = location.href
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href
      console.log('[ERP] 拼多多 URL 变化:', lastUrl)
    }
  }).observe(document, { subtree: true, childList: true })
}

init()
