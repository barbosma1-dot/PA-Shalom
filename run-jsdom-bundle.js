import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';

const virtualConsole = new VirtualConsole();
virtualConsole.on("error", (err) => {
  console.error("JSDOM Error: ", err);
});
virtualConsole.on("jsdomError", (err) => {
  console.error("JSDOM Internal Error: ", err.message, err.stack);
});
virtualConsole.on("log", (...args) => {
  console.log("BROWSER LOG:", ...args);
});
virtualConsole.on("warn", (...args) => {
  console.log("BROWSER WARN:", ...args);
});
virtualConsole.on("error", (...args) => {
  console.error("BROWSER ERROR:", ...args);
});

console.log("Initializing JSDOM...");
const dom = new JSDOM(`<!DOCTYPE html><html><head><title>Test</title></head><body><div id="root"></div></body></html>`, {
  runScripts: "dangerously",
  virtualConsole,
  pretendToBeVisual: true,
  url: "http://localhost:3000/"
});

const { window } = dom;

// Mock APIs that JSDOM doesn't support or has issues with
window.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

window.IntersectionObserver = class IntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

window.HTMLCanvasElement.prototype.getContext = () => {
  return {};
};

// Listen for window-level errors
window.addEventListener('error', (e) => {
  console.error("WINDOW ERROR IN BUNDLE:", e.message, e.error ? e.error.stack : '');
});

window.addEventListener('unhandledrejection', (e) => {
  console.error("UNHANDLED REJECTION IN BUNDLE:", e.reason);
});

console.log("Reading test-bundle.js...");
const code = fs.readFileSync('test-bundle.js', 'utf8');

console.log("Evaluating test-bundle.js in JSDOM...");
try {
  window.eval(code);
  console.log("Bundle evaluated. Checking #root innerHTML immediately...");
  console.log("HTML:", window.document.getElementById("root").innerHTML);
  
  // Wait a little bit for async React rendering
  setTimeout(() => {
    console.log("-----------------------------------------");
    console.log("Simulated Browser #root HTML after 2 seconds:");
    console.log(window.document.getElementById("root").innerHTML);
    console.log("-----------------------------------------");
    window.close();
  }, 2000);
} catch (e) {
  console.error("CRITICAL EVALUATION ERROR:", e.message, e.stack);
}
