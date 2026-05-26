import { validateFormula, calculatePrice, DEFAULT_FORMULA } from '../formula-engine'

describe('validateFormula', () => {
  test('应验证通过合法公式', () => {
    const result = validateFormula('原价')
    expect(result.valid).toBe(true)
  })

  test('应验证通过带运算的公式', () => {
    const result = validateFormula('(原价+10)*1.2-3')
    expect(result.valid).toBe(true)
  })

  test('应拒绝非法公式', () => {
    const result = validateFormula('原价++1')
    expect(result.valid).toBe(false)
  })

  test('应拒绝括号不匹配的公式', () => {
    const result = validateFormula('(原价+1')
    expect(result.valid).toBe(false)
  })
})

describe('calculatePrice', () => {
  test('应正确计算原价（默认公式）', () => {
    const result = calculatePrice(29.00, DEFAULT_FORMULA)
    expect(result).toBe(29.00)
  })

  test('应正确计算乘除', () => {
    const result = calculatePrice(100, '原价*1.2')
    expect(result).toBe(120)
  })

  test('应正确计算括号表达式', () => {
    const result = calculatePrice(29, '(原价+10)*1.2-3')
    expect(result).toBe(43.8)
  })

  test('应保留2位小数', () => {
    const result = calculatePrice(29, '原价/3')
    expect(result).toBe(9.67)
  })
})