// v3/main.js

// DOM Elements
const dropZone = document.getElementById('drop-zone');
const dragOverlay = document.getElementById('drag-overlay');
const fileInput = document.getElementById('file-input');
const uploadContent = document.querySelector('.upload-content');
const fileInfo = document.getElementById('file-info');
const filenameEl = document.getElementById('filename');
const filesizeEl = document.getElementById('filesize');
const removeFileBtn = document.getElementById('remove-file');

const settingsCard = document.getElementById('settings-card');
const toleranceSlider = document.getElementById('tolerance');
const toleranceVal = document.getElementById('tolerance-val');
const pageRangeInput = document.getElementById('page-range');
const analyzeBtn = document.getElementById('analyze-btn');

const statsCard = document.getElementById('stats-card');
const colorCountEl = document.getElementById('color-count');
const bwCountEl = document.getElementById('bw-count');
const blankCountEl = document.getElementById('blank-count');
const totalCountEl = document.getElementById('total-count');

const actionCard = document.getElementById('action-card');
const progressContainer = document.getElementById('progress-container');
const progressText = document.getElementById('progress-text');
const progressFill = document.getElementById('progress-fill');
const cancelBtn = document.getElementById('cancel-btn');
const downloadColorBtn = document.getElementById('download-color');
const downloadBwBtn = document.getElementById('download-bw');
const downloadZipBtn = document.getElementById('download-zip');
const downloadImagesBtn = document.getElementById('download-images');
const resetBtn = document.getElementById('reset-btn');

const previewCard = document.getElementById('preview-card');
const previewGrid = document.getElementById('preview-grid');

const pageRangeHint = document.getElementById('page-range-hint');
const hintCount = document.getElementById('hint-count');

const zoomModal = document.getElementById('zoom-modal');
const closeZoom = document.getElementById('close-zoom');
const zoomCanvas = document.getElementById('zoom-canvas');
const zoomLoading = document.getElementById('zoom-loading');

const livePreviewBtn = document.getElementById('live-preview-btn');
const previewModal = document.getElementById('preview-modal');
const closePreview = document.getElementById('close-preview');
const liveCanvas = document.getElementById('live-canvas');
const liveLoading = document.getElementById('live-loading');
const livePageSelect = document.getElementById('live-page-select');
const liveTolerance = document.getElementById('live-tolerance');
const liveToleranceVal = document.getElementById('live-tolerance-val');
const liveStatus = document.getElementById('live-status');
const liveDetails = document.getElementById('live-details');

const filterTabs = document.getElementById('filter-tabs');
let activeFilter = 'all';
const downloadCsvBtn = document.getElementById('download-csv');
const removeBlanksCheck = document.getElementById('remove-blanks');
const minimapContainer = document.getElementById('minimap-container');
const minimapTrack = document.getElementById('minimap-track');
const enableExcludeCheck = document.getElementById('enable-exclude');
const clearExcludeBtn = document.getElementById('clear-exclude');
const excludeBoxEl = document.getElementById('exclude-box');
const liveCanvasWrapper = document.getElementById('live-canvas-wrapper');

const themeToggle = document.getElementById('theme-toggle');
const sunIcon = document.querySelector('.sun-icon');
const moonIcon = document.querySelector('.moon-icon');

// Drag to select
let isDragSelecting = false;
let selectionStartX = 0, selectionStartY = 0;
const selectionBox = document.createElement('div');
selectionBox.className = 'selection-box';
document.body.appendChild(selectionBox);

// State
let currentFile = null;
let originalPdfBytes = null;
let pdfDocument = null;
let pageClassifications = []; // { pageNum: number, type: 'color'|'bw'|'blank' }
let pagesToProcess = [];
let isCancelled = false;
let activeWorkers = [];
let livePreviewTimeout = null;

// Exclude Area
let excludeRect = null; // {x, y, w, h}
let isDraggingExclude = false;
let excludeStartX = 0, excludeStartY = 0;

// Worker Pool Configuration
const MAX_WORKERS = navigator.hardwareConcurrency || 4;
const BATCH_SIZE = 5;

// Lazy Loading
const lazyObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            const pageItem = entry.target;
            const pageNum = parseInt(pageItem.dataset.pageNum);
            if (!pageItem.dataset.loaded) {
                renderThumbnail(pageNum, pageItem);
                pageItem.dataset.loaded = 'true';
                lazyObserver.unobserve(pageItem);
            }
        }
    });
}, { root: previewGrid, rootMargin: '150px' });

// Initialization
function init() {
    setupEventListeners();
    setupTheme();
}

function setupTheme() {
    const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
    let savedTheme = null;
    try { savedTheme = localStorage.getItem('theme'); } catch (e) {}
    
    if (savedTheme === 'light' || (!savedTheme && prefersLight)) {
        document.documentElement.setAttribute('data-theme', 'light');
        sunIcon.classList.remove('hidden');
        moonIcon.classList.add('hidden');
    }
}

