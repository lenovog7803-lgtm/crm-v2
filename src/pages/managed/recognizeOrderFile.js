import ocrWorkerAsset from 'tesseract.js/dist/worker.min.js?url'
import ocrCoreAsset from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import russianAsset from '@tesseract.js-data/rus/4.0.0_best_int/rus.traineddata.gz?url'
import pdfWorkerAsset from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { parseOrderText } from './parseOrderText'
import { documentRows, rowText } from './orderDocumentLayout.js'

const assetCache = 'crm-managed-recognition'
let pdfResources
let ocrResources
let ocrWorker
let ocrIdleTimer
let ocrQueue = Promise.resolve()
let reportProgress

async function loadAsset(url) {
  const request = new URL(url, location.href)
  const cache = await globalThis.caches?.open(assetCache).catch(() => null)
  const cached = await cache?.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (!response.ok) throw new Error('Не удалось загрузить компоненты распознавания')
  await cache?.put(request, response.clone()).catch(() => {})
  return response
}

function scriptUrl(source) {
  return URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
}

const scripts = [
  [ocrWorkerAsset, () => import('tesseract.js/dist/worker.min.js?raw')],
  [ocrCoreAsset, () => import('tesseract.js-core/tesseract-core-lstm.wasm.js?raw')],
  [pdfWorkerAsset, () => import('pdfjs-dist/build/pdf.worker.min.mjs?raw')],
]

async function loadScript([url, devSource]) {
  const source = import.meta.env.DEV ? (await devSource()).default : await (await loadAsset(url)).arrayBuffer()
  return scriptUrl(source)
}

function languageWorker(workerUrl, dictionary, dictionaryRequest) {
  const dictionaryUrl = URL.createObjectURL(dictionary)
  // Route the worker's language download to data already available in the browser.
  return scriptUrl(`
    const originalFetch = self.fetch.bind(self);
    self.fetch = (input, options) => originalFetch(
      input === ${JSON.stringify(dictionaryRequest)} ? ${JSON.stringify(dictionaryUrl)} : input,
      options
    );
    importScripts(${JSON.stringify(workerUrl)});
  `)
}

function preparePdf() {
  pdfResources ??= Promise.all([import('pdfjs-dist'), loadScript(scripts[2])])
    .catch(error => {
      pdfResources = undefined
      throw error
    })
  return pdfResources
}

function prepareOcr() {
  ocrResources ??= Promise.all([
    import('tesseract.js'),
    loadScript(scripts[0]),
    loadScript(scripts[1]),
    loadAsset(russianAsset).then(response => response.blob()),
  ]).then(([ocr, worker, core, dictionary]) => {
    const langPath = new URL('/crm-offline-ocr', location.href).href
    return { ocr, workerPath: languageWorker(worker, dictionary, langPath + '/rus.traineddata.gz'), core, langPath }
  }).catch(error => {
    ocrResources = undefined
    throw error
  })
  return ocrResources
}

export function prepareOrderRecognition() {
  return Promise.all([preparePdf(), prepareOcr()])
}

function releaseWorker() {
  const worker = ocrWorker
  ocrWorker = undefined
  return worker?.terminate().catch(() => {})
}

function readImage(image, onProgress, options) {
  // A worker processes one image at a time. Reuse it for consecutive files
  // without keeping the language model in memory indefinitely.
  const scan = ocrQueue.then(async () => {
    clearTimeout(ocrIdleTimer)
    reportProgress = onProgress
    try {
      if (!ocrWorker) {
        const { ocr, workerPath, core, langPath } = await prepareOcr()
        ocrWorker = await new Promise((resolve, reject) => {
          ocr.createWorker('rus', 1, {
            workerPath,
            workerBlobURL: false,
            corePath: core + '#core.js',
            langPath,
            cacheMethod: 'none',
            errorHandler: reject,
            logger: ({ status, progress }) => {
              if (status === 'recognizing text') reportProgress?.(Math.round(progress * 100))
            },
          }).then(resolve, reject)
        })
      }
      const { data } = await ocrWorker.recognize(image, options, { text: true, blocks: true })
      const words = (data.blocks || []).flatMap(block =>
        block.paragraphs.flatMap(paragraph => paragraph.lines.flatMap(line => line.words)))
      const tokens = words.map(({ text, bbox }) => ({
        text, x: bbox.x0, y: bbox.y1, width: bbox.x1 - bbox.x0,
      }))
      return { text: data.text, rows: documentRows(tokens, image.height * 0.0035) }
    } catch (error) {
      await releaseWorker()
      throw error
    } finally {
      reportProgress = undefined
      ocrIdleTimer = setTimeout(releaseWorker, 60000)
    }
  })
  ocrQueue = scan.catch(() => {})
  return scan
}

