/**
 * Storage 模块 - IndexedDB 图片存储
 */

const DB_NAME = 'erp-plugin-db'
const DB_VERSION = 1
const STORE_NAME = 'images'

interface ImageRecord {
  id: string
  blob: Blob
  originalUrl: string
  type: 'main' | 'sku' | 'detail'
  fileName: string
  savedAt: number
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
  })
}

export async function saveImageBlob(
  id: string,
  blob: Blob,
  originalUrl: string,
  type: 'main' | 'sku' | 'detail' = 'main',
  fileName: string = ''
): Promise<string> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.put({ id, blob, originalUrl, type, fileName, savedAt: Date.now() } as ImageRecord)

    request.onsuccess = () => resolve(id)
    request.onerror = () => reject(request.error)
  })
}

export async function getImageBlob(id: string): Promise<ImageRecord | undefined> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readonly')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.get(id)

    request.onsuccess = () => resolve(request.result as ImageRecord | undefined)
    request.onerror = () => reject(request.error)
  })
}

export async function deleteImageBlob(id: string): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.delete(id)

    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

export async function clearAllImages(): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.clear()

    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

export async function getAllImages(): Promise<ImageRecord[]> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readonly')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.getAll()

    request.onsuccess = () => resolve(request.result as ImageRecord[])
    request.onerror = () => reject(request.error)
  })
}

export const ImageStorage = {
  save: saveImageBlob,
  get: getImageBlob,
  delete: deleteImageBlob,
  clearAll: clearAllImages,
  getAll: getAllImages
}