function setupEventListeners() {
    themeToggle.addEventListener('click', () => {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        if (currentTheme === 'light') {
            document.documentElement.removeAttribute('data-theme');
            try { localStorage.setItem('theme', 'dark'); } catch(e) {}
            sunIcon.classList.add('hidden');
            moonIcon.classList.remove('hidden');
        } else {
            document.documentElement.setAttribute('data-theme', 'light');
            try { localStorage.setItem('theme', 'light'); } catch(e) {}
            sunIcon.classList.remove('hidden');
            moonIcon.classList.add('hidden');
        }
    });

    // Drag & Drop
    let dragCounter = 0;
    window.addEventListener('dragenter', (e) => {
        e.preventDefault();
        dragCounter++;
        if (dragCounter === 1 && !currentFile) {
            dragOverlay.classList.add('active');
        }
    });
    window.addEventListener('dragleave', (e) => {
        e.preventDefault();
        dragCounter--;
        if (dragCounter === 0) {
            dragOverlay.classList.remove('active');
        }
    });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
        e.preventDefault();
        dragCounter = 0;
        dragOverlay.classList.remove('active');
        if (e.dataTransfer.files.length && !currentFile) {
            handleFiles(e.dataTransfer.files);
        }
    });

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length) handleFiles(e.target.files);
    });

    dropZone.addEventListener('click', (e) => {
        if (currentFile) return;
        if (e.target.closest('#remove-file')) return;
        fileInput.click();
    });
    
    removeFileBtn.addEventListener('click', resetApp);
    resetBtn.addEventListener('click', resetApp);
    cancelBtn.addEventListener('click', cancelAnalysis);

    const savedTolerance = localStorage.getItem('tolerance');
    if (savedTolerance) {
        toleranceSlider.value = savedTolerance;
        toleranceVal.textContent = savedTolerance;
    }

    toleranceSlider.addEventListener('input', (e) => {
        toleranceVal.textContent = e.target.value;
        localStorage.setItem('tolerance', e.target.value);
    });

    document.querySelectorAll('.tolerance-presets button').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const val = e.target.dataset.val;
            toleranceSlider.value = val;
            toleranceVal.textContent = val;
            localStorage.setItem('tolerance', val);
        });
    });

    pageRangeInput.addEventListener('input', () => {
        if (pdfDocument) {
            const pages = parsePageRange(pageRangeInput.value, pdfDocument.numPages);
            hintCount.textContent = pages.length;
            pageRangeHint.classList.remove('hidden');
        } else {
            pageRangeHint.classList.add('hidden');
        }
    });

    // Filter tabs
    if (filterTabs) {
        filterTabs.querySelectorAll('.filter-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                filterTabs.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                activeFilter = tab.dataset.filter;
                applyFilter(activeFilter);
            });
        });
    }

    closeZoom.addEventListener('click', () => {
        zoomModal.classList.add('hidden');
        const ctx = zoomCanvas.getContext('2d');
        ctx.clearRect(0, 0, zoomCanvas.width, zoomCanvas.height);
    });

    analyzeBtn.addEventListener('click', analyzeDocument);
    downloadColorBtn.addEventListener('click', () => downloadPdf('color'));
    downloadBwBtn.addEventListener('click', () => downloadPdf('bw'));
    downloadZipBtn.addEventListener('click', downloadZip);
    downloadImagesBtn.addEventListener('click', downloadImagesZip);

    livePreviewBtn.addEventListener('click', openLivePreview);
    closePreview.addEventListener('click', () => {
        previewModal.classList.add('hidden');
        if (livePreviewTimeout) clearTimeout(livePreviewTimeout);
    });

    liveTolerance.addEventListener('input', (e) => {
        liveToleranceVal.textContent = e.target.value;
        if (livePreviewTimeout) clearTimeout(livePreviewTimeout);
        livePreviewTimeout = setTimeout(() => runLivePreview(), 300);
    });
    
    livePageSelect.addEventListener('change', () => {
        if (livePreviewTimeout) clearTimeout(livePreviewTimeout);
        livePreviewTimeout = setTimeout(() => runLivePreview(), 300);
    });
    
    if (downloadCsvBtn) downloadCsvBtn.addEventListener('click', downloadCsv);

    document.addEventListener('keydown', handleGlobalKeydown);
    previewGrid.addEventListener('mousedown', handleDragSelectStart);
    document.addEventListener('mousemove', handleDragSelectMove);
    document.addEventListener('mouseup', handleDragSelectEnd);
    
    if (enableExcludeCheck) enableExcludeCheck.addEventListener('change', toggleExcludeArea);
    if (clearExcludeBtn) clearExcludeBtn.addEventListener('click', clearExcludeArea);
    if (liveCanvasWrapper) {
        liveCanvasWrapper.addEventListener('mousedown', startExcludeDrag);
        liveCanvasWrapper.addEventListener('mousemove', moveExcludeDrag);
        document.addEventListener('mouseup', endExcludeDrag);
    }
}

function handleGlobalKeydown(e) {
    if (settingsCard.classList.contains('disabled')) return;
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    
    const selectedItems = Array.from(document.querySelectorAll('.page-item.selected'));
    if (selectedItems.length > 0) {
        if (e.key.toLowerCase() === 'c') {
            selectedItems.forEach(item => togglePageTypeTo(parseInt(item.dataset.pageNum), 'color', item));
        } else if (e.key.toLowerCase() === 'b') {
            selectedItems.forEach(item => togglePageTypeTo(parseInt(item.dataset.pageNum), 'bw', item));
        } else if (e.key.toLowerCase() === 'e') {
            selectedItems.forEach(item => togglePageTypeTo(parseInt(item.dataset.pageNum), 'blank', item));
        } else if (e.code === 'Space' && selectedItems.length === 1) {
            e.preventDefault();
            openZoom(parseInt(selectedItems[0].dataset.pageNum));
            return;
        }
        updateStats();
        updateMinimap();
    }
}

function togglePageTypeTo(pageNum, newType, itemDiv) {
    const pageIndex = pageClassifications.findIndex(p => p.pageNum === pageNum);
    if (pageIndex > -1) {
        pageClassifications[pageIndex].type = newType;
        itemDiv.className = `page-item is-${newType} selected`;
        const labelDiv = itemDiv.querySelector('.page-label');
        if (newType === 'color') labelDiv.textContent = 'Кольорова';
        else if (newType === 'bw') labelDiv.textContent = 'Чорно-біла';
        else labelDiv.textContent = 'Порожня';
    }
}

function handleDragSelectStart(e) {
    if (e.target.closest('.zoom-btn') || e.target.closest('.page-label')) return;
    isDragSelecting = true;
    selectionStartX = e.clientX;
    selectionStartY = e.clientY;
    selectionBox.style.left = e.clientX + 'px';
    selectionBox.style.top = e.clientY + 'px';
    selectionBox.style.width = '0px';
    selectionBox.style.height = '0px';
    selectionBox.style.display = 'block';
    
    if (!e.shiftKey) {
        document.querySelectorAll('.page-item.selected').forEach(el => el.classList.remove('selected'));
    }
    const item = e.target.closest('.page-item');
    if (item) item.classList.add('selected');
}

