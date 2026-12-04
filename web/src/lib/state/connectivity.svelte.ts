// Whether the server can be reached. The browser knows when it has no network
// at all; that the server cannot be reached shows when a request fails or the
// service worker answers from what it kept (lib/offline/cache.ts).

class Connectivity {
  /** The browser has a network. */
  network = $state(typeof navigator === 'undefined' ? true : navigator.onLine)
  /** The last request did not reach the server. */
  unreachable = $state(false)
  /** Working without the server: what is shown was kept on this device. */
  offline = $derived(!this.network || this.unreachable)

  private signal: Promise<void> | null = null
  private release: (() => void) | null = null

  constructor() {
    if (typeof window === 'undefined') return
    window.addEventListener('online', () => {
      this.network = true
      this.unreachable = false
    })
    window.addEventListener('offline', () => {
      this.network = false
      this.wake()
    })
  }

  /** A request reached the server (true) or did not (false). */
  reached(ok: boolean): void {
    if (this.unreachable === !ok) return
    this.unreachable = !ok
    if (!ok) this.wake()
  }

  /** Resolves as soon as the app is (or already is) offline. */
  whenOffline(): Promise<void> {
    if (this.offline) return Promise.resolve()
    this.signal ??= new Promise((resolve) => (this.release = resolve))
    return this.signal
  }

  private wake(): void {
    this.release?.()
    this.signal = null
    this.release = null
  }
}

export const connectivity = new Connectivity()
