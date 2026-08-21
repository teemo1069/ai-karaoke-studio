declare module "*?worker&inline" {
  const WorkerConstructor: {
    new(options?: WorkerOptions): Worker;
  };
  export default WorkerConstructor;
}

declare module "*?url" {
  const assetUrl: string;
  export default assetUrl;
}
