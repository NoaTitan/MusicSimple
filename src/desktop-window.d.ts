export {}

declare global {
  interface Window {
    desktopWindow?: {
      minimize(): void
      toggleMaximize(): void
      close(): void
      getState(): Promise<{ maximized: boolean }>
      onStateChanged(listener: (state: { maximized: boolean }) => void): () => void
    }
  }
}
