export type RenderMode = 'webgpu' | 'canvas2d';

let modePromise: Promise<RenderMode> | undefined;

/** Feature detects Apple platforms and verifies that WebGPU can create a device. */
export function detectRenderMode(): Promise<RenderMode> {
  if (modePromise) return modePromise;
  modePromise = (async () => {
    if (typeof navigator === 'undefined') return 'canvas2d';
    const apple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!apple || !('gpu' in navigator)) return 'canvas2d';
    let device: GPUDevice | undefined;
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) return 'canvas2d';
      device = await adapter.requestDevice();
      if (!device) return 'canvas2d';
      device.destroy();
      return 'webgpu';
    } catch {
      device?.destroy();
      return 'canvas2d';
    }
  })();
  return modePromise;
}
