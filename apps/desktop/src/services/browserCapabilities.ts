export interface BrowserGraphicsDiagnostics {
  webAssemblySupported: boolean;
  webgl2Supported: boolean;
  webgl2Renderer: string | null;
  webgl2Vendor: string | null;
  webgl2MaxTextureSize: number | null;
  webgpuAvailable: boolean;
  webgpuAdapterName: string | null;
  sharedArrayBufferSupported: boolean;
  crossOriginIsolated: boolean;
  indexedDbSupported: boolean;
  opfsSupported: boolean;
  devicePixelRatio: number;
  maxTouchPoints: number;
  wasmLoaderPresent: boolean;
  wasmLoaderHttpStatus: number | null;
  wasmLoaderContentType: string | null;
  wasmLoaderStatus: string;
  wasmBinaryPresent: boolean;
  wasmBinaryHttpStatus: number | null;
  wasmBinaryContentType: string | null;
  wasmBinaryBytes: number | null;
  wasmBinaryStatus: string;
  wasmArtifactPresent: boolean;
  wasmArtifactStatus: string;
}

const WASM_LOADER_URL = "/wasm/vanguard_browser_wasm.js";
const WASM_BINARY_URL = "/wasm/vanguard_browser_wasm_bg.wasm";

async function probeWasmLoader(): Promise<{
  present: boolean;
  httpStatus: number | null;
  contentType: string | null;
  status: string;
}> {
  try {
    const res = await fetch(WASM_LOADER_URL, {
      method: "GET",
      cache: "no-store",
    });
    const contentType = res.headers.get("content-type");
    if (!res.ok) {
      return {
        present: false,
        httpStatus: res.status,
        contentType,
        status: `HTTP ${res.status} at ${WASM_LOADER_URL}`,
      };
    }
    if ((contentType ?? "").toLowerCase().includes("text/html")) {
      return {
        present: false,
        httpStatus: res.status,
        contentType,
        status: `SPA HTML fallback returned instead of JS module at ${WASM_LOADER_URL}`,
      };
    }
    const text = await res.text();
    const head = text.slice(0, 256).trimStart().toLowerCase();
    if (head.startsWith("<!doctype") || head.startsWith("<html")) {
      return {
        present: false,
        httpStatus: res.status,
        contentType,
        status: `HTML document returned instead of wasm-bindgen JS at ${WASM_LOADER_URL}`,
      };
    }
    if (text.trim().length === 0) {
      return {
        present: false,
        httpStatus: res.status,
        contentType,
        status: `Empty JS loader at ${WASM_LOADER_URL}`,
      };
    }
    return {
      present: true,
      httpStatus: res.status,
      contentType,
      status: `HTTP ${res.status} (${contentType ?? "application/javascript"})`,
    };
  } catch (err) {
    return {
      present: false,
      httpStatus: null,
      contentType: null,
      status: `Probe error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

async function probeWasmBinary(): Promise<{
  present: boolean;
  httpStatus: number | null;
  contentType: string | null;
  bytes: number | null;
  status: string;
}> {
  try {
    const res = await fetch(WASM_BINARY_URL, {
      method: "GET",
      cache: "no-store",
    });
    const contentType = res.headers.get("content-type");
    if (!res.ok) {
      return {
        present: false,
        httpStatus: res.status,
        contentType,
        bytes: null,
        status: `HTTP ${res.status} at ${WASM_BINARY_URL}`,
      };
    }
    if ((contentType ?? "").toLowerCase().includes("text/html")) {
      return {
        present: false,
        httpStatus: res.status,
        contentType,
        bytes: null,
        status: `SPA HTML fallback returned instead of WASM binary at ${WASM_BINARY_URL}`,
      };
    }
    const buf = await res.arrayBuffer();
    const view = new Uint8Array(buf);
    if (
      view.length < 4 ||
      view[0] !== 0x00 ||
      view[1] !== 0x61 ||
      view[2] !== 0x73 ||
      view[3] !== 0x6d
    ) {
      return {
        present: false,
        httpStatus: res.status,
        contentType,
        bytes: view.length,
        status: `Invalid WASM binary header at ${WASM_BINARY_URL} (${view.length} bytes)`,
      };
    }
    const mb = (view.length / (1024 * 1024)).toFixed(2);
    return {
      present: true,
      httpStatus: res.status,
      contentType,
      bytes: view.length,
      status: `HTTP ${res.status} (${mb} MB, ${contentType ?? "application/wasm"})`,
    };
  } catch (err) {
    return {
      present: false,
      httpStatus: null,
      contentType: null,
      bytes: null,
      status: `Probe error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function probeBrowserCapabilities(): Promise<BrowserGraphicsDiagnostics> {
  const webAssemblySupported = typeof WebAssembly === "object";
  const sharedArrayBufferSupported = typeof SharedArrayBuffer !== "undefined";
  const crossOriginIsolated = Boolean(globalThis.crossOriginIsolated);
  const indexedDbSupported = typeof indexedDB !== "undefined";
  const opfsSupported = Boolean(
    typeof navigator !== "undefined" &&
      navigator.storage &&
      typeof navigator.storage.getDirectory === "function"
  );
  const devicePixelRatio =
    typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const maxTouchPoints =
    typeof navigator !== "undefined" ? navigator.maxTouchPoints || 0 : 0;

  let webgl2Supported = false;
  let webgl2Renderer: string | null = null;
  let webgl2Vendor: string | null = null;
  let webgl2MaxTextureSize: number | null = null;

  if (typeof document !== "undefined") {
    try {
      const probeCanvas = document.createElement("canvas");
      const gl = probeCanvas.getContext("webgl2", {
        powerPreference: "high-performance",
      });
      if (gl) {
        webgl2Supported = true;
        webgl2MaxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        if (dbg) {
          webgl2Renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
          webgl2Vendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL));
        } else {
          webgl2Renderer = String(gl.getParameter(gl.RENDERER));
          webgl2Vendor = String(gl.getParameter(gl.VENDOR));
        }
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    } catch {
      webgl2Supported = false;
    }
  }

  let webgpuAvailable = false;
  let webgpuAdapterName: string | null = null;
  if (typeof navigator !== "undefined" && "gpu" in navigator) {
    try {
      const gpu = (
        navigator as Navigator & {
          gpu?: {
            requestAdapter: () => Promise<{
              info?: { device?: string; architecture?: string };
            } | null>;
          };
        }
      ).gpu;
      if (gpu) {
        const adapter = await gpu.requestAdapter();
        if (adapter) {
          webgpuAvailable = true;
          webgpuAdapterName =
            adapter.info?.device || adapter.info?.architecture || "WebGPU Adapter";
        }
      }
    } catch {
      webgpuAvailable = false;
    }
  }

  const [loader, binary] = await Promise.all([
    probeWasmLoader(),
    probeWasmBinary(),
  ]);

  const artifactPresent = loader.present && binary.present;
  const artifactStatus = artifactPresent
    ? `Ready (${WASM_LOADER_URL} + ${WASM_BINARY_URL})`
    : !loader.present
      ? loader.status
      : binary.status;

  return {
    webAssemblySupported,
    webgl2Supported,
    webgl2Renderer,
    webgl2Vendor,
    webgl2MaxTextureSize,
    webgpuAvailable,
    webgpuAdapterName,
    sharedArrayBufferSupported,
    crossOriginIsolated,
    indexedDbSupported,
    opfsSupported,
    devicePixelRatio,
    maxTouchPoints,
    wasmLoaderPresent: loader.present,
    wasmLoaderHttpStatus: loader.httpStatus,
    wasmLoaderContentType: loader.contentType,
    wasmLoaderStatus: loader.status,
    wasmBinaryPresent: binary.present,
    wasmBinaryHttpStatus: binary.httpStatus,
    wasmBinaryContentType: binary.contentType,
    wasmBinaryBytes: binary.bytes,
    wasmBinaryStatus: binary.status,
    wasmArtifactPresent: artifactPresent,
    wasmArtifactStatus: artifactStatus,
  };
}
