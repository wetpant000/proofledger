// Builds the certificate PDF (with its QR) in the browser. The PDF's bytes are what gets hashed.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import QRCode from 'qrcode'
import fontkit from '@pdf-lib/fontkit'
import { TYPES } from './credentials.js'
import { FIELD_DEFS, fieldText } from './templates.js'

const INK = rgb(0.05, 0.23, 0.33)
const BODY = rgb(0.25, 0.37, 0.44)
const CYAN = rgb(0.24, 0.71, 0.85)
const PALE = rgb(0.87, 0.95, 0.97)

export const verifyUrl = (certId) => {
  const base = (import.meta.env.VITE_PUBLIC_URL || window.location.origin + window.location.pathname).replace(/\/$/, '')
  return `${base}/#/verify?id=${certId}`
}

/** f: { certId, credType, issuerName, studentName, rollNo, student, ...the type's own fields (see credentials.js) }
 *  template: an institution's own design (templates.js), or none for the built-in layout. */
export async function buildCertificatePdf(f, template = null) {
  if (template) return buildFromTemplate(f, template)
  const pdf = await PDFDocument.create()
  pdf.setTitle(`${f.credType} — ${f.studentName}`)
  pdf.setSubject(`ProofLedger certificate ${f.certId}`)
  pdf.setProducer('ProofLedger')
  pdf.setCreator('ProofLedger')
  const page = pdf.addPage([842, 595])
  const { width, height } = page.getSize()
  const serif = await pdf.embedFont(StandardFonts.TimesRomanBold)
  const sans = await pdf.embedFont(StandardFonts.Helvetica)
  const sansB = await pdf.embedFont(StandardFonts.HelveticaBold)

  page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(0.98, 0.995, 1) })
  page.drawRectangle({ x: 18, y: 18, width: width - 36, height: height - 36, borderColor: CYAN, borderWidth: 3 })
  page.drawRectangle({ x: 28, y: 28, width: width - 56, height: height - 56, borderColor: PALE, borderWidth: 1.5 })
  page.drawRectangle({ x: 28, y: height - 96, width: width - 56, height: 68, color: PALE })

  // Standard PDF fonts only cover Latin text; anything else would make pdf-lib throw.
  const safe = (t) => String(t).replace(/[^\x20-\x7E\u00A0-\u00FF\u2018\u2019\u201C\u201D\u2013\u2014\u2022\u2026]/g, '?')
  const center = (text, y, font, size, color = INK) => {
    const t = safe(text)
    page.drawText(t, { x: (width - font.widthOfTextAtSize(t, size)) / 2, y, font, size, color })
  }
  // wraps a sentence to lines no wider than maxW
  const wrap = (text, font, size, maxW) => {
    const out = []
    let line = ''
    for (const w of safe(text).split(' ')) {
      const next = line ? `${line} ${w}` : w
      if (font.widthOfTextAtSize(next, size) > maxW && line) {
        out.push(line)
        line = w
      } else line = next
    }
    if (line) out.push(line)
    return out
  }

  const type = TYPES[f.credType] || TYPES.Degree
  center(f.issuerName.toUpperCase(), height - 70, sansB, 20)
  center(type.title(f), height - 140, serif, 34)
  center('This is to certify that', height - 190, sans, 13, BODY)
  center(f.studentName, height - 232, serif, 32)
  if (f.rollNo) center(`ID ${f.rollNo}`, height - 256, sans, 12, BODY)
  // the type's wording: first line larger, the rest as details; kept above the QR code
  let y = height - 292
  type.lines(f).filter(Boolean).forEach((sentence, i) => {
    const size = i === 0 ? 15 : 13
    for (const line of wrap(sentence, i === 0 ? sans : sansB, size, 560)) {
      if (y < 232) return
      center(line, y, i === 0 ? sans : sansB, size, i === 0 ? INK : BODY)
      y -= size + 9
    }
  })

  // QR → verify page for this certificate id
  // Large, high-contrast, with the standard 4-module white border, so photos and screenshots still scan.
  const qrPng = await QRCode.toDataURL(verifyUrl(f.certId), { margin: 4, width: 700, errorCorrectionLevel: 'M', color: { dark: '#0B1F2A', light: '#FFFFFF' } })
  const qr = await pdf.embedPng(qrPng)
  page.drawImage(qr, { x: width - 218, y: 46, width: 176, height: 176 })
  page.drawText('Scan to verify', { x: width - 160, y: 40, font: sans, size: 9, color: BODY })

  page.drawText('Certificate ID', { x: 60, y: 120, font: sansB, size: 9, color: BODY })
  page.drawText(f.certId, { x: 60, y: 106, font: sans, size: 8, color: INK })
  page.drawText('Holder', { x: 60, y: 86, font: sansB, size: 9, color: BODY })
  page.drawText(f.student, { x: 60, y: 72, font: sans, size: 8, color: INK })
  page.drawText('Secured by ProofLedger · verify the original PDF file, not a copy or printout', {
    x: 60, y: 48, font: sans, size: 8, color: BODY,
  })
  return pdf.save()
}

