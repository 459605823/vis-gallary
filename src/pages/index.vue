<template>
  <main
    ref="galleryPage"
    class="portfolio"
    :class="{'has-webgl': webglReady, 'is-browsing': phase === 'browsing'}"
    @keydown="handleKeys"
  >
    <div id="portfolio-webgl" ref="canvasHost" class="canvas-host" aria-hidden="true" />

    <header class="gallery-header" :inert="phase !== 'browsing'">
      <label class="motion-switch">
        <input v-model="reducedMotion" type="checkbox">
        <span class="switch-track" aria-hidden="true" />
        动效
      </label>
    </header>

    <div
      ref="stage"
      class="cover-stage"
      :class="{'is-dragging': dragging}"
      :inert="phase !== 'browsing'"
      role="group"
      aria-label="项目画廊"
      @wheel.prevent="handleWheel"
      @pointerdown="startDrag"
      @pointermove="movePointer"
      @pointerup="endDrag"
      @pointercancel="endDrag"
      @lostpointercapture.self="endDrag"
    >
      <button
        v-for="(project, index) in projects"
        :key="project.id"
        :data-project-index="index"
        class="cover-card"
        type="button"
        :tabindex="index === currentIndex ? 0 : -1"
        :aria-label="`播放 ${project.title} · ${project.scene}`"
        @click="openProject(index, $event)"
      >
        <img :src="mediaUrl('cover', project.cover)" alt="" draggable="false">
        <span class="cover-play" aria-hidden="true"><span class="play-icon" /></span>
      </button>
    </div>

    <div class="project-caption" :inert="phase !== 'browsing'" aria-live="polite">
      <p class="project-category">
        {{ currentProject.category }} · {{ currentProject.scene }}
      </p>
      <h2>{{ currentProject.title }}</h2>
      <p class="project-duration">
        演示视频 <span>{{ currentProject.duration }}</span>
      </p>
    </div>

    <footer class="gallery-footer" :inert="phase !== 'browsing'">
      <p class="browse-hint">
        <span class="desktop-hint">滚动或拖拽浏览</span>
        <span class="mobile-hint">上下滑动浏览</span>
      </p>
      <div class="gallery-navigation" role="group" aria-label="切换项目">
        <span class="gallery-position" aria-hidden="true">
          <strong>{{ String(currentIndex + 1).padStart(2, '0') }}</strong>
          <span>/ {{ String(projects.length).padStart(2, '0') }}</span>
        </span>
        <button type="button" aria-label="上一个项目" @click="step(-1)">
          <span class="chevron" aria-hidden="true" />
        </button>
        <button type="button" aria-label="下一个项目" @click="step(1)">
          <span class="chevron chevron-down" aria-hidden="true" />
        </button>
      </div>
    </footer>

    <section
      v-if="activeProject"
      class="project-detail"
      role="dialog"
      aria-modal="true"
      :aria-label="`播放 ${activeProject.title} · ${activeProject.scene}`"
      @click.self="closeProject"
    >
      <div v-if="phase === 'playing'" class="video-frame" :class="{'has-video': videoVisible}" @click.self="closeProject">
        <video
          ref="videoPlayer"
          :src="mediaUrl(activeProject.webVideo ? 'video/web' : 'video', activeProject.video)"
          :aria-label="`${activeProject.title} · ${activeProject.scene}`"

          controls controlslist="nofullscreen" muted playsinline
          @loadedmetadata="sizeVideo"
          @loadeddata="videoVisible = true"
          @error="handleVideoError"
        />
        <p v-if="videoFailed" class="video-error" role="status">
          视频暂时无法播放。<a :href="mediaUrl('video', activeProject.video)" target="_blank" rel="noopener">打开原视频</a>
        </p>
      </div>
      <button v-if="phase === 'playing'" ref="returnButton" class="return-button" type="button" @click="closeProject">
        <span class="return-arrow" aria-hidden="true">←</span> 返回作品
      </button>
    </section>
  </main>
</template>

<script setup lang="ts">
import gsap from 'gsap';
import type {WheelScroller} from 'kokomi.js/dist/web/scroller';
import {computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch} from 'vue';
import type {GalleryLayout} from '@/utils/portfolioGallery';

