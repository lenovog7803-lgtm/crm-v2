import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

// Print a normal HTML document. Embedded browser PDF viewers can ignore print().
export async function printPages(win, file) {
  const doc = win.document
  const theme = getComputedStyle(win.frameElement)
  doc.documentElement.style.color = theme.color
  doc.documentElement.style.setProperty('--action', theme.getPropertyValue('--fg-1366f0'))
  const style = doc.createElement('style')
  style.textContent = `
    body{margin:0;background:transparent;font:16px system-ui}
    header{position:relative;padding:14px;background:transparent;text-align:center}
    button,a{margin:4px 10px;color:var(--action);font:inherit}
    button{background:#075ac9;color:white;border:0;border-radius:22px;padding:10px 20px;cursor:pointer}
    canvas{display:block;width:min(100%,210mm);height:auto;margin:14px auto}
    @page{size:A4;margin:0}
    @media print{
      header{display:none}body{background:white}
      canvas{margin:0;width:100%;height:296mm;object-fit:contain;break-inside:avoid}
      canvas+canvas{break-before:page}
    }`
  doc.head.append(style)
  const bar = doc.createElement('header')
  const print = doc.createElement('button')
  print.textContent = 'Готовлю страницы…'
  print.disabled = true
  print.onclick = () => win.print()
  const link = doc.createElement('a')
  link.href = win.URL.createObjectURL(file)
  link.download = 'client.pdf'
  link.textContent = 'Скачать PDF'
  bar.append(print, link)
  doc.body.replaceChildren(bar)
  try {
    const pdf = await import('pdfjs-dist')
    if (win.closed) return false
    pdf.GlobalWorkerOptions.workerSrc ||= worker
    const task = pdf.getDocument({data: await file.arrayBuffer(), ownerDocument: doc, isEvalSupported: false})
    try {
      const packet = await task.promise
      for (let i=1; i<=packet.numPages; i++) {
        if (win.closed) return false
        const page = await packet.getPage(i)
        const viewport = page.getViewport({scale: 3})
        const canvas = doc.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise
        doc.body.append(canvas)
        page.cleanup()
      }
    } finally {
      await task.destroy()
    }
  } catch {
    if (!win.closed) print.replaceWith('Не удалось показать страницы. Скачайте PDF для печати.')
    return !win.closed
  }
  if (win.closed) return false
  print.textContent = 'Печать'
  print.disabled = false
  bar.prepend('Два комплекта уже включены. Копий в настройках — 1. ')
  try {
    win.focus()
    win.print()
  } catch {
    bar.prepend('Нажмите «Печать» или скачайте PDF. ')
  }
  return true
}