// ── certificates on an institution's own design ──
const dataBytes = (dataUrl) => Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0))
const embedImage = (pdf, dataUrl) => (dataUrl.startsWith('data:image/png') ? pdf.embedPng(dataBytes(dataUrl)) : pdf.embedJpg(dataBytes(dataUrl)))
const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255)
const STD = { sans: StandardFonts.Helvetica, sansBold: StandardFonts.HelveticaBold, serif: StandardFonts.TimesRoman, serifBold: StandardFonts.TimesRomanBold, mono: StandardFonts.Courier }
const latinOnly = (t) => String(t).replace(/[^\x20-\x7E\u00A0-\u00FF\u2018\u2019\u201C\u201D\u2013\u2014\u2022\u2026]/g, '?')

async function buildFromTemplate(f, t) {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  pdf.setTitle(`${f.credType} — ${f.studentName}`)
  pdf.setSubject(`ProofLedger certificate ${f.certId}`)
  pdf.setProducer('ProofLedger')
  pdf.setCreator('ProofLedger')
  const { w: W, h: H } = t.page
  const page = pdf.addPage([W, H])

  if (t.background) page.drawImage(await embedImage(pdf, t.background), { x: 0, y: 0, width: W, height: H })
  else page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 1, 1) })
  for (const im of t.images || []) page.drawImage(await embedImage(pdf, im.src), { x: im.x, y: H - im.y - im.h, width: im.w, height: im.h })

  const fonts = {}
  const fontOf = async (name) => {
    if (name === 'custom' && t.customFont) fonts.custom ??= await pdf.embedFont(dataBytes(t.customFont.src), { subset: true })
    else fonts[name] ??= await pdf.embedFont(STD[name] || STD.sans)
    return name === 'custom' && t.customFont ? fonts.custom : fonts[name]
  }
  const prep = (font, text) => (font === fonts.custom ? String(text) : latinOnly(text))
  const place = (font, text, size, box) => {
    const tw = font.widthOfTextAtSize(text, size)
    return box.align === 'center' ? box.x + (box.w - tw) / 2 : box.align === 'right' ? box.x + box.w - tw : box.x
  }

  for (const def of FIELD_DEFS) {
    const box = t.fields[def.key]
    if (!box || (!box.visible && !def.required)) continue
    const font = await fontOf(box.font)
    const color = hex(box.color || '#000000')
    const value = fieldText(def.key, f)
    if (def.multi) {
      // wrap every sentence into the box; stop at the box's height
      const lineH = box.size * 1.4
      let y = box.y
      for (const sentence of value) {
        const words = prep(font, sentence).split(' ')
        let line = ''
        const lines = []
        for (const w of words) {
          const next = line ? `${line} ${w}` : w
          if (font.widthOfTextAtSize(next, box.size) > box.w && line) (lines.push(line), (line = w))
          else line = next
        }
        if (line) lines.push(line)
        for (const l of lines) {
          if (box.h && y + box.size > box.y + box.h) break
          page.drawText(l, { x: place(font, l, box.size, box), y: H - y - box.size, size: box.size, font, color })
          y += lineH
        }
      }
      continue
    }
    const text = prep(font, value)
    if (!text) continue
    // one line: shrink to fit the box instead of overflowing it
    const size = Math.min(box.size, (box.size * box.w) / Math.max(1, font.widthOfTextAtSize(text, box.size)))
    page.drawText(text, { x: place(font, text, size, box), y: H - box.y - size, size, font, color })
  }

  // the QR code is mandatory, with a white backing so it scans on any artwork
  const q = t.qr
  const qr = await pdf.embedPng(await QRCode.toDataURL(verifyUrl(f.certId), { margin: 4, width: 700, errorCorrectionLevel: 'M', color: { dark: '#0B1F2A', light: '#FFFFFF' } }))
  page.drawRectangle({ x: q.x, y: H - q.y - q.size, width: q.size, height: q.size, color: rgb(1, 1, 1) })
  page.drawImage(qr, { x: q.x, y: H - q.y - q.size, width: q.size, height: q.size })
  return pdf.save()
}

export function download(bytes, name, type = 'application/pdf') {
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export const fileName = (f) => `${(f.studentName || 'certificate').replace(/[^A-Za-z0-9]+/g, '_')}_${f.certId.slice(2, 10)}.pdf`
