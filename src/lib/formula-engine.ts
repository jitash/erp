export const DEFAULT_FORMULA = '原价'

export interface ValidationResult {
  valid: boolean
  error?: string
}

/**
 * 验证公式格式
 */
export function validateFormula(formula: string): ValidationResult {
  const trimmed = formula.trim()

  if (!trimmed) {
    return { valid: false, error: '公式不能为空' }
  }

  // 只允许数字、运算符、括号，空格、"原价"关键词
  const allowedPattern = /^[0-9+\-*/().\s一-龥]+$/
  if (!allowedPattern.test(trimmed)) {
    return { valid: false, error: '公式包含非法字符' }
  }

  // 检查括号配对
  let parenCount = 0
  for (const char of trimmed) {
    if (char === '(') parenCount++
    if (char === ')') parenCount--
    if (parenCount < 0) {
      return { valid: false, error: '括号不匹配' }
    }
  }
  if (parenCount !== 0) {
    return { valid: false, error: '括号不匹配' }
  }

  // 不能以运算符结尾
  if (/[+\-*/]$/.test(trimmed)) {
    return { valid: false, error: '不能以运算符结尾' }
  }

  return { valid: true }
}

/**
 * 计算价格
 */
export function calculatePrice(originalPrice: number, formula: string): number {
  try {
    const formulaWithPrice = formula.replace(/原价/g, String(originalPrice))
    // 使用 Function 构造器避免 eval 直连
    const result = Function(`"use strict"; return (${formulaWithPrice})`)()

    if (typeof result !== 'number' || !isFinite(result)) {
      return originalPrice
    }

    // 保留2位小数
    return Math.round(result * 100) / 100
  } catch {
    return originalPrice
  }
}

/**
 * 预览多个价格的计算结果
 */
export function previewPrices(originalPrices: number[], formula: string): Array<{ original: number; calculated: number }> {
  return originalPrices.map(price => ({
    original: price,
    calculated: calculatePrice(price, formula)
  }))
}