interface Project {
  id: string;
  title: string;
  scene: string;
  category: '数字安全' | '三维可视化';
  cover: string;
  video: string;
  webVideo?: boolean;
  duration: string;
}
const projects: Project[] = [
  {
    id: 'global-security',
    title: '360 全网数字安全大脑',
    scene: '全球态势',
    category: '数字安全',
    cover: '城市安全大脑1.png',
    video: '360全网数字安全大脑1.mp4',
    webVideo: true,
    duration: '0:29',
  },
  {
    id: 'layered-security',
    title: '360 全网数字安全大脑',
    scene: '分层场景',
    category: '数字安全',
    cover: '城市安全大脑2.png',
    video: '360全网数字安全大脑2.mp4',
    webVideo: true,
    duration: '0:31',
  },
  {
    id: 'city-security',
    title: '360 城市数字安全中心',
    scene: '区域态势',
    category: '数字安全',
    cover: '城市安全中心.png',
    video: '360城市数字安全中心.mp4',
    webVideo: true,
    duration: '0:37',
  },
  {
    id: 'competition',
    title: '360 实网攻防竞技场',
    scene: '赛事态势',
    category: '数字安全',
    cover: '实网攻防.png',
    video: '360实网攻防竞技场.mp4',
    webVideo: true,
    duration: '0:18',
  },
  {
    id: 'gansu',
    title: '甘肃项目',
    scene: '三维人体',
    category: '三维可视化',
    cover: '甘肃.png',
    video: '甘肃.mp4',
    duration: '0:27',
  },
];
type Phase = 'browsing' | 'playing' | 'closing';

const galleryPage = useTemplateRef<HTMLElement>('galleryPage');
const stage = useTemplateRef<HTMLElement>('stage');
const canvasHost = useTemplateRef<HTMLElement>('canvasHost');
const videoPlayer = useTemplateRef<HTMLVideoElement>('videoPlayer');
const returnButton = useTemplateRef<HTMLButtonElement>('returnButton');

const phase = ref<Phase>('browsing');
const currentIndex = ref(0);
const selectedIndex = ref(-1);
const reducedMotion = ref(false);
const webglReady = ref(false);
const dragging = ref(false);
const videoFailed = ref(false);
const videoVisible = ref(false);
const currentProject = computed(() => projects[currentIndex.value]);
const activeProject = computed(() => projects[selectedIndex.value]);

let scroller: WheelScroller | undefined;
const scroll = {current: 0, target: 0, last: 0, delta: 0, ease: 0.05};
const motion = {progress: 0, otherOpacity: 1, edgeMask: 1};
let coverButtons: HTMLButtonElement[] = [];
let layout: GalleryLayout;
let stride = 1;
let renderer: Awaited<ReturnType<typeof import('@/utils/portfolioGallery')['createPortfolioGallery']>>;
let transition: gsap.core.Timeline | undefined;
let resizeObserver: ResizeObserver | undefined;
let removeTick: (() => void) | undefined;
let motionQuery: MediaQueryList | undefined;
let focusedCover: HTMLButtonElement | null = null;
let pointer: {id: number; startY: number; lastY: number} | undefined;
let ignoreClickUntil = 0;
let mounted = false;
let dirty = true;

function mediaUrl(folder: 'cover' | 'video' | 'video/web', fileName: string) {
  return `${import.meta.env.BASE_URL}resource/${folder}/${encodeURIComponent(fileName)}`;
}

function wrap(value: number, period: number) {
  return ((value % period) + period) % period;
}

function snap(target: number) {
  return renderer?.snap(target) ?? Math.round(target / stride) * stride;
}

function stopRenderer() {
  renderer?.dispose();
  renderer = undefined;
  webglReady.value = false;
  dirty = true;
}

