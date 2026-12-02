import ocrWorkerAsset from 'tesseract.js/dist/worker.min.js?url'
import ocrCoreAsset from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import russianAsset from '@tesseract.js-data/rus/4.0.0_best_int/rus.traineddata.gz?url'
import pdfWorkerAsset from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

const assetCache = 'crm-managed-recognition'
let resources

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

export function prepareOrderRecognition() {
  resources ??= Promise.all([
    import('tesseract.js'),
    import('pdfjs-dist'),
    ...scripts.map(loadScript),
    loadAsset(russianAsset).then(response => response.blob()),
  ]).then(([ocr, pdf, worker, core, pdfWorker, dictionary]) => {
    const langPath = new URL('/crm-offline-ocr', location.href).href
    return { ocr, pdf, workerPath: languageWorker(worker, dictionary, `${langPath}/rus.traineddata.gz`), core, pdfWorker, langPath }
  }).catch(error => {
    resources = undefined
    throw error
  })
  return resources
}

async function imageCanvas(file, longSide, contrast) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = longSide / Math.max(image.naturalWidth, image.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * scale)
    canvas.height = Math.round(image.naturalHeight * scale)
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.filter = `grayscale(1) contrast(${contrast})`
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function recognizeOrderFile(file, onProgress) {
  const { ocr, pdf, workerPath, core, pdfWorker, langPath } = await prepareOrderRecognition()
  let worker
  let reportPageProgress = onProgress
  const readImage = async image => {
    worker ??= await new Promise((resolve, reject) => {
      ocr.createWorker('rus', 1, {
        workerPath,
        workerBlobURL: false,
        corePath: `${core}#core.js`,
        langPath,
        cacheMethod: 'none',
        errorHandler: reject,
        logger: ({ status, progress }) => {
          if (status === 'recognizing text') reportPageProgress?.(Math.round(progress * 100))
        },
      }).then(resolve, reject)
    })
    return (await worker.recognize(image)).data.text
  }

  try {
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|bmp)$/i.test(file.name)) {
        throw new Error('Выберите PDF или изображение')
      }
      reportPageProgress = percent => onProgress?.(Math.round(percent / 2))
      const text = await readImage(await imageCanvas(file, 2600, 1.15))
      reportPageProgress = percent => onProgress?.(50 + Math.round(percent / 2))
      const verificationText = await readImage(await imageCanvas(file, 2200, 1.3))
      return { text, verificationText }
    }

    pdf.GlobalWorkerOptions.workerSrc = pdfWorker
    const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWasm: false })
    try {
      const doc = await task.promise
      const pages = []
      for (let i = 1; i <= doc.numPages; i += 1) {
        const page = await doc.getPage(i)
        const content = await page.getTextContent()
        const text = content.items.map(item => item.str ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('')
        if (text.trim().length > 40) {
          pages.push(text)
          continue
        }
        const viewport = page.getViewport({ scale: 2.5 })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        await page.render({ canvas, viewport }).promise
        reportPageProgress = percent => onProgress?.(Math.round(((i - 1) * 100 + percent) / doc.numPages))
        pages.push(await readImage(canvas))
      }
      return { text: pages.join('\n\n') }
    } finally {
      await task.destroy()
    }
  } finally {
    await worker?.terminate()
  }
}