function handleDragSelectMove(e) {
    if (!isDragSelecting) return;
    const currentX = e.clientX;
    const currentY = e.clientY;
    const left = Math.min(selectionStartX, currentX);
    const top = Math.min(selectionStartY, currentY);
    const width = Math.abs(currentX - selectionStartX);
    const height = Math.abs(currentY - selectionStartY);
    
    selectionBox.style.left = left + 'px';
    selectionBox.style.top = top + 'px';
    selectionBox.style.width = width + 'px';
    selectionBox.style.height = height + 'px';
    
    const selRect = selectionBox.getBoundingClientRect();
    document.querySelectorAll('.page-item').forEach(item => {
        const r = item.getBoundingClientRect();
        const intersect = !(r.right < selRect.left || r.left > selRect.right || r.bottom < selRect.top || r.top > selRect.bottom);
        if (intersect) item.classList.add('selected');
        else if (!e.shiftKey && width > 10) item.classList.remove('selected');
    });
}

function handleDragSelectEnd() {
    if (isDragSelecting) {
        isDragSelecting = false;
        selectionBox.style.display = 'none';
    }
}

function toggleExcludeArea(e) {
    if (e.target.checked) {
        liveCanvasWrapper.classList.add('crosshair-cursor');
        clearExcludeBtn.classList.remove('hidden');
    } else {
        liveCanvasWrapper.classList.remove('crosshair-cursor');
        clearExcludeBtn.classList.add('hidden');
    }
    if (livePreviewTimeout) clearTimeout(livePreviewTimeout);
    livePreviewTimeout = setTimeout(() => runLivePreview(), 300);
}

function clearExcludeArea() {
    excludeRect = null;
    excludeBoxEl.classList.add('hidden');
    if (livePreviewTimeout) clearTimeout(livePreviewTimeout);
    livePreviewTimeout = setTimeout(() => runLivePreview(), 300);
}

function startExcludeDrag(e) {
    if (!enableExcludeCheck.checked) return;
    isDraggingExclude = true;
    const rect = liveCanvasWrapper.getBoundingClientRect();
    excludeStartX = e.clientX - rect.left;
    excludeStartY = e.clientY - rect.top;
    excludeBoxEl.style.left = excludeStartX + 'px';
    excludeBoxEl.style.top = excludeStartY + 'px';
    excludeBoxEl.style.width = '0px';
    excludeBoxEl.style.height = '0px';
    excludeBoxEl.classList.remove('hidden');
}

function moveExcludeDrag(e) {
    if (!isDraggingExclude) return;
    const rect = liveCanvasWrapper.getBoundingClientRect();
    const currentX = e.clientX - rect.left;
    const currentY = e.clientY - rect.top;
    const left = Math.min(excludeStartX, currentX);
    const top = Math.min(excludeStartY, currentY);
    const width = Math.abs(currentX - excludeStartX);
    const height = Math.abs(currentY - excludeStartY);
    excludeBoxEl.style.left = Math.max(0, left) + 'px';
    excludeBoxEl.style.top = Math.max(0, top) + 'px';
    excludeBoxEl.style.width = Math.min(rect.width - Math.max(0, left), width) + 'px';
    excludeBoxEl.style.height = Math.min(rect.height - Math.max(0, top), height) + 'px';
}

function endExcludeDrag() {
    if (!isDraggingExclude) return;
    isDraggingExclude = false;
    const rect = liveCanvasWrapper.getBoundingClientRect();
    const width = parseFloat(excludeBoxEl.style.width);
    const height = parseFloat(excludeBoxEl.style.height);
    if (width > 5 && height > 5) {
        excludeRect = {
            x: parseFloat(excludeBoxEl.style.left) / rect.width,
            y: parseFloat(excludeBoxEl.style.top) / rect.height,
            w: width / rect.width,
            h: height / rect.height
        };
        if (livePreviewTimeout) clearTimeout(livePreviewTimeout);
        livePreviewTimeout = setTimeout(() => runLivePreview(), 300);
    } else {
        if (!excludeRect) excludeBoxEl.classList.add('hidden');
        else {
            excludeBoxEl.style.left = (excludeRect.x * rect.width) + 'px';
            excludeBoxEl.style.top = (excludeRect.y * rect.height) + 'px';
            excludeBoxEl.style.width = (excludeRect.w * rect.width) + 'px';
            excludeBoxEl.style.height = (excludeRect.h * rect.height) + 'px';
        }
    }
}

let audioCtx = null;
function playDing() {
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(880, audioCtx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(440, audioCtx.currentTime + 0.3);
        gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        oscillator.start();
        oscillator.stop(audioCtx.currentTime + 0.3);
    } catch(e) {}
}

function notifyUser() {
    playDing();
    if (Notification.permission === 'granted') {
        new Notification('PDF Splitter', { body: 'Аналіз завершено!' });
    }
}

function applyFilter(filter) {
    const items = document.querySelectorAll('.page-item');
    items.forEach(item => {
        const pageNum = parseInt(item.dataset.pageNum);
        const page = pageClassifications.find(p => p.pageNum === pageNum);
        if (!page) return;
        
        if (filter === 'all') {
            item.style.display = '';
        } else if (page.type === filter) {
            item.style.display = '';
        } else {
            item.style.display = 'none';
        }
    });
}

async function openZoom(pageNum) {
    zoomModal.classList.remove('hidden');
    zoomLoading.style.display = 'block';
    
    try {
        const page = await pdfDocument.getPage(pageNum);
        const MAX_ZOOM_DIM = 2000;
        const initialViewport = page.getViewport({ scale: 1.0 });
        let scale = 1.5;
        if (initialViewport.width > MAX_ZOOM_DIM || initialViewport.height > MAX_ZOOM_DIM) {
            scale = Math.min(MAX_ZOOM_DIM / initialViewport.width, MAX_ZOOM_DIM / initialViewport.height);
        }
        const viewport = page.getViewport({ scale });
        
        zoomCanvas.width = viewport.width;
        zoomCanvas.height = viewport.height;
        const ctx = zoomCanvas.getContext('2d');
        
        await page.render({ canvasContext: ctx, viewport: viewport }).promise;
        page.cleanup();
    } catch (e) {
        console.error('Error rendering zoom:', e);
    } finally {
        zoomLoading.style.display = 'none';
    }
}