function measure() {
  const page = galleryPage.value;
  const cover = coverButtons[0];
  if (!page || !cover)
    return;

  const width = page.clientWidth;
  const height = page.clientHeight;
  const narrow = width <= 750;
  const coverWidth = cover.clientWidth;
  const coverHeight = cover.clientHeight;
  const gap = narrow ? 36 : 64;
  layout = {
    width,
    height,
    coverWidth,
    coverHeight,
    gap,
    expandedWidth: width,
    expandedHeight: height,
  };

  const oldStride = stride;
  stride = coverHeight + gap;
  scroll.current *= stride / oldStride;
  scroll.target *= stride / oldStride;
  scroll.last = scroll.current;
  scroll.delta = 0;
  renderer?.resize(layout);
  dirty = true;
}

function draw(elapsedMs: number) {
  if (!layout || !galleryPage.value)
    return;

  const browsing = phase.value === 'browsing';
  const traveling = browsing && Math.abs(scroll.target - scroll.current) > 0.05;
  if (traveling) {
    if (reducedMotion.value) {
      scroll.current = scroll.last = scroll.target;
      scroll.delta = 0;
    } else {
      // Match the reference's damping at 60 fps, including on high-refresh screens.
      scroll.ease = 1 - 0.95 ** (Math.min(50, elapsedMs) / (1000 / 60));
      if (scroller) {
        Object.assign(scroller.scroll, scroll);
        scroller.syncScroll();
        Object.assign(scroll, scroller.scroll);
      } else {
        scroll.current += (scroll.target - scroll.current) * scroll.ease;
        scroll.delta = scroll.current - scroll.last;
        scroll.last = scroll.current;
      }
    }
    dirty = true;
  } else if (browsing && (scroll.current !== scroll.target || scroll.delta !== 0)) {
    scroll.current = scroll.last = scroll.target;
    scroll.delta = 0;
    dirty = true;
  }

  if (!dirty && !transition)
    return;
  dirty = false;

  const selected = selectedIndex.value;
  const length = stride * projects.length;
  // Keep both positions in a compact range without changing any visible offset.
  if (browsing && Math.abs(scroll.current) > length * 2) {
    const shift = Math.trunc(scroll.current / length) * length;
    scroll.current -= shift;
    scroll.target -= shift;
    scroll.last -= shift;
  }
  if (browsing)
    currentIndex.value = wrap(Math.round(scroll.current / stride), projects.length);

  coverButtons.forEach((button, index) => {
    const offset = wrap(index * stride - scroll.current + 2 * stride, length) - 2 * stride;
    const expanded = index === selected ? motion.progress : 0;
    const {expandedWidth, expandedHeight, coverWidth, coverHeight} = layout;
    button.style.setProperty('--cover-y', `${offset * (1 - expanded)}px`);
    button.style.setProperty('--cover-scale-x', String(1 + (expandedWidth / coverWidth - 1) * expanded));
    button.style.setProperty('--cover-scale-y', String(1 + (expandedHeight / coverHeight - 1) * expanded));
    button.style.setProperty('--cover-opacity', String(selected < 0 || selected === index ? 1 : motion.otherOpacity));
    button.style.zIndex = index === selected ? '1' : '';
  });
  galleryPage.value.style.setProperty('--edge-mask', String(motion.edgeMask));

  if (renderer) {
    const renderTime = Math.min(elapsedMs, 50) / 1000;
    const velocity = browsing && !reducedMotion.value ? Math.max(-55, Math.min(55, scroll.delta * 2)) : 0;
    if (!renderer.draw({
      scroll: scroll.current,
      velocity,
      selected,
      ...motion,
      distortion: !reducedMotion.value,
      time: renderTime,
    })) {
      stopRenderer();
    }
  }
}

function handleWheel(event: WheelEvent) {
  if (phase.value !== 'browsing' || event.ctrlKey)
    return;
  const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE
    ? 16
    : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? layout.height : 1;
  scroll.target += event.deltaY * scale;
}

function startDrag(event: PointerEvent) {
  if (phase.value === 'browsing' && event.isPrimary && event.button === 0) {
    pointer = {id: event.pointerId, startY: event.clientY, lastY: event.clientY};
  }
}