function imageCanvas(image, longSide, contrast) {
  const scale = longSide / Math.max(image.naturalWidth, image.naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.naturalWidth * scale)
  canvas.height = Math.round(image.naturalHeight * scale)
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.filter = 'grayscale(1) contrast(' + contrast + ')'
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

function clearTableLines(canvas) {
  const { width, height } = canvas
  const context = canvas.getContext('2d')
  const pixels = context.getImageData(0, 0, width, height)
  const { data } = pixels
  // Long straight strokes are borders, not glyphs. Remove them before
  // Tesseract groups the rows, especially where a label touches a rule.
  const scan = (across, along, stepAcross, stepAlong) => {
    const minLength = Math.max(50, Math.ceil(along * 0.045))
    for (let row = 0; row < across; row += 1) {
      let start = 0
      for (let pos = 0; pos <= along; pos += 1) {
        const offset = (row * stepAcross + pos * stepAlong) * 4
        if (pos < along && data[offset] < 175 && data[offset + 1] < 175 && data[offset + 2] < 175) continue
        if (pos - start >= minLength) {
          for (let i = start; i < pos; i += 1) {
            const index = (row * stepAcross + i * stepAlong) * 4
            data[index] = data[index + 1] = data[index + 2] = 255
          }
        }
        start = pos + 1
      }
    }
  }
  scan(width, height, 1, width)
  scan(height, width, width, 1)
  context.putImageData(pixels, 0, 0)
}

function pdfContent(items) {
  const tokens = items.filter(item => item.str?.trim() && item.transform)
    .map(item => ({ text: item.str.trim(), x: item.transform[4], y: -item.transform[5], width: item.width }))
  const rows = documentRows(tokens, 2.5)
  return { text: rows.map(rowText).join('\n'), rows }
}

async function needsPageOcr(page, pdf, { text, rows }) {
  if (text.trim().length <= 40) return true
  const fields = parseOrderText(text, rows)
  if (fields.route_from && fields.route_to && fields.rate != null && fields.load_date && fields.unload_date
    && fields.client_name && fields.cargo) return false
  const operators = await page.getOperatorList()
  return operators.fnArray.some((op, index) => {
    const args = operators.argsArray[index]
    if (op === pdf.OPS.paintImageXObject) return args?.[1] >= 600 && args?.[2] >= 600
    if (op === pdf.OPS.paintInlineImageXObject) return args?.[0]?.width >= 600 && args?.[0]?.height >= 600
    return false
  })
}

export async function recognizeOrderFile(file, onProgress) {
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|bmp)$/i.test(file.name)) {
      throw new Error('Выберите PDF или изображение')
    }

    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      const scan = await readImage(imageCanvas(image, 2600, 1.15), percent => onProgress?.(Math.round(percent / 2)))
      const verification = await readImage(imageCanvas(image, 2200, 1.3), percent => onProgress?.(50 + Math.round(percent / 2)))
      return { ...scan, verificationText: verification.text, verificationRows: verification.rows }
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  const [pdf, pdfWorker] = await preparePdf()
  pdf.GlobalWorkerOptions.workerSrc = pdfWorker
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWasm: false })
  try {
    const doc = await task.promise
    const pages = []
    for (let i = 1; i <= doc.numPages; i += 1) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      const embedded = pdfContent(content.items)
      if (!(await needsPageOcr(page, pdf, embedded))) {
        pages.push(embedded)
        continue
      }
      const viewport = page.getViewport({ scale: 2.5 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await page.render({ canvas, viewport }).promise
      clearTableLines(canvas)
      try {
        const scanned = await readImage(canvas,
          percent => onProgress?.(Math.round(((i - 1) * 100 + percent) / doc.numPages)),
          { tessedit_pageseg_mode: 11 },
        )
        // Preserve evidence from the text layer and use OCR for fields it did not cover.
        pages.push(embedded, scanned)
      } catch (error) {
        if (embedded.text.trim().length <= 40) throw error
        pages.push(embedded)
      }
    }
    return { pages }
  } finally {
    await task.destroy()
  }
}
