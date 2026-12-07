import * as THREE from 'three';
import { STOREFRONT_PALETTE } from '@/styles/tokens';
import { evaluateHeroTimeline, lerp } from './timeline';

const PALETTE = {
  creamTop: new THREE.Color(STOREFRONT_PALETTE.cream50),
  creamHorizon: new THREE.Color(STOREFRONT_PALETTE.cream100),
  forest: new THREE.Color(STOREFRONT_PALETTE.forest800),
  deepEmerald: new THREE.Color(STOREFRONT_PALETTE.forest900),
  gold: new THREE.Color(STOREFRONT_PALETTE.gold500),
  champagne: new THREE.Color(STOREFRONT_PALETTE.gold400),
  umber: new THREE.Color(STOREFRONT_PALETTE.ink600),
  ink: new THREE.Color(STOREFRONT_PALETTE.ink900),
};

/**
 * Checks whether the current environment supports WebGL rendering cleanly.
 */
export function isWebGLAvailable() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    if (typeof canvas.getContext !== 'function') return false;
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * Procedural studio + champagne-gold environment cubemap baked via PMREMGenerator
 * so glass refraction and brushed gold reflections gleam without external HDRIs.
 */
function createStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(STOREFRONT_PALETTE.cream100);

  const domeGeo = new THREE.SphereGeometry(18, 24, 16);
  const domeMat = new THREE.MeshBasicMaterial({ color: STOREFRONT_PALETTE.cream50, side: THREE.BackSide });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const cardGeo = new THREE.PlaneGeometry(8, 5);
  const topGoldMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(STOREFRONT_PALETTE.sunGlow).multiplyScalar(2.4),
    side: THREE.DoubleSide,
  });
  const topCard = new THREE.Mesh(cardGeo, topGoldMat);
  topCard.position.set(4, 7, 4);
  topCard.lookAt(0, 0, 0);
  envScene.add(topCard);

  const rimMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(STOREFRONT_PALETTE.gold400).multiplyScalar(1.9),
    side: THREE.DoubleSide,
  });
  const rimCard = new THREE.Mesh(cardGeo, rimMat);
  rimCard.position.set(-7, 2.5, -5);
  rimCard.lookAt(0, 0, 0);
  envScene.add(rimCard);

  const floorGeo = new THREE.CircleGeometry(14, 24);
  const floorMat = new THREE.MeshBasicMaterial({ color: STOREFRONT_PALETTE.forest800, side: THREE.DoubleSide });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4;
  envScene.add(floor);

  const renderTarget = pmrem.fromScene(envScene, 0.04);

  domeGeo.dispose();
  domeMat.dispose();
  cardGeo.dispose();
  topGoldMat.dispose();
  rimMat.dispose();
  floorGeo.dispose();
  floorMat.dispose();
  pmrem.dispose();

  return renderTarget;
}

/**
 * Builds an emerald-and-gold Vespera medallion texture synchronously, then
 * composites /assets/vespera-logo.png once decoded so frame 0 is never blank.
 */
function createBottleEmblemTexture(isDisposed) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const drawFrame = (logoImg = null) => {
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;

    ctx.clearRect(0, 0, w, h);

    // Emerald medallion backing
    const bgGrad = ctx.createRadialGradient(cx, cy * 0.85, 24, cx, cy, 232);
    bgGrad.addColorStop(0, STOREFRONT_PALETTE.forestCore);
    bgGrad.addColorStop(0.7, STOREFRONT_PALETTE.forest800);
    bgGrad.addColorStop(1, STOREFRONT_PALETTE.forestShadow);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 230, 0, Math.PI * 2);
    ctx.fillStyle = bgGrad;
    ctx.fill();

    // Outer & inner champagne gold rings
    ctx.lineWidth = 10;
    ctx.strokeStyle = STOREFRONT_PALETTE.gold500;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 206, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = STOREFRONT_PALETTE.gold400;
    ctx.stroke();
    ctx.restore();

    if (logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 198, 0, Math.PI * 2);
      ctx.clip();
      const pad = 68;
      ctx.drawImage(logoImg, pad, pad, w - pad * 2, h - pad * 2);
      ctx.restore();
    } else {
      // Procedural laurel + V fallback until vespera-logo.png finishes loading
      ctx.save();
      ctx.strokeStyle = STOREFRONT_PALETTE.gold400;
      ctx.fillStyle = STOREFRONT_PALETTE.gold400;
      ctx.lineWidth = 3;
      for (let side = -1; side <= 1; side += 2) {
        for (let i = 0; i < 8; i += 1) {
          const angle = Math.PI * 0.58 + i * 0.22;
          const lx = cx + Math.sin(angle) * 145 * side;
          const ly = cy + Math.cos(angle) * 145;
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(-side * (angle - 0.5));
          ctx.beginPath();
          ctx.ellipse(0, 0, 14, 6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.font = '500 176px Georgia, "Times New Roman", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = STOREFRONT_PALETTE.cream100;
      ctx.fillText('V', cx, cy - 6);
      ctx.font = '600 28px Georgia, "Times New Roman", serif';
      ctx.fillStyle = STOREFRONT_PALETTE.gold400;
      ctx.fillText('VESPERA', cx, cy + 124);
      ctx.restore();
    }
  };

  drawFrame(null);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    if (isDisposed()) return;
    drawFrame(img);
    texture.needsUpdate = true;
  };
  img.src = '/assets/vespera-logo.png';

  return texture;
}

