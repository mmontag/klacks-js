export function top(arr) { return arr[arr.length - 1]; }
export function makecol(r, g, b) { return `rgb(${r}, ${g}, ${b})`; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function assert(condition, message) { if (!condition) throw new Error(message || 'Assertion failed'); }