async function handleFiles(files) {
    if (!files || files.length === 0) return;
    
    for (let f of files) {
        if (f.type !== 'application/pdf') {
            showToast('Усі файли мають бути у форматі PDF');
            return;
        }
    }
    
    currentFile = files[0];
    if (files.length > 1) {
        filenameEl.textContent = `Пакет: ${files.length} файлів`;
        const totalSize = Array.from(files).reduce((acc, f) => acc + f.size, 0);
        filesizeEl.textContent = (totalSize / (1024 * 1024)).toFixed(2) + ' MB';
    } else {
        filenameEl.textContent = currentFile.name;
        filesizeEl.textContent = (currentFile.size / (1024 * 1024)).toFixed(2) + ' MB';
    }
    
    uploadContent.classList.add('hidden');
    fileInfo.classList.remove('hidden');
    if (Notification.permission !== 'denied') {
        Notification.requestPermission();
    }
    
    try {
        if (files.length === 1) {
            const buf = await currentFile.arrayBuffer();
            originalPdfBytes = new Uint8Array(buf);
        } else {
            showToast('Об\'єднання файлів...');
            const { PDFDocument } = PDFLib;
            const mergedPdf = await PDFDocument.create();
            for (let f of files) {
                const docBytes = await f.arrayBuffer();
                const doc = await PDFDocument.load(docBytes, { ignoreEncryption: true });
                const copiedPages = await mergedPdf.copyPages(doc, doc.getPageIndices());
                copiedPages.forEach(p => mergedPdf.addPage(p));
            }
            originalPdfBytes = await mergedPdf.save();
        }

        const loadingTask = pdfjsLib.getDocument({ data: originalPdfBytes.slice(0) });
        loadingTask.onPassword = function(updateCallback, reason) {
            showToast('Помилка: Файл захищено паролем!');
            resetApp();
        };
        pdfDocument = await loadingTask.promise;
        
        settingsCard.classList.remove('disabled');
        analyzeBtn.disabled = false;
        livePreviewBtn.disabled = false;
        livePreviewBtn.classList.remove('disabled');
        
        const pages = parsePageRange(pageRangeInput.value, pdfDocument.numPages);
        hintCount.textContent = pages.length;
        pageRangeHint.classList.remove('hidden');
    } catch (e) {
        console.error(e);
        showToast('Помилка при відкритті PDF. Можливо, файл пошкоджено.');
        resetApp();
    }
}

function resetState() {
    pageClassifications = [];
    previewGrid.innerHTML = '';
    statsCard.classList.add('disabled');
    actionCard.classList.add('disabled');
    previewCard.classList.add('disabled');
    downloadColorBtn.disabled = true;
    downloadBwBtn.disabled = true;
    downloadZipBtn.disabled = true;
    downloadImagesBtn.disabled = true;
    livePreviewBtn.disabled = true;
    livePreviewBtn.classList.add('disabled');
    resetBtn.classList.add('hidden');
    progressContainer.classList.add('hidden');
    filterTabs.classList.add('hidden');
    colorCountEl.textContent = '0';
    bwCountEl.textContent = '0';
    blankCountEl.textContent = '0';
    totalCountEl.textContent = '0';
    isCancelled = false;
}

function resetApp(e) {
    if (e) e.stopPropagation();
    cancelAnalysis();
    currentFile = null;
    originalPdfBytes = null;
    if (pdfDocument) {
        pdfDocument.destroy();
        pdfDocument = null;
    }
    fileInput.value = '';
    uploadContent.classList.remove('hidden');
    fileInfo.classList.add('hidden');
    settingsCard.classList.add('disabled');
    resetState();
}

function cancelAnalysis() {
    isCancelled = true;
    // Terminate all workers
    activeWorkers.forEach(w => w.terminate());
    activeWorkers = [];
    
    analyzeBtn.disabled = false;
    progressText.textContent = 'Аналіз скасовано';
    setTimeout(() => {
        if (isCancelled) progressContainer.classList.add('hidden');
    }, 2000);
}

function parsePageRange(rangeStr, totalPages) {
    if (!rangeStr || rangeStr.trim() === '') {
        return Array.from({length: totalPages}, (_, i) => i + 1);
    }
    const pages = new Set();
    const parts = rangeStr.split(',');
    for (let part of parts) {
        part = part.trim();
        if (part.includes('-')) {
            const [start, end] = part.split('-').map(n => parseInt(n.trim()));
            if (start && end && start <= end) {
                for (let i = start; i <= end; i++) {
                    if (i >= 1 && i <= totalPages) pages.add(i);
                }
            }
        } else {
            const pageNum = parseInt(part);
            if (pageNum >= 1 && pageNum <= totalPages) pages.add(pageNum);
        }
    }
    return Array.from(pages).sort((a, b) => a - b);
}

// Worker Pool Helper
const workerCode = `
self.onmessage = function(e) {
    const { pageNum, imageData, width, height, tolerance, excludeRect } = e.data;
    const data = imageData.data;
    let colorPixels = 0;
    let nonWhitePixels = 0;
    const colorThreshold = width * height * 0.0005;
    const blankThreshold = width * height * 0.001; // 0.1% non-white pixels means it's not blank
    let detectedColors = [];
    
    for (let i = 0; i < data.length; i += 4) {
        const px = (i / 4) % width;
        const py = Math.floor((i / 4) / width);
        
        if (excludeRect) {
            const exX = excludeRect.x * width;
            const exY = excludeRect.y * height;
            const exW = excludeRect.w * width;
            const exH = excludeRect.h * height;
            if (px >= exX && px <= exX + exW && py >= exY && py <= exY + exH) continue;
        }

        const r = data[i]; const g = data[i + 1]; const b = data[i + 2];
        
        // Blank detection (non-white/light-grey pixels)
        if (r < 250 || g < 250 || b < 250) {
            nonWhitePixels++;
        }
        
        const maxDiff = Math.max(Math.abs(r - g), Math.abs(r - b), Math.abs(g - b));
        if (maxDiff > tolerance) {
            if ((r > 30 || g > 30 || b > 30) && (r < 240 || g < 240 || b < 240)) {
                colorPixels++;
                if (detectedColors.length < 5) {
                    const isDup = detectedColors.some(c => Math.abs(c.r - r) < 30 && Math.abs(c.g - g) < 30 && Math.abs(c.b - b) < 30);
                    if (!isDup) detectedColors.push({r, g, b});
                }
            }
        }
    }
    
    const isBlank = nonWhitePixels < blankThreshold;
    const isColor = colorPixels > colorThreshold && !isBlank;
    
    self.postMessage({ pageNum, isColor, isBlank, colors: detectedColors });
};
`;

