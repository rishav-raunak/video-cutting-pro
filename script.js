// Use toBlobURL for CORS-safe FFmpeg core loading
const { FFmpeg } = window.FFmpeg;
const { toBlobURL } = window.FFmpegUtil;

const ffmpeg = new FFmpeg();
const coreBaseURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd';

let progressListener = null;

async function initFFmpeg() {
  try {
    console.log('[FFmpeg] Starting initialization...');

    // Use toBlobURL to wrap core assets for CORS safety
    const coreURL = await toBlobURL(`${coreBaseURL}/ffmpeg-core.js`, 'text/javascript');
    const wasmURL = await toBlobURL(`${coreBaseURL}/ffmpeg-core.wasm`, 'application/wasm');

    console.log('[FFmpeg] Blob URLs created successfully');
    console.log('[FFmpeg] Core URL:', coreURL);
    console.log('[FFmpeg] WASM URL:', wasmURL);

    await ffmpeg.load({
      coreURL,
      wasmURL
    });

    window.ffmpegLoaded = true;
    console.log('[FFmpeg] Successfully loaded and initialized');
  } catch (error) {
    console.error('[FFmpeg] Initialization failed:', error);
    console.error('[FFmpeg] Error message:', error.message);
    console.error('[FFmpeg] Error stack:', error.stack);
    
    alert(
      'FFmpeg failed to initialize.\n\n' +
      'Error: ' + error.message + '\n\n' +
      'Please ensure:\n' +
      '1. The site is served with COOP/COEP headers\n' +
      '2. Your browser supports SharedArrayBuffer\n' +
      '3. Check the browser console for details'
    );
    
    throw error;
  }
}

