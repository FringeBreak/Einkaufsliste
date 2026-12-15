/** Max edge length for product photos (enough for list + detail thumbs). */
const MAX_EDGE = 1280
/** Target upload size; phone JPEGs often exceed nginx/API limits without this. */
const TARGET_BYTES = 900_000
const MIN_QUALITY = 0.45
const START_QUALITY = 0.82

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Bild konnte nicht geladen werden'))
    }
    img.src = url
  })
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality)
  })
}

/**
 * Downscale and JPEG-compress a camera/gallery file so uploads fit proxy/API limits.
 * Returns the original file when compression is unnecessary or unsupported.
 */
export async function compressImageForUpload(file: File): Promise<File> {
  if (!file.type.startsWith('image/') && file.type !== '') {
    return file
  }
  // Already small enough — skip work
  if (file.size <= TARGET_BYTES && (file.type === 'image/jpeg' || file.type === 'image/jpg')) {
    return file
  }

  let img: HTMLImageElement
  try {
    img = await loadImage(file)
  } catch {
    return file
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height, 1))
  const width = Math.max(1, Math.round(img.width * scale))
  const height = Math.max(1, Math.round(img.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return file
  ctx.drawImage(img, 0, 0, width, height)

  let quality = START_QUALITY
  let blob = await canvasToBlob(canvas, quality)
  while (blob && blob.size > TARGET_BYTES && quality > MIN_QUALITY) {
    quality = Math.max(MIN_QUALITY, quality - 0.12)
    blob = await canvasToBlob(canvas, quality)
  }

  if (!blob || blob.size >= file.size) {
    return file
  }

  const base = file.name.replace(/\.[^.]+$/, '') || 'produkt'
  return new File([blob], `${base}.jpg`, { type: 'image/jpeg', lastModified: Date.now() })
}
