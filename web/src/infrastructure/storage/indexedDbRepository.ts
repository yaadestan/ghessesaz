import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { ProjectRepository } from '@/application/ports'
import { newProject, type Project, type ProjectSummary } from '@/application/project'
import type { Take } from '@/domain/production/take'
import { fromInt16, toInt16 } from '../audio/codec'

type StoredProject = Omit<Project, 'takes'>
type StoredTake = Omit<Take, 'audio'> & { audio: Int16Array }

interface Schema extends DBSchema {
  projects: { key: string; value: StoredProject }
  /** Apart from the project, so that a new take does not rewrite hundreds of megabytes. */
  takes: { key: [project: string, segment: string]; value: { projectId: string; segmentId: string; takes: StoredTake[] }; indexes: { project: string } }
}

export class IndexedDbRepository implements ProjectRepository {
  private readonly database: Promise<IDBPDatabase<Schema>>

  constructor(name = 'ghessesaz') {
    this.database = openDB<Schema>(name, 1, {
      upgrade(db) {
        db.createObjectStore('projects', { keyPath: 'id' })
        db.createObjectStore('takes', { keyPath: ['projectId', 'segmentId'] }).createIndex('project', 'projectId')
      },
    })
  }

  async list(): Promise<ProjectSummary[]> {
    const projects = await (await this.database).getAll('projects')
    return projects.map(({ id, title, changedAt }) => ({ id, title, changedAt })).sort((a, b) => b.changedAt - a.changedAt)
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
    await (await this.database).put('projects', rest)
  }

  async saveTakes(project: Project, segmentId: string): Promise<void> {
    const takes = (project.takes[segmentId] ?? []).map((take) => ({ ...take, audio: toInt16(take.audio) }))
    await (await this.database).put('takes', { projectId: project.id, segmentId, takes })
  }

  async remove(id: string): Promise<void> {
    const transaction = (await this.database).transaction(['projects', 'takes'], 'readwrite')
    const takes = await transaction.objectStore('takes').index('project').getAllKeys(id)
    await Promise.all([transaction.objectStore('projects').delete(id), ...takes.map((key) => transaction.objectStore('takes').delete(key)), transaction.done])
  }
}