class WorkerPool {
    constructor(size) {
        this.workers = [];
        this.idleWorkers = [];
        this.queue = [];
        
        const blob = new Blob([workerCode], { type: 'application/javascript' });
        this.workerUrl = URL.createObjectURL(blob);
        
        for (let i = 0; i < size; i++) {
            this.createNewWorker();
        }
    }
    
    createNewWorker() {
        const worker = new Worker(this.workerUrl);
        this.workers.push(worker);
        this.idleWorkers.push(worker);
        activeWorkers.push(worker);
        return worker;
    }
    
    async run(data) {
        if (this.idleWorkers.length > 0) {
            const worker = this.idleWorkers.pop();
            return this._execute(worker, data);
        }
        return new Promise(resolve => {
            this.queue.push({ data, resolve });
        });
    }
    
    _execute(worker, data) {
        return new Promise((resolve) => {
            const timeoutId = setTimeout(() => {
                // Timeout exceeded, worker might be hanging
                worker.removeEventListener('message', handler);
                worker.terminate();
                
                // Cleanup from pools
                this.workers = this.workers.filter(w => w !== worker);
                activeWorkers = activeWorkers.filter(w => w !== worker);
                
                // Create a fresh worker
                const newWorker = this.createNewWorker();
                
                console.warn(`Worker timed out on page ${data.pageNum}. Terminated and recreated.`);
                // Resolve as error/BW so process doesn't hang
                resolve({ pageNum: data.pageNum, isColor: false, error: true, colors: [] });
                
                // Keep processing queue
                if (this.queue.length > 0) {
                    const next = this.queue.shift();
                    // wait, newWorker is in idleWorkers now. We should remove it and use it.
                    this.idleWorkers = this.idleWorkers.filter(w => w !== newWorker);
                    this._execute(newWorker, next.data).then(next.resolve);
                }
            }, 15000); // 15 seconds timeout

            const handler = (e) => {
                clearTimeout(timeoutId);
                worker.removeEventListener('message', handler);
                resolve(e.data);
                
                if (this.queue.length > 0) {
                    const next = this.queue.shift();
                    this._execute(worker, next.data).then(next.resolve);
                } else {
                    this.idleWorkers.push(worker);
                }
            };
            worker.addEventListener('message', handler);
            worker.postMessage(data);
        });
    }
    
    terminateAll() {
        this.workers.forEach(w => w.terminate());
        activeWorkers = [];
    }
}

async function analyzeDocument() {
    if (!currentFile) return;
    
    isCancelled = false;
    analyzeBtn.disabled = true;
    progressContainer.classList.remove('hidden');
    previewCard.classList.remove('disabled');
    actionCard.classList.remove('disabled');
    previewGrid.innerHTML = '';
    filterTabs.classList.add('hidden');
    pageClassifications = [];
    
    try {
        pagesToProcess = parsePageRange(pageRangeInput.value, pdfDocument.numPages);
        
        if (pagesToProcess.length === 0) {
            showToast('Невірний діапазон сторінок');
            analyzeBtn.disabled = false;
            progressContainer.classList.add('hidden');
            return;
        }
        
        totalCountEl.textContent = pagesToProcess.length;
        const tolerance = parseInt(toleranceSlider.value);
        
        let colorCount = 0;
        let bwCount = 0;
        let blankCount = 0;
        let processedCount = 0;
        const startTime = Date.now();
        
        const pool = new WorkerPool(MAX_WORKERS);
        
        // Batching loop
        for (let i = 0; i < pagesToProcess.length; i += BATCH_SIZE) {
            if (isCancelled) break;
            
            const batch = pagesToProcess.slice(i, i + BATCH_SIZE);
            
            // Process a batch
            const batchPromises = batch.map(async (pageNum) => {
                if (isCancelled) return;
                
                let page = null;
                let canvas = null;
                
                try {
                    page = await pdfDocument.getPage(pageNum);
                    
                    const initialViewport = page.getViewport({ scale: 1.0 });
                    const MAX_DIM = 800;
                    let scale = 0.25;
                    if (initialViewport.width > MAX_DIM || initialViewport.height > MAX_DIM) {
                        scale = Math.min(MAX_DIM / initialViewport.width, MAX_DIM / initialViewport.height);
                    }
                    const viewport = page.getViewport({ scale }); 
                    
                    if (typeof OffscreenCanvas !== 'undefined') {
                        canvas = new OffscreenCanvas(viewport.width, viewport.height);
                    } else {
                        canvas = document.createElement('canvas');
                        canvas.width = viewport.width;
                        canvas.height = viewport.height;
                    }
                    const ctx = canvas.getContext('2d', { willReadFrequently: true });
                    
                    await page.render({ canvasContext: ctx, viewport: viewport }).promise;
                    
                    const imageData = ctx.getImageData(0, 0, viewport.width, viewport.height);
                    if (canvas.width !== undefined) {
                        canvas.width = 0; canvas.height = 0;
                    }
                    
                    // Send to worker pool
                    const result = await pool.run({ pageNum, imageData, width: viewport.width, height: viewport.height, tolerance });
                    
                    if (isCancelled) return;
                    
                    let type = 'bw';
                    if (result.isBlank) { blankCount++; type = 'blank'; }
                    else if (result.isColor) { colorCount++; type = 'color'; }
                    else { bwCount++; type = 'bw'; }
                    
                    processedCount++;
                    
                    pageClassifications.push({ pageNum, type });
                    addPreviewPlaceholder(pageNum, type, result.colors);
                    updateProgress(processedCount, pagesToProcess.length, startTime);
                    
                } finally {
                    // MEMORY OPTIMIZATION: Critical step to prevent RAM explosion
                    if (page && typeof page.cleanup === 'function') {
                        page.cleanup();
                    }
                    canvas = null; // Help GC
                }
            });
            
            await Promise.all(batchPromises);
            
            // Yield to main thread for smooth UI updates
            await new Promise(r => setTimeout(r, 10));
        }
        
        pool.terminateAll();
        
        if (isCancelled) return;
        
        pageClassifications.sort((a, b) => a.pageNum - b.pageNum);
        
        // Finalize UI
        colorCountEl.textContent = colorCount;
        bwCountEl.textContent = bwCount;
        blankCountEl.textContent = blankCount;
        statsCard.classList.remove('disabled');
        resetBtn.classList.remove('hidden');
        downloadColorBtn.disabled = colorCount === 0;
        downloadBwBtn.disabled = bwCount === 0;
        downloadZipBtn.disabled = (colorCount === 0 && bwCount === 0 && blankCount === 0);
        downloadImagesBtn.disabled = (colorCount === 0 && bwCount === 0 && blankCount === 0);
        if (downloadCsvBtn) downloadCsvBtn.disabled = false;
        filterTabs.classList.remove('hidden');
        updateMinimap();
        
        progressText.textContent = 'Аналіз завершено!';
        setTimeout(() => { if(!isCancelled) progressContainer.classList.add('hidden'); }, 2000);
        notifyUser();
        
    } catch (error) {
        if (!isCancelled) {
            console.error('Error analyzing document:', error);
            showToast('Помилка при аналізі PDF');
            analyzeBtn.disabled = false;
            progressContainer.classList.add('hidden');
        }
    }
}

