import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode'

/** Product EAN/UPC formats — keep the decoder focused for reliable auto-detect. */
export const PRODUCT_BARCODE_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
]

/**
 * Large scan region for handheld EAN at ~10–25 cm (fills the guide).
 * Wide enough for desktop auto-detect when the barcode is in frame.
 */
export function nearQrbox(viewfinderWidth: number, viewfinderHeight: number) {
  const width = Math.floor(Math.min(viewfinderWidth * 0.94, viewfinderWidth - 8))
  // Wide + moderately tall: EAN fills the guide at ~10–25 cm; large enough for desktop.
  const height = Math.floor(Math.min(viewfinderHeight * 0.52, viewfinderHeight - 8))
  return {
    width: Math.max(240, Math.min(width, viewfinderWidth)),
    height: Math.max(140, Math.min(height, viewfinderHeight)),
  }
}

type CapFocusZoom = {
  focusMode?: string[]
  focusDistance?: { min: number; max: number; step?: number }
  zoom?: { min: number; max: number; step?: number }
}

/** Score camera labels: prefer standard rear, penalize ultra-wide / front / tele. */
export function scoreCameraLabel(label: string): number {
  const l = (label || '').toLowerCase()
  let score = 0
  if (/back|rear|environment|facing back|rück|rueck|hinter/.test(l)) score += 12
  if (/camera2?\s*0\b|\b0\b.*back|back.*\b0\b|hauptkamera|primary|world/.test(l)) score += 6
  if (/ultra|uw\b|0\.5x?|super[\s-]?wide/.test(l)) score -= 25
  if (/\bwide\b|weitwinkel/.test(l) && !/ultra/.test(l)) score -= 8
  if (/tele|zoom|front|user|selfie|face|facing front/.test(l)) score -= 20
  return score
}

export async function pickStandardRearCameraId(): Promise<string | null> {
  try {
    const cameras = await Html5Qrcode.getCameras()
    if (!cameras.length) return null
    const ranked = cameras
      .map((c) => ({ id: c.id, label: c.label || '', score: scoreCameraLabel(c.label || '') }))
      .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
    const best = ranked[0]
    // If labels are empty (permission not yet granted detail), return null → facingMode.
    if (!best.label && cameras.length === 1) return best.id
    if (best.score < 0 && ranked.every((c) => c.score <= 0)) {
      // All look bad/front — still try the highest score among non-front
      const nonFront = ranked.find((c) => !/front|user|selfie|face/.test(c.label.toLowerCase()))
      return nonFront?.id ?? best.id
    }
    return best.id
  } catch {
    return null
  }
}

/**
 * Native near/continuous focus + force ~1× FOV (undo ultra-wide zoom<1).
 * Never applies digital zoom > 1.
 */
export async function applyNearFocus(track: MediaStreamTrack): Promise<'ok' | 'partial' | 'unsupported'> {
  const caps = (track.getCapabilities?.() ?? {}) as CapFocusZoom
  const advanced: MediaTrackConstraintSet[] = []
  let ok = false

  if (caps.focusMode?.includes('continuous')) {
    advanced.push({ focusMode: 'continuous' } as MediaTrackConstraintSet)
    ok = true
  } else if (caps.focusMode?.includes('single-shot')) {
    advanced.push({ focusMode: 'single-shot' } as MediaTrackConstraintSet)
    ok = true
  }

  if (caps.focusDistance) {
    // Prefer a near working distance (~0.15–0.25 m) when the range allows it.
    const { min, max } = caps.focusDistance
    const near = Math.min(max, Math.max(min, 0.15))
    advanced.push({ focusDistance: near } as MediaTrackConstraintSet)
    ok = true
  }

  if (caps.zoom) {
    // Standard 1× FOV: never zoom>1, undo ultra-wide (<1) when possible.
    const { min, max } = caps.zoom
    const oneX = Math.min(max, Math.max(min, 1))
    advanced.push({ zoom: oneX } as MediaTrackConstraintSet)
    ok = true
  }

  if (!advanced.length) {
    return (await tryImageCaptureFocus(track)) ? 'partial' : 'unsupported'
  }

  try {
    await track.applyConstraints({ advanced })
    await tryImageCaptureFocus(track)
    return ok ? 'ok' : 'partial'
  } catch {
    try {
      if (caps.focusMode?.includes('continuous')) {
        await track.applyConstraints({
          advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
        })
        return 'partial'
      }
    } catch {
      /* ignore */
    }
    return (await tryImageCaptureFocus(track)) ? 'partial' : 'unsupported'
  }
}

async function tryImageCaptureFocus(track: MediaStreamTrack): Promise<boolean> {
  // ImageCapture is optional; some Chromium builds expose extra photo constraints.
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const IC = (window as any).ImageCapture
    if (!IC) return false
    const capture = new IC(track)
    if (typeof capture.getPhotoCapabilities !== 'function') return false
    await capture.getPhotoCapabilities()
    // Re-assert continuous focus after probing capabilities (wakes AF on some devices).
    const caps = (track.getCapabilities?.() ?? {}) as CapFocusZoom
    if (caps.focusMode?.includes('continuous')) {
      await track.applyConstraints({
        advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
      })
      return true
    }
  } catch {
    /* unsupported */
  }
  return false
}

export function buildVideoConstraints(deviceId: string | null): MediaTrackConstraints {
  const base: MediaTrackConstraints = {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    // Hint AF in the initial gUM call when the UA accepts non-standard keys.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...( { focusMode: 'continuous' } as any ),
  }
  if (deviceId) {
    return { ...base, deviceId: { exact: deviceId } }
  }
  return { ...base, facingMode: { ideal: 'environment' } }
}

function stopTracksFromSrcObject(src: unknown): void {
  if (!src || typeof src !== 'object') return
  const maybe = src as { getTracks?: () => Array<{ stop?: () => void }> }
  if (typeof maybe.getTracks !== 'function') return
  try {
    maybe.getTracks().forEach((track) => {
      try {
        track.stop?.()
      } catch {
        /* ignore */
      }
    })
  } catch {
    /* ignore */
  }
}

/**
 * Hard-release MediaStream tracks and leftover video/canvas nodes under the
 * scanner host. html5-qrcode stop/clear can leave the camera locked so a later
 * start() fails until reload — this makes cancel → re-open reliable.
 */
export function releaseBarcodeReaderMedia(elementId: string): void {
  if (typeof document === 'undefined') return
  const root = document.getElementById(elementId)
  if (!root) return
  root.querySelectorAll('video').forEach((node) => {
    const video = node as HTMLVideoElement
    stopTracksFromSrcObject(video.srcObject)
    try {
      video.srcObject = null
      video.remove()
    } catch {
      /* ignore */
    }
  })
  root.querySelectorAll('canvas').forEach((node) => {
    try {
      node.remove()
    } catch {
      /* ignore */
    }
  })
}