function formatDuration(totalSeconds) {
  const safeSeconds = Math.floor(totalSeconds || 0);
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

document.addEventListener('DOMContentLoaded', () => {
  console.log('[App] DOM loaded, initializing...');
  const videoInput = document.getElementById('videoInput');
  const videoPreviewWrap = document.getElementById('videoPreviewWrap');
  const videoPreview = document.getElementById('videoPreview');
  const videoDuration = document.getElementById('videoDuration');
  const videoError = document.getElementById('videoError');
  const securityWarning = document.getElementById('securityWarning');
  const segmentDurationSelect = document.getElementById('segmentDuration');
  const resolutionSelect = document.getElementById('resolutionSelect');
  const processVideoButton = document.getElementById('processVideoButton');
  const processButtonSpinner = document.getElementById('processButtonSpinner');
  const processButtonLabel = document.getElementById('processButtonLabel');
  const processingStatusText = document.getElementById('processingStatusText');
  const processingProgressBar = document.getElementById('processingProgressBar');
  const resultsContainer = document.getElementById('resultsContainer');
  const clipResultsGrid = document.getElementById('clipResultsGrid');
  const totalSizeSummary = document.getElementById('totalSizeSummary');
  const downloadAllButton = document.getElementById('downloadAllButton');
  const newProjectButton = document.getElementById('newProjectButton');

  let currentObjectUrl = null;
  let selectedVideoFile = null;
  let uploadedVideoDurationSeconds = 0;
  let selectedSegmentDurationSeconds = Number(segmentDurationSelect.value);
  let selectedResolution = resolutionSelect.value;
  let generatedVideoBlobs = [];
  let generatedClipUrls = [];
  let generatedClipDownloadNames = [];
  let generatedClipFileNames = [];
  let isProcessing = false;
  let currentClipIndex = 0;
  let totalClips = 0;

  function setProcessEnabled(isEnabled) {
    processVideoButton.disabled = !isEnabled || isProcessing;
  }

  function setProcessingState(loading) {
    isProcessing = loading;
    processVideoButton.disabled = loading || !selectedVideoFile || !uploadedVideoDurationSeconds;
    processButtonSpinner.classList.toggle('hidden', !loading);
    processButtonLabel.textContent = loading ? 'Processing...' : 'Process Video';
  }

  function setProgress(percent) {
    const clampedPercent = Math.max(0, Math.min(100, percent));
    processingProgressBar.style.width = `${clampedPercent}%`;
  }

  function setStatusText(message) {
    processingStatusText.textContent = message;
  }

  function showError(message) {
    videoError.textContent = message;
    videoError.classList.remove('hidden');
  }

  function clearError() {
    videoError.textContent = '';
    videoError.classList.add('hidden');
  }

  function releaseCurrentObjectUrl() {
    if (currentObjectUrl) {
      URL.revokeObjectURL(currentObjectUrl);
      currentObjectUrl = null;
    }
  }

  function resetPreview() {
    videoPreviewWrap.classList.add('hidden');
    videoPreview.removeAttribute('src');
    videoPreview.load();
    videoDuration.textContent = 'Duration: --:--';
  }

  function clearGeneratedClips() {
    generatedClipUrls.forEach((clipUrl) => {
      URL.revokeObjectURL(clipUrl);
    });

    generatedVideoBlobs = [];
    generatedClipUrls = [];
    generatedClipDownloadNames = [];
    clipResultsGrid.innerHTML = '';
    resultsContainer.classList.add('hidden');
    downloadAllButton.classList.add('hidden');
    totalSizeSummary.textContent = 'Total size: 0 MB';
  }

  async function clearFFmpegMemory() {
    const fileNamesToDelete = ['input.mp4', ...generatedClipFileNames];

    for (const fileName of fileNamesToDelete) {
      try {
        await ffmpeg.deleteFile(fileName);
      } catch (error) {
        console.warn(`[FFmpeg] Unable to delete ${fileName} from memory:`, error);
      }
    }

    generatedClipFileNames = [];
  }

  function displayGeneratedClips(clipBlobs) {
    clearGeneratedClips();

    let totalSizeBytes = 0;

    clipBlobs.forEach((blob, index) => {
      const clipUrl = URL.createObjectURL(blob);
      const downloadName = `clip_${index + 1}.mp4`;

      generatedClipUrls.push(clipUrl);
      generatedClipDownloadNames.push(downloadName);
      totalSizeBytes += blob.size;

      const clipCard = document.createElement('article');
      clipCard.className = 'rounded-2xl border border-slate-700 bg-slate-900/80 p-4';

      const preview = document.createElement('video');
      preview.className = 'clip-preview h-40 w-full rounded-xl object-cover';
      preview.src = clipUrl;
      preview.controls = true;
      preview.preload = 'metadata';

      const footer = document.createElement('div');
      footer.className = 'mt-4 flex items-center justify-between gap-3';

      const clipLabel = document.createElement('p');
      clipLabel.className = 'text-sm font-medium text-slate-200';
      clipLabel.textContent = `Clip ${index + 1}`;

      const downloadButton = document.createElement('a');
      downloadButton.href = clipUrl;
      downloadButton.download = downloadName;
      downloadButton.className = 'inline-flex items-center justify-center rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-400';
      downloadButton.textContent = 'Download';

      footer.append(clipLabel, downloadButton);
      clipCard.append(preview, footer);
      clipResultsGrid.appendChild(clipCard);
    });

    totalSizeSummary.textContent = `Total size: ${(totalSizeBytes / (1024 * 1024)).toFixed(2)} MB`;
    downloadAllButton.classList.remove('hidden');
    resultsContainer.classList.remove('hidden');
  }

  function triggerDownload(fileUrl, fileName) {
    const temporaryLink = document.createElement('a');
    temporaryLink.href = fileUrl;
    temporaryLink.download = fileName;
    temporaryLink.style.display = 'none';
    document.body.appendChild(temporaryLink);
    temporaryLink.click();
    temporaryLink.remove();
  }

  function downloadAllClips() {
    generatedClipUrls.forEach((clipUrl, index) => {
      const fileName = generatedClipDownloadNames[index] || `clip_${index + 1}.mp4`;
      triggerDownload(clipUrl, fileName);
    });
  }

  async function resetNewProject() {
    try {
      await clearFFmpegMemory();

      clearGeneratedClips();
      clearError();
      resetPreview();
      releaseCurrentObjectUrl();
      videoInput.value = '';
      segmentDurationSelect.value = '10';
      resolutionSelect.value = 'original';
      selectedSegmentDurationSeconds = Number(segmentDurationSelect.value);
      selectedResolution = resolutionSelect.value;
      selectedVideoFile = null;
      uploadedVideoDurationSeconds = 0;
      totalClips = 0;
      currentClipIndex = 0;
      setProgress(0);
      setStatusText('Waiting for a valid video...');
      setProcessEnabled(false);
      setProcessingState(false);

      console.log('[App] Project reset successfully');
    } catch (error) {
      console.error('[App] Failed to reset project:', error);
      alert('Unable to start a new project. Please refresh the page and try again.');
    }
  }

  function runHealthCheck() {
    if (self.crossOriginIsolated) {
      console.log('[App] Cross-origin isolation verified');
      securityWarning.textContent = '';
      securityWarning.classList.add('hidden');
      return true;
    }

    console.warn('[App] Cross-origin isolation NOT detected');
    securityWarning.textContent = 'Security headers not detected. FFmpeg will not work.';
    securityWarning.classList.remove('hidden');
    return false;
  }

  async function processVideo() {
    if (!selectedVideoFile || !uploadedVideoDurationSeconds) {
      showError('Please upload a valid MP4 file before processing.');
      return;
    }

    let totalSegments = 0;

    try {
      console.log('[App] Starting video processing...');

      await clearFFmpegMemory();
      clearGeneratedClips();
      generatedVideoBlobs = [];
      generatedClipFileNames = [];
      setProcessingState(true);
      setProgress(0);
      setStatusText('Preparing video...');

      const inputFileName = 'input.mp4';
      const inputData = new Uint8Array(await selectedVideoFile.arrayBuffer());

      console.log('[FFmpeg] Writing input file:', inputFileName, 'Size:', inputData.length);
      await ffmpeg.writeFile(inputFileName, inputData);

      const totalDuration = Math.ceil(uploadedVideoDurationSeconds);
      const segmentDuration = Math.max(1, Number(selectedSegmentDurationSeconds) || 1);
      totalSegments = Math.ceil(totalDuration / segmentDuration);
      totalClips = totalSegments;
      const isOriginalResolution = selectedResolution === 'original';
      const targetHeight = isOriginalResolution ? null : Number(selectedResolution);

      console.log('[App] Processing:', totalSegments, 'segments of', segmentDuration, 's each');

      if (progressListener) {
        try {
          ffmpeg.off('progress', progressListener);
        } catch (error) {
          console.warn('[FFmpeg] Unable to remove previous progress listener', error);
        }
      }

      progressListener = ({ progress }) => {
        if (!totalClips) {
          return;
        }

        const percentage = (((currentClipIndex - 1) + progress) / totalClips) * 100;
        setProgress(percentage);
      };

      ffmpeg.on('progress', progressListener);

      for (let segmentIndex = 0; segmentIndex < totalSegments; segmentIndex += 1) {
        currentClipIndex = segmentIndex + 1;
        const startTime = segmentIndex * segmentDuration;
        const endTime = Math.min(startTime + segmentDuration, totalDuration);
        const actualDuration = endTime - startTime;
        const outputFileName = `segment_${segmentIndex + 1}.mp4`;
        const ffmpegArgs = ['-ss', String(startTime), '-i', inputFileName, '-t', String(actualDuration)];

        setStatusText(`${isOriginalResolution ? 'Processing' : 'Encoding'} Clip ${currentClipIndex} of ${totalSegments}...`);

        if (isOriginalResolution) {
          ffmpegArgs.push('-c', 'copy');
        } else {
          ffmpegArgs.push('-vf', `scale=-2:${targetHeight}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'copy');
        }

        ffmpegArgs.push(outputFileName);
        generatedClipFileNames.push(outputFileName);

        console.log('[FFmpeg] Executing:', ffmpegArgs.join(' '));
        await ffmpeg.exec(ffmpegArgs);

        const outputData = await ffmpeg.readFile(outputFileName);
        const outputBlob = new Blob([outputData], { type: 'video/mp4' });

        console.log('[FFmpeg] Clip', currentClipIndex, 'size:', outputBlob.size, 'bytes');
        generatedVideoBlobs.push(outputBlob);
      }

      setStatusText('Finalizing...');
      setProgress(100);
      displayGeneratedClips(generatedVideoBlobs);
      console.log('[App] Processing complete. Generated', generatedVideoBlobs.length, 'clips');
    } catch (error) {
      console.error('[App] Video processing failed:', error);
      console.error('[App] Error message:', error.message);
      console.error('[App] Error stack:', error.stack);

      showError('Video processing failed. Please check browser support and deployment headers.');
      alert('Video processing failed.\n\nError: ' + error.message + '\n\nIf this is a supported browser, confirm that the site is served with COOP/COEP headers.');
      setStatusText('Processing failed.');
    } finally {
      setProcessingState(false);

      if (progressListener) {
        try {
          ffmpeg.off('progress', progressListener);
        } catch (error) {
          console.warn('[FFmpeg] Unable to remove progress listener', error);
        }

        progressListener = null;
      }
    }
  }

  segmentDurationSelect.addEventListener('change', () => {
    selectedSegmentDurationSeconds = Number(segmentDurationSelect.value);
    console.log('[App] Segment duration changed to:', selectedSegmentDurationSeconds, 's');
  });

  resolutionSelect.addEventListener('change', () => {
    selectedResolution = resolutionSelect.value;
    console.log('[App] Resolution changed to:', selectedResolution);
  });

  videoInput.addEventListener('change', () => {
    const file = videoInput.files && videoInput.files[0];

    clearError();
    resetPreview();
    releaseCurrentObjectUrl();
    clearGeneratedClips();
    setProcessEnabled(false);
    setProgress(0);
    setStatusText('Waiting for a valid video...');
    selectedVideoFile = null;
    uploadedVideoDurationSeconds = 0;

    if (!file) {
      return;
    }

    const isMp4 = file.type === 'video/mp4' || file.name.toLowerCase().endsWith('.mp4');

    if (!isMp4) {
      showError('Only MP4 files are allowed.');
      videoInput.value = '';
      releaseCurrentObjectUrl();
      setProcessEnabled(false);
      console.warn('[App] Non-MP4 file rejected:', file.name);
      return;
    }

    console.log('[App] MP4 file selected:', file.name, 'Size:', file.size, 'bytes');

    currentObjectUrl = URL.createObjectURL(file);
    videoPreview.src = currentObjectUrl;

    videoPreview.onloadedmetadata = () => {
      const durationSeconds = videoPreview.duration;

      if (durationSeconds > 3600) {
        showError('This video is longer than 60 minutes. Please upload a shorter MP4 file.');
        videoInput.value = '';
        resetPreview();
        releaseCurrentObjectUrl();
        setProcessEnabled(false);
        console.warn('[App] Video duration exceeds 60 minutes:', durationSeconds, 's');

        return;
      }

      selectedVideoFile = file;
      uploadedVideoDurationSeconds = durationSeconds;
      videoDuration.textContent = `Duration: ${formatDuration(durationSeconds)}`;
      videoPreviewWrap.classList.remove('hidden');
      setProcessEnabled(true);

      console.log('[App] Video metadata loaded. Duration:', durationSeconds, 's');
    };

    videoPreview.onerror = () => {
      showError('Could not read the selected video file. Please try another MP4.');
      videoInput.value = '';
      resetPreview();
      releaseCurrentObjectUrl();
      setProcessEnabled(false);
      console.error('[App] Failed to load video preview');
    };
  });

  downloadAllButton.addEventListener('click', () => {
    console.log('[App] Downloading', generatedClipUrls.length, 'clips');
    downloadAllClips();
  });

  newProjectButton.addEventListener('click', () => {
    console.log('[App] Starting new project');
    resetNewProject().catch((error) => {
      console.error('[App] Failed to reset project', error);
      alert('Unable to start a new project. Please refresh the page and try again.');
    });
  });

  processVideoButton.addEventListener('click', () => {
    console.log('[App] Process button clicked');
    processVideo().catch((error) => {
      console.error('[App] Process video threw uncaught error:', error);
      showError('Video processing failed.');
      setStatusText('Processing failed.');
      setProcessingState(false);
    });
  });

  // Health check and FFmpeg initialization
  if (runHealthCheck()) {
    console.log('[App] Running FFmpeg initialization...');
    initFFmpeg().catch((error) => {
      console.error('[App] FFmpeg init failed in startup:', error);
    });
  } else {
    console.error('[App] Health check failed - cross-origin isolation missing');
  }
});