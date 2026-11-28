import {Base, CustomEffect, InfiniteGallery, NormalScroller, ScreenCamera} from 'kokomi.js';
import type {Mesh, ShaderMaterial} from 'three';
import {MathUtils, Vector2, Vector4} from 'three';
import {coverFragment, coverVertex, galleryPostFragment} from './portfolioShaders';

export {WheelScroller} from 'kokomi.js/dist/web/scroller';

export interface GalleryLayout {
  width: number;
  height: number;
  coverWidth: number;
  coverHeight: number;
  gap: number;
  expandedWidth: number;
  expandedHeight: number;
}

interface GalleryFrame {
  scroll: number;
  velocity: number;
  selected: number;
  progress: number;
  otherOpacity: number;
  edgeMask: number;
  distortion: boolean;
  time: number;
}

class GalleryBase extends Base {
  // Vue owns the frame loop and the event listeners so it can remove them on unmount.
  override init() {}
  override addEventListeners() {}
}

export async function createPortfolioGallery(
  container: HTMLElement,
  images: HTMLImageElement[],
  onContextLoss: () => void,
) {
  await Promise.all(images.map(image => image.decode()));
  if (!container.isConnected)
    return;

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', {alpha: true, antialias: true});
  if (!context)
    return;

  const base = new GalleryBase('#portfolio-webgl', {hello: false, gl: {canvas, context}});
  base.renderer.setClearColor(0x000000, 0);
  const screen = new ScreenCamera(base);
  screen.addExisting();

  // WebGL's vertical axis points up. Reverse the remaining covers to match the DOM order.
  const gallery = new InfiniteGallery(base, {
    elList: [images[0], ...images.slice(1).reverse()],
    direction: 'vertical',
    appendCount: 2,
    scroller: new NormalScroller(),
    makuConfig: {meshSizeType: 'scale', useTextureLoader: false, segments: {width: 32, height: 24}},
    vertexShader: coverVertex,
    fragmentShader: coverFragment,
    uniforms: {
      cardSize: {value: new Vector2()},
      expandedSize: {value: new Vector2()},
      mediaSize: {value: new Vector2()},
      coverY: {value: 0},
      viewportHeight: {value: 1},
      velocity: {value: 0},
      progress: {value: 0},
      opacity: {value: 1},
      staggerAmount: {value: 1},
    },
    materialParams: {transparent: true, depthTest: false, depthWrite: false},
  });

  const ripples = Array.from({length: 5}, () => new Vector4(0, 0, 1, 0));
  const post = new CustomEffect(base, {
    fragmentShader: galleryPostFragment,
    uniforms: {
      viewport: {value: new Vector2(1, 1)},
      chromaticShift: {value: 0},
      edgeMask: {value: 1},
      ripples: {value: ripples},
    },
  });
  post.addExisting();

  const covers: Mesh[] = [];
  let layout: GalleryLayout;
  let rippleIndex = 0;
  let lastRippleAt = -Infinity;
  let shaderFailed = false;
  base.renderer.debug.onShaderError = () => {
    shaderFailed = true;
  };

  function handleContextLoss(event: Event) {
    event.preventDefault();
    onContextLoss();
  }

  function dispose() {
    canvas.removeEventListener('webglcontextlost', handleContextLoss);
    base.interactionManager.dispose();
    gallery.iterate((item) => {
      const material = item.mesh.material as ShaderMaterial;
      material.uniforms.uTexture.value.dispose();
      material.dispose();
      item.mesh.geometry.dispose();
      item.destroy();
    });
    gallery.makuMaterial?.dispose();
    post.composer.passes.forEach(pass => pass.dispose());
    post.composer.dispose();
    base.destroy();
    base.renderer.forceContextLoss();
    canvas.remove();
  }

  try {
    await gallery.addExisting();
    gallery.iterate((item, index) => {
      const mesh = item.mesh as Mesh;
      const {uniforms} = mesh.material as ShaderMaterial;
      const image = item.el as HTMLImageElement;
      uniforms.mediaSize.value.set(image.naturalWidth, image.naturalHeight);
      mesh.frustumCulled = false;
      covers[(images.length - index) % images.length] = mesh;
    });
  } catch (error) {
    dispose();
    throw error;
  }

  canvas.addEventListener('webglcontextlost', handleContextLoss);

  return {
    resize(nextLayout: GalleryLayout) {
      layout = nextLayout;
      const {width, height, coverWidth, coverHeight, expandedWidth, expandedHeight} = layout;
      gallery.gap = layout.gap;
      screen.camera.aspect = width / height;
      screen.camera.fov = MathUtils.radToDeg(2 * Math.atan(height / (screen.camera.position.z * 2)));
      screen.camera.updateProjectionMatrix();
      const pixelRatio = Math.min(window.devicePixelRatio, 1.5);
      base.renderer.setPixelRatio(pixelRatio);
      base.renderer.setSize(width, height, false);
      post.composer.setPixelRatio(pixelRatio);
      post.composer.setSize(width, height);
      post.customPass.uniforms.viewport.value.set(width, height);

      covers.forEach((mesh) => {
        const {uniforms} = mesh.material as ShaderMaterial;
        uniforms.cardSize.value.set(coverWidth, coverHeight);
        uniforms.expandedSize.value.set(expandedWidth, expandedHeight);
        uniforms.viewportHeight.value = height;
      });
    },
    snap(target: number) {
      return gallery.snap(target);
    },
    hasRipples(time: number) {
      return time - lastRippleAt < 0.55;
    },
    ripple(x: number, y: number, time: number) {
      if (time - lastRippleAt < 0.045)
        return;

      ripples[rippleIndex].set(x / layout.width, 1 - y / layout.height, 0, 1);
      rippleIndex = (rippleIndex + 1) % ripples.length;
      lastRippleAt = time;
    },
    draw(frame: GalleryFrame) {
      gallery.sync(gallery.getItemLength() * 2 - frame.scroll);
      covers.forEach((mesh, index) => {
        const {uniforms} = mesh.material as ShaderMaterial;
        const selected = index === frame.selected;
        uniforms.coverY.value = mesh.position.y;
        uniforms.velocity.value = frame.velocity;
        uniforms.progress.value = selected ? frame.progress : 0;
        uniforms.staggerAmount.value = Number(frame.distortion);
        uniforms.opacity.value = frame.selected < 0 || selected ? 1 : frame.otherOpacity;
        mesh.renderOrder = Number(selected);
        mesh.visible = uniforms.opacity.value > 0;
      });

      ripples.forEach((ripple) => {
        ripple.z = frame.distortion ? Math.min(1, ripple.z + frame.time) : 1;
        ripple.w = frame.distortion && frame.selected < 0 ? Math.max(0, 1 - ripple.z * 2) : 0;
      });
      post.customPass.uniforms.chromaticShift.value = Math.min(Math.abs(frame.velocity) * 0.00035, 0.013);
      post.customPass.uniforms.edgeMask.value = frame.edgeMask;
      base.render();
      return !shaderFailed;
    },
    dispose,
  };
}
