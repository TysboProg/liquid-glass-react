import commonWgsl from './shaders/common.wgsl';
import blurWgsl from './shaders/blur.wgsl';
import glassWgsl from './shaders/glass.wgsl';
import shapeWgsl from './shaders/shape.wgsl';
import type { GlassFrame, IGlassRenderer, PaintShape } from '../types';
import { BlurChain } from './blur-chain';
import { Color } from '../../color';
import { resolveCorner, type Rect } from '../../geometry';
import { Materials, blurMaterial, glass, type GlassElement } from '../../material';
import { createTheme, type Theme } from '../../theme';
import { paintCssGradient } from '../gradient';

const GLASS_BYTES = 208;
const SHAPE_BYTES = 48;
const MASK_BYTES = 64;
const PAINT_BYTES = 112;

/** Uploads the Rust glass WGSL and the matching repr(C) storage layouts. */
export class WebGpuRenderer implements IGlassRenderer {
  readonly mode = 'webgpu' as const;
  private device!: GPUDevice;
  private context!: GPUCanvasContext;
  private format!: GPUTextureFormat;
  private glassPipeline!: GPURenderPipeline;
  private paintPipeline!: GPURenderPipeline;
  private backgroundPipeline!: GPURenderPipeline;
  private sampler!: GPUSampler;
  private globals!: GPUBuffer;
  private masks!: GPUBuffer;
  private glasses!: GPUBuffer;
  private gshapes!: GPUBuffer;
  private paintBuffer!: GPUBuffer;
  private dummyTexture!: GPUTexture;
  private glassCapacity = 1;
  private shapeCapacity = 1;
  private paintCapacity = 1;
  private background!: GPUTexture;
  private uploadCanvas?: HTMLCanvasElement;
  private uploadContext?: CanvasRenderingContext2D;
  private blur?: BlurChain;
  private backgroundGroup?: GPUBindGroup;
  private backgroundUrl?: string;
  private urlImage?: HTMLImageElement;
  private urlUploaded = false;
  private backgroundDirty = true;
  private lastBackground: GlassFrame['background'] = undefined;
  private disposed = false;
  private constructor(private readonly canvas: HTMLCanvasElement) {}

  static async create(canvas: HTMLCanvasElement): Promise<WebGpuRenderer> {
    const renderer = new WebGpuRenderer(canvas);
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('WebGPU adapter unavailable');
    renderer.device = await adapter.requestDevice();
    try {
      const context = canvas.getContext('webgpu') as GPUCanvasContext | null;
      if (!context) throw new Error('WebGPU canvas context unavailable');
      renderer.context = context;
      renderer.format = navigator.gpu.getPreferredCanvasFormat();
      renderer.context.configure({ device: renderer.device, format: renderer.format, alphaMode: 'opaque' });
      renderer.sampler = renderer.device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });

