"use client";

import {
  ChangeEvent,
  DragEvent,
  KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  CANVAS_BACKGROUND,
  CANVAS_FALLBACK_TEXT,
  computeGridMetrics,
  DEFAULT_OPTIONS,
  formatKanjiTextOutput,
  KanjicizeOptions,
  renderImageDataToKanjiCanvas,
  sampleSourceFrame,
} from "@/lib/kanjicize";
import {
  createSampleImageDataUrl,
  SAMPLE_IMAGES,
  startProceduralDemoStream,
} from "@/lib/samples";
import { ControlSidebar } from "./ControlSidebar";

type ModeId = "webcam" | "video" | "image";
type FacingMode = "user" | "environment";

interface ModeTab {
  id: ModeId;
  number: string;
  label: string;
  shortDesc: string;
}

const MODE_TABS: readonly ModeTab[] = [
  {
    id: "webcam",
    number: "01",
    label: "Live Webcam",
    shortDesc: "Real-time browser camera stream",
  },
  {
    id: "video",
    number: "02",
    label: "Video Upload",
    shortDesc: "Convert MP4, WebM, MOV, or demo loop",
  },
  {
    id: "image",
    number: "03",
    label: "Image Upload",
    shortDesc: "Upload, drop, paste, or try samples",
  },
];

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

async function requestCameraStream(
  facing: FacingMode,
  deviceId?: string
): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = deviceId
    ? [
        {
          video: {
            deviceId: { exact: deviceId },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        { video: { deviceId: { exact: deviceId } }, audio: false },
        { video: { facingMode: facing }, audio: false },
        { video: true, audio: false },
      ]
    : [
        {
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        { video: { facingMode: facing }, audio: false },
        { video: true, audio: false },
      ];

  let lastError: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        throw err;
      }
    }
  }
  throw lastError ?? new Error("Unable to acquire camera stream.");
}

const subscribeNoop = () => () => {};
const getIsSecureContext = () =>
  typeof window === "undefined" ? true : window.isSecureContext;
const getServerIsSecureContext = () => true;

