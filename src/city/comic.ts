import {
  BackSide,
  Color,
  type DataTexture,
  MeshBasicMaterial,
  MeshLambertMaterial,
  ShaderMaterial,
  Vector2,
  Vector4,
} from '@iwsdk/core';

/**
 * Comic-book rendering. Colours are flat; the sun only decides where the
 * printed shade goes, and shade fades in as Ben-Day dots. Dots and lines are
 * drawn on the surfaces themselves (not on the screen), so both eyes see the
 * same picture and nothing slides when your head moves. Line and dot sizes
 * follow distance, and both fade out before they get too small to draw cleanly.
 */

/** Explosion flashes: xyz position, w strength. */
export const flashes = [new Vector4(0, -99, 0, 0), new Vector4(0, -99, 0, 0)];
export const INK = 0x1a1026;
export const HAZE = 0x9fe0f7;

/** Line width and dot spacing per metre of distance. */
const pen = { value: new Vector2(0.0024, 0.0125) };
const ink = { value: new Color(INK) };
const haze = { value: new Color(HAZE) };

export function setPen(line: number, dot: number): void {
  pen.value.set(line, dot);
}

export const DOTS = /* glsl */ `
  // Halftone screen at 45 degrees. Two dyadic sizes cross-fade so spacing stays even at any range.
  float dots(vec2 p, float size, float cover) {
    if (cover < 0.004) return 0.0;
    float l = log2(max(size, 1e-4));
    float i = floor(l);
    p = mat2(0.7071, 0.7071, -0.7071, 0.7071) * p * exp2(-i);
    float w = max(length(dFdx(p)), length(dFdy(p)));
    float r = 0.564 * sqrt(cover) * (1.0 + 0.254 * cover * cover);
    float a = 1.0 - smoothstep(r - w * 0.7, r + w * 0.7, length(fract(p) - 0.5));
    float b = 1.0 - smoothstep(r - w * 0.35, r + w * 0.35, length(fract(p * 0.5) - 0.5));
    float d = mix(a, b, smoothstep(0.3, 0.7, l - i));
    d = mix(d, cover, smoothstep(0.28, 0.6, w));
    return max(d, smoothstep(0.93, 1.0, cover));
  }`;

const FRAGMENT_HEAD = /* glsl */ `#include <common>
  uniform sampler2D uNoise;
  uniform vec4 uFlash[2];
  uniform vec2 uPen;
  uniform vec3 uInk;
  uniform vec3 uHaze;
  varying float vKind;
  varying vec2 vM;
  varying vec3 vWorld;
  varying vec4 vEdge;
  ${DOTS}
  // Ink along the edges of a face. Lines never eat more than a fifth of it.
  float edgeInk(float a, float b, float width) {
    float px = max(fwidth(a), fwidth(b));
    if (px <= 0.0) return 0.0;
    float dim = a + b;
    float w = min(width, dim * 0.2);
    return (1.0 - smoothstep(w - px * 0.5, w + px * 0.5, min(a, b))) * smoothstep(3.0, 9.0, dim / px);
  }
  // A pen line around the point where 'd' (metres) is zero.
  float stroke(float d, float px, float width) {
    return 1.0 - smoothstep(width * 0.5 - px * 0.5, width * 0.5 + px * 0.5, abs(d));
  }
  vec4 cellNoise(vec2 id) { return textureLod(uNoise, (id + 0.5) / 61.0, 0.0); }`;

