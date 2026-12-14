import { useEffect, useRef } from 'react';
import fragment from './sonic-ring.frag?raw';
import { motionsOff } from './sticker.js';

const vertex = `
  attribute vec2 aPos;
  void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: false });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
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
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniforms = Object.fromEntries(['uRes', 'uTime', 'uMouse', 'uCenter', 'uScale', 'uRingAlpha', 'uSpacesOpen']
    .map(name => [name, gl.getUniformLocation(program, name)]));
  const maxViewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  const maxBufferSize = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);

  return {
    pixelRatio(width, height) {
      return Math.min(devicePixelRatio,
        Math.min(maxViewport[0], maxBufferSize) / Math.max(width, 1),
        Math.min(maxViewport[1], maxBufferSize) / Math.max(height, 1));
    },
    draw([x, y, scale, alpha, spacesOpen], time, [mouseX, mouseY]) {
      const width = gl.drawingBufferWidth;
      const height = gl.drawingBufferHeight;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(uniforms.uRes, width, height);
      gl.uniform2f(uniforms.uCenter, x, 1 - y);
      gl.uniform2f(uniforms.uMouse, mouseX, mouseY);
      gl.uniform1f(uniforms.uTime, time);
      gl.uniform1f(uniforms.uScale, scale);
      gl.uniform1f(uniforms.uRingAlpha, alpha);
      gl.uniform1f(uniforms.uSpacesOpen, spacesOpen);
      // Clear the previous pose, then shade only the ring's bounds. The shader's
      // maximum outer radius is below 1.1 times its base radius, plus feathering.
      gl.disable(gl.SCISSOR_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const radius = Math.min(width * .44, height * .39) * scale * 1.1 + 2;
      const centerX = (x - mouseX * .014) * width;
      const centerY = (1 - y - mouseY * .016) * height;
      const left = Math.max(0, Math.floor(centerX - radius));
      const bottom = Math.max(0, Math.floor(centerY - radius));
      const right = Math.min(width, Math.ceil(centerX + radius));
      const top = Math.min(height, Math.ceil(centerY + radius));
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(left, bottom, Math.max(0, right - left), Math.max(0, top - bottom));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    }
  };
}

function showsRing(view) {
  return ['bolt-space', 'spaces', 'about', 'community'].includes(view);
}

function ringPose(view, compact, spacePose) {
  if (view === 'spaces') return spacePose;
  if (view === 'community') return [.5, .5, .88, 0, .4];
  if (view === 'kits') return [.5, .5, 1.35, 0, 0];
  if (view === 'entry') return [.5, .5, .12, 0, 0];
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
    const pointer = [0, 0];
    const destination = [0, 0];
    let spacePose;
    let pose;

    function draw(now) {
      frame = undefined;
      if (!renderer || document.hidden || !showsRing(currentView)) return;
      const dt = lastTime ? Math.min((now - lastTime) / 1000, .05) : 0;
      lastTime = now;
      const target = ringPose(currentView, width <= 760, spacePose);
      if (motionsOff.matches) {
        pose = target;
        renderer.draw(pose, 0, [0, 0]);
        return;
      }
      const amount = 1 - Math.exp(-9 * dt);
      const ringAmount = ['bolt-space', 'about'].includes(currentView) ? 1 - Math.exp(-4.8 * dt) : amount;
      pose = pose.map((value, index) => value + (target[index] - value) * ringAmount);
      pointer.forEach((value, index) => { pointer[index] = value + (destination[index] - value) * amount; });
      time += dt;
      renderer.draw(pose, time, pointer);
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
      const mobile = width <= 760 || (height <= 760 && matchMedia('(pointer: coarse)').matches);
      const nativeRatio = renderer.pixelRatio(width, height);
      const ratio = mobile ? nativeRatio : Math.min(nativeRatio, 1.5, 1080 / Math.max(width, height, 1));
      const pixelWidth = Math.max(1, Math.round(width * ratio));
      const pixelHeight = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      refresh();
    }

    function initialize() {
      cancelWarmup?.();
      canvasInitialized = true;
      renderer = createRenderer(canvas);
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
      canvas.removeEventListener('webglcontextlost', loseContext);
      canvas.removeEventListener('webglcontextrestored', initialize);
      window.removeEventListener('pointermove', track);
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