export function KanjicizeStudio() {
  const baseId = useId();
  const isSecureContext = useSyncExternalStore(
    subscribeNoop,
    getIsSecureContext,
    getServerIsSecureContext
  );
  const [activeMode, setActiveMode] = useState<ModeId>("webcam");
  const [options, setOptions] = useState<KanjicizeOptions>(DEFAULT_OPTIONS);
  const [showOriginal, setShowOriginal] = useState(false);
  const [gridInfo, setGridInfo] = useState<{ cols: number; rows: number } | null>(
    null
  );
  const [statusMessage, setStatusMessage] = useState("");
  const [fps, setFps] = useState<number>(0);

  // Webcam state
  const [webcamActive, setWebcamActive] = useState(false);
  const [webcamPaused, setWebcamPaused] = useState(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<FacingMode>("user");
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");

  // Video state
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoName, setVideoName] = useState<string>("");
  const [isDemoVideo, setIsDemoVideo] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoLoop, setVideoLoop] = useState(true);
  const [videoMuted, setVideoMuted] = useState(true);
  const [videoRate, setVideoRate] = useState(1);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoDragOver, setVideoDragOver] = useState(false);

  // Image state
  const [imageUrl, setImageUrl] = useState<string>(() =>
    createSampleImageDataUrl("fuji-sunrise")
  );
  const [imageName, setImageName] = useState<string>("Mt. Fuji Sunrise");
  const [selectedSampleId, setSelectedSampleId] = useState<string>("fuji-sunrise");
  const [imageDragOver, setImageDragOver] = useState(false);

  // Refs for zero-allocation rendering loop
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const outputCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const samplerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const uploadVideoRef = useRef<HTMLVideoElement | null>(null);
  const imageElRef = useRef<HTMLImageElement | null>(null);
  const mobileCaptureInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const tabRefs = useRef<Record<ModeId, HTMLButtonElement | null>>({
    webcam: null,
    video: null,
    image: null,
  });

  const webcamStreamRef = useRef<MediaStream | null>(null);
  const demoStreamCleanupRef = useRef<(() => void) | null>(null);
  const uploadedVideoUrlRef = useRef<string | null>(null);
  const uploadedImageUrlRef = useRef<string | null>(null);
  const lastSampledRef = useRef<{
    imageData: ImageData;
    cols: number;
    rows: number;
  } | null>(null);

  const announce = useCallback((msg: string) => {
    setStatusMessage(msg);
  }, []);

  const getSamplerCanvas = useCallback((): HTMLCanvasElement => {
    if (!samplerCanvasRef.current) {
      samplerCanvasRef.current = document.createElement("canvas");
    }
    return samplerCanvasRef.current;
  }, []);

  const renderSingleSource = useCallback(
    (
      source: CanvasImageSource,
      srcW: number,
      srcH: number,
      opts: KanjicizeOptions
    ) => {
      const outputCanvas = outputCanvasRef.current;
      if (!outputCanvas || srcW <= 0 || srcH <= 0) return;

      const metrics = computeGridMetrics(srcW, srcH, opts, 1080);
      const sampler = getSamplerCanvas();
      const imageData = sampleSourceFrame(
        source,
        srcW,
        srcH,
        metrics.cols,
        metrics.rows,
        sampler,
        opts.mirror
      );
      if (!imageData) return;

      lastSampledRef.current = {
        imageData,
        cols: metrics.cols,
        rows: metrics.rows,
      };
      renderImageDataToKanjiCanvas(imageData, outputCanvas, metrics, opts);
      setGridInfo((prev) =>
        prev && prev.cols === metrics.cols && prev.rows === metrics.rows
          ? prev
          : { cols: metrics.cols, rows: metrics.rows }
      );
    },
    [getSamplerCanvas]
  );

  // Stop webcam helper
  const stopWebcam = useCallback(() => {
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach((t) => t.stop());
      webcamStreamRef.current = null;
    }
    if (webcamVideoRef.current) {
      webcamVideoRef.current.srcObject = null;
    }
    setWebcamActive(false);
    setWebcamPaused(false);
    setFps(0);
  }, []);

  // Stop demo stream helper
  const stopDemoStream = useCallback(() => {
    if (demoStreamCleanupRef.current) {
      demoStreamCleanupRef.current();
      demoStreamCleanupRef.current = null;
    }
    if (uploadVideoRef.current && uploadVideoRef.current.srcObject) {
      uploadVideoRef.current.srcObject = null;
    }
    setIsDemoVideo(false);
  }, []);

  // Start webcam with mobile-resilient constraint fallback & HTTPS check
  const startWebcam = useCallback(
    async (targetFacing: FacingMode, deviceId?: string) => {
      setWebcamError(null);

      if (typeof window !== "undefined" && !window.isSecureContext) {
        setWebcamError(
          `Mobile browsers block live camera access over plain HTTP (${window.location.origin}). Start the server with "npm run dev:https" in web/ and open the HTTPS URL, or use "Take Camera Photo" below.`
        );
        return;
      }

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setWebcamError(
          'Live camera API is unavailable in this browser. Try opening in Safari/Chrome over HTTPS, or use "Take Camera Photo" below.'
        );
        return;
      }

      stopWebcam();

      try {
        const stream = await requestCameraStream(targetFacing, deviceId);
        webcamStreamRef.current = stream;

        const video = webcamVideoRef.current;
        if (video) {
          video.srcObject = stream;
          video.setAttribute("playsinline", "true");
          video.muted = true;
          try {
            await video.play();
          } catch {
            // Mobile Safari may already autoplay via attribute or resolve after metadata
          }
        }

        if (navigator.mediaDevices.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const cams = devices.filter((d) => d.kind === "videoinput");
          setVideoDevices(cams);
        }

        const activeTrack = stream.getVideoTracks()[0];
        const settings = activeTrack?.getSettings();
        if (settings?.deviceId) {
          setSelectedDeviceId(settings.deviceId);
        }

        setWebcamActive(true);
        setWebcamPaused(false);
        announce(
          `Live ${targetFacing === "user" ? "front" : "rear"} camera started.`
        );
      } catch (err) {
        const errName = err instanceof Error ? err.name : "";
        const errMsg =
          err instanceof Error ? err.message : "Unable to access camera.";
        if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
          setWebcamError(
            'Camera permission was denied. Enable Camera access in your browser site settings and tap "Start Live Camera" again, or use "Take Camera Photo" below.'
          );
        } else {
          setWebcamError(
            `Camera failed (${errMsg}). Ensure no other app is using the camera, or use "Take Camera Photo" below.`
          );
        }
      }
    },
    [announce, stopWebcam]
  );

  // Cleanup all object URLs & streams on unmount
  useEffect(() => {
    return () => {
      stopWebcam();
      stopDemoStream();
      if (uploadedVideoUrlRef.current) {
        URL.revokeObjectURL(uploadedVideoUrlRef.current);
      }
      if (uploadedImageUrlRef.current) {
        URL.revokeObjectURL(uploadedImageUrlRef.current);
      }
    };
  }, [stopDemoStream, stopWebcam]);

  // Real-time RAF loop for Webcam mode
  useEffect(() => {
    if (activeMode !== "webcam" || !webcamActive || webcamPaused) return;

    let rafId = 0;
    let frameCount = 0;
    let lastFpsTick = performance.now();

    const tick = (now: number) => {
      const video = webcamVideoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        renderSingleSource(
          video,
          video.videoWidth,
          video.videoHeight,
          optionsRef.current
        );
        frameCount += 1;
        if (now - lastFpsTick >= 500) {
          setFps(Math.round((frameCount * 1000) / (now - lastFpsTick)));
          frameCount = 0;
          lastFpsTick = now;
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [activeMode, webcamActive, webcamPaused, renderSingleSource]);

  // Re-render frozen webcam frame when options change while paused
  useEffect(() => {
    if (activeMode !== "webcam" || !webcamActive || !webcamPaused) return;
    const video = webcamVideoRef.current;
    if (video && video.readyState >= 2 && video.videoWidth > 0) {
      renderSingleSource(video, video.videoWidth, video.videoHeight, options);
    }
  }, [activeMode, webcamActive, webcamPaused, options, renderSingleSource]);

  // Real-time RAF loop for Video mode
  useEffect(() => {
    if (activeMode !== "video" || (!videoUrl && !isDemoVideo)) return;

    let rafId = 0;
    let frameCount = 0;
    let lastFpsTick = performance.now();

    const tick = (now: number) => {
      const video = uploadVideoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        renderSingleSource(
          video,
          video.videoWidth,
          video.videoHeight,
          optionsRef.current
        );
        if (!video.paused && !video.ended) {
          frameCount += 1;
          if (now - lastFpsTick >= 500) {
            setFps(Math.round((frameCount * 1000) / (now - lastFpsTick)));
            frameCount = 0;
            lastFpsTick = now;
          }
        }
      }
      if (videoPlaying) {
        rafId = requestAnimationFrame(tick);
      }
    };

    if (videoPlaying) {
      rafId = requestAnimationFrame(tick);
    } else {
      const video = uploadVideoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        renderSingleSource(video, video.videoWidth, video.videoHeight, options);
      }
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    activeMode,
    videoUrl,
    isDemoVideo,
    videoPlaying,
    options,
    renderSingleSource,
  ]);

  // Render Image mode whenever image or options change
  useEffect(() => {
    if (activeMode !== "image" || !imageUrl) return;
    const img = imageElRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      renderSingleSource(img, img.naturalWidth, img.naturalHeight, options);
    }
  }, [activeMode, imageUrl, options, renderSingleSource]);

  // Handle mode switching cleanly
  const switchMode = useCallback(
    (nextMode: ModeId) => {
      if (nextMode === activeMode) return;
      if (activeMode === "webcam") {
        stopWebcam();
      }
      if (activeMode === "video" && uploadVideoRef.current) {
        uploadVideoRef.current.pause();
        setVideoPlaying(false);
        setFps(0);
      }
      setActiveMode(nextMode);
    },
    [activeMode, stopWebcam]
  );

  // Keyboard navigation for accessible tabs
  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") nextIndex = (index + 1) % MODE_TABS.length;
    else if (e.key === "ArrowLeft")
      nextIndex = (index - 1 + MODE_TABS.length) % MODE_TABS.length;
    else if (e.key === "Home") nextIndex = 0;
    else if (e.key === "End") nextIndex = MODE_TABS.length - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      const target = MODE_TABS[nextIndex];
      switchMode(target.id);
      tabRefs.current[target.id]?.focus();
    }
  };

  // Load uploaded video file
  const handleVideoFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith("video/")) {
        announce("Please choose a valid video file (MP4, WebM, MOV).");
        return;
      }
      stopDemoStream();
      if (uploadedVideoUrlRef.current) {
        URL.revokeObjectURL(uploadedVideoUrlRef.current);
      }
      const url = URL.createObjectURL(file);
      uploadedVideoUrlRef.current = url;
      setVideoUrl(url);
      setVideoName(file.name);
      setVideoTime(0);
      setVideoDuration(0);
      if (uploadVideoRef.current) {
        uploadVideoRef.current.srcObject = null;
        uploadVideoRef.current.src = url;
        uploadVideoRef.current.playbackRate = videoRate;
        uploadVideoRef.current.loop = videoLoop;
        uploadVideoRef.current.muted = videoMuted;
        uploadVideoRef.current.play().then(
          () => setVideoPlaying(true),
          () => setVideoPlaying(false)
        );
      }
      announce(`Loaded video: ${file.name}`);
    },
    [announce, stopDemoStream, videoLoop, videoMuted, videoRate]
  );

  const handleLoadDemoVideo = useCallback(() => {
    stopDemoStream();
    if (uploadedVideoUrlRef.current) {
      URL.revokeObjectURL(uploadedVideoUrlRef.current);
      uploadedVideoUrlRef.current = null;
    }
    setVideoUrl(null);
    setVideoName("Procedural Kanji Orbit (Demo Loop)");
    const { stream, stop } = startProceduralDemoStream();
    demoStreamCleanupRef.current = stop;
    setIsDemoVideo(true);
    if (uploadVideoRef.current) {
      uploadVideoRef.current.src = "";
      uploadVideoRef.current.srcObject = stream;
      uploadVideoRef.current.play().then(
        () => setVideoPlaying(true),
        () => setVideoPlaying(false)
      );
    }
    announce("Started procedural demo video loop.");
  }, [announce, stopDemoStream]);

  // Load uploaded image file (also used by mobile camera capture fallback)
  const handleImageFile = useCallback(
    (file: File, switchToImage = false) => {
      if (!file.type.startsWith("image/")) {
        announce("Please choose a valid image file (PNG, JPG, WebP, GIF).");
        return;
      }
      if (uploadedImageUrlRef.current) {
        URL.revokeObjectURL(uploadedImageUrlRef.current);
      }
      const url = URL.createObjectURL(file);
      uploadedImageUrlRef.current = url;
      setSelectedSampleId("");
      setImageName(file.name || "Camera Photo");
      setImageUrl(url);
      if (switchToImage) {
        stopWebcam();
        setActiveMode("image");
      }
      announce(`Loaded image: ${file.name || "Camera Photo"}`);
    },
    [announce, stopWebcam]
  );

  // Paste image from clipboard in Image mode
  useEffect(() => {
    if (activeMode !== "image") return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            handleImageFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [activeMode, handleImageFile]);

  // Export & Copy handlers
  const handleDownloadPng = () => {
    const canvas = outputCanvasRef.current;
    if (!canvas || !lastSampledRef.current) return;
    const link = document.createElement("a");
    link.download = `kanjicize-${activeMode}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    announce("Downloaded PNG artwork.");
  };

  const handleCopyText = async (format: "plain" | "ansi") => {
    const sampled = lastSampledRef.current;
    if (!sampled) return;
    const text = formatKanjiTextOutput(
      sampled.imageData,
      sampled.cols,
      sampled.rows,
      options,
      format
    );
    try {
      await navigator.clipboard.writeText(text);
      announce(
        format === "ansi"
          ? "Copied 24-bit ANSI terminal art to clipboard."
          : "Copied Kanji text grid to clipboard."
      );
    } catch {
      announce("Clipboard copy failed. Check browser permissions.");
    }
  };

  const handleFlipCamera = () => {
    const nextFacing: FacingMode = facingMode === "user" ? "environment" : "user";
    setFacingMode(nextFacing);
    if (webcamActive) {
      startWebcam(nextFacing);
    }
  };

  const hasActiveRender =
    (activeMode === "webcam" && webcamActive) ||
    (activeMode === "video" && (Boolean(videoUrl) || isDemoVideo)) ||
    (activeMode === "image" && Boolean(imageUrl));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_350px] lg:items-start">
      {/* Main Studio Column */}
      <div className="flex min-w-0 flex-col gap-4">
        {/* 3-Part Mode Tabs */}
        <div
          role="tablist"
          aria-label="Input source modes"
          className="grid grid-cols-3 overflow-hidden rounded-t-xl border-x border-t border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:flex sm:flex-nowrap sm:px-2"
        >
          {MODE_TABS.map((tab, index) => {
            const selected = activeMode === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`${baseId}-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => switchMode(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                className={`flex min-w-0 items-center justify-center gap-1.5 px-2 py-2.5 text-xs transition sm:shrink-0 sm:justify-start sm:gap-2.5 sm:px-4 sm:py-3 sm:text-sm ${
                  selected
                    ? "font-semibold text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="hidden rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--accent)] sm:inline">
                  {tab.number}
                </span>
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Mode-specific Controls */}
        <section
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeMode}`}
          className="-mt-4 rounded-b-xl border border-t-0 border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          {activeMode === "webcam" && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {!webcamActive ? (
                    <button
                      type="button"
                      onClick={() =>
                        startWebcam(facingMode, selectedDeviceId || undefined)
                      }
                      className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        className="h-4 w-4"
                      >
                        <path d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14v-4z" />
                        <rect x="3" y="6" width="12" height="12" rx="2" />
                      </svg>
                      Start Live Camera
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopWebcam}
                      className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)]"
                    >
                      Stop Camera
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleFlipCamera}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)]"
                  >
                    Flip ({facingMode === "user" ? "Front" : "Rear"})
                  </button>

                  <button
                    type="button"
                    onClick={() => mobileCaptureInputRef.current?.click()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)]"
                  >
                    Take Camera Photo
                  </button>
                  <input
                    ref={mobileCaptureInputRef}
                    id={`${baseId}-mobile-capture`}
                    type="file"
                    accept="image/*"
                    capture={facingMode}
                    aria-label="Take camera photo"
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      const file = e.target.files?.[0];
                      if (file) handleImageFile(file, true);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />

                  {videoDevices.length > 1 && (
                    <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
                      <label
                        htmlFor={`${baseId}-cam-select`}
                        className="shrink-0 text-xs text-[var(--text-muted)]"
                      >
                        Camera:
                      </label>
                      <select
                        id={`${baseId}-cam-select`}
                        value={selectedDeviceId}
                        onChange={(e) => {
                          setSelectedDeviceId(e.target.value);
                          if (webcamActive) startWebcam(facingMode, e.target.value);
                        }}
                        className="min-w-0 flex-1 truncate rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] sm:max-w-[220px]"
                      >
                        {videoDevices.map((dev, idx) => (
                          <option key={dev.deviceId} value={dev.deviceId}>
                            {dev.label || `Camera ${idx + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <p className="text-xs text-[var(--text-muted)]">
                  Processed locally in-browser. Mobile live streams require HTTPS or localhost.
                </p>
              </div>

              {!isSecureContext && !webcamError && (
                <div
                  role="note"
                  className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200"
                >
                  Live camera streaming is blocked by mobile browsers over plain HTTP. Run{" "}
                  <code className="font-mono font-semibold">npm run dev:https</code> and open the{" "}
                  <code className="font-mono">https://</code> URL on your phone, or use{" "}
                  <strong>Take Camera Photo</strong>.
                </div>
              )}

              {webcamError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300"
                >
                  {webcamError}
                </div>
              )}
            </div>
          )}

          {activeMode === "video" && (
            <div className="flex flex-col gap-3">
              <div
                onDragOver={(e: DragEvent) => {
                  e.preventDefault();
                  setVideoDragOver(true);
                }}
                onDragLeave={() => setVideoDragOver(false)}
                onDrop={(e: DragEvent) => {
                  e.preventDefault();
                  setVideoDragOver(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleVideoFile(file);
                }}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed p-3.5 transition ${
                  videoDragOver
                    ? "border-[var(--accent)] bg-[var(--bg-subtle)]"
                    : "border-[var(--border-subtle)]"
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    {videoName || "Drop a video file here or choose from disk"}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Supports MP4, WebM, MOV — or launch the procedural demo loop.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    className="min-h-[36px] rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-90"
                  >
                    Upload Video
                  </button>
                  <input
                    ref={videoInputRef}
                    id={`${baseId}-video-input`}
                    type="file"
                    accept="video/*"
                    aria-label="Upload video file"
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      const file = e.target.files?.[0];
                      if (file) handleVideoFile(file);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={handleLoadDemoVideo}
                    className="min-h-[36px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)]"
                  >
                    Load Demo Loop
                  </button>
                </div>
              </div>

              {videoUrl && !isDemoVideo && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2">
                  <div className="order-last flex w-full items-center gap-2 sm:order-none sm:min-w-[160px] sm:flex-1">
                    <label
                      htmlFor={`${baseId}-video-seek`}
                      className="sr-only"
                    >
                      Video seek position
                    </label>
                    <input
                      id={`${baseId}-video-seek`}
                      type="range"
                      min={0}
                      max={videoDuration || 100}
                      step={0.05}
                      value={videoTime}
                      onChange={(e) => {
                        const nextTime = Number(e.target.value);
                        setVideoTime(nextTime);
                        if (uploadVideoRef.current) {
                          uploadVideoRef.current.currentTime = nextTime;
                        }
                      }}
                      className="min-h-[32px] w-full cursor-pointer"
                    />
                    <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                      {formatSeconds(videoTime)} / {formatSeconds(videoDuration)}
                    </span>
                  </div>

                  <label
                    htmlFor={`${baseId}-video-loop`}
                    className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <input
                      id={`${baseId}-video-loop`}
                      type="checkbox"
                      checked={videoLoop}
                      onChange={(e) => {
                        setVideoLoop(e.target.checked);
                        if (uploadVideoRef.current) {
                          uploadVideoRef.current.loop = e.target.checked;
                        }
                      }}
                    />
                    Loop
                  </label>

                  <label
                    htmlFor={`${baseId}-video-mute`}
                    className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <input
                      id={`${baseId}-video-mute`}
                      type="checkbox"
                      checked={videoMuted}
                      onChange={(e) => {
                        setVideoMuted(e.target.checked);
                        if (uploadVideoRef.current) {
                          uploadVideoRef.current.muted = e.target.checked;
                        }
                      }}
                    />
                    Mute
                  </label>

                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor={`${baseId}-video-speed`}
                      className="text-xs text-[var(--text-muted)]"
                    >
                      Speed
                    </label>
                    <select
                      id={`${baseId}-video-speed`}
                      value={videoRate}
                      onChange={(e) => {
                        const r = Number(e.target.value);
                        setVideoRate(r);
                        if (uploadVideoRef.current) {
                          uploadVideoRef.current.playbackRate = r;
                        }
                      }}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1 font-mono text-xs text-[var(--text-primary)]"
                    >
                      <option value={0.5}>0.5×</option>
                      <option value={1}>1×</option>
                      <option value={1.5}>1.5×</option>
                      <option value={2}>2×</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeMode === "image" && (
            <div className="flex flex-col gap-3">
              <div
                onDragOver={(e: DragEvent) => {
                  e.preventDefault();
                  setImageDragOver(true);
                }}
                onDragLeave={() => setImageDragOver(false)}
                onDrop={(e: DragEvent) => {
                  e.preventDefault();
                  setImageDragOver(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleImageFile(file);
                }}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed p-3.5 transition ${
                  imageDragOver
                    ? "border-[var(--accent)] bg-[var(--bg-subtle)]"
                    : "border-[var(--border-subtle)]"
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Active image:{" "}
                    <span className="font-mono text-xs text-[var(--accent)]">
                      {imageName}
                    </span>
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Drop an image, paste from clipboard (Ctrl+V), or pick a sample below.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="min-h-[36px] rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-90"
                >
                  Upload Image
                </button>
                <input
                  ref={imageInputRef}
                  id={`${baseId}-image-input`}
                  type="file"
                  accept="image/*"
                  aria-label="Upload image file"
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    const file = e.target.files?.[0];
                    if (file) handleImageFile(file);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  Samples:
                </span>
                {SAMPLE_IMAGES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      const url = createSampleImageDataUrl(sample.id);
                      setSelectedSampleId(sample.id);
                      setImageName(sample.label);
                      setImageUrl(url);
                      announce(`Loaded sample artwork: ${sample.label}`);
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs transition ${
                      selectedSampleId === sample.id
                        ? "border-[var(--accent)] bg-[var(--bg-subtle)] font-semibold text-[var(--text-primary)]"
                        : "border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={imageElRef}
            src={imageUrl}
            alt=""
            aria-hidden="true"
            onLoad={(e) => {
              if (activeMode === "image") {
                renderSingleSource(
                  e.currentTarget,
                  e.currentTarget.naturalWidth,
                  e.currentTarget.naturalHeight,
                  optionsRef.current
                );
              }
            }}
            className="pointer-events-none absolute h-px w-px opacity-0"
          />
        )}

        {/* Output Stage */}
        <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {/* Stage Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 font-mono text-xs font-medium text-[var(--text-primary)]">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    (activeMode === "webcam" && webcamActive && !webcamPaused) ||
                    (activeMode === "video" && videoPlaying)
                      ? "bg-emerald-500"
                      : "bg-[var(--text-muted)]"
                  }`}
                />
                {activeMode === "webcam"
                  ? webcamActive
                    ? webcamPaused
                      ? "WEBCAM PAUSED"
                      : `LIVE · ${fps} FPS`
                    : "WEBCAM IDLE"
                  : activeMode === "video"
                    ? videoPlaying
                      ? `PLAYING · ${fps} FPS`
                      : isDemoVideo || videoUrl
                        ? "VIDEO READY"
                        : "NO VIDEO LOADED"
                    : "IMAGE RENDER"}
              </span>
              {gridInfo && hasActiveRender && (
                <span className="hidden font-mono text-[11px] text-[var(--text-muted)] sm:inline">
                  {gridInfo.cols}×{gridInfo.rows}
                </span>
              )}
            </div>

            <div className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2">
              <button
                type="button"
                onClick={() => setShowOriginal((s) => !s)}
                aria-pressed={showOriginal}
                disabled={!hasActiveRender}
                className="min-h-[36px] rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)] disabled:opacity-40 sm:min-h-0 sm:py-1"
              >
                {showOriginal ? "Hide Original" : "Show Original"}
              </button>
              <button
                type="button"
                onClick={() => handleCopyText("plain")}
                disabled={!hasActiveRender}
                className="min-h-[36px] rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)] disabled:opacity-40 sm:min-h-0 sm:py-1"
              >
                Copy Text
              </button>
              <button
                type="button"
                onClick={() => handleCopyText("ansi")}
                disabled={!hasActiveRender}
                className="min-h-[36px] rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 font-mono text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)] disabled:opacity-40 sm:min-h-0 sm:py-1"
              >
                Copy ANSI
              </button>
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={!hasActiveRender}
                className="min-h-[36px] rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-40 sm:min-h-0 sm:py-1"
              >
                Download PNG
              </button>
            </div>
          </div>

          {/* Stage Viewport */}
          <div
            className="relative flex min-h-[240px] items-center justify-center overflow-hidden p-2 sm:min-h-[440px] sm:p-3"
            style={{ backgroundColor: CANVAS_BACKGROUND }}
          >
            <canvas
              ref={outputCanvasRef}
              aria-label="Rendered Kanji art output"
              className={`h-auto w-auto max-h-[60vh] max-w-full rounded sm:max-h-[68vh] ${
                hasActiveRender ? "block" : "hidden"
              }`}
            />

            {/* Live video sources: non-zero opacity & 2x2 size when hidden so iOS/Android keep decoding frames */}
            <video
              ref={webcamVideoRef}
              autoPlay
              playsInline
              muted
              aria-hidden={!(showOriginal && activeMode === "webcam" && webcamActive)}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.paused) {
                  v.play().catch(() => {});
                }
              }}
              className={
                showOriginal && activeMode === "webcam" && webcamActive
                  ? `absolute left-2 bottom-2 max-h-20 max-w-[35%] w-auto rounded-lg border border-white/25 bg-black shadow-lg sm:left-3 sm:bottom-3 sm:max-h-36 sm:max-w-none ${
                      options.mirror ? "-scale-x-100" : ""
                    }`
                  : "pointer-events-none absolute h-0.5 w-0.5 opacity-[0.001]"
              }
            />
            <video
              ref={uploadVideoRef}
              playsInline
              loop={videoLoop}
              muted={videoMuted}
              aria-hidden={
                !(showOriginal && activeMode === "video" && (Boolean(videoUrl) || isDemoVideo))
              }
              onLoadedMetadata={(e) => {
                setVideoDuration(e.currentTarget.duration || 0);
                renderSingleSource(
                  e.currentTarget,
                  e.currentTarget.videoWidth,
                  e.currentTarget.videoHeight,
                  optionsRef.current
                );
              }}
              onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime)}
              onEnded={() => setVideoPlaying(false)}
              className={
                showOriginal &&
                activeMode === "video" &&
                (Boolean(videoUrl) || isDemoVideo)
                  ? `absolute left-2 bottom-2 max-h-20 max-w-[35%] w-auto rounded-lg border border-white/25 bg-black shadow-lg sm:left-3 sm:bottom-3 sm:max-h-36 sm:max-w-none ${
                      options.mirror ? "-scale-x-100" : ""
                    }`
                  : "pointer-events-none absolute h-0.5 w-0.5 opacity-[0.001]"
              }
            />

            {!hasActiveRender && (
              <div className="flex max-w-md flex-col items-center gap-3 px-6 py-12 text-center">
                <p
                  className="text-sm font-medium"
                  style={{ color: CANVAS_FALLBACK_TEXT }}
                >
                  {activeMode === "webcam"
                    ? "Tap “Start Live Camera” above to stream your camera as colored Kanji."
                    : "Upload a video file or tap “Load Demo Loop” to preview real-time Kanji video rendering."}
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  {activeMode === "webcam" ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          startWebcam(facingMode, selectedDeviceId || undefined)
                        }
                        className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white"
                      >
                        Start Live Camera
                      </button>
                      <button
                        type="button"
                        onClick={() => mobileCaptureInputRef.current?.click()}
                        className="rounded-lg border border-white/25 px-4 py-2 text-xs font-semibold text-white"
                      >
                        Take Camera Photo
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleLoadDemoVideo}
                      className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Load Demo Loop
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Original Image Preview Overlay */}
            {showOriginal && hasActiveRender && activeMode === "image" && imageUrl && (
              <div className="absolute left-2 bottom-2 max-w-[35%] overflow-hidden rounded-lg border border-white/25 bg-black/80 shadow-lg sm:left-3 sm:bottom-3 sm:max-w-none">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt={`Original preview of ${imageName}`}
                  className={`max-h-20 w-auto object-contain sm:max-h-36 ${
                    options.mirror ? "-scale-x-100" : ""
                  }`}
                />
              </div>
            )}

            {/* Pause / Play floating control at bottom right of the render */}
            {hasActiveRender && (activeMode === "webcam" || activeMode === "video") && (
              <button
                type="button"
                onClick={() => {
                  if (activeMode === "webcam") {
                    setWebcamPaused((p) => !p);
                  } else {
                    const v = uploadVideoRef.current;
                    if (!v) return;
                    if (v.paused) {
                      v.play();
                      setVideoPlaying(true);
                    } else {
                      v.pause();
                      setVideoPlaying(false);
                    }
                  }
                }}
                aria-label={
                  activeMode === "webcam"
                    ? webcamPaused
                      ? "Play webcam stream"
                      : "Pause webcam stream"
                    : videoPlaying
                      ? "Pause video"
                      : "Play video"
                }
                className="absolute right-2 bottom-2 z-10 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/25 bg-black/75 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition hover:border-[var(--accent)] hover:bg-black/90 sm:right-3 sm:bottom-3"
              >
                {(activeMode === "webcam" ? webcamPaused : !videoPlaying) ? (
                  <>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="h-3.5 w-3.5"
                    >
                      <path d="M8 5v14l11-7z" />
                    </svg>
                    <span>Play</span>
                  </>
                ) : (
                  <>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="h-3.5 w-3.5"
                    >
                      <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                    </svg>
                    <span>Pause</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Live announcement bar */}
          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2 text-xs text-[var(--text-muted)]">
            <span aria-live="polite" className="min-h-[1rem]">
              {statusMessage ||
                "Tip: Copy ANSI pastes 24-bit colored Kanji straight into a true-color terminal."}
            </span>
          </div>
        </div>
      </div>

      {/* Right Sidebar Controls */}
      <ControlSidebar
        options={options}
        onChange={setOptions}
        gridInfo={gridInfo}
      />
    </div>
  );
}
