# @rust-glass/liquid-glass

Browser rendering core extracted from `rust-glass`. The package provides the Rust WGSL glass shader, browser renderers, spring animation, material presets and a React stage. Desktop window management, immediate-mode widgets and platform font APIs are outside this package.

## Local build

```sh
cd packages/liquid-glass
npm install
npm run build
```

React and React DOM are peer dependencies. WebGPU device initialization is attempted only on Apple platforms; other platforms use Canvas 2D.

## React usage

```tsx
import { GlassStage, Materials, createTheme, glass, rect } from '@rust-glass/liquid-glass';

const theme = createTheme();

export function Example() {
  const panel = glass(rect(32, 32, 280, 120), 28, Materials.REGULAR);
  return (
    <GlassStage
      style={{ width: 420, height: 240 }}
      background="linear-gradient(135deg, #5477d8, #d36eb5 55%, #e9b75d)"
      elements={[panel]}
      theme={theme}
    >
      <h2 style={{ position: 'absolute', left: 56, top: 48, color: 'white' }}>Glass panel</h2>
    </GlassStage>
  );
}
```

Glass coordinates and sizes are logical CSS pixels. The renderer applies the device pixel ratio to the target and shader buffers. Use `glassGroup([...], material)` to fuse several rounded rectangles into one liquid surface. The `elements` prop is the low-level component API; consumers can compose their own buttons, controls and overlays as React children.

## Current renderer boundary

The WebGPU pipeline uses the original Rust `common.wgsl` and `glass.wgsl`, with the backdrop copied into a generated mip chain. Each glass element samples the supplied image, video or gradient backdrop. DOM content is not captured into that texture, and separate glass elements do not yet refract each other's output. The adaptive backdrop statistics shader and the Rust text/icon atlas are included as source assets but are not wired into the browser renderer; React DOM children provide accessible text and controls. Canvas 2D keeps the same glass geometry and spring animation, with a translucent surface, highlight and shadow in place of GPU refraction.
