// src/lib/image-collector.ts

export type ImageType = 'main' | 'video' | 'sku' | 'detail'

export interface CollectedImage {
  url: string
  type: ImageType
  name: string
}

/**
 * 提取主图
 */
export function collectMainImages(): CollectedImage[] {
  const images: CollectedImage[] = []
  const selectors = ['#dt-tab-gallery img', '.mod-detail-gallery img', '[class*="gallery"] img']

  let index = 1
  for (const selector of selectors) {
    document.querySelectorAll<HTMLImageElement>(selector).forEach(img => {
      if (img.src && !img.src.includes('data:') && !img.src.includes('64x64')) {
        const url = img.src
          .replace('/64x64/', '/800x800/')
          .replace('/summator/', '/')

        if (!images.some(i => i.url === url)) {
          images.push({
            url,
            type: 'main',
            name: `主图_${index++}.jpg`
          })
        }
      }
    })
  }

  return images
}

/**
 * 提取 SKU 图
 */
export function collectSkuImages(): CollectedImage[] {
  const images: CollectedImage[] = []
  const container = document.querySelector('#mod-detail-sku')

  if (!container) return images

  // 从 SKU 属性中提取图片
  container.querySelectorAll<HTMLImageElement>('img').forEach(img => {
    if (img.src && !img.src.includes('data:')) {
      const url = img.src
      const nameMatch = img.closest('[data-sku-spec]')?.textContent?.match(/[一-龥a-zA-Z0-9]+/)
      const name = nameMatch ? `SKU_${nameMatch[0]}.jpg` : `SKU_${images.length + 1}.jpg`

      if (!images.some(i => i.url === url)) {
        images.push({ url, type: 'sku', name })
      }
    }
  })

  // 也尝试从 window.context 中提取
  try {
    // 定义复杂类型
    type SdkModel = { skuProps?: Array<{ value?: Array<{ imageUrl?: string; name?: string }> }> }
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
        prop.value?.forEach(v => {
          if (v.imageUrl && !v.imageUrl.includes('data:')) {
            const url = v.imageUrl.replace('/64x64/', '/400x400/')
            const name = `SKU_${v.name || '规格图'}.jpg`

            if (!images.some(i => i.url === url)) {
              images.push({ url, type: 'sku', name })
            }
          }
        })
      })
    }
  } catch (e) {
    console.warn('[ERP] 提取SKU图片失败:', e)
  }

  return images
}

/**
 * 提取详情图
 */
export function collectDetailImages(): CollectedImage[] {
  const images: CollectedImage[] = []

  // 详情区域
  const detailContainer = document.querySelector('#J-rich-content-description') ||
                          document.querySelector('.detail-content') ||
                          document.querySelector('[class*="description"]')

  if (detailContainer) {
    detailContainer.querySelectorAll<HTMLImageElement>('img').forEach((img, index) => {
      if (img.src && !img.src.includes('data:') && img.naturalWidth > 100) {
        images.push({
          url: img.src,
          type: 'detail',
          name: `详情_${index + 1}.jpg`
        })
      }
    })
  }

  return images
}

/**
 * 提取视频
 */
export function collectVideos(): CollectedImage[] {
  const videos: CollectedImage[] = []

  // 查找视频元素
  document.querySelectorAll('video source').forEach((source, index) => {
    const url = (source as HTMLSourceElement).src
    if (url) {
      videos.push({
        url,
        type: 'video',
        name: `视频_${index + 1}.mp4`
      })
    }
  })

  // 也尝试从 data 属性中提取
  document.querySelectorAll('[data-video-url]').forEach((el, index) => {
    const url = el.getAttribute('data-video-url')
    if (url && !videos.some(v => v.url === url)) {
      videos.push({
        url,
        type: 'video',
        name: `视频_${index + 1}.mp4`
      })
    }
  })

  return videos
}

/**
 * 提取所有图片
 */
export function collectAllImages(): {
  main: CollectedImage[]
  sku: CollectedImage[]
  detail: CollectedImage[]
  video: CollectedImage[]
} {
  return {
    main: collectMainImages(),
    sku: collectSkuImages(),
    detail: collectDetailImages(),
    video: collectVideos()
  }
}