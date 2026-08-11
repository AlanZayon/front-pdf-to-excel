import { describe, it, expect } from 'vitest'
import { buildGroupsFromPendingSlim } from '@/interfaces/views/upload/composables/useTransactionGroups'

describe('buildGroupsFromPendingSlim', () => {
  it('builds one UI group per pending slim group', () => {
    const groups = buildGroupsFromPendingSlim(
      [
        {
          key: 'A|POSITIVO',
          descricao: 'A',
          tipoValor: 'POSITIVO',
          count: 1,
          total: 10,
          sampleDate: '01/01/2025',
          sampleValue: 10,
          sampleOccurrenceId: 'fit:1',
          codigosBanco: [341],
        },
        {
          key: 'B|NEGATIVO',
          descricao: 'B',
          tipoValor: 'NEGATIVO',
          count: 5,
          total: -50,
          sampleDate: '02/01/2025',
          sampleValue: -10,
          codigosBanco: [341],
          occurrences: [
            { occurrenceId: 'fit:b1', data: '01/01/2025', valor: -10 },
            { occurrenceId: 'fit:b2', data: '02/01/2025', valor: -10 },
            { occurrenceId: 'fit:b3', data: '03/01/2025', valor: -10 },
            { occurrenceId: 'fit:b4', data: '04/01/2025', valor: -10 },
            { occurrenceId: 'fit:b5', data: '05/01/2025', valor: -10 },
          ],
        },
      ],
      new Map()
    )

    expect(groups).toHaveLength(2)
    expect(groups[0].slim).toBe(true)
    expect(groups[0].transacoesDetalhadas).toHaveLength(1)
    expect(groups[0].transacoesDetalhadas[0].occurrenceId).toBe('fit:1')
    expect(groups[1].count).toBe(5)
    expect(groups[1].transacoesDetalhadas).toHaveLength(5)
    expect(groups[1].occurrencesLoaded).toBe(true)
  })

  it('handles 20k distinct slim groups without throwing', () => {
    const pending = Array.from({ length: 20_000 }, (_, i) => ({
      key: `MEMO ${i}|NEGATIVO`,
      descricao: `MEMO ${i}`,
      tipoValor: 'NEGATIVO',
      count: 1,
      total: -1,
      sampleDate: '01/01/2025',
      sampleValue: -1,
      sampleOccurrenceId: `fit:${i}`,
    }))

    const started = performance.now()
    const groups = buildGroupsFromPendingSlim(pending, new Map())
    const elapsed = performance.now() - started

    expect(groups).toHaveLength(20_000)
    expect(elapsed).toBeLessThan(3000)
  })
})
