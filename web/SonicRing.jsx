import { useEffect, useRef } from 'react';
import fragment from './sonic-ring.frag?raw';
import { motionsOff } from './sticker.js';

const SEGMENTS = 256;
const TAU = Math.PI * 2;
const MAX_PIXELS = 8.3e6; // ~4K; stays under iOS Safari's canvas memory limit

const vertex = `
  precision highp float;
  attribute vec3 aRingVertex;
  uniform vec2 uRes;
  uniform vec2 uMouse;
  uniform vec2 uCenter;
  uniform float uScale;

  void main() {
    float baseRadius = min(uRes.x * 0.44, uRes.y * 0.39) * uScale;
    // The strip covers the widest possible profile and its antialiased edge.
    float inner = max(0.0, baseRadius * 0.76 - 3.0);
    float outer = (baseRadius * 1.1 + 4.0) / cos(3.14159265 / ${SEGMENTS}.0);
    float radius = mix(inner, outer, aRingVertex.z);
    vec2 center = uCenter - uMouse * vec2(0.014, 0.016);
    vec2 position = center + aRingVertex.xy * radius / uRes;
    gl_Position = vec4(position * 2.0 - 1.0, 0.0, 1.0);
  }
`;

const ringVertices = new Float32Array((SEGMENTS + 1) * 6);
for (let index = 0; index <= SEGMENTS; index += 1) {
  const angle = (index % SEGMENTS) * TAU / SEGMENTS;
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  ringVertices.set([x, y, 0, x, y, 1], index * 6);
}

// Steady pace with a slow, gentle swell in speed (0.3 to 0.5 rad/s). Never stops.
function pulse(time) {
  return 0.4 * time + 0.11 * Math.sin(time * 0.9);
}

function createRenderer(canvas) {
  const options = { alpha: true, premultipliedAlpha: false, antialias: false };
  const gl = canvas.getContext('webgl', options) || canvas.getContext('experimental-webgl', options);
  if (!gl) return null;

  const high = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
  const precision = high && high.precision > 0 ? 'highp' : 'mediump';
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, `precision ${precision} float;\n${fragment}`]
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, ringVertices, gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'aRingVertex');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, 0);
  gl.disable(gl.BLEND);
  gl.clearColor(0, 0, 0, 0);
  const uniforms = Object.fromEntries(
    ['uRes', 'uMouse', 'uCenter', 'uScale', 'uRingAlpha', 'uSpacesOpen', 'uPhase', 'uPulse', 'uSamples']
      .map(name => [name, gl.getUniformLocation(program, name)])
  );
  const maxViewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  const maxBufferSize = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);

  return {
    // Sharp at the screen's own density; capped only by GPU limits and memory.
    pixelRatio(width, height) {
      const dpr = Math.max(1, devicePixelRatio || 1);
      return Math.min(dpr,
        Math.min(maxViewport[0], maxBufferSize) / Math.max(width, 1),
        Math.min(maxViewport[1], maxBufferSize) / Math.max(height, 1),
        Math.sqrt(MAX_PIXELS / Math.max(width * height, 1)));
    },
    draw([x, y, scale, alpha, spacesOpen], time, [mouseX, mouseY], samples) {
      const width = gl.drawingBufferWidth;
      const height = gl.drawingBufferHeight;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(uniforms.uRes, width, height);
      gl.uniform2f(uniforms.uCenter, x, 1 - y);
      gl.uniform2f(uniforms.uMouse, mouseX, mouseY);
      // Phases are wrapped here in double precision so the shader never loses
      // precision however long the page stays open (safe on mediump GPUs too).
      gl.uniform4f(uniforms.uPhase, (time * 2.1) % TAU, (time * 1.1) % TAU, (time * 3.2) % TAU, (time * 0.85) % TAU);
      gl.uniform1f(uniforms.uPulse, ((pulse(time) - Math.PI / 2) % TAU + TAU) % TAU);
      gl.uniform1f(uniforms.uScale, scale);
      gl.uniform1f(uniforms.uRingAlpha, alpha);
      gl.uniform1f(uniforms.uSpacesOpen, spacesOpen);
      gl.uniform1f(uniforms.uSamples, samples);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, ringVertices.length / 3);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    }
  };
}

function showsRing(view) {
  return ['entry', 'password', 'arrival', 'bolt-space', 'spaces', 'about', 'community'].includes(view);
}

function ringPose(view, compact, spacePose) {
  if (view === 'spaces') return spacePose;
  if (view === 'community') return [.5, .5, .88, 0, .4];
  if (view === 'kits') return [.5, .5, 1.35, 0, 0];
  if (view === 'entry') return [.5, .5, .98, 1, 0];
  if (view === 'password') return [.5, .5, compact ? .9 : .78, 1, 0];
  if (view === 'arrival') return [.5, .5, 1.19, 1, 0];
  if (view === 'about') return [.5, .49, compact ? 1.36 : 1.44, .92, .65];
  return compact ? [.5, .45, 1.07, 1, 0] : [.5, .5, 1.04, 1, 0];
}

