import type { Asset } from '@/domain/library/asset'
import { confirmed } from '../ask'
import { fa } from '../digits'
import type { useLibrary } from '../stores/library'

/** Nothing brings a removed sound back, so the user is asked, wherever the button is. */
export async function removeAsked(library: ReturnType<typeof useLibrary>, assets: readonly Asset[]) {
  const what = assets.length === 1 ? `«${assets[0]!.name}»` : `${fa(assets.length)} صدا`
  if (await confirmed(`${what} از کتابخانه پاک شود؟`, 'پاک کن', 'در قصه‌هایی که از آن استفاده کرده‌ای می‌ماند.')) await library.remove(assets.map(({ id }) => id))
}
