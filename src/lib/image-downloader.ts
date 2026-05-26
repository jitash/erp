import JSZip from 'jszip'
import type { CollectedImage, ImageType } from './image-collector'

export interface DownloadResult {
  success: boolean
  url: string
  name: string
  type: ImageType
  blob?: Blob
  error?: string
}

export interface DownloadProgress {
  total: number
  completed: number
  failed: number
  onProgress?: (progress: DownloadProgress) => void
}

const CONCURRENCY = 3 // 并发数

/**
 * 批量下载图片
 */
async function downloadImage(url: string): Promise<Blob | null> {
  try {
    const response = await fetch(url, {
      mode: 'cors',
      credentials: 'include'
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }

    return await response.blob()
  } catch (e) {
    console.warn(`[ERP] 下载失败: ${url}`, e)
    return null
  }
}

/**
 * 批量下载（限制并发）
 */
async function batchDownload<T, R>(
  items: T[],
  concurrency: number,
  processor: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = []
  const queue = [...items]
  const active: Promise<void>[] = []

  while (queue.length > 0 || active.length > 0) {
    // 启动新的下载任务
    while (active.length < concurrency && queue.length > 0) {
      const item = queue.shift()!
      const promise = processor(item)
        .then(result => results.push(result))
        .finally(() => {
          const index = active.indexOf(promise)
          if (index > -1) active.splice(index, 1)
        })
      active.push(promise)
    }

    // 等待任意一个完成
    if (active.length > 0) {
      await Promise.race(active)
    }
  }

  return results
}

/**
 * 下载图片并打包为 ZIP
 */
export async function downloadImagesAsZip(
  images: CollectedImage[],
  zipName: string,
  progress?: DownloadProgress
): Promise<void> {
  const zip = new JSZip()

  // 按类型分组到不同目录
  const folders: Record<ImageType, CollectedImage[]> = {
    main: [],
    sku: [],
    detail: [],
    video: []
  }

  images.forEach(img => {
    folders[img.type].push(img)
  })

  let completed = 0
  const total = images.length

  // 依次处理每个分类
  for (const [, typeImages] of Object.entries(folders)) {
    if (typeImages.length === 0) continue

    const folderName = typeImages[0].type === 'video' ? 'video' :
                      typeImages[0].type === 'sku' ? 'sku' :
                      typeImages[0].type === 'detail' ? 'detail' : 'main'
    const folder = zip.folder(folderName)

    if (!folder) continue

    // 并发下载
    const results = await batchDownload(
      typeImages,
      CONCURRENCY,
      async (img) => {
        const blob = await downloadImage(img.url)
        completed++

        progress?.onProgress?.({
          total,
          completed,
          failed: 0 // 简化处理
        })

        return { img, blob }
      }
    )

    // 添加到 ZIP
    for (const { img, blob } of results) {
      if (blob) {
        folder.file(img.name, blob)
      }
    }
  }

  // 生成并下载 ZIP
  const zipBlob = await zip.generateAsync({ type: 'blob' })
  const url = URL.createObjectURL(zipBlob)

  const link = document.createElement('a')
  link.href = url
  link.download = `${zipName}.zip`
  link.click()

  URL.revokeObjectURL(url)
}

/**
 * 下载单个图片
 */
export async function downloadSingleImage(image: CollectedImage): Promise<void> {
  const blob = await downloadImage(image.url)
  if (!blob) {
    throw new Error('下载失败')
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = image.name
  link.click()
  URL.revokeObjectURL(url)
}