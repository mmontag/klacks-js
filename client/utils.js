export function top(arr) { return arr[arr.length - 1]; }
export function makecol(r, g, b) { return `rgb(${r}, ${g}, ${b})`; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function assert(condition, message) { if (!condition) throw new Error(message || 'Assertion failed'); }
export function outsideIn(n) { return Array.from({ length: n }, (_, i) => i % 2 ? n - 1 - Math.floor(i / 2) : i / 2); }
