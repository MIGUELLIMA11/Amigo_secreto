export type Participant = { id: string; name: string; photoUrl?: string; photoFile?: File; whatsapp?: string }
export type Restriction = { fromId: string; toId: string; mutual?: boolean }
export type DrawResult = { assignments: Record<string, string> }

export class DrawImpossibleError extends Error { constructor(message = 'Nenhuma combinação válida existe.') { super(message); this.name = 'DrawImpossibleError' } }
export class DrawAttemptLimitError extends Error { constructor(message = 'O limite seguro de tentativas foi atingido.') { super(message); this.name = 'DrawAttemptLimitError' } }

function secureRandomIndex(maxExclusive: number): number {
  if (maxExclusive <= 0) throw new RangeError('O limite aleatório deve ser positivo.')
  const maxUint = 2 ** 32
  const limit = maxUint - (maxUint % maxExclusive)
  const values = new Uint32Array(1)
  do { globalThis.crypto.getRandomValues(values) } while (values[0] >= limit)
  return values[0] % maxExclusive
}

export function fisherYates<T>(items: readonly T[]): T[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = secureRandomIndex(index + 1)
    ;[result[index], result[swapIndex]] = [result[swapIndex], result[index]]
  }
  return result
}

function buildForbidden(participants: readonly Participant[], restrictions: readonly Restriction[]): Map<string, Set<string>> {
  const ids = new Set(participants.map(({ id }) => id))
  if (ids.size !== participants.length) throw new Error('Os identificadores dos participantes devem ser únicos.')
  const forbidden = new Map(participants.map(({ id }) => [id, new Set([id])]))
  for (const restriction of restrictions) {
    if (!ids.has(restriction.fromId) || !ids.has(restriction.toId)) throw new Error('A restrição referencia um participante inexistente.')
    forbidden.get(restriction.fromId)?.add(restriction.toId)
    if (restriction.mutual) forbidden.get(restriction.toId)?.add(restriction.fromId)
  }
  return forbidden
}

function hasSolution(ids: readonly string[], forbidden: Map<string, Set<string>>, maxNodes: number): 'yes' | 'no' | 'unknown' {
  const usedTargets = new Set<string>(); const assignedFrom = new Set<string>(); let nodes = 0
  function search(): boolean {
    nodes += 1
    if (nodes > maxNodes) return false
    const fromId = ids.find((id) => !assignedFrom.has(id))
    if (!fromId) return true
    const candidates = ids.filter((id) => !usedTargets.has(id) && !forbidden.get(fromId)?.has(id))
    for (const toId of candidates) { assignedFrom.add(fromId); usedTargets.add(toId); if (search()) return true; assignedFrom.delete(fromId); usedTargets.delete(toId) }
    return false
  }
  const found = search()
  return found ? 'yes' : nodes > maxNodes ? 'unknown' : 'no'
}

function isValidPermutation(ids: readonly string[], targets: readonly string[], forbidden: Map<string, Set<string>>): boolean {
  return ids.every((fromId, index) => !forbidden.get(fromId)?.has(targets[index]))
}

/** Generates uniform Fisher-Yates candidates and rejects invalid permutations. */
export function drawSecretFriend(participants: readonly Participant[], restrictions: readonly Restriction[] = [], maxAttempts = 100_000, feasibilityNodeLimit = 100_000): DrawResult {
  if (participants.length < 2) throw new DrawImpossibleError('São necessários pelo menos dois participantes.')
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || !Number.isInteger(feasibilityNodeLimit) || feasibilityNodeLimit < 1) throw new RangeError('Os limites devem ser inteiros positivos.')
  const forbidden = buildForbidden(participants, restrictions)
  const ids = participants.map(({ id }) => id)
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const targets = fisherYates(ids)
    if (isValidPermutation(ids, targets, forbidden)) {
      const assignments = Object.fromEntries(ids.map((id, index) => [id, targets[index]]))
      validateDrawResult(participants, assignments, restrictions)
      return { assignments }
    }
  }
  const feasibility = hasSolution(ids, forbidden, feasibilityNodeLimit)
  if (feasibility === 'no') throw new DrawImpossibleError()
  throw new DrawAttemptLimitError()
}

export function validateDrawResult(participants: readonly Participant[], assignments: Record<string, string>, restrictions: readonly Restriction[] = []): void {
  const ids = participants.map(({ id }) => id)
  if (Object.keys(assignments).length !== ids.length || new Set(Object.values(assignments)).size !== ids.length || ids.some((id) => !assignments[id])) throw new Error('Resultado incompleto ou com destinatários duplicados.')
  const forbidden = buildForbidden(participants, restrictions)
  for (const [fromId, toId] of Object.entries(assignments)) if (forbidden.get(fromId)?.has(toId)) throw new Error('Resultado viola uma restrição ou contém autoatribuição.')
}
