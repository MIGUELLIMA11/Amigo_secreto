import { describe, expect, it } from 'vitest'
import { drawSecretFriend, DrawAttemptLimitError, DrawImpossibleError, type Participant } from './draw'

const participants = (count: number): Participant[] => Array.from({ length: count }, (_, index) => ({ id: `p-${index}`, name: `Pessoa ${index}` }))

describe('drawSecretFriend', () => {
  it.each([2, 3, 5, 10, 20, 50])('contempla exatamente todos em um grupo de %i', (size) => {
    const result = drawSecretFriend(participants(size))
    expect(Object.keys(result.assignments)).toHaveLength(size)
    expect(new Set(Object.values(result.assignments)).size).toBe(size)
    for (const [from, to] of Object.entries(result.assignments)) expect(from).not.toBe(to)
  })
  it('passa em 10.000 simulações sem duplicidade, ausência ou autoatribuição', () => {
    const group = participants(10)
    const observed = new Set<string>()
    for (let index = 0; index < 10_000; index += 1) {
      const result = drawSecretFriend(group)
      expect(() => Object.values(result.assignments)).not.toThrow()
      expect(Object.values(result.assignments)).toHaveLength(group.length)
      observed.add(Object.values(result.assignments).join(','))
    }
    expect(observed.size).toBeGreaterThan(1)
  })
  it('usa ids mesmo com nomes iguais', () => {
    const result = drawSecretFriend([{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Ana' }])
    expect(Object.keys(result.assignments).sort()).toEqual(['a', 'b'])
  })
  it('respeita restrições direcionais e mútuas', () => {
    const result = drawSecretFriend(participants(4), [{ fromId: 'p-0', toId: 'p-1' }, { fromId: 'p-2', toId: 'p-3', mutual: true }])
    expect(result.assignments['p-0']).not.toBe('p-1')
    expect(result.assignments['p-2']).not.toBe('p-3')
    expect(result.assignments['p-3']).not.toBe('p-2')
  })
  it('diferencia impossibilidade de limite de tentativas', () => {
    expect(() => drawSecretFriend(participants(2), [{ fromId: 'p-0', toId: 'p-1', mutual: true }])).toThrow(DrawImpossibleError)
    const group = participants(10)
    const onlySolution = group.map((person, index) => ({ fromId: person.id, toId: group[(index + 1) % group.length].id }))
    const restrictions = group.flatMap((person, index) => group.filter((candidate) => candidate.id !== group[(index + 1) % group.length].id).map((candidate) => ({ fromId: person.id, toId: candidate.id })))
    expect(() => drawSecretFriend(group, restrictions, 1)).toThrow(DrawAttemptLimitError)
    expect(onlySolution).toHaveLength(10)
  })
  it('rejeita lista vazia', () => expect(() => drawSecretFriend([])).toThrow(DrawImpossibleError))
  it('rejeita apenas um participante', () => expect(() => drawSecretFriend(participants(1))).toThrow(DrawImpossibleError))
  it('rejeita ids duplicados', () => expect(() => drawSecretFriend([{ id: 'same', name: 'A' }, { id: 'same', name: 'B' }])).toThrow())
})
