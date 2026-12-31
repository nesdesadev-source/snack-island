import { qrLocalBackend } from './qrLocalBackend'

export function shouldUseLocalQrFallback(error: unknown): boolean {
  if (!qrLocalBackend.isEnabled()) return false
  const message = error instanceof Error
    ? error.message
    : String((error as { message?: string } | null)?.message || error)
  if (/cart is closed|qr is not available|ticket is no longer unpaid|screenshot already submitted/i.test(message)) {
    return false
  }
  return /could not find|schema cache|does not exist|failed to fetch|enotfound|network/i.test(message)
}

export async function withLocalFallback<T>(live: () => Promise<T>, local: () => T | Promise<T>): Promise<T> {
  try {
    return await live()
  } catch (error) {
    if (shouldUseLocalQrFallback(error)) return await local()
    throw error
  }
}
