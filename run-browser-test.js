import { JSDOM, VirtualConsole } from 'jsdom';

const virtualConsole = new VirtualConsole();
virtualConsole.on("error", (err) => {
  console.error("JSDOM Error Event:", err);
});
virtualConsole.on("jsdomError", (err) => {
  console.error("JSDOM Internal Error:", err.message, err.stack);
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

console.log("Starting browser simulation...");
JSDOM.fromURL("http://localhost:3000/", {
  runScripts: "dangerously",
  resources: "usable",
  virtualConsole,
  pretendToBeVisual: true
}).then(dom => {
  console.log("Page loaded in simulated browser. Waiting 8 seconds for React to boot...");
  
  // Set up window error listener inside JSDOM just in case
  dom.window.addEventListener('error', (e) => {
    console.error("WINDOW ERROR IN JSDOM:", e.message, e.error ? e.error.stack : '');
  });

  setTimeout(() => {
    const root = dom.window.document.getElementById("root");
    console.log("-----------------------------------------");
    console.log("Simulated Browser #root HTML Content:");
    console.log(root ? root.innerHTML : "Root element not found!");
    console.log("-----------------------------------------");
    dom.window.close();
  }, 8000);
}).catch(err => {
  console.error("Failed to load page:", err);
});