function movePointer(event: PointerEvent) {
  if (phase.value !== 'browsing' || !layout)
    return;

  if (!reducedMotion.value && event.pointerType === 'mouse') {
    renderer?.ripple(event.clientX, event.clientY, gsap.ticker.time);
    dirty = true;
  }

  if (pointer?.id !== event.pointerId)
    return;
  if (!dragging.value) {
    if (Math.abs(event.clientY - pointer.startY) < 7)
      return;
    dragging.value = true;
    stage.value?.setPointerCapture(event.pointerId);
  }
  scroll.target -= (event.clientY - pointer.lastY) * (event.pointerType === 'mouse' ? 1.8 : 1.25);
  pointer.lastY = event.clientY;
}

function endDrag(event: PointerEvent) {
  if (pointer?.id !== event.pointerId)
    return;

  pointer = undefined;
  if (!dragging.value)
    return;
  dragging.value = false;
  ignoreClickUntil = performance.now() + 250;
  scroll.target = snap(scroll.target);
}

function step(direction: number, focusCover = false) {
  if (phase.value !== 'browsing')
    return;

  const aimedIndex = Math.round(scroll.target / stride) + direction;
  scroll.target = snap(aimedIndex * stride);
  if (focusCover) {
    const button = coverButtons[wrap(aimedIndex, projects.length)];
    button?.focus({preventScroll: true});
  }
}

function handleKeys(event: KeyboardEvent) {
  if (event.key === 'Escape' && activeProject.value) {
    event.preventDefault();
    closeProject();
  } else if (phase.value === 'browsing' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
    event.preventDefault();
    step(event.key === 'ArrowUp' ? -1 : 1, coverButtons.includes(document.activeElement as HTMLButtonElement));
  }
}

function openProject(index: number, event: MouseEvent) {
  if (phase.value !== 'browsing' || (event.detail > 0 && (performance.now() < ignoreClickUntil || Math.abs(scroll.delta) > 5)))
    return;

  focusedCover = coverButtons[index];
  scroll.target = scroll.last = scroll.current;
  scroll.delta = 0;
  selectedIndex.value = index;
  phase.value = 'playing';
  videoFailed.value = false;
  videoVisible.value = false;
  dirty = true;

  void playProject();

  if (reducedMotion.value) {
    Object.assign(motion, {progress: 1, otherOpacity: 0, edgeMask: 0});
    return;
  }

  transition = gsap.timeline({onComplete: () => {
    transition = undefined;
    dirty = true;
  }});
  transition
    .to(motion, {otherOpacity: 0, duration: 0.25, ease: 'power2.out'}, 0)
    .to(motion, {edgeMask: 0, duration: 0.35}, 0)
    .to(motion, {progress: 1, duration: 0.45, ease: 'power2.out'}, 0);
}

async function playProject() {
  await nextTick();
  const video = videoPlayer.value;
  if (phase.value !== 'playing' || !video)
    return;

  returnButton.value?.focus({preventScroll: true});
  video.muted = true;
  try {
    await video.play();
  } catch {
    if (phase.value === 'playing' && video === videoPlayer.value)
      videoVisible.value = true;
  }
}

function handleVideoError() {
  if (phase.value === 'playing') {
    videoFailed.value = true;
    videoVisible.value = true;
  }
}

function sizeVideo() {
  const video = videoPlayer.value;
  if (video?.videoHeight)
    video.style.setProperty('--video-ratio', String(video.videoWidth / video.videoHeight));
}

function closeProject() {
  if (phase.value !== 'playing')
    return;

  phase.value = 'closing';
  const video = videoPlayer.value;
  if (video) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  transition?.kill();
  transition = undefined;
  dirty = true;

  if (reducedMotion.value) {
    finishClosing();
    return;
  }
  transition = gsap.timeline({onComplete: finishClosing});
  transition
    .to(motion, {progress: 0, duration: 1, ease: 'power2.inOut'}, 0)
    .to(motion, {edgeMask: 1, duration: 0.5}, 0)
    .to(motion, {otherOpacity: 1, duration: 0.5, ease: 'power2.out'}, 0.5);
}

function finishClosing() {
  transition = undefined;
  Object.assign(motion, {progress: 0, otherOpacity: 1, edgeMask: 1});
  selectedIndex.value = -1;
  phase.value = 'browsing';
  dirty = true;
  void nextTick(() => {
    focusedCover?.focus({preventScroll: true});
    focusedCover = null;
  });
}