/**
 * Generates a curved, radially fluted ivory porcelain scallop valve geometry.
 * @param {boolean} isUpperHalf
 */
function createScallopHalfGeometry(isUpperHalf) {
  const radialSegs = 28;
  const angularSegs = 56;
  const maxRadius = 2.45;
  const minRadius = 0.08;
  const ribCount = 13;
  const spanAngle = Math.PI * 0.84;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= radialSegs; i += 1) {
    const v = i / radialSegs;
    const baseR = lerp(minRadius, maxRadius, v);

    for (let j = 0; j <= angularSegs; j += 1) {
      const u = j / angularSegs;
      const theta = (u - 0.5) * spanAngle;

      // Subtle scalloped perimeter waves
      const edgeWave = 1 + 0.042 * Math.cos(theta * ribCount) * Math.pow(v, 1.8);
      const r = baseR * edgeWave;

      // Bowl profile + crisp radial ribs tapering toward hinge & rim
      const bowl = Math.sin(v * Math.PI * 0.85) * 0.56;
      const ribAmp = 0.085 * Math.sin(v * Math.PI * 0.92);
      const ribHeight = Math.cos(theta * ribCount) * ribAmp;
      const earWing = (1 - Math.min(1, v * 4.5)) * 0.12 * Math.cos(theta * 2);

      const x = Math.sin(theta) * r;
      const z = Math.cos(theta) * r;
      const rawY = -(bowl + ribHeight + earWing);
      const y = isUpperHalf ? -rawY : rawY;

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const rowStride = angularSegs + 1;
  for (let i = 0; i < radialSegs; i += 1) {
    for (let j = 0; j < angularSegs; j += 1) {
      const a = i * rowStride + j;
      const b = a + 1;
      const c = a + rowStride;
      const d = c + 1;
      if (isUpperHalf) {
        indices.push(a, c, b, b, c, d);
      } else {
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createSkyDomeMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uDuskT: { value: 0 },
      uUnderwaterT: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uDuskT;
      uniform float uUnderwaterT;
      uniform float uTime;
      varying vec3 vWorldPos;

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);

        // Act I: Warm studio ivory cream -> sunlit champagne mist
        vec3 creamTop = vec3(0.984, 0.965, 0.933);
        vec3 creamMid = vec3(0.961, 0.929, 0.878);
        vec3 creamLow = vec3(0.925, 0.878, 0.804);
        vec3 actOneCol = mix(creamLow, mix(creamMid, creamTop, smoothstep(0.45, 0.88, h)), smoothstep(0.25, 0.65, h));

        // Act II: Champagne gold & warm amber dusk horizon
        vec3 duskTop = vec3(0.369, 0.337, 0.290);
        vec3 duskMid = vec3(0.867, 0.722, 0.471);
        vec3 duskLow = vec3(0.141, 0.188, 0.125);
        float sunGlow = pow(max(0.0, 1.0 - abs(dir.y - 0.06) * 3.4), 2.4);
        vec3 actTwoCol = mix(duskLow, mix(duskMid, duskTop, smoothstep(0.48, 0.92, h)), smoothstep(0.36, 0.62, h));
        actTwoCol += vec3(0.22, 0.15, 0.05) * sunGlow;

        // Act III: Underwater deep emerald teal with luminous caustic ceiling
        vec3 deepCol = vec3(0.075, 0.118, 0.070);
        vec3 upperWater = vec3(0.141, 0.188, 0.125);
        vec3 surfaceGlow = vec3(0.55, 0.48, 0.28);
        float ripple = 0.5 + 0.5 * sin(dir.x * 8.0 + uTime * 0.8) * cos(dir.z * 8.0 - uTime * 0.6);
        vec3 actThreeCol = mix(deepCol, upperWater, smoothstep(0.15, 0.75, h));
        actThreeCol += surfaceGlow * smoothstep(0.48, 0.96, h) * (0.35 + 0.22 * ripple);

        vec3 sky = mix(actOneCol, actTwoCol, uDuskT);
        sky = mix(sky, actThreeCol, uUnderwaterT);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}

function createCausticWaterMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uDuskT: { value: 0 },
      uUnderwaterT: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vWave;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float dist = length(pos.xy);
        float wave1 = sin(pos.x * 1.4 + uTime * 1.15) * cos(pos.y * 1.15 - uTime * 0.85) * 0.045;
        float wave2 = sin(dist * 2.6 - uTime * 1.7) * exp(-dist * 0.14) * 0.055;
        pos.z += wave1 + wave2;
        vWave = wave1 + wave2;

        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uDuskT;
      uniform float uUnderwaterT;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vWave;

      float causticPattern(vec2 p, float t) {
        vec2 i = p;
        float c = 0.0;
        float inten = 0.045;
        for (int n = 0; n < 4; n++) {
          float time = t * (0.65 - 0.12 * float(n));
          i = p + vec2(
            cos(time - i.x) + sin(time + i.y),
            sin(time - i.y) + cos(time + i.x)
          );
          c += 1.0 / max(0.08, length(vec2(p.x / (sin(i.x + time) / inten), p.y / (cos(i.y + time) / inten))));
        }
        c /= 4.0;
        c = 1.17 - pow(abs(c), 1.4);
        return clamp(pow(abs(c), 5.0), 0.0, 1.0);
      }

      void main() {
        float dist = length(vWorldPos.xz);
        float edgeFade = 1.0 - smoothstep(7.0, 19.5, dist);
        float caustics = causticPattern(vWorldPos.xz * 0.38, uTime);

        vec3 studioWater = vec3(0.91, 0.84, 0.72);
        vec3 duskWater = vec3(0.56, 0.44, 0.27);
        vec3 underWater = vec3(0.141, 0.215, 0.145);

        vec3 baseColor = mix(studioWater, duskWater, uDuskT);
        baseColor = mix(baseColor, underWater, uUnderwaterT);

        vec3 goldCaustic = mix(vec3(1.0, 0.93, 0.76), vec3(0.867, 0.722, 0.471), uDuskT);
        vec3 col = baseColor + goldCaustic * caustics * (0.58 + 0.35 * uUnderwaterT) + vec3(0.14, 0.11, 0.06) * max(0.0, vWave * 7.0);

        float alpha = (0.76 + caustics * 0.2) * edgeFade;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createVolumetricRayMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uOffset: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uTime;
      uniform float uOffset;
      varying vec2 vUv;
      void main() {
        float horizFade = sin(vUv.x * 3.14159265);
        horizFade = pow(max(0.0, horizFade), 1.8);
        float vertFade = smoothstep(0.0, 0.65, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
        float shimmer = 0.72 + 0.28 * sin(uTime * 0.9 + uOffset + vUv.x * 4.0);
        vec3 col = mix(vec3(0.45, 0.56, 0.38), vec3(0.867, 0.722, 0.471), vUv.y);
        gl_FragColor = vec4(col, horizFade * vertFade * shimmer * uOpacity);
      }
    `,
  });
}

function createBubbleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0 },
      uPixelRatio: { value: 1 },
    },
    vertexShader: `
      uniform float uPixelRatio;
      attribute float aScale;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aScale * uPixelRatio * (180.0 / max(1.0, -mvPosition.z));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c);
        if (d > 0.5) discard;
        float rim = smoothstep(0.24, 0.48, d) * (1.0 - smoothstep(0.45, 0.5, d));
        float glint = smoothstep(0.18, 0.0, length(c - vec2(-0.15, -0.15)));
        vec3 col = mix(vec3(0.86, 0.92, 0.84), vec3(0.95, 0.86, 0.66), glint);
        gl_FragColor = vec4(col, (rim * 0.75 + glint * 0.9) * uOpacity);
      }
    `,
  });
}

/**
 * Mounts and manages the full Three.js 3-act WebGL hero sequence.
 * Exposes setProgress(0..1), renderFrame(timeSec), resize(w, h), and dispose().
 *
 * @param {HTMLCanvasElement} canvas
 */
export function createHeroFilmScene(canvas) {
  let disposed = false;
  const disposables = [];
  const registerDisposable = (resource) => {
    if (resource) disposables.push(resource);
    return resource;
  };

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const envTarget = registerDisposable(createStudioEnvironment(renderer));
  scene.environment = envTarget.texture;
  scene.fog = new THREE.FogExp2(STOREFRONT_PALETTE.cream100, 0.025);

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 100);
  camera.position.set(0, 1.35, 6.2);

  // Studio + dusk lighting rig
  const ambientLight = new THREE.AmbientLight(STOREFRONT_PALETTE.cream50, 1.15);
  scene.add(ambientLight);

  const keyLight = new THREE.DirectionalLight(STOREFRONT_PALETTE.keyCream, 2.4);
  keyLight.position.set(4.5, 6.5, 4.2);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(STOREFRONT_PALETTE.gold400, 1.85);
  rimLight.position.set(-5.0, 2.2, -4.5);
  scene.add(rimLight);

  const bottleGlow = new THREE.PointLight(STOREFRONT_PALETTE.gold500, 1.4, 9);
  bottleGlow.position.set(0, 0.65, 1.4);
  scene.add(bottleGlow);

  // Sky / underwater shader dome
  const skyGeo = registerDisposable(new THREE.SphereGeometry(46, 32, 24));
  const skyMat = registerDisposable(createSkyDomeMaterial());
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyMesh);

  // Caustic water surface at y = 0
  const waterGeo = registerDisposable(new THREE.PlaneGeometry(42, 42, 84, 84));
  const waterMat = registerDisposable(createCausticWaterMaterial());
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = 0;
  scene.add(waterMesh);

  // Sculptural ivory porcelain scallop shell (Act I hero cradle)
  const shellGroup = new THREE.Group();
  shellGroup.position.set(0, -0.08, 0);
  scene.add(shellGroup);

  const shellMat = registerDisposable(
    new THREE.MeshPhysicalMaterial({
      color: STOREFRONT_PALETTE.cream50,
      roughness: 0.24,
      metalness: 0.04,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      sheen: 0.45,
      sheenColor: PALETTE.champagne,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1,
    }),
  );

  const lowerShellGeo = registerDisposable(createScallopHalfGeometry(false));
  const lowerShell = new THREE.Mesh(lowerShellGeo, shellMat);
  lowerShell.position.set(0, -0.06, -1.12);
  lowerShell.rotation.x = 0.08;
  shellGroup.add(lowerShell);

  const hingePivot = new THREE.Group();
  hingePivot.position.set(0, 0.02, -1.12);
  shellGroup.add(hingePivot);

  const upperShellGeo = registerDisposable(createScallopHalfGeometry(true));
  const upperShell = new THREE.Mesh(upperShellGeo, shellMat);
  hingePivot.add(upperShell);

  // Crystal sphere fragrance flacon + amber juice + faceted gold cap + Vespera medallion
  const bottleGroup = new THREE.Group();
  bottleGroup.position.set(0, 0.62, 0.04);
  scene.add(bottleGroup);

  const glassGeo = registerDisposable(new THREE.SphereGeometry(0.84, 48, 36));
  const glassMat = registerDisposable(
    new THREE.MeshPhysicalMaterial({
      color: STOREFRONT_PALETTE.crystalClear,
      transmission: 0.88,
      ior: 1.52,
      thickness: 1.35,
      roughness: 0.05,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.65,
      transparent: true,
    }),
  );
  const glassSphere = new THREE.Mesh(glassGeo, glassMat);
  bottleGroup.add(glassSphere);

  const liquidGeo = registerDisposable(new THREE.SphereGeometry(0.7, 36, 28));
  const liquidMat = registerDisposable(
    new THREE.MeshPhysicalMaterial({
      color: STOREFRONT_PALETTE.gold500,
      emissive: new THREE.Color(STOREFRONT_PALETTE.amberDeep),
      emissiveIntensity: 0.38,
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 0.6,
      transparent: true,
      opacity: 0.9,
    }),
  );
  const liquidSphere = new THREE.Mesh(liquidGeo, liquidMat);
  liquidSphere.scale.set(1, 0.9, 1);
  liquidSphere.position.y = -0.05;
  bottleGroup.add(liquidSphere);

  const goldMat = registerDisposable(
    new THREE.MeshStandardMaterial({
      color: STOREFRONT_PALETTE.gold400,
      metalness: 0.92,
      roughness: 0.18,
      envMapIntensity: 1.45,
    }),
  );

  const collarGeo = registerDisposable(new THREE.CylinderGeometry(0.22, 0.28, 0.24, 32));
  const collar = new THREE.Mesh(collarGeo, goldMat);
  collar.position.y = 0.88;
  bottleGroup.add(collar);

  const capGeo = registerDisposable(new THREE.CylinderGeometry(0.32, 0.26, 0.44, 8));
  const cap = new THREE.Mesh(capGeo, goldMat);
  cap.position.y = 1.21;
  bottleGroup.add(cap);

  const crownGeo = registerDisposable(new THREE.CylinderGeometry(0.2, 0.32, 0.08, 8));
  const crown = new THREE.Mesh(crownGeo, goldMat);
  crown.position.y = 1.46;
  bottleGroup.add(crown);

  // Vespera curved laurel emblem medallion on front face of the crystal sphere
  const emblemTex = registerDisposable(createBottleEmblemTexture(() => disposed));
  const emblemGeo = registerDisposable(new THREE.CircleGeometry(0.34, 40));
  const emblemMat = registerDisposable(
    new THREE.MeshStandardMaterial({
      map: emblemTex,
      roughness: 0.3,
      metalness: 0.25,
      transparent: true,
    }),
  );
  const emblemDisc = new THREE.Mesh(emblemGeo, emblemMat);
  emblemDisc.position.set(0, 0.02, 0.845);
  bottleGroup.add(emblemDisc);

  const bezelGeo = registerDisposable(new THREE.TorusGeometry(0.345, 0.016, 12, 48));
  const bezelRing = new THREE.Mesh(bezelGeo, goldMat);
  bezelRing.position.set(0, 0.02, 0.842);
  bottleGroup.add(bezelRing);

  // Act III underwater volumetric light shafts
  const raysGroup = new THREE.Group();
  scene.add(raysGroup);
  const rayGeo = registerDisposable(new THREE.PlaneGeometry(1.75, 10));
  const rayMaterials = [];
  for (let i = 0; i < 6; i += 1) {
    const rayMat = registerDisposable(createVolumetricRayMaterial());
    rayMat.uniforms.uOffset.value = i * 1.15;
    rayMaterials.push(rayMat);
    const rayMesh = new THREE.Mesh(rayGeo, rayMat);
    rayMesh.position.set(-3.2 + i * 1.28, -1.6, -1.8 + (i % 2) * 1.1);
    rayMesh.rotation.z = -0.22 + i * 0.035;
    rayMesh.rotation.y = (i - 2.5) * 0.22;
    raysGroup.add(rayMesh);
  }

  // Act III rising underwater micro-bubbles
  const bubbleCount = 150;
  const bubblePositions = new Float32Array(bubbleCount * 3);
  const bubbleScales = new Float32Array(bubbleCount);
  const bubbleSpeeds = new Float32Array(bubbleCount);
  for (let i = 0; i < bubbleCount; i += 1) {
    bubblePositions[i * 3] = (Math.random() - 0.5) * 11;
    bubblePositions[i * 3 + 1] = -Math.random() * 7.2 - 0.2;
    bubblePositions[i * 3 + 2] = (Math.random() - 0.5) * 8;
    bubbleScales[i] = 0.22 + Math.random() * 0.55;
    bubbleSpeeds[i] = 0.24 + Math.random() * 0.45;
  }
  const bubbleGeo = registerDisposable(new THREE.BufferGeometry());
  bubbleGeo.setAttribute('position', new THREE.BufferAttribute(bubblePositions, 3));
  bubbleGeo.setAttribute('aScale', new THREE.BufferAttribute(bubbleScales, 1));
  const bubbleMat = registerDisposable(createBubbleMaterial());
  const bubblePoints = new THREE.Points(bubbleGeo, bubbleMat);
  scene.add(bubblePoints);

  let currentProgress = 0;
  let lastSize = { width: 1, height: 1 };
  const lookTarget = new THREE.Vector3();
  const tempFogColor = new THREE.Color();

  function resize(width, height) {
    if (disposed) return;
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    lastSize = { width: w, height: h };
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    bubbleMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
  }

  function setProgress(progress) {
    currentProgress = progress;
  }

  function renderFrame(timeSec = 0) {
    if (disposed) return;
    const tl = evaluateHeroTimeline(currentProgress);
    const isDesktopWide = lastSize.width >= 960;

    // Subtle harmonic float
    const bob = Math.sin(timeSec * 1.45) * 0.045;

    // Scallop hinges open cleanly in Act I and fades away during Act II
    hingePivot.rotation.x = lerp(-0.18, -1.42, tl.shellOpenT);
    shellMat.opacity = tl.shellVisibilityT;
    shellGroup.visible = tl.shellVisibilityT > 0.01;
    shellGroup.position.y = -0.08 - (1 - tl.shellVisibilityT) * 0.85;

    // Bottle smoothly emerges in Act I and descends into underwater spotlight in Act III
    const bottleHeroOffset = isDesktopWide ? lerp(1.18, 0.0, tl.duskT) : 0;
    const bottleDiveOffset = isDesktopWide ? lerp(0, -1.08, tl.spotlightCardT) : 0;
    bottleGroup.position.x = bottleHeroOffset + bottleDiveOffset;
    bottleGroup.position.y = lerp(0.28, 0.68, tl.bottleRevealT) - lerp(0, 2.25, tl.diveT) + bob;
    bottleGroup.rotation.y = Math.sin(timeSec * 0.55) * 0.14 + lerp(0, 0.35, tl.duskT) - lerp(0, 0.25, tl.diveT);
    bottleGroup.rotation.z = Math.sin(timeSec * 0.7) * 0.025;

    // Camera orbit + dive choreography
    const orbitAngle = lerp(0.14, Math.PI * 0.72, tl.duskT) - lerp(0, Math.PI * 0.52, tl.diveT);
    const radius = lerp(5.4, 4.75, tl.duskT);
    const camY = lerp(1.38, 0.92, tl.duskT) - lerp(0, 3.05, tl.diveT);
    const stageShiftX = isDesktopWide ? lerp(0.7, 0.0, tl.duskT) - lerp(0, 0.35, tl.spotlightCardT) : 0;

    camera.position.set(
      stageShiftX + Math.sin(orbitAngle) * radius,
      camY,
      Math.cos(orbitAngle) * radius,
    );
    lookTarget.set(
      bottleGroup.position.x * 0.55,
      bottleGroup.position.y + 0.18,
      bottleGroup.position.z,
    );
    camera.lookAt(lookTarget);

    // Atmosphere & lighting transition
    skyMat.uniforms.uTime.value = timeSec;
    skyMat.uniforms.uDuskT.value = tl.duskT;
    skyMat.uniforms.uUnderwaterT.value = tl.underwaterT;

    waterMat.uniforms.uTime.value = timeSec;
    waterMat.uniforms.uDuskT.value = tl.duskT;
    waterMat.uniforms.uUnderwaterT.value = tl.underwaterT;

    tempFogColor.copy(PALETTE.creamHorizon).lerp(PALETTE.champagne, tl.duskT * 0.7).lerp(PALETTE.deepEmerald, tl.underwaterT);
    scene.fog.color.copy(tempFogColor);
    scene.fog.density = lerp(0.022, 0.055, tl.underwaterT);

    ambientLight.intensity = lerp(1.15, 0.65, tl.underwaterT);
    keyLight.intensity = lerp(2.4, 1.5, tl.underwaterT);
    bottleGlow.position.set(bottleGroup.position.x, bottleGroup.position.y + 0.2, bottleGroup.position.z + 1.2);
    bottleGlow.intensity = lerp(1.35, 2.25, tl.duskT);

    // Underwater volumetric shafts & rising bubbles
    raysGroup.visible = tl.underwaterT > 0.02;
    for (let i = 0; i < rayMaterials.length; i += 1) {
      rayMaterials[i].uniforms.uTime.value = timeSec;
      rayMaterials[i].uniforms.uOpacity.value = tl.underwaterT * 0.24;
    }

    bubblePoints.visible = tl.underwaterT > 0.02;
    bubbleMat.uniforms.uOpacity.value = tl.underwaterT * 0.82;
    if (bubblePoints.visible) {
      const posAttr = bubbleGeo.getAttribute('position');
      for (let i = 0; i < bubbleCount; i += 1) {
        let by = bubblePositions[i * 3 + 1] + bubbleSpeeds[i] * 0.016;
        if (by > -0.15) {
          by = -7.2;
        }
        bubblePositions[i * 3 + 1] = by;
      }
      posAttr.needsUpdate = true;
    }

    renderer.render(scene, camera);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const item of disposables) {
      if (typeof item?.dispose === 'function') {
        item.dispose();
      }
    }
    disposables.length = 0;
    renderer.dispose();
  }

  return {
    setProgress,
    renderFrame,
    resize,
    dispose,
  };
}
