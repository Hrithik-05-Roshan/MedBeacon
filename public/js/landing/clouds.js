// @ts-check
/**
 * WebGL sky/horizon canvas scene renderer with reduced-motion and offscreen pause guards.
 */

import { FRAGMENT_SHADER_SOURCE, VERTEX_SHADER_SOURCE } from './shaders.js';

const QUAD_VERTS = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
const VERT_COUNT = 4;
const MS_TO_SEC = 0.001;
const MIN_DIM = 1;

/**
 * @param {WebGLRenderingContext} gl
 * @param {number} type
 * @param {string} source
 * @returns {WebGLShader | null}
 */
function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) {
    return null;
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * @param {WebGLRenderingContext} gl
 * @returns {WebGLProgram | null}
 */
function buildProgram(gl) {
  const vert = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
  if (!vert || !frag) {
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    return null;
  }
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

/**
 * @param {WebGLRenderingContext} gl
 * @param {WebGLProgram} program
 * @returns {WebGLUniformLocation | null}
 */
function setupQuad(gl, program) {
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, QUAD_VERTS, gl.STATIC_DRAW);
  const posLoc = gl.getAttribLocation(program, 'a_pos');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(program);
  return gl.getUniformLocation(program, 'u_time');
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {Window} win
 * @param {AbortSignal} signal
 * @param {(visible: boolean) => void} onChange
 * @returns {void}
 */
function observeCanvasVisibility(canvas, win, signal, onChange) {
  const winRec = /** @type {{ IntersectionObserver?: typeof IntersectionObserver }} */ (/** @type {unknown} */ (win));
  const Obs = winRec.IntersectionObserver;
  if (typeof Obs !== 'function') {
    return;
  }
  const observer = new Obs((/** @type {IntersectionObserverEntry[]} */ entries) => {
    onChange(Boolean(entries[0]?.isIntersecting));
  });
  observer.observe(canvas);
  signal.addEventListener('abort', () => {
    observer.disconnect();
  });
}

/**
 * @param {WebGLRenderingContext} gl
 * @param {HTMLCanvasElement} canvas
 * @param {WebGLUniformLocation | null} timeLoc
 * @param {number} ts
 * @returns {void}
 */
function renderSkyFrame(gl, canvas, timeLoc, ts) {
  const w = Math.max(MIN_DIM, canvas.clientWidth || canvas.width || MIN_DIM);
  const h = Math.max(MIN_DIM, canvas.clientHeight || canvas.height || MIN_DIM);
  canvas.width = w;
  canvas.height = h;
  gl.viewport(0, 0, w, h);
  if (timeLoc) {
    gl.uniform1f(timeLoc, ts * MS_TO_SEC);
  }
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, VERT_COUNT);
}

/**
 * Initializes the ambient sky WebGL scene on canvas when supported.
 * @param {HTMLCanvasElement} canvas
 * @param {Window} win
 * @param {AbortSignal} signal
 * @returns {{ active: boolean }}
 */
export function initSkyCanvas(canvas, win, signal) {
  const reduced = Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const gl = typeof canvas.getContext === 'function' ? canvas.getContext('webgl') : null;
  if (!gl || reduced) {
    return { active: false };
  }
  const program = buildProgram(gl);
  if (!program) {
    return { active: false };
  }
  const timeLoc = setupQuad(gl, program);
  let visible = true;
  let rafId = 0;

  /** @param {number} ts */
  const drawFrame = (ts) => {
    if (!visible || signal.aborted) {
      return;
    }
    renderSkyFrame(gl, canvas, timeLoc, ts);
    rafId = win.requestAnimationFrame(drawFrame);
  };

  observeCanvasVisibility(canvas, win, signal, (isShown) => {
    visible = isShown;
    if (isShown && !signal.aborted) {
      rafId = win.requestAnimationFrame(drawFrame);
    }
  });
  signal.addEventListener('abort', () => {
    win.cancelAnimationFrame(rafId);
  });
  rafId = win.requestAnimationFrame(drawFrame);
  return { active: true };
}
