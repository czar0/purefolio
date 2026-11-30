import "@testing-library/jest-dom/vitest";

if (typeof window.localStorage === "undefined") {
  const { localStorage } = new (await import("jsdom")).JSDOM("", { url: "http://localhost" })
    .window;
  Object.defineProperty(window, "localStorage", { configurable: true, value: localStorage });
}

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
