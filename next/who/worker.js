'use strict';
// Finds the faces in a picture and describes each with 128 numbers. Runs beside the app, so sorting never waits for it.
// Nothing leaves this browser.

// face-api expects a page around it. This is the little it uses.
self.window = self;
self.document = { createElement: () => new OffscreenCanvas(1, 1) };
self.HTMLCanvasElement = OffscreenCanvas;
self.HTMLImageElement = class {};
self.HTMLVideoElement = class {};
self.CanvasRenderingContext2D = OffscreenCanvasRenderingContext2D;
// face-api finds the faces and their eyes, nose and mouth. SFace, which ONNX Runtime runs, tells people apart.
importScripts('face-api.js', 'ort.js');

const LEAST_SURE = 0.35;
const SIDE = 112; // SFace wants a face this wide and high, with these points in these places
const FACE_POINTS = [[38.29, 51.7], [73.53, 51.5], [56.03, 71.74], [41.55, 92.37], [70.73, 92.2]];
let ready = null;
let sface = null;

async function start() {
  const none = () => null;
  self.faceapi.env.setEnv({
    Canvas: OffscreenCanvas,
    CanvasRenderingContext2D: OffscreenCanvasRenderingContext2D,
    Image: self.HTMLImageElement,
    ImageData,
    Video: self.HTMLVideoElement,
    createCanvasElement: () => new OffscreenCanvas(1, 1),
    createImageElement: none,
    createVideoElement: none,
    fetch: (...args) => fetch(...args),
    readFile: none,
  });
  if (!await self.faceapi.tf.setBackend('webgl').catch(() => false)) await self.faceapi.tf.setBackend('cpu');
  await self.faceapi.tf.ready();
  const { ssdMobilenetv1, faceLandmark68Net } = self.faceapi.nets;
  self.ort.env.wasm.wasmPaths = new URL('./', self.location.href).href;
  self.ort.env.wasm.numThreads = 1;
  await Promise.all([
    ssdMobilenetv1.loadFromUri('./'),
    faceLandmark68Net.loadFromUri('./'),
    self.ort.InferenceSession.create('sface.onnx').then((session) => { sface = session; }),
  ]);
}

// The eyes, the tip of the nose and the corners of the mouth, out of the 68 points
function fivePoints(points) {
  const middle = (from, to) => {
    const part = points.slice(from, to);
    return [part.reduce((sum, p) => sum + p.x, 0) / part.length, part.reduce((sum, p) => sum + p.y, 0) / part.length];
  };
  return [middle(36, 42), middle(42, 48), middle(30, 31), middle(48, 49), middle(54, 55)];
}

// The turn, size and shift that bring a face's points closest to where SFace wants them
function straighten(from) {
  const mean = (list, k) => list.reduce((sum, p) => sum + p[k], 0) / list.length;
  const [fx, fy, tx, ty] = [mean(from, 0), mean(from, 1), mean(FACE_POINTS, 0), mean(FACE_POINTS, 1)];
  let [cos, sin, size] = [0, 0, 0];
  from.forEach(([px, py], i) => {
    const [x, y, u, v] = [px - fx, py - fy, FACE_POINTS[i][0] - tx, FACE_POINTS[i][1] - ty];
    cos += x * u + y * v;
    sin += x * v - y * u;
    size += x * x + y * y;
  });
  if (!(size > 0)) return [1, 0, 0, 1, 0, 0];
  const [a, b] = [cos / size, sin / size];
  return [a, b, -b, a, tx - a * fx + b * fy, ty - b * fx - a * fy];
}

// 128 numbers of length one. Two pictures of one person point about the same way.
async function describe(canvas, points) {
  const face = new OffscreenCanvas(SIDE, SIDE);
  const ctx = face.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.setTransform(...straighten(fivePoints(points)));
  ctx.drawImage(canvas, 0, 0);
  const { data } = ctx.getImageData(0, 0, SIDE, SIDE);
  const sum = new Float32Array(128);
  // Once as it is and once mirrored, which evens out side views
  for (const mirrored of [false, true]) {
    const input = new Float32Array(3 * SIDE * SIDE);
    for (let i = 0; i < SIDE * SIDE; i++) {
      const at = mirrored ? i - (i % SIDE) + SIDE - 1 - (i % SIDE) : i;
      for (let c = 0; c < 3; c++) input[c * SIDE * SIDE + at] = data[i * 4 + c];
    }
    const { [sface.outputNames[0]]: out } = await sface.run({ [sface.inputNames[0]]: new self.ort.Tensor('float32', input, [1, 3, SIDE, SIDE]) });
    const length = Math.hypot(...out.data);
    out.data.forEach((n, i) => { sum[i] += n / length; });
  }
  const length = Math.hypot(...sum);
  return Array.from(sum, (n) => n / length);
}

self.onmessage = async ({ data: { id, image } }) => {
  let imageClosed = false;
  try {
    if (!ready) ready = start();
    await ready;
    const { width, height } = image;
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext('2d').drawImage(image, 0, 0);
    image.close();
    imageClosed = true;
    const found = await self.faceapi.detectAllFaces(canvas, new self.faceapi.SsdMobilenetv1Options({ minConfidence: LEAST_SURE, maxResults: 20 }))
      .withFaceLandmarks();
    // Places are shares of the picture
    const faces = [];
    for (const { detection: { box }, landmarks } of found) {
      faces.push({
        x: (box.x + box.width / 2) / width,
        y: (box.y + box.height / 2) / height,
        h: box.height / height,
        d: await describe(canvas, landmarks.positions),
      });
    }
    self.postMessage({ id, faces });
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  } finally {
    if (!imageClosed && image && typeof image.close === 'function') image.close();
  }
};
