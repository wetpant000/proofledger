// Reads a QR code from an image file (photo, screenshot, scan).
// Tries the browser's own detector, then jsQR over several sizes and crops,
// because a QR that fills a small corner of a big photo is easy to miss at one scale.
import jsQR from 'jsqr'

const TARGETS = [1600, 1000, 2400, 700] // longest side to try, px
// [x, y, w, h] as fractions of the image: whole, then where a ProofLedger QR usually sits
const REGIONS = [
  [0, 0, 1, 1],
  [0.5, 0.5, 0.5, 0.5],
  [0.4, 0.3, 0.6, 0.7],
  [0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5],
]

export async function decodeQr(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    if ('BarcodeDetector' in window) {
      try {
        const found = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(bmp)
        if (found[0]?.rawValue) return found[0].rawValue
      } catch {}
    }
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    for (const [rx, ry, rw, rh] of REGIONS) {
      const sx = bmp.width * rx, sy = bmp.height * ry, sw = bmp.width * rw, sh = bmp.height * rh
      for (const target of TARGETS) {
        const k = Math.min(1, target / Math.max(sw, sh))
        canvas.width = Math.round(sw * k)
        canvas.height = Math.round(sh * k)
        ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
        const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' })
        if (hit?.data) return hit.data
        if (k === 1) break // already at full size: smaller targets were tried or are coming
      }
    }
    return null
  } finally {
    bmp.close?.()
  }
}