      const bgModule = renderer.device.createShaderModule({ code: blurWgsl });
      renderer.backgroundPipeline = await renderer.device.createRenderPipelineAsync({ layout: 'auto',
        vertex: { module: bgModule, entryPoint: 'vs' },
        fragment: { module: bgModule, entryPoint: 'present', targets: [{ format: renderer.format }] },
        primitive: { topology: 'triangle-strip' },
      });
      const glassModule = renderer.device.createShaderModule({ code: `${commonWgsl}\n${glassWgsl}` });
      renderer.glassPipeline = await renderer.device.createRenderPipelineAsync({
        layout: 'auto', vertex: { module: glassModule, entryPoint: 'vs' },
        fragment: { module: glassModule, entryPoint: 'fs', targets: [{ format: renderer.format, blend: {
          color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
        } }] }, primitive: { topology: 'triangle-strip' },
      });
      const paintModule = renderer.device.createShaderModule({ code: `${commonWgsl}\n${shapeWgsl}` });
      renderer.paintPipeline = await renderer.device.createRenderPipelineAsync({
        layout: 'auto', vertex: { module: paintModule, entryPoint: 'vs' },
        fragment: { module: paintModule, entryPoint: 'fs', targets: [{ format: renderer.format, blend: {
          color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
        } }] }, primitive: { topology: 'triangle-strip' },
      });
      renderer.globals = renderer.device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      renderer.masks = renderer.device.createBuffer({ size: MASK_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      renderer.glasses = renderer.device.createBuffer({ size: GLASS_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      renderer.gshapes = renderer.device.createBuffer({ size: SHAPE_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      renderer.paintBuffer = renderer.device.createBuffer({ size: PAINT_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      renderer.dummyTexture = renderer.device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      renderer.device.queue.writeTexture({ texture: renderer.dummyTexture }, new Uint8Array([255,255,255,255]), { bytesPerRow: 4 }, [1,1]);
      renderer.resize(canvas.clientWidth || 1, canvas.clientHeight || 1, window.devicePixelRatio || 1);
      return renderer;
    } catch (error) {
      renderer.device.destroy();
      throw error;
    }
  }

  resize(width: number, height: number, dpr: number) {
    if (this.disposed) return;
    const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
    this.canvas.width = w; this.canvas.height = h;
    this.canvas.style.width = `${width}px`; this.canvas.style.height = `${height}px`;
    if (!this.device) return;
    this.background?.destroy(); this.blur?.destroy();
    this.background = this.device.createTexture({ size: [w, h], format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    this.uploadCanvas = document.createElement('canvas'); this.uploadCanvas.width = w; this.uploadCanvas.height = h;
    this.uploadContext = this.uploadCanvas.getContext('2d') ?? undefined;
    this.backgroundDirty = true;
    this.blur = new BlurChain(this.device, w, h);
    const bgGroup = this.device.createBindGroup({ layout: this.backgroundPipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: this.background.createView() }, { binding: 1, resource: this.sampler },
    ] });
    this.backgroundGroup = bgGroup;
    this.fillBackground();
    this.backgroundDirty = false;
  }

  render(frame: GlassFrame) {
    if (this.disposed || !this.device || !this.blur) return;
    this.uploadBackground(frame.background);
    const elements = [...(frame.elements ?? []), ...frame.shapes.map(shape => {
      const color = parseCssColor(shape.tint);
      const material = { ...blurMaterial(shape.blur ?? 0), tint: color, rim: .35, rimWidth: 1, shadow: .12, shadowRadius: 12, shadowY: 4 };
      const element = glass({ x: shape.x, y: shape.y, width: shape.width, height: shape.height }, shape.radius ?? 20, material);
      element.presence = shape.opacity ?? 1;
      return element;
    })];
    const visible = elements.filter(element => element.presence > 0.001 && element.shapes.length > 0);
    const shapeCount = visible.reduce((sum, e) => sum + e.shapes.length, 0);
    const paintShapes = frame.paintShapes ?? [];
    this.ensureCapacity(visible.length, shapeCount, paintShapes.length);
    this.packBuffers(frame, visible);
    this.packPaint(frame, paintShapes);

    const encoder = this.device.createCommandEncoder();
    encoder.copyTextureToTexture({ texture: this.background }, { texture: this.blur.texture }, [this.canvas.width, this.canvas.height, 1]);
    this.blur.encode(encoder);
    const target = this.context.getCurrentTexture().createView();
    const bgPass = encoder.beginRenderPass({ colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
    bgPass.setPipeline(this.backgroundPipeline); bgPass.setBindGroup(0, this.backgroundGroup!); bgPass.draw(4); bgPass.end();
    if (paintShapes.length) {
      const paintPass = encoder.beginRenderPass({ colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }] });
      const group0 = this.device.createBindGroup({ layout: this.paintPipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: this.globals } }, { binding: 1, resource: { buffer: this.masks } },
        { binding: 2, resource: this.sampler }, { binding: 3, resource: { buffer: this.paintBuffer } },
      ] });
      const whiteView = this.dummyTexture.createView();
      const group1 = this.device.createBindGroup({ layout: this.paintPipeline.getBindGroupLayout(1), entries: [
        { binding: 0, resource: whiteView }, { binding: 1, resource: whiteView },
      ] });
      const group2 = this.device.createBindGroup({ layout: this.paintPipeline.getBindGroupLayout(2), entries: [
        { binding: 0, resource: whiteView },
      ] });
      paintPass.setPipeline(this.paintPipeline); paintPass.setBindGroup(0, group0);
      paintPass.setBindGroup(1, group1); paintPass.setBindGroup(2, group2); paintPass.draw(4, paintShapes.length); paintPass.end();
    }
    if (visible.length) {
      const glassPass = encoder.beginRenderPass({ colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }] });
      const bind = this.device.createBindGroup({ layout: this.glassPipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: this.globals } }, { binding: 1, resource: { buffer: this.masks } },
        { binding: 2, resource: this.sampler }, { binding: 3, resource: { buffer: this.glasses } },
        { binding: 4, resource: { buffer: this.gshapes } },
      ] });
      const backdrop = this.device.createBindGroup({ layout: this.glassPipeline.getBindGroupLayout(1), entries: [
        { binding: 0, resource: this.blur.view },
      ] });
      glassPass.setPipeline(this.glassPipeline); glassPass.setBindGroup(0, bind); glassPass.setBindGroup(1, backdrop);
      glassPass.draw(4, visible.length); glassPass.end();
    }
    this.device.queue.submit([encoder.finish()]);
  }

  private uploadBackground(source: GlassFrame['background']) {
    const changed = this.backgroundDirty || source !== this.lastBackground;
    if (changed) { this.fillBackground(); this.lastBackground = source; this.backgroundDirty = false; }
    if (typeof source === 'string') {
      if (/^(linear|radial)-gradient\(/i.test(source)) {
        if (changed) this.drawCssBackground(source);
        return;
      }
      if (source !== this.backgroundUrl) { this.backgroundUrl = source; this.urlUploaded = false; this.urlImage = new Image(); this.urlImage.src = source; }
      if (this.urlImage?.complete && this.urlImage.naturalWidth && (changed || !this.urlUploaded)) {
        this.copyBackground(this.urlImage);
        this.urlUploaded = true;
      }
    } else if (source && 'width' in source && 'height' in source) {
      const video = typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement;
      if (changed || video) this.copyBackground(source as CanvasImageSource);
    } else if (source && changed) this.drawCssBackground(source as CanvasGradient | CanvasPattern);
  }

  private drawCssBackground(fill: string | CanvasGradient | CanvasPattern) {
    const ctx = this.uploadContext, scratch = this.uploadCanvas; if (!ctx || !scratch) return;
    ctx.clearRect(0,0,scratch.width,scratch.height);
    if (typeof fill === 'string') paintCssGradient(ctx, fill, scratch.width, scratch.height);
    else { ctx.fillStyle = fill; ctx.fillRect(0, 0, scratch.width, scratch.height); }
    try { this.device.queue.copyExternalImageToTexture({ source: scratch }, { texture: this.background }, [scratch.width,scratch.height]); } catch { /* Canvas upload unavailable. */ }
  }

  private copyBackground(source: CanvasImageSource) {
    const ctx = this.uploadContext, canvas = this.uploadCanvas; if (!ctx || !canvas) return;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    try {
      ctx.drawImage(source,0,0,canvas.width,canvas.height);
      this.device.queue.copyExternalImageToTexture({ source: canvas }, { texture: this.background }, [canvas.width,canvas.height]);
    } catch { /* Invalid, cross-origin or not-yet-ready source. */ }
  }

  private fillBackground() {
    if (!this.background || !this.device) return;
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view: this.background.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0.18, g: 0.20, b: 0.25, a: 1 } }] });
    pass.end(); this.device.queue.submit([encoder.finish()]);
  }

  private ensureCapacity(glassCount: number, shapeCount: number, paintCount: number) {
    if (glassCount > this.glassCapacity) {
      this.glasses.destroy(); this.glassCapacity = 2 ** Math.ceil(Math.log2(glassCount));
      this.glasses = this.device.createBuffer({ size: this.glassCapacity * GLASS_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    }
    if (shapeCount > this.shapeCapacity) {
      this.gshapes.destroy(); this.shapeCapacity = 2 ** Math.ceil(Math.log2(shapeCount));
      this.gshapes = this.device.createBuffer({ size: this.shapeCapacity * SHAPE_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    }
    if (paintCount > this.paintCapacity) {
      this.paintBuffer.destroy(); this.paintCapacity = 2 ** Math.ceil(Math.log2(paintCount));
      this.paintBuffer = this.device.createBuffer({ size: this.paintCapacity * PAINT_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    }
  }

  private packPaint(frame: GlassFrame, shapes: readonly PaintShape[]) {
    if (!shapes.length) return;
    const dpr = frame.dpr, width = this.canvas.width, height = this.canvas.height;
    const data = new ArrayBuffer(shapes.length * PAINT_BYTES), view = new DataView(data);
    shapes.forEach((shape, index) => {
      const base = index * PAINT_BYTES;
      let bounds: number[], uv = [0,0,0,0], color: Color, color2: Color, radius = [0,0], stroke = 0, soft = 0, kind = 0, power = 2;
      if (shape.kind === 'rect') {
        const r = shape.rect, corner = resolveCorner(shape.corner ?? 0, r.width, r.height);
        bounds = [r.x,r.y,r.x+r.width,r.y+r.height].map(v=>v*dpr);
        uv = [shape.direction?.x ?? 0, shape.direction?.y ?? 0, 0, 0];
        color = shape.color; color2 = shape.color2 ?? shape.color;
        radius = [corner.radius.x*dpr,corner.radius.y*dpr]; stroke = (shape.stroke ?? 0)*dpr; soft = (shape.softness ?? 0)*dpr; power = corner.power;
      } else if (shape.kind === 'line') {
        bounds = [shape.from.x,shape.from.y,shape.to.x,shape.to.y].map(v=>v*dpr);
        color = shape.color; color2 = shape.color; stroke = Math.max((shape.width ?? 1)*.5*dpr,.35); kind = 5;
      } else {
        bounds = [shape.center.x-shape.radius,shape.center.y-shape.radius,shape.center.x+shape.radius,shape.center.y+shape.radius].map(v=>v*dpr);
        color = shape.startColor; color2 = shape.endColor; radius = [shape.start, Math.max(0,Math.min(Math.PI*2,shape.sweep))];
        stroke = shape.width*.5*dpr; kind = 4;
      }
      [bounds,uv,color.toArray(),color2.toArray(),radius].forEach((values, group) => values.forEach((v,i)=>view.setFloat32(base+[0,16,32,48,64][group]+i*4,v,true)));
      view.setFloat32(base+72,stroke,true); view.setFloat32(base+76,soft,true);
      [0,0,width,height].forEach((v,i)=>view.setFloat32(base+80+i*4,v,true));
      view.setUint32(base+96,kind,true); view.setUint32(base+100,0,true); view.setFloat32(base+104,power,true); view.setFloat32(base+108,0,true);
    });
    this.device.queue.writeBuffer(this.paintBuffer,0,data);
  }

  private packBuffers(frame: GlassFrame, elements: GlassElement[]) {
    const { dpr } = frame;
    const pixelsWidth = this.canvas.width, pixelsHeight = this.canvas.height;
    const global = new Float32Array([pixelsWidth, pixelsHeight, pixelsWidth, pixelsHeight, 0.42, -0.9, frame.time, dpr, 0, 0, 0, 0]);
    this.device.queue.writeBuffer(this.globals, 0, global);
    this.device.queue.writeBuffer(this.masks, 0, new Uint8Array(MASK_BYTES));
    if (!elements.length) return;
    const glassData = new ArrayBuffer(elements.length * GLASS_BYTES), glassView = new DataView(glassData);
    const shapesData = new ArrayBuffer(elements.reduce((n, e) => n + e.shapes.length, 0) * SHAPE_BYTES);
    const shapesView = new DataView(shapesData);
    let shapeStart = 0;
    const theme: Theme = frame.theme ?? createTheme();
    elements.forEach((element, index) => {
      const material = element.material ?? Materials.REGULAR;
      const bounds = boundsFor(element.shapes);
      const size = element.shapes.map(s => Math.min(s.rect.width, s.rect.height));
      const minHalf = Math.max(0.25, Math.min(...size) * 0.5);
      const scaleDepth = Math.min(1, minHalf * 0.98 / Math.max(material.depth, 0.1));
      const presence = element.presence;
      const materialTintResponse = material.glassTintResponse;
      const setting = theme.glassTint;
      const frost = Math.max((setting - 0.35) / 0.65, 0) * materialTintResponse;
      const clear = Math.max((0.35 - setting) / 0.35, 0) * materialTintResponse;
      const solidUi = theme.reduceTransparency ? materialTintResponse : 0;
      const dark = element.darkness ?? Number(theme.dark);
      let lo = lerpPair(material.lightRange[0], material.darkRange[0], dark);
      let hi = lerpPair(material.lightRange[1], material.darkRange[1], dark);
      const solid = Math.max(solidUi * 0.9, frost * 0.72);
      const target = lerpPair(0.97, 0.13, dark);
      if (!material.tint) { lo *= 1 - 0.05 * clear; hi = lerpPair(hi, 1, 0.25 * clear); }
      if (!material.tint || material.tintFollow > 0.5) { lo = lerpPair(lo, target, solid); hi = lerpPair(hi, lerpPair(1, 0.18, dark), solid); }
      const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      const grow = material.shadowRadius * 2 + Math.abs(material.shadowY) + 3;
      const tint = material.tint ?? Color.TRANSPARENT;
      const base = index * GLASS_BYTES;
      writeVec4(glassView, base, scaleRect(bounds, dpr, grow + element.fuse * 0.3));
      writeVec4(glassView, base + 16, [0, 0, pixelsWidth, pixelsHeight]);
      writeVec4(glassView, base + 32, [material.sideways, material.cornerDispersion, dark, material.tintFollow]);
      glassView.setUint32(base + 48, shapeStart, true); glassView.setUint32(base + 52, element.shapes.length, true);
      glassView.setUint32(base + 56, 0, true); glassView.setFloat32(base + 60, element.fuse * dpr, true);
      const refraction = material.refraction * Math.max(scaleDepth, 0.35) * presence;
      const floats = [refraction*dpr, material.depth*scaleDepth*dpr, material.outerRefraction*scaleDepth*presence*dpr,
        material.outerDepth*scaleDepth*dpr, material.dispersion, (material.blur*(1+frost*1.5)*(1-.62*clear)+12*solidUi)*dpr*Math.sqrt(presence),
        lerpPair(1,material.magnify,presence), presence, lo, hi, material.saturation, element.lightBend,
        Math.min(material.rim*lerpPair(1,.72,dark),1), material.rimWidth*Math.max(dpr,1), Math.min(material.darkEdge+(theme.increaseContrast&&material.rim>0?.5:0),.9), material.lightSpill*presence,
        material.innerGlow*lerpPair(1,.6,dark), material.innerShadow, element.brightness, material.rimBase,
        material.pinch*scaleDepth*presence*dpr, material.pinchWidth*scaleDepth*dpr, center.x*dpr, center.y*dpr,
        Math.min(material.shadow*(1+element.shadowBoost),.6)*presence, material.shadowRadius*dpr, material.shadowY*dpr, material.shadowTint,
        (element.glow?.position.x ?? center.x)*dpr, (element.glow?.position.y ?? center.y)*dpr, (element.glow?.strength ?? 0)*presence,
        Math.max(22,Math.min(70,Math.max(bounds.width,bounds.height)*.5))*dpr, 0,0,0,0];
      floats.forEach((v, i) => glassView.setFloat32(base + 64 + i*4, v, true));
      element.shapes.forEach((shape, si) => {
        const r = shape.rect, corner = resolveCorner(shape.corner, r.width, r.height), color = shape.tint ?? tint;
        const at = (shapeStart + si) * SHAPE_BYTES;
        const values = [ (r.x+r.width/2)*dpr, (r.y+r.height/2)*dpr, r.width*.5*dpr, r.height*.5*dpr,
          corner.radius.x*dpr, corner.radius.y*dpr, corner.power, color.a, color.r, color.g, color.b, color.a ];
        values.forEach((v, i) => shapesView.setFloat32(at+i*4,v,true));
      });
      shapeStart += element.shapes.length;
    });
    this.device.queue.writeBuffer(this.glasses, 0, glassData);
    if (shapesData.byteLength) this.device.queue.writeBuffer(this.gshapes, 0, shapesData);
  }

  destroy() {
    if (this.disposed) return; this.disposed = true;
    this.background?.destroy(); this.blur?.destroy(); this.globals?.destroy(); this.masks?.destroy();
    this.glasses?.destroy(); this.gshapes?.destroy(); this.device?.destroy();
    this.paintBuffer?.destroy(); this.dummyTexture?.destroy();
  }
}

function lerpPair(a:number,b:number,t:number){return a+(b-a)*t;}
function writeVec4(view:DataView, at:number, values:number[]){values.forEach((v,i)=>view.setFloat32(at+i*4,v,true));}
function scaleRect(r:Rect,dpr:number,grow:number):number[]{return [(r.x-grow)*dpr,(r.y-grow)*dpr,(r.x+r.width+grow)*dpr,(r.y+r.height+grow)*dpr];}
function boundsFor(shapes:GlassElement['shapes']):Rect{
  const x=Math.min(...shapes.map(s=>s.rect.x)), y=Math.min(...shapes.map(s=>s.rect.y));
  const right=Math.max(...shapes.map(s=>s.rect.x+s.rect.width)), bottom=Math.max(...shapes.map(s=>s.rect.y+s.rect.height));
  return {x,y,width:right-x,height:bottom-y};
}
function parseCssColor(value?:string):Color{
  if(!value)return Color.WHITE.alpha(.2);
  const rgb=value.match(/rgba?\(([^)]+)\)/);
  if(rgb){const c=rgb[1].split(',').map(Number);return Color.rgba((c[0]??255)/255,(c[1]??255)/255,(c[2]??255)/255,c[3]??1);}
  const hex=value.match(/^#([\da-f]{3}|[\da-f]{6})$/i)?.[1];
  if(hex){const h=hex.length===3?[...hex].map(v=>v+v).join(''):hex;return Color.rgb(parseInt(h.slice(0,2),16)/255,parseInt(h.slice(2,4),16)/255,parseInt(h.slice(4,6),16)/255);}
  return Color.WHITE.alpha(.2);
}
