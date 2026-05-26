/**
 * Background Script - 插件后台服务
 * 处理内容脚本之间的消息中转 + 页面脚本注入兜底
 */

import type { PlasmoCSConfig } from "plasmo"

/**
 * 本地图片接口
 */
interface LocalImage {
  blobId: string
  originalUrl: string
  type: 'main' | 'sku' | 'detail'
  fileName: string
}

/**
 * SKU项接口
 */
interface SkuItem {
  spec: string
  price: number
  stock: number
  code: string
  discountPrice?: number
  imageUrl?: string
}

/**
 * 商品接口
 */
interface Product {
  id: string
  localImages: LocalImage[]
  title: string
  price: number
  skuList: SkuItem[]
  // ... 其他必要字段
}

/**
 * 1688 商品采集脚本配置
 */
export const config1688: PlasmoCSConfig = {
  matches: ["https://detail.1688.com/*", "https://*.1688.com/*"],
  css: ["../content/shared-panel.css"],
  run_at: "document_idle",
  all_frames: false
}

/**
 * 拼多多发布页脚本配置
 */
export const configPdd: PlasmoCSConfig = {
  matches: ["https://*.pinduoduo.com/*"],
  css: ["../content/shared-panel.css"],
  run_at: "document_end"
}

/**
 * 是否为 1688 商品详情页
 */
export function is1688OfferUrl(url: string | undefined): boolean {
  if (!url) return false
  try {
    const u = new URL(url)
    if (!u.hostname.endsWith('1688.com')) return false
    return (
      /\/offer\/\d+/i.test(u.pathname) ||
      /\/offerdetail\/\d+/i.test(u.pathname) ||
      /[?&]offerId=\d+/i.test(u.href)
    )
  } catch {
    return false
  }
}

/**
 * 是否为拼多多商家页
 */
export function isPddUrl(url: string | undefined): boolean {
  if (!url) return false
  try {
    const host = new URL(url).hostname
    return host.endsWith('pinduoduo.com')
  } catch {
    return false
  }
}

/**
 * 保存商品到购物车
 */
async function saveProduct(product: unknown): Promise<void> {
  const { products = [] } = await chrome.storage.local.get('products')
  products.push(product)
  await chrome.storage.local.set({ products })
}

/**
 * 获取购物车商品
 */
async function getCart(): Promise<unknown[]> {
  const { products = [] } = await chrome.storage.local.get('products')
  return products
}

/**
 * 删除商品
 */
async function deleteProduct(productId: string): Promise<void> {
  const { products = [] } = await chrome.storage.local.get('products')
  const filtered = products.filter((p: { id: string }) => p.id !== productId)
  await chrome.storage.local.set({ products: filtered })
}

/**
 * 清空购物车
 */
async function clearCart(): Promise<void> {
  await chrome.storage.local.set({ products: [] })
}

/**
 * 获取单个商品
 */
async function getProduct(productId: string): Promise<unknown> {
  const { products = [] } = await chrome.storage.local.get('products')
  return products.find((p: { id: string }) => p.id === productId)
}

/**
 * 获取商品图片列表
 */
async function getProductImages(productId: string): Promise<LocalImage[]> {
  const product = await getProduct(productId) as Product | undefined
  return product?.localImages || []
}

/**
 * 消息监听器
 */
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const { type, payload } = message as { type: string; payload: unknown }

  switch (type) {
    case 'SAVE_PRODUCT':
      saveProduct(payload)
        .then(() => sendResponse({ success: true }))
        .catch(err => sendResponse({ success: false, error: (err as Error).message }))
      return true

    case 'GET_CART':
      getCart()
        .then(products => sendResponse({ success: true, data: products }))
        .catch(err => sendResponse({ success: false, error: (err as Error).message }))
      return true

    case 'DELETE_PRODUCT':
      deleteProduct(payload.id as string)
        .then(() => sendResponse({ success: true }))
        .catch(err => sendResponse({ success: false, error: (err as Error).message }))
      return true

    case 'CLEAR_CART':
      clearCart()
        .then(() => sendResponse({ success: true }))
        .catch(err => sendResponse({ success: false, error: (err as Error).message }))
      return true

    case 'GET_PRODUCT':
      getProduct(payload.id as string)
        .then(product => sendResponse({ success: true, data: product }))
        .catch(err => sendResponse({ success: false, error: (err as Error).message }))
      return true

    case 'GET_PRODUCT_IMAGES':
      getProductImages(payload.id as string)
        .then(images => sendResponse({ success: true, data: images }))
        .catch(err => sendResponse({ success: false, error: (err as Error).message }))
      return true

    default:
      sendResponse({ success: false, error: 'Unknown message type' })
      return false
  }
})

chrome.runtime.onInstalled.addListener(() => {
  console.log('1688→拼多多 ERP 插件已安装')
})