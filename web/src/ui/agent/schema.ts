/** The part of JSON Schema that the tools use, and a check of arguments against it with a message an agent can act on. */
export interface Schema {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array'
  description?: string
  enum?: readonly string[]
  properties?: Record<string, Schema>
  required?: readonly string[]
  additionalProperties?: boolean
  items?: Schema
  minimum?: number
  maximum?: number
  maxLength?: number
  maxItems?: number
}

export function problemsWith(value: unknown, schema: Schema, at = ''): string[] {
  const here = at || 'arguments'
  const actual = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value
  const wanted = schema.type === 'integer' ? 'number' : schema.type
  if (actual !== wanted || (schema.type === 'integer' && !Number.isInteger(value))) return [`${here} must be ${schema.type === 'object' || schema.type === 'array' || schema.type === 'integer' ? 'an' : 'a'} ${schema.type}`]
  if (schema.type === 'string') {
    const text = value as string
    if (schema.enum && !schema.enum.includes(text)) return [`${here} must be one of: ${schema.enum.join(', ')}`]
    return schema.maxLength && text.length > schema.maxLength ? [`${here} is longer than ${schema.maxLength} characters`] : []
  }
  if (schema.type === 'number' || schema.type === 'integer') {
    const n = value as number
    return !Number.isFinite(n) || n < (schema.minimum ?? -Infinity) || n > (schema.maximum ?? Infinity) ? [`${here} must be from ${schema.minimum} to ${schema.maximum}`] : []
  }
  if (schema.type === 'array') {
    const items = value as unknown[]
    if (schema.maxItems && items.length > schema.maxItems) return [`${here} has more than ${schema.maxItems} items`]
    return items.flatMap((item, i) => problemsWith(item, schema.items!, `${here}[${i}]`))
  }
  if (schema.type === 'object') {
    const record = value as Record<string, unknown>
    const known = schema.properties ?? {}
    return [
      ...(schema.required ?? []).filter((name) => record[name] === undefined).map((name) => `${here} needs "${name}"`),
      ...Object.entries(record).flatMap(([name, item]) => {
        const inner = Object.hasOwn(known, name) ? known[name] : undefined
        if (!inner) return schema.additionalProperties === false ? [`${here} has no "${name}"; it has: ${Object.keys(known).join(', ') || 'nothing'}`] : []
        return item === undefined ? [] : problemsWith(item, inner, at ? `${at}.${name}` : name)
      }),
    ]
  }
  return []
}