function updateProgress(current, total, startTime) {
    const percent = Math.round((current / total) * 100);
    let timeStr = '';
    if (current > 0 && startTime) {
        const elapsed = Date.now() - startTime;
        const speed = current / elapsed;
        const remainingMs = (total - current) / speed;
        const remainingSec = Math.ceil(remainingMs / 1000);
        if (remainingSec > 0 && remainingSec < 600) {
            timeStr = ` (~${remainingSec}с залишається)`;
        }
    }
    progressText.textContent = `Аналіз сторінок... ${percent}% (${current}/${total})${timeStr}`;
    progressFill.style.width = `${percent}%`;
}

function addPreviewPlaceholder(pageNum, type, colors = []) {
    const div = document.createElement('div');
    div.className = `page-item is-${type}`;
    div.dataset.pageNum = pageNum;
    
    const zoomBtn = document.createElement('button');
    zoomBtn.className = 'zoom-btn';
    zoomBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';
    zoomBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openZoom(pageNum);
    });
    div.appendChild(zoomBtn);

    if (colors && colors.length > 0 && type !== 'blank') {
        const paletteDiv = document.createElement('div');
        paletteDiv.className = 'color-spectrum';
        if (colors.length === 1) {
            paletteDiv.style.background = `rgb(${colors[0].r}, ${colors[0].g}, ${colors[0].b})`;
        } else {
            const gradientColors = colors.map(c => `rgb(${c.r}, ${c.g}, ${c.b})`).join(', ');
            paletteDiv.style.background = `linear-gradient(90deg, ${gradientColors})`;
        }
        div.appendChild(paletteDiv);
    }
    
    const spinner = document.createElement('div');
    spinner.className = 'lazy-spinner';
    div.appendChild(spinner);
    
    const numBadge = document.createElement('div');
    numBadge.className = 'page-num';
    numBadge.textContent = pageNum;
    div.appendChild(numBadge);
    
    const label = document.createElement('div');
    label.className = 'page-label';
    if (type === 'color') label.textContent = 'Кольорова';
    else if (type === 'bw') label.textContent = 'Чорно-біла';
    else label.textContent = 'Порожня';
    
    div.appendChild(label);
    
    // Change type button
    const changeBtn = document.createElement('button');
    changeBtn.className = 'change-type-btn';
    changeBtn.textContent = type === 'color' ? '→ Ч/Б' : '→ Колір';
    changeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePageType(pageNum, div, label, changeBtn);
    });
    div.appendChild(changeBtn);
    
    div.addEventListener('click', () => togglePageType(pageNum, div, label, changeBtn));
    
    let inserted = false;
    for (let i = 0; i < previewGrid.children.length; i++) {
        if (parseInt(previewGrid.children[i].dataset.pageNum) > pageNum) {
            previewGrid.insertBefore(div, previewGrid.children[i]);
            inserted = true;
            break;
        }
    }
    if (!inserted) previewGrid.appendChild(div);
    
    lazyObserver.observe(div);
}

async function renderThumbnail(pageNum, container) {
    try {
        const page = await pdfDocument.getPage(pageNum);
        const viewport = page.getViewport({ scale: 0.4 });
        
        const canvas = document.createElement('canvas');
        canvas.className = 'page-canvas';
        const ctx = canvas.getContext('2d');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        
        await page.render({ canvasContext: ctx, viewport: viewport }).promise;
        page.cleanup(); // Clean up memory here too
        
        const spinner = container.querySelector('.lazy-spinner');
        if (spinner) container.removeChild(spinner);
        
        container.insertBefore(canvas, container.firstChild);
        void canvas.offsetWidth; // trigger reflow
        canvas.classList.add('loaded');
        
    } catch (e) {
        console.error('Failed to render thumbnail', e);
    }
}

