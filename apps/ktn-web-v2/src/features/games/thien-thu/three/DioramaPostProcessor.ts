import * as THREE from 'three';

export interface PostProcessThemeConfig {
  bloomStrength: number;
  bloomThreshold: number;
  tiltStrength: number;
  saturation: number;
  exposure: number;
  vignetteColor: THREE.Color;
  vignetteStrength: number;
  dayShadowTint: THREE.Color;
  dayHighlightTint: THREE.Color;
  duskTint: THREE.Color;
}

/**
 * Hậu kỳ GPU thực (tái hiện pipeline `_M` của Frog Ferry trên WebGL2):
 * 1) Render cảnh HDR vào HalfFloat RenderTarget
 * 2) 2 lượt Gaussian Blur tách trục (ngang + dọc) kèm kích hoạt Bloom ngưỡng sáng
 * 3) Composite Tilt-Shift tiêu cự hình elip bám theo thuyền + Spotlight Lift + Split-Tone Color Grade + ACESFilmic
 */
export class DioramaPostProcessor {
  private readonly renderer: THREE.WebGLRenderer;
  private sceneTarget: THREE.WebGLRenderTarget;
  private blurTempTarget: THREE.WebGLRenderTarget;
  private blurFinalTarget: THREE.WebGLRenderTarget;

  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadMesh: THREE.Mesh;

  private readonly blurHMat: THREE.ShaderMaterial;
  private readonly blurVMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;

