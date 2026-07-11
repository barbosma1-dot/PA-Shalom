import { JSDOM } from 'jsdom';

console.log("Setting up JSDOM globals...");
const dom = new JSDOM(`<!DOCTYPE html><html><body><div id="root"></div></body></html>`, {
  url: "http://localhost:3000/"
});

// Polyfill globals for React and other dependencies
global.window = dom.window;
global.document = dom.window.document;
global.location = dom.window.location;

Object.defineProperty(global, 'navigator', {
  value: dom.window.navigator,
  writable: true,
  configurable: true
});

global.localStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {}
};

// Mock standard APIs
global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

global.IntersectionObserver = class IntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Mock process.env and import.meta.env properties
process.env.VITE_SUPABASE_URL = "https://chnbkrimpsjbcokqnixs.supabase.co";
process.env.VITE_SUPABASE_ANON_KEY = "sb_publishable_VjfCBM1dY8BsrjsmcBLc8g_Ea4097Zc";

console.log("Importing App.tsx...");
try {
  const App = await import('./src/App.tsx');
  console.log("SUCCESS: App imported successfully!", typeof App.default);
} catch (e) {
  console.error("CRITICAL IMPORT/EVALUATION ERROR:", e.message, e.stack);
}
