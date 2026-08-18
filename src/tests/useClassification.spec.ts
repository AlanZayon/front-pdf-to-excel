import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import { useClassification } from '@/interfaces/views/upload/composables/useClassification'

describe('useClassification', () => {
  it('validates numeric debit/credit codes', () => {
    const classification = useClassification({
      ofxResponse: ref(null),
      cnpjFormatted: ref('12345678000199'),
      dateFilter: ref({ startDate: '', endDate: '', isActive: false }),
      filterTransactionsByDate: (items) => items,
      onSaved: () => undefined,
    })

    const group: any = {
      descricao: 'PIX',
      codigoDebito: 'abc',
      codigoCredito: '',
      transacoesDetalhadas: [{ data: '01/01/2025', valor: 10 }],
    }

    expect(classification.validateGroupCode(group, 'debito')).toBe(false)
    expect(group.debitoError).toContain('números')

    group.codigoDebito = '1234'
    group.codigoCredito = '5678'
    expect(classification.validateGroupCode(group, 'debito')).toBe(true)
    expect(classification.validateGroupCode(group, 'credito')).toBe(true)
    expect(classification.isDescriptionClassified(group)).toBe(true)
  })

  it('applies batch credit codes to positive search results', () => {
    const classification = useClassification({
      ofxResponse: ref(null),
      cnpjFormatted: ref('12345678000199'),
      dateFilter: ref({ startDate: '', endDate: '', isActive: false }),
      filterTransactionsByDate: (items) => items,
      onSaved: () => undefined,
    })

    const positiveGroup = {
      descricao: 'Depósito',
      total: 100,
      codigoDebito: '',
      codigoCredito: '',
      transacoesDetalhadas: [{ data: '01/01/2025', valor: 100 }],
    }

    classification.groupedTransactions.value = [positiveGroup]
    classification.searchResults.value = [positiveGroup]
    classification.batchCodesPositive.value = { debito: '', credito: '9999' }

    classification.applyBatchClassification('positive')

    expect(positiveGroup.codigoCredito).toBe('9999')
  })

  it('computes pending and classified counts', () => {
    const classification = useClassification({
      ofxResponse: ref(null),
      cnpjFormatted: ref('12345678000199'),
      dateFilter: ref({ startDate: '', endDate: '', isActive: false }),
      filterTransactionsByDate: (items) => items,
      onSaved: () => undefined,
    })

    classification.groupedTransactions.value = [
      { descricao: 'A', codigoDebito: '1', codigoCredito: '2', transacoesDetalhadas: [] },
      { descricao: 'B', codigoDebito: '', codigoCredito: '', transacoesDetalhadas: [] },
    ]

    expect(classification.classifiedCount.value).toBe(1)
    expect(classification.pendingCount.value).toBe(1)
  })

  it('filters groups by pending status', () => {
    const classification = useClassification({
      ofxResponse: ref(null),
      cnpjFormatted: ref('12345678000199'),
      dateFilter: ref({ startDate: '', endDate: '', isActive: false }),
      filterTransactionsByDate: (items) => items,
      onSaved: () => undefined,
    })

    const pending = {
      descricao: 'Pendente',
      codigoDebito: '',
      codigoCredito: '',
      transacoesDetalhadas: [],
    }

    classification.groupedTransactions.value = [pending]
    classification.setFilter('pending')

    expect(classification.shouldFilterOut(pending)).toBe(false)
  })

  it('saves and removes individual classification', () => {
    const classification = useClassification({
      ofxResponse: ref(null),
      cnpjFormatted: ref('12345678000199'),
      dateFilter: ref({ startDate: '', endDate: '', isActive: false }),
      filterTransactionsByDate: (items) => items,
      onSaved: () => undefined,
    })

    const group = {
      descricao: 'PIX',
      codigoDebito: '1111',
      codigoCredito: '2222',
      transacoesDetalhadas: [
        {
          data: '01/01/2025',
          valor: -50,
          transactionKey: 'PIX|01/01/2025|-50',
          hasIndividualClassification: false,
          isClassificacaoIndividual: false,
        },
      ],
    }

    classification.groupedTransactions.value = [group]

    classification.saveIndividualClassification({
      transactionKey: 'PIX|01/01/2025|-50',
      descricao: 'PIX',
      data: '01/01/2025',
      valor: -50,
      codigoDebito: '3333',
      codigoCredito: '4444',
      groupRef: group,
    })

    expect(classification.individualClassifications.value.has('PIX|01/01/2025|-50')).toBe(true)
    expect(group.transacoesDetalhadas[0].hasIndividualClassification).toBe(true)
    expect((group.transacoesDetalhadas[0] as any).codigoDebito).toBe('3333')

    classification.removeIndividualClassification('PIX|01/01/2025|-50')

    expect(classification.individualClassifications.value.has('PIX|01/01/2025|-50')).toBe(false)
    expect(group.transacoesDetalhadas[0].hasIndividualClassification).toBe(false)
  })

  it('applies generic codes onto new group objects so the UI can re-render', () => {
    const codigoGenericoEntrada = ref('1001')
    const codigoGenericoSaida = ref('2001')
    const classification = useClassification({
      ofxResponse: ref(null),
      cnpjFormatted: ref('12345678000199'),
      dateFilter: ref({ startDate: '', endDate: '', isActive: false }),
      filterTransactionsByDate: (items) => items,
      onSaved: () => undefined,
      codigoGenericoEntrada,
      codigoGenericoSaida,
    })

    const entrada = {
      descricao: 'TED recebida',
      total: 150,
      tipo: 'POSITIVO',
      codigoDebito: '',
      codigoCredito: '',
      codigosBanco: ['5'],
      transacoesDetalhadas: [],
    }
    const saida = {
      descricao: 'Pagamento',
      total: -80,
      tipo: 'NEGATIVO',
      codigoDebito: '',
      codigoCredito: '',
      codigosBanco: ['5'],
      transacoesDetalhadas: [],
    }

    classification.groupedTransactions.value = [entrada, saida]
    classification.applyGenericCodes()

    const [updatedEntrada, updatedSaida] = classification.groupedTransactions.value
    expect(updatedEntrada).not.toBe(entrada)
    expect(updatedSaida).not.toBe(saida)
    expect(updatedEntrada.codigoCredito).toBe('1001')
    expect(updatedEntrada.codigoDebito).toBe('5')
    expect(updatedSaida.codigoDebito).toBe('2001')
    expect(updatedSaida.codigoCredito).toBe('5')
    expect(classification.isDescriptionClassified(updatedEntrada)).toBe(true)
    expect(classification.isDescriptionClassified(updatedSaida)).toBe(true)
  })
})
