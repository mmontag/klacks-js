export let VIRTUAL_WIDTH = 512;
export let VIRTUAL_HEIGHT = 288;

export let scale = 1;
export let offsetX = 0;
export let offsetY = 0;

export function updateResolution(canvas) {
  if (document.body.classList.contains('touch-device')) {
    VIRTUAL_WIDTH = 288;
    VIRTUAL_HEIGHT = 288;
  } else {
    VIRTUAL_WIDTH = 512;
    VIRTUAL_HEIGHT = 288;
  }

  const aspectRatio = VIRTUAL_WIDTH / VIRTUAL_HEIGHT;
  const { width, height } = canvas;

  if (width / height > aspectRatio) {
    scale = height / VIRTUAL_HEIGHT;
    offsetX = (width - VIRTUAL_WIDTH * scale) / 2;
    offsetY = 0;
  } else {
    scale = width / VIRTUAL_WIDTH;
    offsetX = 0;
    offsetY = (height - VIRTUAL_HEIGHT * scale) / 2;
  }
}