const FRAGMENT_SURFACE = /* glsl */ `#include <color_fragment>
  // Measured per pixel: interpolating a length across a large face is badly wrong.
  float vDist = length(vViewPosition);
  vec3 base = diffuseColor.rgb;
  float mark = 0.0;
  float gleam = 0.0;
  float lineW = uPen.x * vDist;
  float kindId = floor(vKind + 0.02);
  float variant = vKind - kindId;
  float drop = 0.0;
  {
    float k = kindId;
    vec2 dm = fwidth(vM);
    float pxm = max(dm.x, dm.y);
    if (k < 0.5) {
      drop = 1.0;
      if (variant > 0.1 && variant < 0.3) {
        // A few block joints, as an inker would suggest them.
        vec2 cell = vec2(1.0, 0.5);
        vec2 b = vM / cell;
        b.x += 0.5 * mod(floor(b.y), 2.0);
        vec4 id = cellNoise(floor(b));
        vec2 f = fract(b) * cell;
        float on = step(0.5, id.a);
        float under = stroke(f.y, dm.y, lineW * 0.8) * step(f.x, cell.x * (0.45 + 0.55 * id.r));
        float side = stroke(f.x, dm.x, lineW * 0.8) * step(0.75, id.a);
        mark = max(under, side) * on * smoothstep(7.0, 14.0, cell.y / pxm) * 0.85;
      }
    } else if (k < 1.5) {
      drop = 1.0;
      // Loose clusters of outlined bricks instead of every course.
      vec2 cell = vec2(0.6, 0.21875);
      vec2 b = vM / cell;
      b.x += 0.5 * mod(floor(b.y), 2.0);
      vec2 id = floor(b);
      vec4 n = cellNoise(id);
      float cluster = textureLod(uNoise, id * vec2(0.031, 0.021), 0.0).r;
      float on = step(0.52, cluster) * step(0.34, n.a);
      vec2 d = min(fract(b), 1.0 - fract(b)) * cell - 0.03;
      float box = min(d.x, d.y);
      float fade = smoothstep(5.0, 11.0, cell.y / pxm);
      mark = stroke(box, max(dm.x, dm.y), lineW * 0.8) * on * fade;
      float fill = on * smoothstep(-pxm, pxm, box) * fade;
      base = mix(base, base * (n.a > 0.72 ? vec3(0.62, 0.5, 0.62) : vec3(1.25, 1.35, 1.2)), fill);
    } else if (k < 2.5) {
      // Skyline windows.
      vec2 cell = variant < 0.05 ? vec2(3.1, 3.5) : variant < 0.15 ? vec2(1.5, 3.6) : vec2(1.9, 3.4);
      vec2 lo = variant < 0.05 ? vec2(0.2, 0.26) : variant < 0.15 ? vec2(0.05, 0.34) : vec2(0.22, 0.2);
      vec2 hi = variant < 0.05 ? vec2(0.2, 0.18) : variant < 0.15 ? vec2(0.05, 0.14) : vec2(0.22, 0.08);
      vec2 c = vM / cell;
      vec2 f = fract(c);
      vec4 id = cellNoise(floor(c));
      vec2 d = min(f - lo, 1.0 - hi - f) * cell;
      float inside = min(d.x, d.y);
      float fade = smoothstep(5.0, 11.0, min(cell.x, cell.y) / pxm);
      float pane = smoothstep(-pxm * 0.5, pxm * 0.5, inside);
      float cover = (1.0 - lo.x - hi.x) * (1.0 - lo.y - hi.y);
      vec3 glass = id.a > 0.8 ? vec3(1.0, 0.72, 0.1) : mix(vec3(0.03, 0.1, 0.32), vec3(0.05, 0.32, 0.62), step(0.4, id.a));
      float slant = fract((f.x * cell.x + f.y * cell.y * 0.7) * 0.42 + id.r);
      glass = mix(glass, vec3(0.75, 0.95, 1.0), step(0.82, slant) * step(id.a, 0.8) * fade);
      base = mix(mix(base, glass, cover), mix(base, glass, pane), fade);
      mark = stroke(inside, pxm, lineW) * fade;
    } else if (k > 3.5 && k < 4.5) {
      // Asphalt: a few cracks and pen flecks.
      float crack = abs(textureLod(uNoise, vM * 0.045, 0.0).r - 0.52);
      float gate = step(0.55, textureLod(uNoise, vM * 0.017 + 0.3, 0.0).g);
      mark = stroke(crack * 6.0, pxm * 1.5, lineW * 0.7) * gate * clamp(1.0 - pxm * 14.0, 0.0, 1.0) * 0.8;
    } else if (k > 7.5 && k < 8.5) {
      vec2 g = abs(fract(vM / 1.5 - 0.5) - 0.5) * 1.5;
      vec4 id = cellNoise(floor(vM / 1.5));
      base *= id.a > 0.82 ? vec3(0.9, 0.86, 0.95) : vec3(1.0);
      vec2 l = vec2(stroke(g.x, dm.x, lineW * 0.6), stroke(g.y, dm.y, lineW * 0.6));
      l *= smoothstep(vec2(7.0), vec2(16.0), 1.5 / max(dm, vec2(1e-5)));
      mark = max(l.x, l.y) * 0.6;
    } else if (k > 8.5 && k < 9.5) {
      float s = fract((vM.x + vM.y * 0.8) * 0.9);
      float px = pxm * 1.6;
      gleam = smoothstep(0.30 - px, 0.30 + px, s) - smoothstep(0.42 - px, 0.42 + px, s)
            + smoothstep(0.47 - px, 0.47 + px, s) - smoothstep(0.51 - px, 0.51 + px, s);
    } else if (k > 10.5 && k < 11.5) {
      float t = abs(fract(vM.x / 0.52) - 0.5) - 0.25;
      base = mix(base, vec3(1.0, 0.97, 0.88), clamp(t / max(dm.x / 0.52, 0.001) + 0.5, 0.0, 1.0));
    } else if (k > 13.5 && k < 14.5) {
      float g = abs(fract(vM.x / 0.3) - 0.5) * 0.3;
      mark = stroke(g, dm.x, lineW * 0.6) * smoothstep(5.0, 12.0, 0.3 / max(dm.x, 1e-5)) * 0.7;
    }
  }
  mark = max(mark, max(edgeInk(vEdge.x, vEdge.y, lineW), edgeInk(vEdge.z, vEdge.w, lineW)));
  // Light the scene white; the result only says how much sun arrives here.
  diffuseColor.rgb = vec3(1.0);`;

