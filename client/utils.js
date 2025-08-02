export function top(arr) { return arr[arr.length - 1]; }
export function makecol(r, g, b) { return `rgb(${r}, ${g}, ${b})`; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function assert(condition, message) { if (!condition) throw new Error(message || 'Assertion failed'); }
export function outsideIn(n) { return Array.from({ length: n }, (_, i) => i % 2 ? n - 1 - Math.floor(i / 2) : i / 2); }

/**
 * Loads an image from a URL and draws it onto a new OffscreenCanvas. Scaled to fit.
 * @param {string} url The URL of the image to load.
 * @param {number} width The width of the target canvas.
 * @param {number} height The height of the target canvas.
 * @returns {Promise<OffscreenCanvas>} A promise that resolves with the canvas.
 */
export function loadAssetToCanvas(url, width, height) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas);
    };
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}