function syncMotionPreference() {
  reducedMotion.value = Boolean(motionQuery?.matches);
}

watch(reducedMotion, () => {
  dirty = true;
});

onMounted(async () => {
  if (!galleryPage.value || !stage.value || !canvasHost.value)
    return;

  mounted = true;
  const host = canvasHost.value;
  coverButtons = Array.from(stage.value.querySelectorAll('.cover-card'));
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  syncMotionPreference();
  motionQuery.addEventListener('change', syncMotionPreference);
  measure();
  resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(galleryPage.value);

  const tick = (time: number, elapsedMs: number) => {
    // A ripple needs redraws after the pointer stops, while the distortion fades out.
    if (renderer?.hasRipples(time))
      dirty = true;
    draw(elapsedMs);
  };
  gsap.ticker.add(tick);
  removeTick = () => gsap.ticker.remove(tick);
  draw(0);

  try {
    const {createPortfolioGallery, WheelScroller} = await import('@/utils/portfolioGallery');
    if (!mounted)
      return;
    scroller = new WheelScroller();
    const instance = await createPortfolioGallery(
      host,
      coverButtons.map(button => button.querySelector('img')!),
      stopRenderer,
    );
    if (!mounted) {
      instance?.dispose();
      return;
    }
    if (instance) {
      renderer = instance;
      instance.resize(layout);
      webglReady.value = true;
      dirty = true;
    }
  } catch {
    stopRenderer();
  }
});

onBeforeUnmount(() => {
  mounted = false;
  resizeObserver?.disconnect();
  motionQuery?.removeEventListener('change', syncMotionPreference);
  removeTick?.();
  transition?.kill();
  videoPlayer.value?.pause();
  stopRenderer();
});
</script>

