/**
 * 表单填充器 - 填充拼多多发布页表单
 */

function findInput(fields: string | string[]): Element | null {
  const selectors = Array.isArray(fields) ? fields : [fields]
  for (const selector of selectors) {
    const el = document.querySelector(selector)
    if (el) return el
  }
  return null
}

export function fillTextInput(selector: string | Element, value: string): boolean {
  const input = typeof selector === 'string' ? findInput(selector) as HTMLInputElement : selector as HTMLInputElement
  if (!input) return false

  input.focus()
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 'value'
  )?.set
  if (nativeInputValueSetter) nativeInputValueSetter.call(input, value)
  else input.value = value

  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  input.blur()
  return true
}

export function fillTextarea(selector: string | Element, value: string): boolean {
  const textarea = typeof selector === 'string' ? findInput(selector) as HTMLTextAreaElement : selector as HTMLTextAreaElement
  if (!textarea) return false

  textarea.focus()
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype, 'value'
  )?.set
  if (nativeInputValueSetter) nativeInputValueSetter.call(textarea, value)
  else textarea.value = value

  textarea.dispatchEvent(new Event('input', { bubbles: true }))
  textarea.dispatchEvent(new Event('change', { bubbles: true }))
  textarea.blur()
  return true
}

export async function uploadImage(inputSelector: string | Element, files: File[]): Promise<boolean> {
  const input = typeof inputSelector === 'string' ? findInput(inputSelector) as HTMLInputElement : inputSelector as HTMLInputElement
  if (!input) return false

  const dataTransfer = new DataTransfer()
  files.forEach(file => dataTransfer.items.add(file))
  input.files = dataTransfer.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}

export function fillTitle(title: string): boolean {
  return fillTextInput([
    'input[placeholder*="标题"]',
    'input[placeholder*="商品名称"]',
    'input[class*="title"]',
    'input[class*="goodsName"]',
    '#goodsName'
  ], title)
}

export function fillPrice(price: number): boolean {
  return fillTextInput([
    'input[placeholder*="价格"]',
    'input[placeholder*="售价"]',
    'input[placeholder*="拼单价"]',
    'input[class*="price"]',
    '#price'
  ], String(price))
}

export function fillWeight(weight: string): boolean {
  return fillTextInput([
    'input[placeholder*="重量"]',
    'input[placeholder*="weight"]',
    'input[class*="weight"]'
  ], weight)
}

export function fillDescription(html: string): boolean {
  const descEl = findInput([
    'textarea[placeholder*="描述"]',
    'textarea[placeholder*="详情"]',
    'div[contenteditable="true"]',
    '#description'
  ])
  if (!descEl) return false

  if (descEl.getAttribute('contenteditable') === 'true') {
    const div = descEl as HTMLDivElement
    div.focus()
    div.innerHTML = html
    div.dispatchEvent(new Event('input', { bubbles: true }))
    div.blur()
  } else {
    return fillTextarea([...arguments].slice(-1)[0] as unknown as string, html.replace(/<[^>]*>/g, ''))
  }
  return true
}

export const FormFiller = {
  findInput,
  fillTextInput,
  fillTextarea,
  uploadImage,
  fillTitle,
  fillPrice,
  fillWeight,
  fillDescription
}