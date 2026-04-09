// BarcodeScanner.js
// Primary:  Native BarcodeDetector API (Chrome 83+, Edge 83+) - no library issues
// Fallback: ZXing BrowserMultiFormatReader (window.ZXing from zxing-library.min.js)

window.barcodeScanner = (() => {
    let dotNetRef     = null;
    let scanning      = false;
    let currentStream = null;
    let loopTimer     = null;
    let zxingReader   = null;

    // Dedup state
    let lastScanText  = null;
    let lastScanTime  = 0;
    let deduplicateMs = 1500;

    function initialize(ref) {
        dotNetRef = ref;
    }

    // ── Entry point ─────────────────────────────────────────────────────────
    async function startScanning(options) {
        deduplicateMs = options?.deduplicateMs ?? 1500;

        try {
            // Request HD camera (ideal only — never throws OverconstrainedError)
            const constraints = {
                video: {
                    facingMode: { ideal: 'environment' },
                    width:  { ideal: 1920 },
                    height: { ideal: 1080 }
                }
            };
            currentStream = await navigator.mediaDevices.getUserMedia(constraints);

            const video = document.getElementById('scanner-video');
            if (!video) { cleanup(); notifyError('Video element not found.'); return false; }

            // Attach stream — browser will auto-play (the element has autoplay)
            video.srcObject = currentStream;

            // Wait for dimensions to be known
            await videoReady(video);

            scanning     = true;
            lastScanText = null;
            lastScanTime = 0;

            // Choose detection engine
            if (typeof BarcodeDetector !== 'undefined') {
                await startNativeLoop(video);
            } else {
                startZXingLoop(video);
            }

            return true;

        } catch (err) {
            console.error('[Scanner] start error:', err);
            scanning = false;
            cleanup();
            notifyError(err.message || 'Failed to start scanner.');
            return false;
        }
    }

    // ── Native BarcodeDetector (Chrome / Edge) ───────────────────────────────
    async function startNativeLoop(video) {
        // Get every format the browser supports
        let formats;
        try {
            formats = await BarcodeDetector.getSupportedFormats();
        } catch (_) {
            formats = [
                'aztec','codabar','code_39','code_93','code_128',
                'data_matrix','ean_8','ean_13','itf','pdf417',
                'qr_code','upc_a','upc_e'
            ];
        }
        const detector = new BarcodeDetector({ formats });
        console.log('[Scanner] Using native BarcodeDetector, formats:', formats);

        const loop = async () => {
            if (!scanning) return;
            try {
                if (video.readyState >= 2 && video.videoWidth > 0) {
                    const results = await detector.detect(video);
                    for (const barcode of results) {
                        reportResult(barcode.rawValue, barcode.format);
                    }
                }
            } catch (e) {
                // Ignore — detection failure on a single frame is normal
            }
            loopTimer = setTimeout(loop, 150);
        };
        loopTimer = setTimeout(loop, 150);
    }

    // ── ZXing fallback ───────────────────────────────────────────────────────
    function startZXingLoop(video) {
        console.log('[Scanner] BarcodeDetector not available, falling back to ZXing');
        const hints = new Map();
        hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
        const allFormats = Object.values(ZXing.BarcodeFormat).filter(v => typeof v === 'number');
        hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, allFormats);

        zxingReader = new ZXing.BrowserMultiFormatReader(hints);

        // Persistent offscreen canvas — reused every frame for performance
        const offscreen = document.createElement('canvas');
        let offCtx = null;

        const loop = () => {
            if (!scanning) return;
            try {
                if (video.readyState >= 2 && video.videoWidth > 0) {
                    // Resize offscreen canvas if video dimensions changed
                    if (offscreen.width !== video.videoWidth || offscreen.height !== video.videoHeight) {
                        offscreen.width  = video.videoWidth;
                        offscreen.height = video.videoHeight;
                        offCtx = offscreen.getContext('2d');
                    }
                    // Capture current frame
                    offCtx.drawImage(video, 0, 0);
                    // Decode from canvas (reliable path)
                    const lum    = new ZXing.HTMLCanvasElementLuminanceSource(offscreen);
                    const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(lum));
                    const result = zxingReader.decodeBitmap(bitmap);
                    if (result) {
                        const fmtVal = result.getBarcodeFormat();
                        reportResult(result.getText(), ZXing.BarcodeFormat[fmtVal] || 'Unknown');
                    }
                }
            } catch (e) {
                const isNotFound = e instanceof ZXing.NotFoundException
                    || (typeof e.getKind === 'function' && e.getKind() === 'NotFoundException');
                if (!isNotFound) {
                    console.warn('[Scanner] ZXing decode error:', e.name, e.message);
                }
            }
            loopTimer = setTimeout(loop, 200);
        };
        loopTimer = setTimeout(loop, 200);
    }

    // ── Shared helpers ───────────────────────────────────────────────────────
    function reportResult(text, format) {
        if (!text) return;
        const now = Date.now();
        if (text === lastScanText && (now - lastScanTime) < deduplicateMs) return;
        lastScanText = text;
        lastScanTime = now;
        dotNetRef.invokeMethodAsync('OnBarcodeDetected', text, String(format))
            .catch(err => console.warn('[Scanner] invokeMethodAsync error:', err));
    }

    function videoReady(video) {
        return new Promise(resolve => {
            if (video.readyState >= 1 && video.videoWidth > 0) { resolve(); return; }
            const done = () => {
                clearTimeout(timer);
                video.removeEventListener('loadedmetadata', done);
                resolve();
            };
            // Timeout fallback: some streams don't fire loadedmetadata promptly
            const timer = setTimeout(done, 3000);
            video.addEventListener('loadedmetadata', done);
        });
    }

    function stopScanning() {
        scanning = false;
        if (loopTimer !== null) { clearTimeout(loopTimer); loopTimer = null; }
        if (zxingReader)        { try { zxingReader.reset(); } catch(_){} zxingReader = null; }
        cleanup();
    }

    function cleanup() {
        if (currentStream) {
            currentStream.getTracks().forEach(t => t.stop());
            currentStream = null;
        }
        const video = document.getElementById('scanner-video');
        if (video && video.srcObject) {
            video.srcObject.getTracks().forEach(t => t.stop());
            video.srcObject = null;
        }
    }

    function notifyError(msg) {
        if (dotNetRef) dotNetRef.invokeMethodAsync('OnScanError', msg);
    }

    return { initialize, startScanning, stopScanning };
})();
