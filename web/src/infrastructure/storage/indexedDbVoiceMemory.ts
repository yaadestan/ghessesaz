import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { VoiceMemory, VoiceSearch } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { fromInt16, toInt16 } from '../audio/codec'
import { digest, fingerprint } from '../audio/fingerprint'

interface Schema extends DBSchema {
  voices: { key: string; value: { sound: Int16Array; at: number }; indexes: { at: number } }
}

const MOST = 200 // of about 0.4 MB each

/** In the browser, apart from the stories, because every story uses it. What was kept first goes first. */
export class IndexedDbVoiceMemory implements VoiceMemory {
  private readonly database: Promise<IDBPDatabase<Schema>>

  constructor(name = 'ghessesaz-settled', private readonly most = MOST) {
    this.database = openDB<Schema>(name, 1, { upgrade: (db) => void db.createObjectStore('voices').createIndex('at', 'at') })
    this.database.catch(() => {})
  }

  async find(search: VoiceSearch): Promise<Samples | undefined> {
    const found = await (await this.database).get('voices', await keyOf(search))
    return found && fromInt16(found.sound)
  }

  async keep(search: VoiceSearch, sound: Samples): Promise<void> {
    const key = await keyOf(search)
    const transaction = (await this.database).transaction('voices', 'readwrite')
    await transaction.store.put({ sound: toInt16(sound), at: Date.now() }, key)
    let extra = (await transaction.store.count()) - this.most
    for (let oldest = await transaction.store.index('at').openCursor(); oldest && extra > 0; extra--, oldest = await oldest.continue()) await oldest.delete()
    await transaction.done
  }
}

const keyOf = async ({ sounds, how }: VoiceSearch) => digest(new TextEncoder().encode([...(await Promise.all(sounds.map(fingerprint))), how].join('|')))
