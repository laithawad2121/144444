(function () {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DEFAULT_WALL = 'assets/img/mainwall-pics/mwp-design-analytical.webp';
  const MAX_FILE_SIZE = 12 * 1024 * 1024;
  const PRINT_DURATION = prefersReducedMotion ? 80 : 4200;
  const SAFE_MARGIN_CM = 25;
  const REFERENCE_WALL_WIDTH_CM = 400;
  const REFERENCE_WALL_HEIGHT_CM = 250;

  const elements = {
    wallStage: $('#wallStage'),
    wallSurface: $('#wallSurface'),
    printSafeArea: $('#printSafeArea'),
    wallPhoto: $('#wallPhoto'),
    artwork: $('#artwork'),
    artworkText: $('#artworkText'),
    artworkImage: $('#artworkImage'),
    textInput: $('#textInput'),
    textColor: $('#textColor'),
    textColorValue: $('#textColorValue'),
    fontStyle: $('#fontStyle'),
    textModeButton: $('#textModeButton'),
    imageModeButton: $('#imageModeButton'),
    textControls: $('#textControls'),
    imageControls: $('#imageControls'),
    modeBadge: $('#modeBadge'),
    imageInput: $('#imageInput'),
    artworkDropZone: $('#artworkDropZone'),
    fileFeedback: $('#fileFeedback'),
    removeBackground: $('#removeBackground'),
    wallImageInput: $('#wallImageInput'),
    resetWallPhoto: $('#resetWallPhoto'),
    wallFileFeedback: $('#wallFileFeedback'),
    sizeRange: $('#sizeRange'),
    opacityRange: $('#opacityRange'),
    rotationRange: $('#rotationRange'),
    sizeValue: $('#sizeValue'),
    opacityValue: $('#opacityValue'),
    rotationValue: $('#rotationValue'),
    sizeReadout: $('#sizeReadout'),
    positionReadout: $('#positionReadout'),
    centerDesign: $('#centerDesign'),
    centerDesignPad: $('#centerDesignPad'),
    resetAll: $('#resetAll'),
    startPrint: $('#startPrint'),
    replayPrint: $('#replayPrint'),
    stopPrint: $('#stopPrint'),
    clearDesign: $('#clearDesign'),
    previewStatus: $('#previewStatus'),
    statusMessage: $('#statusMessage'),
    printProgressBar: $('#printProgressBar'),
    toast: $('#toast'),
    controlsCard: $('.controls-card'),
    mobileAccordionButtons: $$('[data-mobile-accordion-trigger]'),
    mobileAccordionItems: $$('.mobile-accordion__item')
  };

  const state = {
    mode: 'text',
    x: 50,
    y: 38,
    size: 48,
    opacity: 100,
    rotation: 0,
    visible: true,
    printing: false,
    originalArtwork: '',
    processedArtwork: '',
    artworkFileName: '',
    wallObjectUrl: '',
    printTimer: 0,
    progressFrame: 0,
    drag: null
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function setMessage(message, type) {
    if (!elements.statusMessage) return;
    elements.statusMessage.textContent = message;
    elements.statusMessage.classList.toggle('is-error', type === 'error');
    elements.statusMessage.classList.toggle('is-success', type === 'success');
  }

  function toast(message) {
    if (!elements.toast) return;
    elements.toast.textContent = message;
    elements.toast.classList.add('is-visible');
    clearTimeout(window.__mwpLiveToast);
    window.__mwpLiveToast = window.setTimeout(() => {
      elements.toast.classList.remove('is-visible');
    }, 2400);
  }

  function formatFileSize(bytes) {
    if (!Number.isFinite(bytes)) return '';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function validateImageFile(file, allowSvg) {
    if (!file) return 'Keine Datei ausgewählt.';
    const allowed = allowSvg
      ? ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
      : ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) return 'Dieses Dateiformat wird nicht unterstützt.';
    if (file.size <= 0) return 'Die ausgewählte Datei ist leer.';
    if (file.size > MAX_FILE_SIZE) return 'Die Datei ist größer als 12 MB.';
    return '';
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Die Datei konnte nicht gelesen werden.'));
      reader.readAsDataURL(file);
    });
  }

  function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Das Bild konnte nicht geladen werden.'));
      image.src = dataUrl;
    });
  }

  function sampleBackgroundColor(pixels, width, height) {
    const samples = [];
    const points = [
      [2, 2], [width - 3, 2], [2, height - 3], [width - 3, height - 3],
      [Math.floor(width / 2), 2], [Math.floor(width / 2), height - 3],
      [2, Math.floor(height / 2)], [width - 3, Math.floor(height / 2)]
    ];
    points.forEach(([x, y]) => {
      const index = (clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)) * 4;
      if (pixels[index + 3] > 20) samples.push([pixels[index], pixels[index + 1], pixels[index + 2]]);
    });
    if (!samples.length) return { r: 255, g: 255, b: 255 };
    samples.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
    const middle = samples[Math.floor(samples.length / 2)];
    return { r: middle[0], g: middle[1], b: middle[2] };
  }

  async function removeLightBackground(dataUrl) {
    const source = await loadImage(dataUrl);
    const naturalWidth = source.naturalWidth || source.width;
    const naturalHeight = source.naturalHeight || source.height;
    const scale = Math.min(1, 1700 / Math.max(naturalWidth, naturalHeight));
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return dataUrl;
    context.drawImage(source, 0, 0, width, height);
    const imageData = context.getImageData(0, 0, width, height);
    const pixels = imageData.data;
    const background = sampleBackgroundColor(pixels, width, height);
    const hardThreshold = 27;
    const feather = 54;

    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3] === 0) continue;
      const red = pixels[index];
      const green = pixels[index + 1];
      const blue = pixels[index + 2];
      const distance = Math.hypot(red - background.r, green - background.g, blue - background.b);
      const luminance = (red * .2126) + (green * .7152) + (blue * .0722);
      const saturation = Math.max(red, green, blue) - Math.min(red, green, blue);
      const likelyLightBackground = luminance > 232 && saturation < 34;
      const likelySampledBackground = distance < hardThreshold + feather;
      if (!likelyLightBackground && !likelySampledBackground) continue;
      const distanceAlpha = clamp((distance - hardThreshold) / feather, 0, 1);
      const lightAlpha = clamp((255 - luminance) / 25, 0, 1);
      const nextAlpha = Math.round(Math.max(distanceAlpha, lightAlpha) * 255);
      pixels[index + 3] = Math.min(pixels[index + 3], nextAlpha);
    }

    context.putImageData(imageData, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function updateModeUi() {
    const isText = state.mode === 'text';
    elements.textModeButton.classList.toggle('is-active', isText);
    elements.imageModeButton.classList.toggle('is-active', !isText);
    elements.textModeButton.setAttribute('aria-selected', String(isText));
    elements.imageModeButton.setAttribute('aria-selected', String(!isText));
    elements.textControls.classList.toggle('is-active', isText);
    elements.imageControls.classList.toggle('is-active', !isText);
    elements.textControls.hidden = !isText;
    elements.imageControls.hidden = isText;
    elements.modeBadge.textContent = isText ? 'Text' : 'Bild';
    elements.artwork.classList.toggle('artwork--text', isText);
    elements.artwork.classList.toggle('artwork--image', !isText);
    elements.artwork.classList.toggle('is-hidden', !state.visible || (!isText && !state.originalArtwork));
    reportHeight();
  }

  function setMode(mode, notify) {
    if (mode === 'image' && !state.originalArtwork) {
      elements.imageInput.click();
      if (notify) toast('Bitte zuerst ein Bild oder Logo auswählen.');
      return;
    }
    state.mode = mode;
    state.visible = true;
    updateModeUi();
    applyArtwork();
  }

  function getPrintableBounds() {
    const stageRect = elements.wallStage.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height) return null;

    let surfaceLeft = 0;
    let surfaceTop = 0;
    let surfaceWidth = stageRect.width;
    let surfaceHeight = stageRect.height * .73;

    if (elements.wallStage.classList.contains('has-custom-wall') && elements.wallSurface) {
      const surfaceRect = elements.wallSurface.getBoundingClientRect();
      surfaceLeft = surfaceRect.left - stageRect.left;
      surfaceTop = surfaceRect.top - stageRect.top;
      surfaceWidth = surfaceRect.width;
      surfaceHeight = surfaceRect.height;
    }

    const marginX = surfaceWidth * (SAFE_MARGIN_CM / REFERENCE_WALL_WIDTH_CM);
    const marginY = surfaceHeight * (SAFE_MARGIN_CM / REFERENCE_WALL_HEIGHT_CM);
    const localLeft = surfaceLeft + marginX;
    const localTop = surfaceTop + marginY;
    const localRight = surfaceLeft + surfaceWidth - marginX;
    const localBottom = surfaceTop + surfaceHeight - marginY;

    return {
      stageRect,
      localLeft,
      localTop,
      localRight,
      localBottom,
      left: stageRect.left + localLeft,
      top: stageRect.top + localTop,
      right: stageRect.left + localRight,
      bottom: stageRect.top + localBottom,
      width: Math.max(1, localRight - localLeft),
      height: Math.max(1, localBottom - localTop)
    };
  }

  function updateSafeAreaGuide(bounds) {
    if (!elements.printSafeArea || !bounds) return;
    elements.printSafeArea.style.left = `${bounds.localLeft}px`;
    elements.printSafeArea.style.top = `${bounds.localTop}px`;
    elements.printSafeArea.style.width = `${bounds.width}px`;
    elements.printSafeArea.style.height = `${bounds.height}px`;
  }

  function constrainArtworkToSafeArea() {
    const bounds = getPrintableBounds();
    updateSafeAreaGuide(bounds);
    if (!bounds || !state.visible || elements.artwork.classList.contains('is-hidden')) {
      return { moved: false, scaled: false };
    }

    const selectedScale = clamp(state.size / 48, .375, 1.708);
    elements.artwork.style.setProperty('--art-scale', selectedScale.toFixed(3));

    let artworkRect = elements.artwork.getBoundingClientRect();
    let fittedScale = selectedScale;
    let scaled = false;

    if (artworkRect.width > bounds.width || artworkRect.height > bounds.height) {
      const fitRatio = Math.min(bounds.width / Math.max(artworkRect.width, 1), bounds.height / Math.max(artworkRect.height, 1));
      fittedScale = Math.max(.08, selectedScale * fitRatio * .97);
      elements.artwork.style.setProperty('--art-scale', fittedScale.toFixed(3));
      artworkRect = elements.artwork.getBoundingClientRect();
      scaled = true;
    }

    let offsetX = 0;
    let offsetY = 0;
    if (artworkRect.left < bounds.left) offsetX += bounds.left - artworkRect.left;
    if (artworkRect.right > bounds.right) offsetX -= artworkRect.right - bounds.right;
    if (artworkRect.top < bounds.top) offsetY += bounds.top - artworkRect.top;
    if (artworkRect.bottom > bounds.bottom) offsetY -= artworkRect.bottom - bounds.bottom;

    const moved = Math.abs(offsetX) > .25 || Math.abs(offsetY) > .25;
    if (moved) {
      state.x = clamp(state.x + (offsetX / bounds.stageRect.width) * 100, 0, 100);
      state.y = clamp(state.y + (offsetY / bounds.stageRect.height) * 100, 0, 100);
      elements.artwork.style.left = `${state.x}%`;
      elements.artwork.style.top = `${state.y}%`;
    }

    elements.artwork.classList.toggle('is-safe-limited', scaled);
    return { moved, scaled };
  }

  function applyArtwork() {
    elements.artwork.style.left = `${state.x}%`;
    elements.artwork.style.top = `${state.y}%`;
    elements.artwork.style.removeProperty('width');
    elements.artwork.style.setProperty('--rotation', `${state.rotation}deg`);
    elements.artwork.style.setProperty('--art-opacity', String(state.opacity / 100));
    elements.artwork.classList.toggle('is-hidden', !state.visible || (state.mode === 'image' && !state.originalArtwork));
    elements.artwork.classList.toggle('font-serif', elements.fontStyle.value === 'serif');
    elements.artwork.classList.toggle('font-condensed', elements.fontStyle.value === 'condensed');
    elements.artworkText.textContent = elements.textInput.value.trim() || 'Main WallPrint';
    elements.artworkText.style.color = elements.textColor.value;
    elements.textColorValue.textContent = elements.textColor.value.toUpperCase();

    const constraint = constrainArtworkToSafeArea();
    elements.sizeValue.textContent = `${state.size} %`;
    elements.opacityValue.textContent = `${state.opacity} %`;
    elements.rotationValue.textContent = `${state.rotation}°`;
    elements.sizeReadout.textContent = constraint.scaled ? `Größe ${state.size} % · begrenzt` : `Größe ${state.size} %`;
    elements.positionReadout.textContent = `Position ${Math.round(state.x)} / ${Math.round(state.y)}`;
  }

  function moveArtwork(deltaX, deltaY) {
    state.x = clamp(state.x + deltaX, 0, 100);
    state.y = clamp(state.y + deltaY, 0, 100);
    state.visible = true;
    elements.wallStage.classList.add('has-interacted');
    applyArtwork();
  }

  function centerArtwork() {
    const bounds = getPrintableBounds();
    if (bounds) {
      state.x = ((bounds.localLeft + bounds.localRight) / 2 / bounds.stageRect.width) * 100;
      state.y = ((bounds.localTop + bounds.localBottom) / 2 / bounds.stageRect.height) * 100;
    } else {
      state.x = 50;
      state.y = 38;
    }
    state.visible = true;
    elements.wallStage.classList.add('has-interacted');
    applyArtwork();
  }

  function stopPrint(reason) {
    clearTimeout(state.printTimer);
    cancelAnimationFrame(state.progressFrame);
    state.printing = false;
    elements.wallStage.classList.remove('is-printing');
    elements.startPrint.disabled = false;
    elements.replayPrint.disabled = false;
    elements.stopPrint.disabled = true;
    elements.printProgressBar.style.width = '0%';
    elements.previewStatus.textContent = 'Vorschau bereit';
    if (reason) setMessage(reason);
  }

  function runProgress(startTime) {
    const elapsed = performance.now() - startTime;
    const progress = clamp(elapsed / PRINT_DURATION, 0, 1);
    elements.printProgressBar.style.width = `${Math.round(progress * 100)}%`;
    elements.previewStatus.textContent = `Drucksimulation ${Math.round(progress * 100)} %`;
    if (progress < 1 && state.printing) {
      state.progressFrame = requestAnimationFrame(() => runProgress(startTime));
    }
  }

  function startPrint() {
    if (state.printing) return;
    if (!state.visible || (state.mode === 'image' && !state.originalArtwork)) {
      setMessage('Bitte zuerst ein Motiv eingeben oder hochladen.', 'error');
      toast('Kein Motiv ausgewählt.');
      return;
    }
    applyArtwork();
    state.printing = true;
    elements.startPrint.disabled = true;
    elements.replayPrint.disabled = true;
    elements.stopPrint.disabled = false;
    elements.wallStage.classList.remove('is-printing');
    void elements.wallStage.offsetWidth;
    elements.wallStage.classList.add('is-printing', 'has-interacted');
    elements.printProgressBar.style.width = '0%';
    setMessage('Die Drucksimulation läuft. Sie können sie jederzeit stoppen.');
    const startedAt = performance.now();
    state.progressFrame = requestAnimationFrame(() => runProgress(startedAt));
    state.printTimer = window.setTimeout(() => {
      state.printing = false;
      elements.wallStage.classList.remove('is-printing');
      elements.startPrint.disabled = false;
      elements.replayPrint.disabled = false;
      elements.stopPrint.disabled = true;
      elements.printProgressBar.style.width = '100%';
      elements.previewStatus.textContent = 'Drucksimulation abgeschlossen';
      setMessage('Die Vorschau wurde vollständig simuliert.', 'success');
      toast('Drucksimulation abgeschlossen.');
      window.setTimeout(() => {
        if (!state.printing) elements.printProgressBar.style.width = '0%';
      }, 900);
    }, PRINT_DURATION + 40);
  }

  async function refreshProcessedArtwork() {
    if (!state.originalArtwork) return;
    elements.fileFeedback.textContent = 'Motiv wird vorbereitet …';
    elements.fileFeedback.className = 'file-feedback';
    try {
      state.processedArtwork = elements.removeBackground.checked
        ? await removeLightBackground(state.originalArtwork)
        : state.originalArtwork;
      elements.artworkImage.src = state.processedArtwork;
      elements.fileFeedback.textContent = `${state.artworkFileName} · bereit`;
      elements.fileFeedback.className = 'file-feedback is-success';
      state.mode = 'image';
      state.visible = true;
      updateModeUi();
      applyArtwork();
      setMessage('Das Motiv ist bereit und kann auf der Wand positioniert werden.', 'success');
      reportHeight();
    } catch (error) {
      state.processedArtwork = state.originalArtwork;
      elements.artworkImage.src = state.originalArtwork;
      elements.fileFeedback.textContent = 'Der Hintergrund konnte nicht entfernt werden. Das Originalbild wird verwendet.';
      elements.fileFeedback.className = 'file-feedback is-error';
      state.mode = 'image';
      state.visible = true;
      updateModeUi();
      applyArtwork();
    }
  }

  async function handleArtworkFile(file) {
    const error = validateImageFile(file, true);
    if (error) {
      elements.fileFeedback.textContent = error;
      elements.fileFeedback.className = 'file-feedback is-error';
      setMessage(error, 'error');
      return;
    }
    stopPrint();
    elements.fileFeedback.textContent = 'Datei wird geladen …';
    elements.fileFeedback.className = 'file-feedback';
    try {
      state.originalArtwork = await readFileAsDataUrl(file);
      state.artworkFileName = `${file.name} · ${formatFileSize(file.size)}`;
      await refreshProcessedArtwork();
      toast('Motiv wurde geladen.');
    } catch (readError) {
      elements.fileFeedback.textContent = readError.message || 'Die Datei konnte nicht geladen werden.';
      elements.fileFeedback.className = 'file-feedback is-error';
      setMessage(elements.fileFeedback.textContent, 'error');
    }
  }

  async function handleWallFile(file) {
    const error = validateImageFile(file, false);
    if (error) {
      elements.wallFileFeedback.textContent = error;
      elements.wallFileFeedback.className = 'field-note is-error';
      return;
    }
    try {
      if (state.wallObjectUrl) URL.revokeObjectURL(state.wallObjectUrl);
      state.wallObjectUrl = URL.createObjectURL(file);
      elements.wallPhoto.src = state.wallObjectUrl;
      elements.wallStage.classList.add('has-custom-wall');
      elements.wallFileFeedback.textContent = `${file.name} · ${formatFileSize(file.size)}`;
      elements.wallFileFeedback.className = 'field-note is-success';
      state.x = 50;
      state.y = 41;
      applyArtwork();
      toast('Eigenes Wandfoto wurde eingesetzt.');
    } catch (errorValue) {
      elements.wallFileFeedback.textContent = 'Das Wandfoto konnte nicht geladen werden.';
      elements.wallFileFeedback.className = 'field-note is-error';
    }
  }

  function resetWallPhoto() {
    if (state.wallObjectUrl) URL.revokeObjectURL(state.wallObjectUrl);
    state.wallObjectUrl = '';
    elements.wallPhoto.src = DEFAULT_WALL;
    elements.wallImageInput.value = '';
    elements.wallStage.classList.remove('has-custom-wall');
    elements.wallFileFeedback.textContent = '';
    centerArtwork();
  }

  function clearDesign() {
    stopPrint();
    state.visible = false;
    elements.artwork.classList.add('is-hidden');
    setMessage('Das Motiv wurde aus der Vorschau entfernt. Eingabe oder Upload bleiben erhalten.');
    elements.previewStatus.textContent = 'Kein Motiv sichtbar';
  }

  function resetAll() {
    stopPrint();
    state.mode = 'text';
    state.x = 50;
    state.y = 38;
    state.size = 48;
    state.opacity = 100;
    state.rotation = 0;
    state.visible = true;
    state.originalArtwork = '';
    state.processedArtwork = '';
    state.artworkFileName = '';
    elements.textInput.value = 'Main WallPrint';
    elements.textColor.value = '#f4f4f2';
    elements.fontStyle.value = 'sans';
    elements.imageInput.value = '';
    elements.artworkImage.removeAttribute('src');
    elements.removeBackground.checked = true;
    elements.sizeRange.value = '48';
    elements.opacityRange.value = '100';
    elements.rotationRange.value = '0';
    elements.fileFeedback.textContent = '';
    elements.fileFeedback.className = 'file-feedback';
    elements.wallStage.classList.remove('has-interacted');
    resetWallPhoto();
    updateModeUi();
    applyArtwork();
    elements.previewStatus.textContent = 'Vorschau bereit';
    setMessage('Motiv innerhalb der markierten Fläche einstellen. Der Randabstand von 25 cm wird automatisch eingehalten.');
    toast('Live-Test wurde zurückgesetzt.');
  }

  function initDrag() {
    elements.artwork.addEventListener('pointerdown', (event) => {
      if (state.printing || !state.visible) return;
      event.preventDefault();
      elements.artwork.setPointerCapture(event.pointerId);
      state.drag = { pointerId: event.pointerId };
      elements.wallStage.classList.add('has-interacted');
    });

    elements.artwork.addEventListener('pointermove', (event) => {
      if (!state.drag || state.drag.pointerId !== event.pointerId) return;
      const rect = elements.wallStage.getBoundingClientRect();
      state.x = clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100);
      state.y = clamp(((event.clientY - rect.top) / rect.height) * 100, 0, 100);
      applyArtwork();
    });

    function finishDrag(event) {
      if (!state.drag || state.drag.pointerId !== event.pointerId) return;
      state.drag = null;
      try { elements.artwork.releasePointerCapture(event.pointerId); } catch (error) { /* no-op */ }
    }

    elements.artwork.addEventListener('pointerup', finishDrag);
    elements.artwork.addEventListener('pointercancel', finishDrag);
  }

  function initEvents() {
    elements.textModeButton.addEventListener('click', () => setMode('text'));
    elements.imageModeButton.addEventListener('click', () => setMode('image', true));

    elements.textInput.addEventListener('input', () => {
      state.mode = 'text';
      state.visible = true;
      updateModeUi();
      applyArtwork();
    });
    elements.textColor.addEventListener('input', applyArtwork);
    elements.fontStyle.addEventListener('change', applyArtwork);

    elements.imageInput.addEventListener('change', () => {
      const file = elements.imageInput.files && elements.imageInput.files[0];
      if (file) handleArtworkFile(file);
    });

    ['dragenter', 'dragover'].forEach((type) => {
      elements.artworkDropZone.addEventListener(type, (event) => {
        event.preventDefault();
        elements.artworkDropZone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((type) => {
      elements.artworkDropZone.addEventListener(type, (event) => {
        event.preventDefault();
        elements.artworkDropZone.classList.remove('is-dragover');
      });
    });
    elements.artworkDropZone.addEventListener('drop', (event) => {
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) handleArtworkFile(file);
    });

    elements.removeBackground.addEventListener('change', refreshProcessedArtwork);
    elements.wallImageInput.addEventListener('change', () => {
      const file = elements.wallImageInput.files && elements.wallImageInput.files[0];
      if (file) handleWallFile(file);
    });
    elements.resetWallPhoto.addEventListener('click', resetWallPhoto);

    elements.sizeRange.addEventListener('input', () => {
      state.size = clamp(Number(elements.sizeRange.value) || 48, 18, 82);
      state.visible = true;
      applyArtwork();
    });
    elements.opacityRange.addEventListener('input', () => {
      state.opacity = clamp(Number(elements.opacityRange.value) || 100, 20, 100);
      applyArtwork();
    });
    elements.rotationRange.addEventListener('input', () => {
      state.rotation = clamp(Number(elements.rotationRange.value) || 0, -15, 15);
      applyArtwork();
    });

    $$('[data-move-x], [data-move-y]').forEach((button) => {
      button.addEventListener('click', () => {
        moveArtwork(Number(button.dataset.moveX) || 0, Number(button.dataset.moveY) || 0);
      });
    });

    elements.centerDesign.addEventListener('click', centerArtwork);
    elements.centerDesignPad.addEventListener('click', centerArtwork);
    elements.resetAll.addEventListener('click', resetAll);
    elements.startPrint.addEventListener('click', startPrint);
    elements.replayPrint.addEventListener('click', startPrint);
    elements.stopPrint.addEventListener('click', () => stopPrint('Die Drucksimulation wurde gestoppt.'));
    elements.clearDesign.addEventListener('click', clearDesign);

    window.addEventListener('resize', applyArtwork, { passive: true });

    elements.wallStage.addEventListener('keydown', (event) => {
      const moves = {
        ArrowUp: [0, -2],
        ArrowDown: [0, 2],
        ArrowLeft: [-2, 0],
        ArrowRight: [2, 0]
      };
      if (!moves[event.key]) return;
      event.preventDefault();
      moveArtwork(...moves[event.key]);
    });
  }

  let lastReportedHeight = 0;
  let heightFrame = 0;
  function reportHeight() {
    cancelAnimationFrame(heightFrame);
    heightFrame = requestAnimationFrame(() => {
      const height = Math.ceil(Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight,
        document.documentElement.offsetHeight,
        document.body.offsetHeight
      ));
      if (Math.abs(height - lastReportedHeight) < 2) return;
      lastReportedHeight = height;
      if (window.parent !== window) {
        window.parent.postMessage({ type: 'mwp-live-test-height', height }, '*');
      }
    });
  }

  function initHeightReporting() {
    window.addEventListener('load', reportHeight, { once: true });
    window.addEventListener('resize', reportHeight, { passive: true });
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(reportHeight);
      observer.observe(document.documentElement);
      observer.observe(document.body);
    } else {
      window.setInterval(reportHeight, 1000);
    }
    window.setTimeout(reportHeight, 100);
    window.setTimeout(reportHeight, 500);
    window.setTimeout(reportHeight, 1200);
  }

  function initMobileAccordion() {
    if (!elements.controlsCard || !elements.mobileAccordionButtons.length) return;

    function setOpenItem(nextKey, allowClose) {
      const nextItem = elements.mobileAccordionItems.find((item) => item.dataset.mobileAccordionItem === nextKey);
      if (!nextItem) return;

      const wasOpen = nextItem.classList.contains('is-open');
      const shouldOpen = allowClose ? !wasOpen : true;

      elements.mobileAccordionItems.forEach((item) => {
        const open = item === nextItem && shouldOpen;
        item.classList.toggle('is-open', open);
        const trigger = item.querySelector('[data-mobile-accordion-trigger]');
        const content = item.querySelector('.mobile-accordion__content');
        if (trigger) trigger.setAttribute('aria-expanded', String(open));
        if (content) {
          content.setAttribute('aria-hidden', String(!open));
          if ('inert' in content) content.inert = !open;
        }
      });

      reportHeight();
      window.setTimeout(reportHeight, 360);
    }

    document.documentElement.classList.add('mobile-accordion-ready', 'desktop-accordion-ready');

    const current = elements.mobileAccordionItems.find((item) => item.classList.contains('is-open'));
    setOpenItem(current ? current.dataset.mobileAccordionItem : 'motiv', false);

    elements.mobileAccordionButtons.forEach((button) => {
      button.addEventListener('click', () => {
        setOpenItem(button.dataset.mobileAccordionTrigger, true);
      });
    });
  }

  function init() {
    if (!elements.wallStage || !elements.artwork) return;
    initEvents();
    initDrag();
    updateModeUi();
    applyArtwork();
    initMobileAccordion();
    initHeightReporting();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
