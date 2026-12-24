import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { AssetStore } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import type { Asset } from '@/domain/library/asset'
import { fromInt16, toInt16 } from '../audio/codec'

interface Schema extends DBSchema {
  assets: { key: string; value: Asset }
  /** Apart from the descriptions, so that searching reads no sound. */
  sounds: { key: string; value: Int16Array }
}

export class IndexedDbAssets implements AssetStore {
  private readonly database: Promise<IDBPDatabase<Schema>>

  constructor(name = 'ghessesaz-library') {
    this.database = openDB<Schema>(name, 1, {
      upgrade(db) {
        db.createObjectStore('assets', { keyPath: 'id' })
        db.createObjectStore('sounds')
      },
    })
  }

  async list(): Promise<Asset[]> {
    return (await this.database).getAll('assets')
  }

  async sound(id: string): Promise<Samples | undefined> {
    const found = await (await this.database).get('sounds', id)
    return found && fromInt16(found)
  }

  async save(asset: Asset, sound?: Samples): Promise<void> {
    const transaction = (await this.database).transaction(['assets', 'sounds'], 'readwrite')
    await Promise.all([transaction.objectStore('assets').put(asset), sound && transaction.objectStore('sounds').put(toInt16(sound), asset.id), transaction.done])
  }

  async remove(ids: readonly string[]): Promise<void> {
    const transaction = (await this.database).transaction(['assets', 'sounds'], 'readwrite')
    await Promise.all([...ids.flatMap((id) => [transaction.objectStore('assets').delete(id), transaction.objectStore('sounds').delete(id)]), transaction.done])
  }
}
