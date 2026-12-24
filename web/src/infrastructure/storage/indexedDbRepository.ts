import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { ProjectRepository } from '@/application/ports'
import { newProject, summaryOf, type Project, type ProjectSummary } from '@/application/project'
import type { Take } from '@/domain/production/take'
import { fromInt16, toInt16 } from '../audio/codec'

type StoredProject = Omit<Project, 'takes'>
type StoredTake = Omit<Take, 'audio'> & { audio: Int16Array }

interface Schema extends DBSchema {
  /** What the list of stories shows, so that it does not read every sound of every story. */
  shelf: { key: string; value: ProjectSummary }
  projects: { key: string; value: StoredProject }
  /** Apart from the project, so that a new take does not rewrite hundreds of megabytes. */
  takes: { key: [project: string, segment: string]; value: { projectId: string; segmentId: string; takes: StoredTake[] }; indexes: { project: string } }
}

export class IndexedDbRepository implements ProjectRepository {
  private readonly database: Promise<IDBPDatabase<Schema>>

  /** `onBlocked`: another tab still has the older database open. */
  constructor(name = 'ghessesaz', onBlocked = () => {}) {
    this.database = openDB<Schema>(name, 2, {
      blocked: onBlocked,
      blocking: (_current, _next, event) => (event.target as IDBDatabase).close(),
      async upgrade(db, version, _, transaction) {
        const shelf = db.createObjectStore('shelf', { keyPath: 'id' })
        if (version === 1) {
          for await (const { value } of transaction.objectStore('projects')) await shelf.put(summaryOf(value))
          return
        }
        db.createObjectStore('projects', { keyPath: 'id' })
        db.createObjectStore('takes', { keyPath: ['projectId', 'segmentId'] }).createIndex('project', 'projectId')
      },
    })
  }

  async list(): Promise<ProjectSummary[]> {
    return (await (await this.database).getAll('shelf')).sort((a, b) => b.changedAt - a.changedAt)
  }

  async load(id: string): Promise<Project | undefined> {
    const db = await this.database
    const project = await db.get('projects', id)
    if (!project) return undefined
    const takes = await db.getAllFromIndex('takes', 'project', id)
    return { ...newProject(id), ...project, takes: Object.fromEntries(takes.map((t) => [t.segmentId, t.takes.map((take) => ({ ...take, audio: fromInt16(take.audio) }))])) }
  }

  async save(project: Project): Promise<void> {
    const { takes: _, ...rest } = project
    const transaction = (await this.database).transaction(['projects', 'shelf'], 'readwrite')
    await Promise.all([transaction.objectStore('projects').put(rest), transaction.objectStore('shelf').put(summaryOf(project)), transaction.done])
  }

  async saveTakes(project: Project, segmentId: string): Promise<void> {
    const takes = (project.takes[segmentId] ?? []).map((take) => ({ ...take, audio: toInt16(take.audio) }))
    await (await this.database).put('takes', { projectId: project.id, segmentId, takes })
  }

  async remove(id: string): Promise<void> {
    const transaction = (await this.database).transaction(['projects', 'takes', 'shelf'], 'readwrite')
    const takes = await transaction.objectStore('takes').index('project').getAllKeys(id)
    await Promise.all([transaction.objectStore('projects').delete(id), transaction.objectStore('shelf').delete(id), ...takes.map((key) => transaction.objectStore('takes').delete(key)), transaction.done])
  }
}