function togglePageType(pageNum, itemDiv, labelDiv, changeBtn) {
    const pageIndex = pageClassifications.findIndex(p => p.pageNum === pageNum);
    if (pageIndex > -1) {
        const currentType = pageClassifications[pageIndex].type;
        let newType = 'color';
        if (currentType === 'color') newType = 'bw';
        else if (currentType === 'bw') newType = 'blank';
        else newType = 'color';
        
        pageClassifications[pageIndex].type = newType;
        itemDiv.className = `page-item is-${newType}`;
        
        if (newType === 'color') {
            labelDiv.textContent = 'Кольорова';
            if (changeBtn) changeBtn.textContent = '→ Ч/Б';
        } else if (newType === 'bw') {
            labelDiv.textContent = 'Чорно-біла';
            if (changeBtn) changeBtn.textContent = '→ Колір';
        } else {
            labelDiv.textContent = 'Порожня';
            if (changeBtn) changeBtn.textContent = '→ Колір';
        }
        
        let colorCount = parseInt(colorCountEl.textContent);
        let bwCount = parseInt(bwCountEl.textContent);
        let blankCount = parseInt(blankCountEl.textContent);
        
        if (currentType === 'color') colorCount--;
        else if (currentType === 'bw') bwCount--;
        else blankCount--;
        
        if (newType === 'color') colorCount++;
        else if (newType === 'bw') bwCount++;
        else blankCount++;
        
        colorCountEl.textContent = colorCount;
        bwCountEl.textContent = bwCount;
        blankCountEl.textContent = blankCount;
        
        downloadColorBtn.disabled = colorCount === 0;
        downloadBwBtn.disabled = bwCount === 0;
        downloadZipBtn.disabled = (colorCount === 0 && bwCount === 0 && blankCount === 0);
        downloadImagesBtn.disabled = (colorCount === 0 && bwCount === 0 && blankCount === 0);
        if (downloadCsvBtn) downloadCsvBtn.disabled = pageClassifications.length === 0;
        updateMinimap();
        
        // Re-apply active filter so changed items hide/show correctly
        if (activeFilter !== 'all') {
            applyFilter(activeFilter);
        }
    }
}

function updateStats() {
    let colorCount = 0, bwCount = 0, blankCount = 0;
    pageClassifications.forEach(p => {
        if (p.type === 'color') colorCount++;
        else if (p.type === 'bw') bwCount++;
        else blankCount++;
    });
    colorCountEl.textContent = colorCount;
    bwCountEl.textContent = bwCount;
    blankCountEl.textContent = blankCount;
    downloadColorBtn.disabled = colorCount === 0;
    downloadBwBtn.disabled = bwCount === 0;
    downloadZipBtn.disabled = (colorCount === 0 && bwCount === 0 && blankCount === 0);
    downloadImagesBtn.disabled = (colorCount === 0 && bwCount === 0 && blankCount === 0);
    if (downloadCsvBtn) downloadCsvBtn.disabled = pageClassifications.length === 0;
}

