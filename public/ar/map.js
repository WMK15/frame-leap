const cameraView = document.querySelector('#camera');
const status = document.querySelector('#status');
const startButton = document.querySelector('#start');
const stopButton = document.querySelector('#stop');

let course;
let session;
let opening = false;
let closed = false;

window.addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== window.parent || event.data?.type !== 'frame-leap:ar-level') return;
  const level = event.data.level;
  if (!level || !Number.isFinite(level.width) || !Number.isFinite(level.height) || level.width <= 0 || level.height <= 0) return;
  course = level;
  startButton.disabled = false;
  status.textContent = 'Start the camera, then point it at the tracking card.';
});

function courseTexture(level) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const context = canvas.getContext('2d');
  const photo = new Image();
  const source = typeof level.image === 'string' ? new URL(level.image, location.origin) : null;
  const scale = Math.min(616 / level.width, 286 / level.height);
  const x = (640 - level.width * scale) / 2;
  const y = 44 + (300 - level.height * scale) / 2;

  function draw() {
    context.fillStyle = '#21231d';
    context.fillRect(0, 0, 640, 360);
    context.fillStyle = '#fff1d4';
    context.fillRect(5, 5, 630, 350);
    context.fillStyle = '#21231d';
    context.font = 'bold 26px system-ui, sans-serif';
    context.fillText(level.title || 'Course map', 16, 33, 608);
    context.fillRect(x, y, level.width * scale, level.height * scale);
    context.save();
    context.translate(x, y);
    context.scale(scale, scale);
    if (photo.complete && photo.naturalWidth) context.drawImage(photo, 0, 0, level.width, level.height);

    for (const ledge of level.platforms) {
      context.setLineDash(ledge.kind === 'oneway' ? [15 / scale, 7 / scale] : []);
      context.beginPath();
      context.moveTo(ledge.x, ledge.y);
      context.lineTo(ledge.x + ledge.width, ledge.y);
      context.lineWidth = 10 / scale;
      context.strokeStyle = '#21231d';
      context.stroke();
      context.lineWidth = 5 / scale;
      context.strokeStyle = '#f6d179';
      context.stroke();
    }

    const marker = 16 / scale;
    context.fillStyle = '#21231d';
    context.fillRect(level.start.x - marker / 2, level.start.y - marker, marker, marker);
    context.fillRect(level.exit.x, level.exit.y, level.exit.width, level.exit.height);
    context.fillStyle = '#b9dfbf';
    context.fillRect(level.start.x - marker * 0.35, level.start.y - marker * 0.85, marker * 0.7, marker * 0.7);
    context.fillStyle = '#f5aa78';
    const inset = Math.min(level.exit.width / 4, level.exit.height / 4, 3 / scale);
    context.fillRect(level.exit.x + inset, level.exit.y + inset, level.exit.width - 2 * inset, level.exit.height - inset);
    context.restore();
  }

  draw();
  if (source && (source.origin === location.origin || /^data:image\/(jpeg|webp|png);base64,/i.test(source.href))) {
    photo.src = source.href;
  }
  return { canvas, photo, draw };
}

function releaseCamera() {
  if (!session) return;
  const { tracker, geometry, material, texture } = session;
  tracker.renderer.setAnimationLoop(null);
  if (tracker.controller && tracker.video?.srcObject) tracker.stop();
  tracker.video?.srcObject?.getTracks().forEach((track) => track.stop());
  tracker.controller?.worker?.terminate();
  geometry.dispose();
  material.dispose();
  texture.dispose();
  tracker.renderer.dispose();
  tracker.renderer.forceContextLoss();
  session = undefined;
}

function close() {
  if (closed) return;
  closed = true;
  releaseCamera();
  window.parent.postMessage({ type: 'frame-leap:ar-close' }, location.origin);
}

startButton.addEventListener('click', async () => {
  if (!course || session || closed) return;
  opening = true;
  startButton.disabled = true;
  stopButton.hidden = false;
  status.textContent = 'Opening the camera.';

  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires HTTPS.');
    const [THREE, { MindARThree }] = await Promise.all([import('three'), import('mindar-image-three')]);
    if (closed) return;
    const tracker = new MindARThree({
      container: cameraView,
      imageTargetSrc: './card.mind',
      maxTrack: 1,
      uiLoading: 'no',
      uiScanning: 'no',
      uiError: 'no',
    });
    tracker.renderer.setPixelRatio(1);

    const { canvas, photo, draw } = courseTexture(course);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    if (!photo.complete) photo.addEventListener('load', () => { draw(); texture.needsUpdate = true; }, { once: true });
    const geometry = new THREE.PlaneGeometry(1.14, 1.14 * canvas.height / canvas.width);
    const material = new THREE.MeshBasicMaterial({ map: texture });
    const map = new THREE.Mesh(geometry, material);
    map.position.z = 0.012;
    const anchor = tracker.addAnchor(0);
    anchor.group.add(map);
    anchor.onTargetFound = () => { status.textContent = 'Course map anchored.'; };
    anchor.onTargetLost = () => { status.textContent = 'Point the camera at the tracking card.'; };
    session = { tracker, geometry, material, texture };

    await tracker.start();
    if (closed) return;
    if (!anchor.visible) status.textContent = 'Point the camera at the tracking card.';
    tracker.renderer.setAnimationLoop(() => tracker.renderer.render(tracker.scene, tracker.camera));
  } catch (error) {
    releaseCamera();
    if (closed) return;
    status.textContent = error?.message === 'Camera access requires HTTPS.'
      ? error.message
      : 'The AR camera could not start. Check camera permissions or close the map.';
  } finally {
    opening = false;
  }
});

stopButton.addEventListener('click', close);
window.addEventListener('pagehide', close);
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') close();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (opening || session)) close();
});
