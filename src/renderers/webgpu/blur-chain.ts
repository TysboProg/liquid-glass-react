/** Owns a renderable mip chain used as the blurred backdrop. */
export class BlurChain {
  readonly texture: GPUTexture;
  readonly view: GPUTextureView;
  readonly levels: number;
  private readonly pipeline: GPURenderPipeline;
  private readonly sampler: GPUSampler;
  constructor(private readonly device: GPUDevice, width: number, height: number, levels = 6) {
    this.levels = Math.min(levels, 1 + Math.floor(Math.log2(Math.max(width, height))));
    this.texture = device.createTexture({
      label: 'liquid-glass-backdrop-mips', size: [width, height, 1], mipLevelCount: this.levels,
      format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST,
    });
    this.view = this.texture.createView({ baseMipLevel: 0, mipLevelCount: this.levels });
    const module = device.createShaderModule({ code: `
      @group(0) @binding(0) var src: texture_2d<f32>; @group(0) @binding(1) var smp: sampler;
      struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
      @vertex fn vs(@builtin(vertex_index) i:u32)->Out { let c=vec2f(f32(i&1u),f32((i>>1u)&1u)); var o:Out; o.pos=vec4f(c.x*2.0-1.0,1.0-c.y*2.0,0.0,1.0); o.uv=c; return o; }
      @fragment fn fs(o:Out)->@location(0) vec4f { let px=1.0/vec2f(textureDimensions(src)); var c=textureSampleLevel(src,smp,o.uv,0.0)*4.0;
        c+=textureSampleLevel(src,smp,o.uv+px*vec2f(-1.0,-1.0),0.0); c+=textureSampleLevel(src,smp,o.uv+px*vec2f(1.0,-1.0),0.0);
        c+=textureSampleLevel(src,smp,o.uv+px*vec2f(-1.0,1.0),0.0); c+=textureSampleLevel(src,smp,o.uv+px*vec2f(1.0,1.0),0.0); return c/8.0; }` });
    this.pipeline = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] }, primitive: { topology: 'triangle-strip' } });
    this.sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  }
  encode(encoder: GPUCommandEncoder) {
    for (let level = 1; level < this.levels; level++) {
      const source = this.texture.createView({ baseMipLevel: level - 1, mipLevelCount: 1 });
      const target = this.texture.createView({ baseMipLevel: level, mipLevelCount: 1 });
      const group = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: source }, { binding: 1, resource: this.sampler },
      ] });
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(this.pipeline); pass.setBindGroup(0, group); pass.draw(4); pass.end();
    }
  }
  destroy() { this.texture.destroy(); }
}
