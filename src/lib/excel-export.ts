import * as XLSX from 'xlsx'

export interface SkuExportItem {
  index: number
  skuId: string
  skuName: string
  skuImage: string
  originalPrice: number
  calculatedPrice: number
  stock: number
}

export interface ProductInfo {
  title: string
  skuTotal: number
  priceRange: string
  shipping: string
  formula: string
  extractedAt: string
}

export interface ExportData {
  productInfo: ProductInfo
  skuList: SkuExportItem[]
}

/**
 * 生成文件名
 */
function generateFileName(title: string, suffix: string): string {
  const cleanTitle = title.replace(/[【】\[\]（）()\s\\/:*?"<>|]/g, '').substring(0, 30)
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  return `【${cleanTitle}】${suffix}_${date}`
}

/**
 * 导出为 Excel
 */
export function exportToExcel(data: ExportData): void {
  // 创建工作簿
  const workbook = XLSX.utils.book_new()

  // 1. 创建商品信息表头
  const infoRows = [
    [`商品标题：${data.productInfo.title}`],
    [`SKU总数：${data.productInfo.skuTotal}`],
    [`价格区间：${data.productInfo.priceRange}`],
    [`邮费：${data.productInfo.shipping}`],
    [`计算公式：${data.productInfo.formula}`],
    [`提取时间：${data.productInfo.extractedAt}`],
    [], // 空行分隔
  ]

  // 2. 创建 SKU 数据表头
  const headerRow = ['序号', 'SKU ID', 'SKU名称（款式）', 'SKU图', '原价（元）', '计算价格（元）', '库存']

  // 3. 创建 SKU 数据行
  const skuRows = data.skuList.map(item => [
    item.index,
    item.skuId,
    item.skuName,
    item.skuImage,
    item.originalPrice,
    item.calculatedPrice,
    item.stock
  ])

  // 合并所有行
  const allRows = [...infoRows, headerRow, ...skuRows]

  // 创建工作表
  const worksheet = XLSX.utils.aoa_to_sheet(allRows)

  // 设置列宽
  worksheet['!cols'] = [
    { wch: 6 },   // 序号
    { wch: 15 },  // SKU ID
    { wch: 30 },  // SKU名称
    { wch: 40 },  // SKU图
    { wch: 12 },  // 原价
    { wch: 12 },  // 计算价格
    { wch: 10 },  // 库存
  ]

  XLSX.utils.book_append_sheet(workbook, worksheet, 'SKU导出')

  // 生成文件并下载
  const fileName = generateFileName(data.productInfo.title, 'SKU导出')
  XLSX.writeFile(workbook, `${fileName}.xlsx`)
}

/**
 * 导出为 JSON 字符串
 */
export function exportToJson(data: ExportData): string {
  return JSON.stringify(data, null, 2)
}