export default function SonicRing({ view }) {
  const field = useRef();
  const surface = useRef();
  const update = useRef();

  useEffect(() => {
    const layer = field.current;
    const canvas = surface.current;
    let renderer;
    let canvasInitialized = false;
    let cancelWarmup;
    let frame;
    let lastTime = 0;
    let time = 0;
    let currentView = layer.dataset.view;
    let width = 0;
    let height = 0;
    let samples = 4;
    let allowSupersampling = true;
    let frameTimes = [];
    let dprQuery;
    const pointer = [0, 0];
    const destination = [0, 0];
    let spacePose;
    let pose;

    // Drop extra shader samples before sacrificing animation speed. Keep the canvas sharp.
    function adapt(dt) {
      if (!dt || samples === 1) return;
      frameTimes.push(dt);
      if (frameTimes.length < 45) return;
      const average = frameTimes.reduce((sum, value) => sum + value, 0) / frameTimes.length;
      frameTimes = [];
      if (average > .036) {
        allowSupersampling = false;
        samples = 1;
      }
    }

    function draw(now) {
      frame = undefined;
      if (!renderer || document.hidden || !showsRing(currentView)) return;
      const elapsed = lastTime ? (now - lastTime) / 1000 : 0;
      const dt = Math.min(elapsed, .05);
      lastTime = now;
      const target = ringPose(currentView, width <= 760, spacePose);
      if (motionsOff.matches) {
        pose = target;
        renderer.draw(pose, 0, [0, 0], samples);
        return;
      }
      const amount = 1 - Math.exp(-9 * dt);
      const ringAmount = ['bolt-space', 'about'].includes(currentView) ? 1 - Math.exp(-4.8 * dt) : amount;
      pose = pose.map((value, index) => value + (target[index] - value) * ringAmount);
      pointer.forEach((value, index) => { pointer[index] = value + (destination[index] - value) * amount; });
      time += dt;
      adapt(elapsed);
      renderer.draw(pose, time, pointer, samples);
      if (target[3] > 0 || pose[3] > .002) frame = requestAnimationFrame(draw);
    }

    function refresh() {
      if (frame === undefined && renderer && !document.hidden) frame = requestAnimationFrame(draw);
    }

    function resize() {
      width = layer.clientWidth;
      height = layer.clientHeight;
      const layout = getComputedStyle(layer);
      spacePose = ['--space-x', '--space-y', '--space-scale', '--space-alpha']
        .map(property => Number(layout.getPropertyValue(property)));
      spacePose.push(1);
      pose ??= ringPose(currentView, width <= 760, spacePose);
      if (!renderer) return;
      const ratio = renderer.pixelRatio(width, height);
      const pixelWidth = Math.max(1, Math.round(width * ratio));
      const pixelHeight = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      // On 1x–1.5x screens add 4x supersampling so edges stay clean.
      samples = ratio < 1.75 && pixelWidth * pixelHeight < 4.5e6 && allowSupersampling ? 4 : 1;
      refresh();
    }

    // Re-render at the right sharpness after zoom or a move to another monitor.
    function watchPixelRatio() {
      dprQuery?.removeEventListener('change', onPixelRatio);
      dprQuery = matchMedia(`(resolution: ${devicePixelRatio || 1}dppx)`);
      dprQuery.addEventListener('change', onPixelRatio);
    }
    function onPixelRatio() {
      allowSupersampling = true;
      frameTimes = [];
      watchPixelRatio();
      resize();
    }

    function initialize() {
      cancelWarmup?.();
      canvasInitialized = true;
      try { renderer = createRenderer(canvas); } catch { renderer = null; }
      layer.classList.toggle('has-webgl', Boolean(renderer));
      resize();
    }

    function loseContext(event) {
      event.preventDefault();
      renderer = null;
      layer.classList.remove('has-webgl');
    }

    function track(event) {
      if (event.pointerType !== 'mouse' || motionsOff.matches) return;
      destination[0] = event.clientX / Math.max(width, 1) - .5;
      destination[1] = event.clientY / Math.max(height, 1) - .5;
    }

    function leave() {
      destination.fill(0);
    }

    function pause() {
      cancelAnimationFrame(frame);
      frame = undefined;
      lastTime = 0;
      frameTimes = [];
      refresh();
    }

    update.current = next => {
      currentView = next;
      if (!showsRing(next)) {
        cancelAnimationFrame(frame);
        frame = undefined;
        lastTime = 0;
        pose = ringPose(next, width <= 760, spacePose);
        return;
      }
      if (!canvasInitialized && ringPose(next, width <= 760, spacePose)[3] > 0) initialize();
      refresh();
    };
    resize();
    watchPixelRatio();
    if (currentView === 'entry') {
      if ('requestIdleCallback' in window) {
        const idle = window.requestIdleCallback(initialize, { timeout: 400 });
        cancelWarmup = () => window.cancelIdleCallback(idle);
      } else {
        const timer = setTimeout(initialize, 100);
        cancelWarmup = () => clearTimeout(timer);
      }
    }
    canvas.addEventListener('webglcontextlost', loseContext);
    canvas.addEventListener('webglcontextrestored', initialize);
    window.addEventListener('pointermove', track);
    window.addEventListener('pageshow', pause);
    document.documentElement.addEventListener('pointerleave', leave);
    document.addEventListener('visibilitychange', pause);
    motionsOff.addEventListener('change', pause);
    const observer = new ResizeObserver(resize);
    observer.observe(layer);

    return () => {
      cancelWarmup?.();
      cancelAnimationFrame(frame);
      renderer?.dispose();
      observer.disconnect();
      dprQuery?.removeEventListener('change', onPixelRatio);
      canvas.removeEventListener('webglcontextlost', loseContext);
      canvas.removeEventListener('webglcontextrestored', initialize);
      window.removeEventListener('pointermove', track);
      window.removeEventListener('pageshow', pause);
      document.documentElement.removeEventListener('pointerleave', leave);
      document.removeEventListener('visibilitychange', pause);
      motionsOff.removeEventListener('change', pause);
    };
  }, []);

  useEffect(() => { update.current(view); }, [view]);

  return <div className="sonic-field" data-view={view} ref={field} aria-hidden="true">
    <div className="sonic-fallback" />
    <canvas className="sonic-canvas" ref={surface} />
    <div className="sonic-grain" />
  </div>;
}