<style scoped>
.portfolio {
  --background: #0c141f;
  --foreground: #f2f7fa;
  --muted: #a4b0c1;
  --accent: #9cddff;
  --line: #93b5d04a;
  --side: clamp(1.5rem, 4vw, 4rem);
  --gutter: clamp(1rem, 3.4vh, 2.3rem);
  --card-width: min(54vw, 68rem);
  --card-height: min(58vh, 33vw, 40rem);
  position: relative;
  isolation: isolate;
  width: 100%;
  height: 100%;
  height: 100dvh;
  overflow: hidden;
  background: radial-gradient(ellipse at 52% 46%, #1c3044 0%, transparent 66%), var(--background);
  color: var(--foreground);
  color-scheme: dark;
}

.portfolio::before {
  position: absolute;
  inset: 0;
  background-image: linear-gradient(90deg, #aacbe611 1px, transparent 1px),
    linear-gradient(#aacbe611 1px, transparent 1px);
  background-position: center;
  background-size: 3rem 3rem;
  mask-image: radial-gradient(ellipse at center, #000, transparent 85%);
  content: '';
  pointer-events: none;
}

.canvas-host,
.cover-stage,
.project-detail {
  position: absolute;
  inset: 0;
}

.canvas-host {
  pointer-events: none;
}

.canvas-host :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
}

.cover-stage {
  z-index: 1;
  touch-action: none;
}

.cover-stage.is-dragging,
.cover-stage.is-dragging button {
  cursor: grabbing;
}

.cover-stage button:focus-visible,
.gallery-navigation button:focus-visible,
.return-button:focus-visible,
.motion-switch:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 4px;
  margin-left: auto;
}

.cover-card {
  position: absolute;
  top: 50%;
  left: 50%;
  display: grid;
  width: var(--card-width);
  height: var(--card-height);
  overflow: hidden;
  padding: 0;
  border: 0;
  border-radius: 9px;
  background: #152438;
  color: var(--foreground);
  cursor: pointer;
  opacity: var(--cover-opacity, 1);
  place-items: center;
  transform: translate(-50%, -50%) translateY(var(--cover-y, 0px))
    scale(var(--cover-scale-x, 1), var(--cover-scale-y, 1));
}

.cover-card:not(:first-child) {
  --cover-y: 150vh;
}

.cover-card img {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
  user-select: none;
}

.portfolio:not(.has-webgl) .cover-stage {
  mask-image: linear-gradient(
    180deg,
    rgb(0 0 0 / calc(1 - var(--edge-mask, 1))),
    #000 23%,
    #000 77%,
    rgb(0 0 0 / calc(1 - var(--edge-mask, 1)))
  );
}

.has-webgl .cover-card {
  background: transparent;
}

.has-webgl .cover-card img {
  opacity: 0;
}

.cover-play {
  z-index: 1;
  display: grid;
  width: clamp(2.7rem, 5vw, 4.85rem);
  aspect-ratio: 1;
  border: 1px solid #e6f6ff87;
  border-radius: 50%;
  background: #0c1725c9;
  opacity: 0;
  place-items: center;
  transition: opacity 180ms ease;
}

.is-browsing .cover-card:is(:hover, :focus-visible) .cover-play {
  opacity: 1;
}

.play-icon {
  width: 0.85rem;
  height: 0.95rem;
  margin-left: 0.12rem;
  background: currentColor;
  clip-path: polygon(0 0, 100% 50%, 0 100%);
}

.gallery-header,
.gallery-footer {
  position: absolute;
  right: var(--side);
  left: var(--side);
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  pointer-events: none;
  transition: opacity 250ms ease;
}

.gallery-header {
  top: var(--gutter);
}

.gallery-footer {
  bottom: var(--gutter);
}

.portfolio:not(.is-browsing) :is(.gallery-header, .gallery-footer, .project-caption) {
  opacity: 0;
}

.wordmark {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.brand-mark {
  display: grid;
  width: 2.4rem;
  aspect-ratio: 1;
  border: 1px solid #8cb9d27a;
  border-radius: 0.3rem;
  color: var(--accent);
  place-items: center;
}

.brand-mark::before,
.brand-mark::after {
  grid-area: 1 / 1;
  width: 0.78rem;
  aspect-ratio: 1;
  border: 1px solid currentColor;
  content: '';
  transform: rotate(45deg) translate(-0.1rem, -0.1rem);
}

.brand-mark::after {
  transform: rotate(45deg) translate(0.1rem, 0.1rem);
}

.brand-name,
.brand-description {
  display: block;
}

.brand-name {
  font:
    1.08rem/1.05 DINAlternate-Bold,
    sans-serif;
  letter-spacing: 0.14em;
  white-space: nowrap;
}

.brand-description {
  margin-top: 0.28rem;
  color: var(--muted);
  font-size: 0.69rem;
  font-weight: 500;
  letter-spacing: 0.05em;
}

.motion-switch {
  position: relative;
  display: inline-flex;
  min-height: 2.5rem;
  align-items: center;
  gap: 0.5rem;
  color: var(--muted);
  cursor: pointer;
  font-size: 0.77rem;
  pointer-events: auto;
  white-space: nowrap;
  margin-left: auto;
}

.motion-switch input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.switch-track {
  display: flex;
  width: 2rem;
  height: 1.05rem;
  align-items: center;
  padding-inline: 0.17rem;
  border: 1px solid #9aadc27d;
  border-radius: 2rem;
  transition: background 180ms ease;
}

.switch-track::after {
  width: 0.56rem;
  aspect-ratio: 1;
  border-radius: 50%;
  background: #c4d1dc;
  content: '';
  transition: transform 180ms ease;
}

.motion-switch input:checked + .switch-track {
  border-color: var(--accent);
  background: #9cddff32;
}

.motion-switch input:checked + .switch-track::after {
  background: var(--accent);
  transform: translateX(0.89rem);
}

.project-caption {
  position: absolute;
  top: 50%;
  left: var(--side);
  z-index: 2;
  max-width: min(17vw, 16rem);
  overflow-wrap: anywhere;
  pointer-events: none;
  transform: translateY(-50%);
  transition: opacity 220ms ease;
}

.project-category {
  color: var(--accent);
  font-size: clamp(0.66rem, 1.05vw, 0.83rem);
  font-weight: 600;
  letter-spacing: 0.08em;
}

.project-caption h2 {
  margin-block: 0.7rem 0.55rem;
  font-size: clamp(1.23rem, 2.2vw, 2.35rem);
  font-weight: 720;
  letter-spacing: -0.045em;
  line-height: 1.36;
  text-wrap: balance;
}

.project-duration,
.browse-hint {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  color: var(--muted);
  font-size: 0.76rem;
}

.project-duration span,
.gallery-position {
  font-family: DINAlternate-Bold, sans-serif;
  letter-spacing: 0.08em;
}

.browse-hint::before {
  width: 1.15rem;
  height: 1px;
  background: var(--accent);
  content: '';
}

.mobile-hint {
  display: none;
}

.gallery-navigation {
  display: flex;
  align-items: center;
  gap: 0.42rem;
  pointer-events: auto;
}

.gallery-position {
  display: inline-flex;
  gap: 0.35rem;
  margin-right: 0.45rem;
  color: var(--muted);
  font-size: 0.77rem;
  white-space: nowrap;
}

.gallery-position strong,
.return-arrow {
  color: var(--accent);
}

.gallery-navigation button,
.return-button {
  display: inline-grid;
  width: 2.45rem;
  aspect-ratio: 1;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 0.3rem;
  background: #132436cf;
  color: var(--foreground);
  cursor: pointer;
  place-items: center;
}

.gallery-navigation button:hover,
.return-button:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.chevron {
  width: 0.46rem;
  aspect-ratio: 1;
  border-top: 1px solid currentColor;
  border-left: 1px solid currentColor;
  transform: translateY(0.1rem) rotate(45deg);
}

.chevron-down {
  transform: translateY(-0.1rem) rotate(225deg);
}

.project-detail {
  z-index: 3;
}

.video-frame {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: #000;
  opacity: 0;
  transition: opacity 180ms ease;
}

.video-frame.has-video {
  opacity: 1;
}

.video-frame video {
  display: block;
  width: min(100%, calc(100dvh * var(--video-ratio, 1.7778)));
  max-height: 100%;
  aspect-ratio: var(--video-ratio, 1.7778);
  object-fit: contain;
}

.video-error {
  position: absolute;
  right: 0.7rem;
  bottom: 3.4rem;
  left: 0.7rem;
  padding: 0.55rem;
  border-radius: 0.3rem;
  background: #07111aee;
  color: var(--foreground);
  font-size: 0.82rem;
  text-align: center;
}

.video-error a {
  color: var(--accent);
}

.return-button {
  position: absolute;
  top: max(0.75rem, env(safe-area-inset-top));
  right: max(0.75rem, env(safe-area-inset-right));
  display: inline-flex;
  width: auto;
  min-height: 2.6rem;
  aspect-ratio: auto;
  align-items: center;
  gap: 0.58rem;
  padding-inline: 0.8rem;
  font-size: 0.82rem;
}

.return-arrow {
  font-size: 1.18rem;
  line-height: 1;
}

@media (max-width: 750px) {
  .portfolio {
    --side: clamp(0.9rem, 4vw, 2rem);
    --card-width: min(88vw, 72vh);
    --card-height: min(53vw, 46vh);
  }

  .gallery-header,
  .gallery-footer {
    gap: 0.6rem;
  }

  .brand-mark {
    width: 2rem;
  }

  .wordmark {
    gap: 0.55rem;
  }

  .brand-name {
    font-size: 0.93rem;
  }

  .brand-description {
    font-size: 0.62rem;
  }

  .project-caption {
    top: auto;
    right: var(--side);
    bottom: calc(var(--gutter) + 3.15rem);
    max-width: 22rem;
    padding: 0.8rem 1rem;
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    background: #0d1926ec;
    transform: none;
  }

  .project-caption h2 {
    margin-block: 0.27rem 0.32rem;
    font-size: 1.12rem;
  }

  .desktop-hint {
    display: none;
  }

  .mobile-hint {
    display: inline;
  }
}

@media (hover: none) {
  .is-browsing .cover-card[tabindex='0'] .cover-play {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .portfolio * {
    transition-duration: 0s !important;
  }
}
</style>
