import { browserAssetUrl } from "./browser-assets";

const workerObjectUrls = new WeakMap<Worker, string>();

export async function createLocalSeparatorWorker(name: string): Promise<Worker> {
  const response = await fetch(browserAssetUrl("workers/local-separator.js"), {
    cache: "no-cache",
    credentials: "same-origin",
  });
  if (!response.ok) throw new Error(`AI Worker 載入失敗（${response.status}）。`);

  const source = await response.text();
  if (source.length < 100_000) throw new Error("AI Worker 檔案不完整，請重新整理後再試。");

  const objectUrl = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  try {
    const worker = new Worker(objectUrl, { type: "module", name });
    workerObjectUrls.set(worker, objectUrl);
    const releaseAfterLoad = () => releaseLocalSeparatorWorkerUrl(worker);
    worker.addEventListener("message", releaseAfterLoad, { once: true });
    worker.addEventListener("error", releaseAfterLoad, { once: true });
    return worker;
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

export function terminateLocalSeparatorWorker(worker: Worker | null): void {
  if (!worker) return;
  worker.terminate();
  releaseLocalSeparatorWorkerUrl(worker);
}

function releaseLocalSeparatorWorkerUrl(worker: Worker): void {
  const objectUrl = workerObjectUrls.get(worker);
  if (!objectUrl) return;
  URL.revokeObjectURL(objectUrl);
  workerObjectUrls.delete(worker);
}