const FRAGMENT_LIGHT = /* glsl */ `#include <lights_fragment_end>
  vec3 comic;
  {
    float sun = reflectedLight.directDiffuse.g;
    float cover = 1.0 - smoothstep(0.08, 0.56, sun);
    // Shade creeps up from the foot of each façade.
    cover += drop * 0.34 * (1.0 - smoothstep(0.0, 11.0, vWorld.y));
    vec3 blast = vec3(0.0);
    for (int i = 0; i < 2; i++) {
      if (uFlash[i].w > 0.001) {
        vec3 toF = uFlash[i].xyz - vWorld;
        float d2 = dot(toF, toF);
        vec3 dirF = normalize((viewMatrix * vec4(toF, 0.0)).xyz);
        float lit = max(0.25, dot(normal, dirF)) * uFlash[i].w * 3.0 / (1.0 + d2 * 0.035);
        cover -= lit;
        blast = max(blast, vec3(1.0, 0.62, 0.05) * smoothstep(0.75, 0.8, lit));
      }
    }
    cover = clamp(cover, 0.0, 0.9);
    vec2 p = vM;
    vec3 shadeTint = vec3(0.34, 0.27, 0.6);
    if (kindId > 9.5 && kindId < 10.5) shadeTint = vec3(0.16, 0.42, 0.42);
    if (kindId > 14.5) shadeTint = vec3(0.32, 0.72, 0.95);
    comic = mix(base, base * shadeTint, dots(p, uPen.y * vDist, cover));
    if (kindId > 5.5 && kindId < 7.5) {
      // One hard highlight, like a dab of white-out.
      vec3 h = normalize(directionalLights[0].direction + geometryViewDir);
      gleam = smoothstep(0.952, 0.96, dot(normal, h)) * step(0.05, sun);
    }
    comic = mix(comic, vec3(1.0), clamp(gleam, 0.0, 1.0) * 0.92);
    if (kindId > 2.5 && kindId < 3.5) comic = base;
    comic = mix(comic, blast, step(0.01, blast.r) * 0.55);
    comic = mix(comic, uInk, mark);
    if (kindId < 14.5) comic = mix(comic, uHaze, smoothstep(48.0, 260.0, vDist) * 0.72);
  }`;

/** One material for everything solid: city, weapons, rubble and clouds. */
export function makeComicMaterial(noise: DataTexture): MeshLambertMaterial {
  const mat = new MeshLambertMaterial({ vertexColors: true });
  mat.toneMapped = false;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uNoise: { value: noise }, uFlash: { value: flashes }, uPen: pen, uInk: ink, uHaze: haze });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aKind;
        attribute vec4 aEdge;
        varying float vKind;
        varying vec2 vM;
        varying vec3 vWorld;
        varying vec4 vEdge;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vKind = aKind;
        vM = uv;
        vEdge = aEdge;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        #ifdef USE_INSTANCING_COLOR
          // Trim takes only the brightness of the tint, so it still darkens when scorched.
          if (aKind > 0.35 && aKind < 0.45) {
            vColor.rgb = color.rgb * max(instanceColor.r, max(instanceColor.g, instanceColor.b));
          }
        #endif`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 wp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          vWorld = (modelMatrix * wp).xyz;
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAGMENT_HEAD)
      .replace('#include <color_fragment>', FRAGMENT_SURFACE)
      .replace('#include <lights_fragment_end>', FRAGMENT_LIGHT)
      .replace('#include <opaque_fragment>', 'outgoingLight = comic;\n#include <opaque_fragment>');
  };
  return mat;
}

/** Outline shell: back faces only, pushed out by one pen width. */
export function makeHullMaterial(): MeshBasicMaterial {
  const mat = new MeshBasicMaterial({ color: INK, side: BackSide });
  mat.toneMapped = false;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPen = pen;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uPen;')
      .replace('#include <project_vertex>', `
        vec4 mvPosition = vec4(transformed, 1.0);
        vec3 hullN = normal;
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
          hullN = mat3(instanceMatrix) * hullN;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        hullN = normalize(normalMatrix * hullN + vec3(0.0, 0.0, 1e-6));
        mvPosition.xyz += hullN * length(mvPosition.xyz) * uPen.x * 1.15;
        gl_Position = projectionMatrix * mvPosition;`);
  };
  return mat;
}

/** Window panes: a wash of blue with two slanted glints. */
export function makeGlassMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uFlash: { value: flashes } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec2 vSlot;
      void main() {
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vSlot = position.xy + 0.5;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec2 vSlot;
      void main() {
        float s = fract((vWorld.x + vWorld.z + vWorld.y * 0.8) * 0.3);
        float px = fwidth(vWorld.x + vWorld.z + vWorld.y * 0.8) * 0.3;
        float glint = smoothstep(0.30 - px, 0.30 + px, s) - smoothstep(0.46 - px, 0.46 + px, s)
                    + smoothstep(0.52 - px, 0.52 + px, s) - smoothstep(0.57 - px, 0.57 + px, s);
        glint *= 1.0 - smoothstep(0.1, 0.4, px);
        gl_FragColor = vec4(mix(vec3(0.02, 0.32, 0.72), vec3(0.9, 1.0, 1.0), glint), mix(0.42, 0.8, glint));
        #include <colorspace_fragment>
      }`,
  });
}