function updateMinimap() {
    if (!minimapContainer) return;
    minimapContainer.classList.remove('hidden');
    minimapTrack.innerHTML = '';
    pageClassifications.forEach(p => {
        const node = document.createElement('div');
        node.className = `minimap-node ${p.type}`;
        node.style.flexGrow = '1';
        node.addEventListener('click', () => {
            const itemDiv = document.querySelector(`.page-item[data-page-num="${p.pageNum}"]`);
            if (itemDiv) itemDiv.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        minimapTrack.appendChild(node);
    });
}

function downloadCsv() {
    if (pageClassifications.length === 0) return;
    let csvContent = "data:text/csv;charset=utf-8,\uFEFF";
    csvContent += "Page Number,Classification\n";
    pageClassifications.forEach(p => {
        let typeStr = p.type === 'color' ? 'Color' : (p.type === 'bw' ? 'Black & White' : 'Blank');
        csvContent += `${p.pageNum},${typeStr}\n`;
    });
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    const originalName = currentFile ? currentFile.name.replace('.pdf', '') : 'Document';
    link.setAttribute("download", `${originalName}_Report.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Звіт (CSV) успішно завантажено!');
}

async function getPdfBytesByType(type) {
    const { PDFDocument } = PDFLib;
    const srcDoc = await PDFDocument.load(originalPdfBytes);
    const newDoc = await PDFDocument.create();
    
    const removeBlanks = removeBlanksCheck && removeBlanksCheck.checked;
    
    const pagesToExtract = pageClassifications
        .filter(p => {
            if (p.type === type) return true;
            if (type === 'bw' && p.type === 'blank' && !removeBlanks) return true;
            return false;
        })
        .map(p => p.pageNum - 1); 
        
    if (pagesToExtract.length === 0) return null;
        
    const copiedPages = await newDoc.copyPages(srcDoc, pagesToExtract);
    copiedPages.forEach(page => newDoc.addPage(page));
    
    return await newDoc.save();
}

async function createDownload(bytes, suffix) {
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const originalName = currentFile.name.replace('.pdf', '');
    const fileName = `${originalName}_${suffix}.pdf`;

    if (window.showSaveFilePicker) {
        try {
            const handle = await window.showSaveFilePicker({
                suggestedName: fileName,
                types: [{
                    description: 'PDF Document',
                    accept: { 'application/pdf': ['.pdf'] },
                }],
            });
            const writable = await handle.createWritable();
            await writable.write(blob);
            await writable.close();
            return true;
        } catch (e) {
            if (e.name !== 'AbortError') console.error('SaveFilePicker error:', e);
            return false;
        }
    } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return true;
    }
}

async function downloadPdf(type) {
    if (!originalPdfBytes) return;
    const btn = type === 'color' ? downloadColorBtn : downloadBwBtn;
    const originalText = btn.innerHTML;
    btn.innerHTML = 'Формування...';
    btn.disabled = true;
    try {
        const pdfBytes = await getPdfBytesByType(type);
        if (pdfBytes) {
            // Get custom suffix if input exists, otherwise use default
            const suffixInput = document.getElementById('filename-suffix');
            const customSuffix = suffixInput ? suffixInput.value.trim() : '';
            const defaultSuffix = type === 'color' ? 'Кольорові' : 'Чорно-білі';
            const suffix = customSuffix ? `${customSuffix}_${defaultSuffix}` : defaultSuffix;
            
            const saved = await createDownload(pdfBytes, suffix);
            if (saved) showToast(`Файл "${suffix}" успішно збережено!`);
        }
    } catch (error) {
        console.error('Error creating PDF:', error);
        showToast('Помилка при створенні PDF');
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

async function downloadZip() {
    if (!originalPdfBytes) return;
    const btn = downloadZipBtn;
    const originalText = btn.innerHTML;
    btn.innerHTML = 'Формування ZIP...';
    btn.disabled = true;
    try {
        const zip = new JSZip();
        const originalName = currentFile.name.replace('.pdf', '');
        let hasFiles = false;
        
        const colorBytes = await getPdfBytesByType('color');
        if (colorBytes) {
            zip.file(`${originalName}_Кольорові.pdf`, colorBytes);
            hasFiles = true;
        }
        
        const bwBytes = await getPdfBytesByType('bw');
        if (bwBytes) {
            zip.file(`${originalName}_Чорно-білі.pdf`, bwBytes);
            hasFiles = true;
        }
        
        if (hasFiles) {
            const zipContent = await zip.generateAsync({type:"blob"});
            const url = URL.createObjectURL(zipContent);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${originalName}_Split.zip`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showToast('ZIP архів успішно збережено!');
        }
    } catch (error) {
        console.error('Error creating ZIP:', error);
        showToast('Помилка при створенні ZIP');
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

async function openLivePreview() {
    if (!pdfDocument) return;
    previewModal.classList.remove('hidden');
    liveTolerance.value = toleranceSlider.value;
    liveToleranceVal.textContent = toleranceSlider.value;
    livePageSelect.max = pdfDocument.numPages;
    livePageSelect.value = 1;
    runLivePreview();
}

async function runLivePreview() {
    if (!pdfDocument) return;
    liveLoading.classList.remove('hidden');
    liveStatus.textContent = '...';
    liveDetails.textContent = '';

    try {
        const pageNum = parseInt(livePageSelect.value) || 1;
        const tolerance = parseInt(liveTolerance.value);
        const page = await pdfDocument.getPage(pageNum);
        const viewport = page.getViewport({ scale: 0.5 });

        liveCanvas.width = viewport.width;
        liveCanvas.height = viewport.height;
        const ctx = liveCanvas.getContext('2d', { willReadFrequently: true });

        await page.render({ canvasContext: ctx, viewport }).promise;
        page.cleanup();

        const imageData = ctx.getImageData(0, 0, viewport.width, viewport.height);
        const data = imageData.data;
        let colorPixels = 0;
        let totalPixels = viewport.width * viewport.height;
        const colorThreshold = totalPixels * 0.0005;

        const exRect = (enableExcludeCheck && enableExcludeCheck.checked && excludeRect) ? excludeRect : null;

        for (let i = 0; i < data.length; i += 4) {
            if (exRect) {
                const px = (i / 4) % viewport.width;
                const py = Math.floor((i / 4) / viewport.width);
                const exX = exRect.x * viewport.width;
                const exY = exRect.y * viewport.height;
                const exW = exRect.w * viewport.width;
                const exH = exRect.h * viewport.height;
                if (px >= exX && px <= exX + exW && py >= exY && py <= exY + exH) continue;
            }

            const r = data[i], g = data[i + 1], b = data[i + 2];
            const maxDiff = Math.max(Math.abs(r - g), Math.abs(r - b), Math.abs(g - b));
            if (maxDiff > tolerance) {
                if ((r > 30 || g > 30 || b > 30) && (r < 240 || g < 240 || b < 240)) {
                    colorPixels++;
                    // Highlight color pixel in red on canvas for visual feedback
                    data[i] = 255;
                    data[i + 1] = 0;
                    data[i + 2] = 0;
                    data[i + 3] = 200;
                }
            }
        }

        ctx.putImageData(imageData, 0, 0);

        const isColor = colorPixels > colorThreshold;
        const percentage = ((colorPixels / totalPixels) * 100).toFixed(3);

        liveStatus.textContent = isColor ? 'Кольорова' : 'Чорно-біла';
        liveStatus.style.color = isColor ? 'var(--color-page)' : 'var(--bw-page)';
        liveDetails.textContent = `Кольорових пікселів: ${percentage}% (${colorPixels.toLocaleString()} з ${totalPixels.toLocaleString()})`;
    } catch (e) {
        console.error('Live preview error:', e);
        liveStatus.textContent = 'Помилка';
        liveDetails.textContent = '';
    } finally {
        liveLoading.classList.add('hidden');
    }
}

async function downloadImagesZip() {
    if (!pdfDocument || !originalPdfBytes) return;
    const btn = downloadImagesBtn;
    const originalText = btn.innerHTML;
    btn.innerHTML = 'Формування...';
    btn.disabled = true;

    try {
        const zip = new JSZip();
        const originalName = currentFile.name.replace('.pdf', '');

        for (const p of pageClassifications) {
            const page = await pdfDocument.getPage(p.pageNum);
            const viewport = page.getViewport({ scale: 1.5 });
            const canvas = document.createElement('canvas');
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const ctx = canvas.getContext('2d');
            await page.render({ canvasContext: ctx, viewport }).promise;
            page.cleanup();

            const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.85));
            const folder = p.type === 'color' ? 'Color' : (p.type === 'bw' ? 'BW' : 'Blank');
            zip.file(`${folder}/${originalName}_page_${p.pageNum}.jpg`, blob);
            canvas.width = 0;
            canvas.height = 0;
        }

        const zipContent = await zip.generateAsync({ type: 'blob' });
        const url = URL.createObjectURL(zipContent);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${originalName}_Images.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast('ZIP зі зображеннями збережено!');
    } catch (e) {
        console.error('Error creating images ZIP:', e);
        showToast('Помилка при створенні ZIP');
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

function showToast(message) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px)';
        toast.style.transition = 'all 0.3s ease';
        setTimeout(() => container.removeChild(toast), 300);
    }, 3000);
}

init();