  private width = 1280;
  private height = 720;
  private pixelRatio = 1.5;
  private isMobile = false;
  public lastSceneDrawCalls = 0;
  public lastSceneTriangles = 0;

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number, pixelRatio = 1.5) {
    this.renderer = renderer;
    this.width = Math.max(320, width);
    this.height = Math.max(240, height);
    this.pixelRatio = THREE.MathUtils.clamp(pixelRatio, 1.25, 2.0);
    this.isMobile = this.width < 768;

    const rtW = Math.max(480, Math.floor(this.width * this.pixelRatio));
    const rtH = Math.max(360, Math.floor(this.height * this.pixelRatio));
    const bw = Math.max(160, Math.floor(rtW * 0.42));
    const bh = Math.max(160, Math.floor(rtH * 0.42));

    this.sceneTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      samples: this.renderer.capabilities.isWebGL2 ? (this.isMobile ? 2 : 4) : 0,
      depthBuffer: true,
    });
    this.blurTempTarget = new THREE.WebGLRenderTarget(bw, bh, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.blurFinalTarget = new THREE.WebGLRenderTarget(bw, bh, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });

    const baseVert = `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `;

    this.blurHMat = new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: this.sceneTarget.texture },
        uTexelStep: { value: new THREE.Vector2(1.35 / bw, 0) },
      },
      vertexShader: baseVert,
      fragmentShader: `
        uniform sampler2D tInput;
        uniform vec2 uTexelStep;
        varying vec2 vUv;
        void main() {
          vec3 sum = texture2D(tInput, vUv).rgb * 0.227027;
          sum += texture2D(tInput, vUv + uTexelStep * 1.384615).rgb * 0.316216;
          sum += texture2D(tInput, vUv - uTexelStep * 1.384615).rgb * 0.316216;
          sum += texture2D(tInput, vUv + uTexelStep * 3.230769).rgb * 0.070270;
          sum += texture2D(tInput, vUv - uTexelStep * 3.230769).rgb * 0.070270;
          gl_FragColor = vec4(sum, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.blurVMat = new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: this.blurTempTarget.texture },
        uTexelStep: { value: new THREE.Vector2(0, 1.35 / bh) },
      },
      vertexShader: baseVert,
      fragmentShader: this.blurHMat.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.sceneTarget.texture },
        tBlur: { value: this.blurFinalTarget.texture },
        uTexelSize: { value: new THREE.Vector2(1 / rtW, 1 / rtH) },
        uBoatUV: { value: new THREE.Vector2(0.5, 0.45) },
        uAspect: { value: this.width / Math.max(1, this.height) },
        uNight: { value: 0.0 },
        uExposure: { value: 0.96 },
        uBloomStrength: { value: 0.22 },
        uBloomThreshold: { value: 1.15 },
        uTiltStrength: { value: 0.54 },
        uSaturation: { value: 1.12 },
        uVignetteColor: { value: new THREE.Color('#092930') },
        uVignetteStrength: { value: 0.18 },
        uDayShadowTint: { value: new THREE.Color('#E8FBF8') },
        uDayHighlightTint: { value: new THREE.Color('#FFFBF0') },
        uDuskTint: { value: new THREE.Color('#8BA6E8') },
      },
      vertexShader: baseVert,
      fragmentShader: `
        uniform sampler2D tScene;
        uniform sampler2D tBlur;
        uniform vec2 uTexelSize;
        uniform vec2 uBoatUV;
        uniform float uAspect;
        uniform float uNight;
        uniform float uExposure;
        uniform float uBloomStrength;
        uniform float uBloomThreshold;
        uniform float uTiltStrength;
        uniform float uSaturation;
        uniform vec3 uVignetteColor;
        uniform float uVignetteStrength;
        uniform vec3 uDayShadowTint;
        uniform vec3 uDayHighlightTint;
        uniform vec3 uDuskTint;
        varying vec2 vUv;

        float calcLuma(vec3 rgb) {
          return dot(rgb, vec3(0.299, 0.587, 0.114));
        }

        // Khử răng cưa cạnh định hướng FXAA trên ảnh HDR siêu lấy mẫu
        vec3 sampleFXAA(sampler2D tex, vec2 uv, vec2 texel) {
          vec3 rgbM  = texture2D(tex, uv).rgb;
          vec3 rgbNW = texture2D(tex, uv + vec2(-texel.x, -texel.y)).rgb;
          vec3 rgbNE = texture2D(tex, uv + vec2( texel.x, -texel.y)).rgb;
          vec3 rgbSW = texture2D(tex, uv + vec2(-texel.x,  texel.y)).rgb;
          vec3 rgbSE = texture2D(tex, uv + vec2( texel.x,  texel.y)).rgb;

          float lumaM  = calcLuma(rgbM);
          float lumaNW = calcLuma(rgbNW);
          float lumaNE = calcLuma(rgbNE);
          float lumaSW = calcLuma(rgbSW);
          float lumaSE = calcLuma(rgbSE);

          float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
          float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
          float range = lumaMax - lumaMin;
          if (range < max(0.0312, lumaMax * 0.125)) {
            return rgbM;
          }

          vec2 dir;
          dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
          dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));
          float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.03125, 0.0078125);
          float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
          dir = clamp(dir * rcpDirMin, vec2(-6.0), vec2(6.0)) * texel;

          vec3 rgbA = 0.5 * (
            texture2D(tex, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
            texture2D(tex, uv + dir * (2.0 / 3.0 - 0.5)).rgb
          );
          vec3 rgbB = rgbA * 0.5 + 0.25 * (
            texture2D(tex, uv + dir * -0.5).rgb +
            texture2D(tex, uv + dir *  0.5).rgb
          );
          float lumaB = calcLuma(rgbB);
          if (lumaB < lumaMin || lumaB > lumaMax) {
            return rgbA;
          }
          return rgbB;
        }

        vec3 acesFilm(vec3 x) {
          float a = 2.51;
          float b = 0.03;
          float c = 2.43;
          float d = 0.59;
          float e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }

        void main() {
          vec3 sharp = sampleFXAA(tScene, vUv, uTexelSize);
          vec3 blurred = texture2D(tBlur, vUv).rgb;

          // Tiêu cự mô hình thu nhỏ: 70% trung tâm sắc nét 100%, rìa trên/dưới tan Bokeh kem mịn
          vec2 delta = vec2((vUv.x - uBoatUV.x) * min(uAspect, 1.8) / 1.42, vUv.y - uBoatUV.y);
          float ellipDist = length(delta);
          float inCenterOval = smoothstep(0.56, 0.40, ellipDist) * smoothstep(0.32, 0.23, abs(vUv.y - 0.48));
          float topEdge = smoothstep(0.73, 0.96, vUv.y);
          float bottomEdge = smoothstep(0.24, 0.03, vUv.y);
          float radialEdge = smoothstep(0.58, 0.94, ellipDist) * 0.46;
          float blurWeight = max(max(topEdge, bottomEdge), radialEdge);
          float blurMix = clamp(blurWeight * uTiltStrength * (1.0 - inCenterOval), 0.0, 0.62);

          vec3 col = mix(sharp, blurred, blurMix);

          // Bloom nhẹ từ vùng HDR (ánh nắng lấp lánh trên nước & Ngọn Đèn)
          float blurLuma = dot(blurred, vec3(0.2126, 0.7152, 0.0722));
          float bloomMask = max(0.0, blurLuma - uBloomThreshold);
          col += blurred * bloomMask * uBloomStrength;

          // Boat Spotlight Lift (+9% sáng ấm vùng trung tâm quanh phương tiện)
          float spotlight = smoothstep(0.64, 0.24, ellipDist);
          col *= 1.0 + spotlight * 0.09;

          // Bão hòa màu dịu ở vùng rìa
          float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = max(vec3(0.0), mix(vec3(luma), col, uSaturation + blurMix * 0.1));

          // Split-Tone nhẹ (Vùng tối ngọc / vùng sáng ấm)
          vec3 dayGrade = mix(uDayShadowTint, uDayHighlightTint, smoothstep(0.14, 0.85, luma));
          col *= mix(dayGrade, uDuskTint, uNight * 0.35);

          // Vignette elip dịu ở 4 góc
          vec2 vigUv = (vUv - 0.5) * vec2(1.12, 1.0);
          float vig = smoothstep(0.52, 0.98, length(vigUv)) * uVignetteStrength;
          col = mix(col, col * uVignetteColor, vig);

          // ACES Filmic + Linear to sRGB
          col = acesFilm(col * uExposure);
          col = pow(col, vec3(1.0 / 2.2));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compositeMat);
    this.quadScene.add(this.quadMesh);
  }

  public setTheme(cfg: PostProcessThemeConfig, nightFactor: number): void {
    const u = this.compositeMat.uniforms;
    u.uBloomStrength.value = cfg.bloomStrength;
    u.uBloomThreshold.value = cfg.bloomThreshold;
    u.uTiltStrength.value = cfg.tiltStrength;
    u.uSaturation.value = cfg.saturation;
    u.uExposure.value = cfg.exposure;
    u.uVignetteColor.value.copy(cfg.vignetteColor);
    u.uVignetteStrength.value = cfg.vignetteStrength;
    u.uDayShadowTint.value.copy(cfg.dayShadowTint);
    u.uDayHighlightTint.value.copy(cfg.dayHighlightTint);
    u.uDuskTint.value.copy(cfg.duskTint);
    u.uNight.value = nightFactor;
  }

  public setBoatScreenUV(u: number, v: number): void {
    this.compositeMat.uniforms.uBoatUV.value.set(
      THREE.MathUtils.clamp(u, 0.15, 0.85),
      THREE.MathUtils.clamp(v, 0.15, 0.85)
    );
  }

  public resize(width: number, height: number, pixelRatio = 1.5): void {
    this.width = Math.max(320, width);
    this.height = Math.max(240, height);
    this.pixelRatio = THREE.MathUtils.clamp(pixelRatio, 1.25, 2.0);
    this.isMobile = this.width < 768;

    const rtW = Math.max(480, Math.floor(this.width * this.pixelRatio));
    const rtH = Math.max(360, Math.floor(this.height * this.pixelRatio));
    const bw = Math.max(160, Math.floor(rtW * 0.42));
    const bh = Math.max(160, Math.floor(rtH * 0.42));

    this.sceneTarget.setSize(rtW, rtH);
    this.blurTempTarget.setSize(bw, bh);
    this.blurFinalTarget.setSize(bw, bh);
    this.compositeMat.uniforms.uTexelSize.value.set(1 / rtW, 1 / rtH);
    this.compositeMat.uniforms.uAspect.value = this.width / Math.max(1, this.height);
  }

  public render(scene: THREE.Scene, camera: THREE.Camera): void {
    const prevTone = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;

    const bw = this.blurTempTarget.width;
    const bh = this.blurTempTarget.height;

    // Pass 1: Render cảnh HDR siêu lấy mẫu vào sceneTarget
    this.renderer.setRenderTarget(this.sceneTarget);
    this.renderer.render(scene, camera);
    this.lastSceneDrawCalls = this.renderer.info.render.calls;
    this.lastSceneTriangles = this.renderer.info.render.triangles;

    // Pass 2a & 2b: Vòng Bokeh 1 (bước 1.35 texel)
    this.blurHMat.uniforms.tInput.value = this.sceneTarget.texture;
    this.blurHMat.uniforms.uTexelStep.value.set(1.35 / bw, 0);
    this.quadMesh.material = this.blurHMat;
    this.renderer.setRenderTarget(this.blurTempTarget);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.blurVMat.uniforms.tInput.value = this.blurTempTarget.texture;
    this.blurVMat.uniforms.uTexelStep.value.set(0, 1.35 / bh);
    this.quadMesh.material = this.blurVMat;
    this.renderer.setRenderTarget(this.blurFinalTarget);
    this.renderer.render(this.quadScene, this.quadCamera);

    // Pass 3a & 3b: Vòng Bokeh 2 (bước 2.85 texel) tạo độ mờ quang học mịn như kem
    this.blurHMat.uniforms.tInput.value = this.blurFinalTarget.texture;
    this.blurHMat.uniforms.uTexelStep.value.set(2.85 / bw, 0);
    this.quadMesh.material = this.blurHMat;
    this.renderer.setRenderTarget(this.blurTempTarget);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.blurVMat.uniforms.tInput.value = this.blurTempTarget.texture;
    this.blurVMat.uniforms.uTexelStep.value.set(0, 2.85 / bh);
    this.quadMesh.material = this.blurVMat;
    this.renderer.setRenderTarget(this.blurFinalTarget);
    this.renderer.render(this.quadScene, this.quadCamera);

    // Pass 4: FXAA + Composite Tilt-Shift + Spotlight Lift + ACES out to screen
    this.quadMesh.material = this.compositeMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.renderer.toneMapping = prevTone;
  }

  public dispose(): void {
    this.sceneTarget.dispose();
    this.blurTempTarget.dispose();
    this.blurFinalTarget.dispose();
    this.blurHMat.dispose();
    this.blurVMat.dispose();
    this.compositeMat.dispose();
    this.quadMesh.geometry.dispose();
  }
}
