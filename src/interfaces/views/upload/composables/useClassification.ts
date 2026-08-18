import { ref, shallowRef, computed, watch, type Ref } from 'vue'
import { UploadService } from '../../../../infrastructure/services/UploadService'
import { ImpostoService } from '../../../../infrastructure/services/ImpostoService'
import type { UploadResult } from '../../../../domain/models/UploadResult'
import { notifyError, notifySuccess, notifyInfo } from '../../../../shared/composables/useToast'
import { mapJobFailureMessage } from '../../../../shared/utils/errorMessages'
import { useDebouncedRef } from '../../../../shared/composables/useDebouncedRef'
import {
  groupTransactionsByDescription as buildTransactionGroups,
  buildGroupsFromPendingSlim,
} from './useTransactionGroups'

type DateFilterState = {
  startDate: string
  endDate: string
  isActive: boolean
}

const NON_VIRTUALIZED_WARN_THRESHOLD = 2000

export function useClassification(options: {
  ofxResponse: Ref<any>
  cnpjFormatted: Ref<string>
  dateFilter: Ref<DateFilterState>
  filterTransactionsByDate: (items: any[]) => any[]
  onSaved: (result: UploadResult) => void
  codigoGenericoEntrada?: Ref<string>
  codigoGenericoSaida?: Ref<string>
}) {
  const groupedTransactions = shallowRef<any[]>([])
  const individualClassifications = ref<Map<string, any>>(new Map())
  const isSavingClassification = ref(false)
  const usesSlimContract = ref(false)
  let groupsUpdateTimer: ReturnType<typeof setTimeout> | undefined

  const searchByDescription = ref('')
  const searchByValue = ref('')
  const debouncedSearchDescription = useDebouncedRef(searchByDescription)
  const debouncedSearchValue = useDebouncedRef(searchByValue)
  const searchResults = ref<any[]>([])
  const valueSearchResults = ref<any[]>([])

  const batchCodesPositive = ref({ debito: '', credito: '' })
  const batchCodesNegative = ref({ debito: '', credito: '' })
  const currentFilter = ref<'all' | 'classified' | 'pending' | 'individual'>('all')
  const currentSearchType = ref<'description' | 'value'>('description')
  const showSearchSection = ref(false)
  const availableBanks = ref<any[]>([])
  /** Expand state kept outside shallow group objects so the row UI always updates. */
  const expandedGroupIds = ref<Record<string, boolean>>({})

  const groupExpandId = (group: any) =>
    String(group?.key || `${group?.descricao || ''}|${group?.tipo || ''}`)

  const isGroupExpanded = (group: any) => !!expandedGroupIds.value[groupExpandId(group)]

  const setGroupExpanded = (group: any, expanded: boolean) => {
    const id = groupExpandId(group)
    if (!id) return
    if (!!expandedGroupIds.value[id] === expanded) {
      group.expanded = expanded
      return
    }
    if (expanded) {
      expandedGroupIds.value = { ...expandedGroupIds.value, [id]: true }
      group.expanded = true
      return
    }
    const next = { ...expandedGroupIds.value }
    delete next[id]
    expandedGroupIds.value = next
    group.expanded = false
  }

  const triggerGroupsUpdate = (immediate = false) => {
    const flush = () => {
      groupsUpdateTimer = undefined
      groupedTransactions.value = groupedTransactions.value.slice()
    }
    if (immediate) {
      if (groupsUpdateTimer) clearTimeout(groupsUpdateTimer)
      flush()
      return
    }
    if (groupsUpdateTimer) clearTimeout(groupsUpdateTimer)
    groupsUpdateTimer = setTimeout(flush, 120)
  }

  const setGroupsFromTransactions = (transactions: any[]) => {
    usesSlimContract.value = false
    groupedTransactions.value = buildTransactionGroups(transactions, individualClassifications.value)
  }

  const setGroupsFromPendingSlim = (pendingGroups: any[]) => {
    usesSlimContract.value = true
    groupedTransactions.value = buildGroupsFromPendingSlim(pendingGroups, individualClassifications.value)
  }

  const resetClassificationState = () => {
    groupedTransactions.value = []
    individualClassifications.value.clear()
    expandedGroupIds.value = {}
    usesSlimContract.value = false
    searchByDescription.value = ''
    searchByValue.value = ''
    searchResults.value = []
    valueSearchResults.value = []
    batchCodesPositive.value = { debito: '', credito: '' }
    batchCodesNegative.value = { debito: '', credito: '' }
    currentFilter.value = 'all'
    currentSearchType.value = 'description'
    availableBanks.value = []
  }

  const isDescriptionClassified = (group: any) => {
    if (
      Array.isArray(group.transacoesDetalhadas) &&
      group.transacoesDetalhadas.length === 1 &&
      group.transacoesDetalhadas[0].hasIndividualClassification
    ) {
      return true
    }
    return !!group.codigoDebito && !!group.codigoCredito
  }

  const hasIndividualClassifications = (group: any) =>
    Array.isArray(group.transacoesDetalhadas) &&
    group.transacoesDetalhadas.some((transacao: any) => transacao.hasIndividualClassification)

  const getIndividualClassificationCount = (group: any) =>
    Array.isArray(group.transacoesDetalhadas)
      ? group.transacoesDetalhadas.filter((transacao: any) => transacao.hasIndividualClassification).length
      : 0

  const filterGroupsByDate = (groups: any[]) => {
    const parseBrDate = (dateStr: string): Date => {
      if (!dateStr) return new Date(NaN)
      const [day, month, year] = dateStr.split('/').map(Number)
      return new Date(year, month - 1, day, 0, 0, 0)
    }

    const parseIsoDate = (dateStr: string): Date => {
      if (!dateStr) return new Date(NaN)
      const [year, month, day] = dateStr.split('-').map(Number)
      return new Date(year, month - 1, day, 0, 0, 0)
    }

    const startDate = parseIsoDate(options.dateFilter.value.startDate)
    const endDate = parseIsoDate(options.dateFilter.value.endDate)

    return groups
      .map((group) => {
        if (group.slim && (!group.transacoesDetalhadas || group.transacoesDetalhadas.length === 0)) {
          const sample = parseBrDate(group.sampleDate || '')
          if (isNaN(sample.getTime()) || (sample >= startDate && sample <= endDate)) return group
          return null
        }

        const filteredTransacoesDetalhadas = (group.transacoesDetalhadas || []).filter((transacao: any) => {
          const transactionDate = parseBrDate(transacao.data)
          return transactionDate >= startDate && transactionDate <= endDate
        })

        if (filteredTransacoesDetalhadas.length === 0) return null

        return {
          ...group,
          transacoesDetalhadas: filteredTransacoesDetalhadas,
          transacoes: filteredTransacoesDetalhadas.map((t: any) => ({ data: t.data, valor: t.valor })),
          total: filteredTransacoesDetalhadas.reduce((sum: number, t: any) => sum + t.valor, 0),
        }
      })
      .filter((group) => group !== null)
  }

  const filteredGroupedTransactions = computed(() => {
    let filtered = groupedTransactions.value

    if (currentFilter.value === 'classified') {
      filtered = filtered.filter((group) => isDescriptionClassified(group))
    } else if (currentFilter.value === 'pending') {
      filtered = filtered.filter((group) => !isDescriptionClassified(group))
    } else if (currentFilter.value === 'individual') {
      filtered = filtered.filter((group) => hasIndividualClassifications(group))
    }

    if (searchByDescription.value) {
      const searchTerm = debouncedSearchDescription.value.toLowerCase()
      filtered = filtered.filter((group) => group.descricao.toLowerCase().includes(searchTerm))
    }

    return filtered
  })

  const positiveGroups = computed(() => {
    const filtered = filteredGroupedTransactions.value.filter((group) => group.total >= 0)
    return options.dateFilter.value.isActive ? filterGroupsByDate(filtered) : filtered
  })

  const negativeGroups = computed(() => {
    const filtered = filteredGroupedTransactions.value.filter((group) => group.total < 0)
    return options.dateFilter.value.isActive ? filterGroupsByDate(filtered) : filtered
  })

  const individualTransactions = computed(() => {
    const results: any[] = []

    groupedTransactions.value.forEach((group) => {
      group.transacoesDetalhadas.forEach((transacao: any) => {
        if (transacao.hasIndividualClassification) {
          const individualClass = individualClassifications.value.get(transacao.transactionKey)
          results.push({
            descricao: group.descricao,
            data: transacao.data,
            valor: transacao.valor,
            transactionKey: transacao.transactionKey,
            codigoDebito: individualClass?.codigoDebito || '',
            codigoCredito: individualClass?.codigoCredito || '',
            hasIndividualClassification: true,
            isClassificacaoIndividual: true,
            groupRef: group,
          })
        }
      })
    })

    if (options.dateFilter.value.isActive) {
      return options.filterTransactionsByDate(results)
    }

    return results
  })

  const classifiedCount = computed(
    () =>
      groupedTransactions.value.filter(
        (group) =>
          (group.transacoesDetalhadas.length === 1 && group.transacoesDetalhadas[0].hasIndividualClassification) ||
          (group.codigoDebito && group.codigoCredito)
      ).length
  )

  const pendingCount = computed(() => groupedTransactions.value.length - classifiedCount.value)

  const totalGroupsCount = computed(() => groupedTransactions.value.length)

  const groupTransactionCount = (group: any) => {
    if (typeof group.count === 'number' && group.count > 0) return group.count
    if (Array.isArray(group.transacoesDetalhadas) && group.transacoesDetalhadas.length > 0) {
      return group.transacoesDetalhadas.length
    }
    if (Array.isArray(group.transacoes) && group.transacoes.length > 0) {
      return group.transacoes.length
    }
    return 1
  }

  const totalTransactionsCount = computed(() => {
    const fromStats = options.ofxResponse.value?.stats?.totalTx
    if (typeof fromStats === 'number' && fromStats > 0) return fromStats

    return groupedTransactions.value.reduce((sum, group) => sum + groupTransactionCount(group), 0)
  })

  const classificationProgressPercent = computed(() => {
    const total = totalGroupsCount.value
    if (total === 0) return 0
    return Math.round((classifiedCount.value / total) * 100)
  })

  const findFirstPendingGroupKey = (): string | null => {
    const groups = groupedTransactions.value.filter((group) => !isDescriptionClassified(group))
    if (groups.length === 0) return null
    return groups[0].descricao
  }

  const individualTransactionsCount = computed(() => {
    let count = 0
    groupedTransactions.value.forEach((group) => {
      group.transacoesDetalhadas.forEach((transacao: any) => {
        if (transacao.hasIndividualClassification) count++
      })
    })
    return count
  })

  const individualClassificationsCount = computed(() => {
    let count = 0
    groupedTransactions.value.forEach((group) => {
      count += group.transacoesDetalhadas.length
    })
    return count
  })

  const searchResultsPositive = computed(() => searchResults.value.filter((group) => group.total >= 0))
  const searchResultsNegative = computed(() => searchResults.value.filter((group) => group.total < 0))

  const setFilter = (filter: 'all' | 'classified' | 'pending' | 'individual') => {
    if (
      filter === 'individual' &&
      groupedTransactions.value.length > NON_VIRTUALIZED_WARN_THRESHOLD
    ) {
      notifyInfo(
        `Há ${groupedTransactions.value.length} grupos. O filtro individual pode ficar lento; prefira genéricos ou busca por descrição.`
      )
    }
    currentFilter.value = filter
  }

  const shouldFilterOut = (group: any) => {
    if (currentFilter.value === 'classified') return !isDescriptionClassified(group)
    if (currentFilter.value === 'pending') return isDescriptionClassified(group)
    if (currentFilter.value === 'individual') return !hasIndividualClassifications(group)
    return false
  }

  const getStatusClass = (group: any) => (isDescriptionClassified(group) ? 'classified' : 'pending')
  const getStatusText = (group: any) => (isDescriptionClassified(group) ? 'CLASSIFICADA' : 'PENDENTE')

  const validateGroupCode = (group: any, type: 'debito' | 'credito') => {
    const errorField = type === 'debito' ? 'debitoError' : 'creditoError'

    if (
      Array.isArray(group.transacoesDetalhadas) &&
      group.transacoesDetalhadas.length === 1 &&
      group.transacoesDetalhadas[0].isClassificacaoIndividual === true
    ) {
      group[errorField] = ''
      triggerGroupsUpdate()
      return true
    }

    const code = type === 'debito' ? group.codigoDebito : group.codigoCredito

    if (!code || code.trim() === '') {
      group[errorField] = 'Código é obrigatório'
      triggerGroupsUpdate()
      return false
    }

    if (!/^\d+$/.test(code)) {
      group[errorField] = 'Apenas números são permitidos'
      triggerGroupsUpdate()
      return false
    }

    group[errorField] = ''
    triggerGroupsUpdate()
    return true
  }

  const isFormValid = computed(() => {
    const groupsToValidate = options.dateFilter.value.isActive
      ? [...positiveGroups.value, ...negativeGroups.value]
      : groupedTransactions.value

    return (
      groupsToValidate.every((group) => {
        if (Array.isArray(group.transacoesDetalhadas) && group.transacoesDetalhadas.length === 1) {
          const unicaTransacao = group.transacoesDetalhadas[0]
          if (unicaTransacao.hasIndividualClassification) return true
        }

        const hasValidDebito = group.codigoDebito && group.codigoDebito.trim() !== '' && !group.debitoError
        const hasValidCredito = group.codigoCredito && group.codigoCredito.trim() !== '' && !group.creditoError
        return hasValidDebito && hasValidCredito
      }) && groupsToValidate.length > 0
    )
  })

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)

  const searchByDescriptionFunction = () => {
    if (!searchByDescription.value.trim()) {
      searchResults.value = []
      return
    }

    const searchLower = debouncedSearchDescription.value.toLowerCase()
    searchResults.value = groupedTransactions.value.filter((group) =>
      group.descricao.toLowerCase().includes(searchLower)
    )
  }

  const searchByValueFunction = () => {
    if (!searchByValue.value.trim()) {
      valueSearchResults.value = []
      return
    }

    const searchValue = parseFloat(searchByValue.value.replace(',', '.'))
    if (isNaN(searchValue)) {
      valueSearchResults.value = []
      return
    }

    const searchValueInCents = Math.round(searchValue * 100)
    const results: any[] = []
    const groupsToSearch = options.dateFilter.value.isActive
      ? [...positiveGroups.value, ...negativeGroups.value]
      : groupedTransactions.value

    groupsToSearch.forEach((group) => {
      group.transacoesDetalhadas.forEach((transacao: any) => {
        const transactionValueInCents = Math.round(transacao.valor * 100)
        if (Math.abs(transactionValueInCents) === Math.abs(searchValueInCents)) {
          const transKey = transacao.transactionKey
          const individualClass = individualClassifications.value.get(transKey)
          const bankCode = group.codigosBanco?.[0]
          const codigoDebito =
            individualClass?.codigoDebito ||
            (transacao.valor >= 0 && bankCode != null ? String(bankCode) : '')
          const codigoCredito =
            individualClass?.codigoCredito ||
            (transacao.valor < 0 && bankCode != null ? String(bankCode) : '')
          results.push({
            descricao: group.descricao,
            data: transacao.data,
            valor: transacao.valor,
            transactionKey: transKey,
            codigoDebito,
            codigoCredito,
            hasIndividualClassification: individualClassifications.value.has(transKey),
            isClassificacaoIndividual: individualClassifications.value.has(transKey),
            groupRef: group,
          })
        }
      })
    })

    valueSearchResults.value = results
  }

  const performSearch = () => {
    if (currentSearchType.value === 'value' && searchByValue.value.trim()) {
      searchByValueFunction()
    } else if (currentSearchType.value === 'description' && searchByDescription.value.trim()) {
      searchByDescriptionFunction()
    } else {
      searchResults.value = []
      valueSearchResults.value = []
    }
  }

  const applyBatchClassification = (type: 'positive' | 'negative') => {
    const codes = type === 'positive' ? batchCodesPositive.value : batchCodesNegative.value
    const targetGroups = type === 'positive' ? searchResultsPositive.value : searchResultsNegative.value

    if (!codes.credito && type === 'positive') {
      notifyError('Por favor, preencha código de crédito antes de aplicar.')
      return
    }

    if (!codes.debito && type === 'negative') {
      notifyError('Por favor, preencha código de débito antes de aplicar.')
      return
    }

    targetGroups.forEach((group) => {
      if (type === 'positive') {
        group.codigoCredito = codes.credito
        if (codes.debito) group.codigoDebito = codes.debito
      } else {
        group.codigoDebito = codes.debito
        if (codes.credito) group.codigoCredito = codes.credito
      }
      group.debitoError = ''
      group.creditoError = ''
      group.debitoLocked = false
      group.creditoLocked = false
    })

    triggerGroupsUpdate(true)

    if (type === 'positive') {
      batchCodesPositive.value = { debito: '', credito: '' }
    } else {
      batchCodesNegative.value = { debito: '', credito: '' }
    }

    notifySuccess(
      `Códigos aplicados para ${targetGroups.length} descrições ${type === 'positive' ? 'positivas' : 'negativas'}!`
    )
  }

  const suggestCodesForGroup = async (descricao: string, type: 'positive' | 'negative') => {
    if (!options.cnpjFormatted.value || !descricao.trim()) return

    try {
      const suggestions = await ImpostoService.suggestDescricoes(options.cnpjFormatted.value, descricao)
      if (!suggestions.length) return

      const best = suggestions[0]
      if (type === 'positive') {
        batchCodesPositive.value = {
          debito: String(best.codigoDebito),
          credito: String(best.codigoCredito),
        }
      } else {
        batchCodesNegative.value = {
          debito: String(best.codigoDebito),
          credito: String(best.codigoCredito),
        }
      }
      notifySuccess('Sugestão aplicada com base em descrições similares')
    } catch {
      notifyError('Não foi possível buscar sugestões')
    }
  }

  const validateIndividualCodes = (codigoDebito: string, codigoCredito: string) => {
    if (!codigoDebito?.trim() || !codigoCredito?.trim()) {
      notifyError('Preencha os códigos de débito e crédito.')
      return false
    }
    if (!/^\d+$/.test(codigoDebito.trim()) || !/^\d+$/.test(codigoCredito.trim())) {
      notifyError('Os códigos devem conter apenas números.')
      return false
    }
    return true
  }

  const syncIndividualToTransaction = (result: any) => {
    result.hasIndividualClassification = true
    result.isClassificacaoIndividual = true
    result.codigoDebito = result.codigoDebito.trim()
    result.codigoCredito = result.codigoCredito.trim()

    const group = result.groupRef
    if (group?.transacoesDetalhadas) {
      const transacao = group.transacoesDetalhadas.find((t: any) => t.transactionKey === result.transactionKey)
      if (transacao) {
        transacao.hasIndividualClassification = true
        transacao.isClassificacaoIndividual = true
        transacao.codigoDebito = result.codigoDebito
        transacao.codigoCredito = result.codigoCredito
      }
    }

    valueSearchResults.value.forEach((searchResult) => {
      if (searchResult.transactionKey === result.transactionKey) {
        searchResult.hasIndividualClassification = true
        searchResult.isClassificacaoIndividual = true
        searchResult.codigoDebito = result.codigoDebito
        searchResult.codigoCredito = result.codigoCredito
      }
    })
  }

  const saveIndividualClassification = (result: any) => {
    if (!validateIndividualCodes(result.codigoDebito, result.codigoCredito)) return

    individualClassifications.value.set(result.transactionKey, {
      occurrenceId: result.occurrenceId || result.transactionKey,
      codigoDebito: result.codigoDebito.trim(),
      codigoCredito: result.codigoCredito.trim(),
      codigoBanco: result.codigoBanco,
      descricao: result.descricao,
      data: result.data,
      valor: result.valor,
      isClassificacaoIndividual: true,
    })

    syncIndividualToTransaction(result)
    triggerGroupsUpdate(true)
    notifySuccess('Código personalizado aplicado a esta transação.')
  }

  const removeIndividualClassification = (transactionKey: string) => {
    individualClassifications.value.delete(transactionKey)

    groupedTransactions.value.forEach((group) => {
      ;(group.transacoesDetalhadas || []).forEach((transacao: any) => {
        if (transacao.transactionKey === transactionKey) {
          transacao.hasIndividualClassification = false
          transacao.isClassificacaoIndividual = false
          transacao.codigoDebito = ''
          transacao.codigoCredito = ''
        }
      })
    })

    valueSearchResults.value.forEach((searchResult) => {
      if (searchResult.transactionKey === transactionKey) {
        searchResult.hasIndividualClassification = false
        searchResult.isClassificacaoIndividual = false
        searchResult.codigoDebito = ''
        searchResult.codigoCredito = ''
      }
    })

    triggerGroupsUpdate(true)
    notifySuccess('Transação voltou a usar o código do grupo.')
  }

  const buildTransactionPayload = (transacao: any, group: any) => ({
    transactionKey: transacao.transactionKey,
    occurrenceId: transacao.occurrenceId || transacao.transactionKey,
    descricao: group.descricao,
    data: transacao.data,
    valor: transacao.valor,
    codigoDebito: transacao.codigoDebito || '',
    codigoCredito: transacao.codigoCredito || '',
    codigoBanco: transacao.codigoBanco || group.codigosBanco?.[0] || '',
    hasIndividualClassification: transacao.hasIndividualClassification,
    isClassificacaoIndividual: transacao.isClassificacaoIndividual,
    groupRef: group,
  })

  const resolveSourceGroup = (group: any) => {
    const match = groupedTransactions.value.find(
      (g) =>
        g === group ||
        (g.key && group.key && g.key === group.key) ||
        (g.descricao === group.descricao && String(g.tipo || '') === String(group.tipo || ''))
    )
    return match || group
  }

  const syncGroupExpandState = (source: any, group: any) => {
    if (source === group) return
    group.expanded = isGroupExpanded(source)
    group.loadingOccurrences = source.loadingOccurrences
    group.transacoesDetalhadas = source.transacoesDetalhadas
    group.transacoes = source.transacoes
    group.count = source.count
    group.occurrencesLoaded = source.occurrencesLoaded
    group.occurrencesError = source.occurrencesError
  }

  const toggleDescription = async (group: any) => {
    const source = resolveSourceGroup(group)
    const willExpand = !isGroupExpanded(source)
    setGroupExpanded(source, willExpand)
    source.occurrencesError = ''
    if (source !== group) {
      setGroupExpanded(group, willExpand)
      group.occurrencesError = ''
    }
    triggerGroupsUpdate(true)

    if (!willExpand) return

    const detailCount = source.transacoesDetalhadas?.length || 0
    const expected = Math.max(source.count || 0, detailCount)
    // Prefer locally embedded stubs; only hit API if still missing details
    const needsFetch =
      source.slim &&
      expected > 1 &&
      detailCount < expected &&
      !source.occurrencesLoaded

    if (!needsFetch) return

    const jobId = options.ofxResponse.value?.jobId
    if (!jobId) {
      source.occurrencesError =
        'Job ausente — não foi possível buscar as transações. Reprocesse o OFX.'
      notifyError(source.occurrencesError)
      syncGroupExpandState(source, group)
      triggerGroupsUpdate(true)
      return
    }

    source.loadingOccurrences = true
    syncGroupExpandState(source, group)
    triggerGroupsUpdate(true)

    try {
      const groupKey = source.key || `${source.descricao}|${source.tipo || 'NEGATIVO'}`
      const { items } = await UploadService.fetchGroupOccurrences(
        jobId,
        groupKey,
        1,
        Math.min(Math.max(expected, 1), 500)
      )

      if (!items.length) {
        source.occurrencesError =
          'Nenhuma ocorrência encontrada. Reinicie a API e reenvie o OFX para gerar o snapshot.'
        notifyError(source.occurrencesError)
        source.loadingOccurrences = false
        syncGroupExpandState(source, group)
        triggerGroupsUpdate(true)
        return
      }

      source.transacoesDetalhadas = items.map((o: any) => {
        const occurrenceId = o.occurrenceId
        const hasIndividual = individualClassifications.value.has(occurrenceId)
        const individualData = individualClassifications.value.get(occurrenceId)
        return {
          descricao: o.descricao || source.descricao,
          data: o.data,
          valor: o.valor,
          transactionKey: occurrenceId,
          occurrenceId,
          hasIndividualClassification: hasIndividual,
          isClassificacaoIndividual: hasIndividual,
          codigoDebito: individualData?.codigoDebito || '',
          codigoCredito: individualData?.codigoCredito || '',
          codigoBanco: o.codigoBanco != null ? String(o.codigoBanco) : '',
          tipo: o.tipoValor || source.tipo,
        }
      })
      source.transacoes = source.transacoesDetalhadas.map((t: any) => ({ data: t.data, valor: t.valor }))
      source.count = Math.max(source.count || 0, source.transacoesDetalhadas.length)
      source.occurrencesLoaded = true
      source.loadingOccurrences = false
      source.occurrencesError = ''
      syncGroupExpandState(source, group)
      triggerGroupsUpdate(true)
    } catch (error) {
      console.error('Erro ao carregar ocorrências do grupo', error)
      source.occurrencesError =
        'Falha ao carregar ocorrências. Verifique se a API está no ar e reenvie o OFX.'
      notifyError(source.occurrencesError)
      source.loadingOccurrences = false
      syncGroupExpandState(source, group)
      triggerGroupsUpdate(true)
    }
  }

  watch(currentFilter, (filter) => {
    if (filter === 'individual') {
      const next = { ...expandedGroupIds.value }
      groupedTransactions.value.forEach((group) => {
        if (hasIndividualClassifications(group)) {
          next[groupExpandId(group)] = true
          group.expanded = true
        }
      })
      expandedGroupIds.value = next
      triggerGroupsUpdate(true)
    }
  })

  const handleGroupDebitoFocus = (group: any, event: FocusEvent) => {
    if (group.debitoLocked) {
      ;(event.target as HTMLInputElement).blur()
    }
  }

  const handleGroupCreditoFocus = (group: any, event: FocusEvent) => {
    if (group.creditoLocked) {
      ;(event.target as HTMLInputElement).blur()
    }
  }

  const isInSearchResults = (group: any) => searchResults.value.includes(group)

  const setSearchType = (type: 'description' | 'value') => {
    currentSearchType.value = type
    if (type === 'description') {
      searchByValue.value = ''
      valueSearchResults.value = []
    } else {
      searchByDescription.value = ''
      searchResults.value = []
      batchCodesPositive.value = { debito: '', credito: '' }
      batchCodesNegative.value = { debito: '', credito: '' }
    }
  }

  const clearDescriptionSearch = () => {
    searchByDescription.value = ''
    searchResults.value = []
    batchCodesPositive.value = { debito: '', credito: '' }
    batchCodesNegative.value = { debito: '', credito: '' }
  }

  const clearValueSearch = () => {
    searchByValue.value = ''
    valueSearchResults.value = []
  }

  const clearCurrentSearch = () => {
    if (currentSearchType.value === 'description') clearDescriptionSearch()
    else clearValueSearch()
  }

  const toggleSearchVisibility = () => {
    showSearchSection.value = !showSearchSection.value
  }

  const bankCodeOf = (group: any) =>
    String(group?.codigosBanco?.[0] ?? group?.codigoBanco ?? '').trim()

  const withGenericCodes = (group: any, entrada: string, saida: string, overwriteAccountSide: boolean) => {
    if (isDescriptionClassified(group) && !overwriteAccountSide) {
      return { group, applied: false }
    }

    const isEntrada = group.total >= 0 || String(group.tipo || '').startsWith('POS')
    const bank = bankCodeOf(group)
    let codigoDebito = String(group.codigoDebito || '')
    let codigoCredito = String(group.codigoCredito || '')
    let applied = false

    if (isEntrada) {
      if (entrada && (overwriteAccountSide || !codigoCredito.trim())) {
        codigoCredito = entrada
        applied = true
      }
      if (!codigoDebito.trim() && bank) {
        codigoDebito = bank
      }
    } else {
      if (saida && (overwriteAccountSide || !codigoDebito.trim())) {
        codigoDebito = saida
        applied = true
      }
      if (!codigoCredito.trim() && bank) {
        codigoCredito = bank
      }
    }

    if (
      codigoDebito === String(group.codigoDebito || '') &&
      codigoCredito === String(group.codigoCredito || '')
    ) {
      return { group, applied: false }
    }

    return {
      group: {
        ...group,
        codigoDebito,
        codigoCredito,
        debitoError: '',
        creditoError: '',
      },
      applied,
    }
  }

  const applyGenericCodes = () => {
    const entrada = (options.codigoGenericoEntrada?.value || '').trim()
    const saida = (options.codigoGenericoSaida?.value || '').trim()
    if (!entrada && !saida) {
      notifyError('Informe os códigos genéricos de entrada e/ou saída neste modal.')
      return
    }

    let applied = 0
    groupedTransactions.value = groupedTransactions.value.map((group) => {
      const next = withGenericCodes(group, entrada, saida, false)
      if (next.applied) applied++
      return next.group
    })

    if (applied === 0) {
      notifyInfo('Nenhum código vago para preencher com os genéricos.')
      return
    }
    notifySuccess(`${applied} grupo(s) preenchidos com códigos genéricos.`)
  }

  const applyCodesToPendingGroups = (scope: 'all' | 'filtered') => {
    const entrada = (options.codigoGenericoEntrada?.value || '').trim()
    const saida = (options.codigoGenericoSaida?.value || '').trim()
    if (!entrada && !saida) {
      notifyError('Informe os códigos genéricos de entrada e/ou saída neste modal.')
      return
    }

    const targets =
      scope === 'filtered'
        ? filteredGroupedTransactions.value.filter((g) => !isDescriptionClassified(g))
        : groupedTransactions.value.filter((g) => !isDescriptionClassified(g))

    if (targets.length === 0) {
      notifyInfo('Não há grupos pendentes para aplicar.')
      return
    }

    const targetIds = new Set(targets.map((group) => groupExpandId(group)))
    let applied = 0
    groupedTransactions.value = groupedTransactions.value.map((group) => {
      if (!targetIds.has(groupExpandId(group))) return group
      const next = withGenericCodes(group, entrada, saida, true)
      if (next.applied) applied++
      return next.group
    })

    notifySuccess(
      scope === 'filtered'
        ? `${applied} grupo(s) filtrados preenchidos.`
        : `${applied} grupo(s) pendentes preenchidos.`
    )
  }

  const saveClassification = async () => {
    let isValid = true
    const visibleGroups = options.dateFilter.value.isActive
      ? [...positiveGroups.value, ...negativeGroups.value]
      : groupedTransactions.value

    visibleGroups.forEach((group) => {
      if (
        Array.isArray(group.transacoesDetalhadas) &&
        group.transacoesDetalhadas.length === 1 &&
        group.transacoesDetalhadas[0].hasIndividualClassification
      ) {
        return
      }
      const debitoValid = validateGroupCode(group, 'debito')
      const creditoValid = validateGroupCode(group, 'credito')
      if (!debitoValid || !creditoValid) isValid = false
    })

    if (!isValid || !isFormValid.value) {
      notifyError('Por favor, classifique todas as descrições pendentes antes de salvar.')
      return
    }

    isSavingClassification.value = true

    try {
      const useSlim =
        usesSlimContract.value ||
        options.ofxResponse.value?.contractVersion >= 2 ||
        (options.ofxResponse.value?.pendingGroups?.length > 0 &&
          !(options.ofxResponse.value?.pendingTransactions?.length > 0))

      if (useSlim) {
        const groupClassifications = visibleGroups
          .filter((group) => {
            const onlyIndividual =
              Array.isArray(group.transacoesDetalhadas) &&
              group.transacoesDetalhadas.length === 1 &&
              group.transacoesDetalhadas[0].hasIndividualClassification
            return !onlyIndividual
          })
          .map((group) => ({
            descricao: group.descricao,
            tipoValor: group.tipo || (group.total >= 0 ? 'POSITIVO' : 'NEGATIVO'),
            codigoDebito: parseInt(group.codigoDebito, 10) || 0,
            codigoCredito: parseInt(group.codigoCredito, 10) || 0,
            codigoBanco: parseInt(String(group.codigosBanco?.[0] ?? ''), 10) || 0,
          }))

        const individualClassificationsPayload: Array<{
          occurrenceId: string
          codigoDebito: number
          codigoCredito: number
          codigoBanco?: number
        }> = []

        individualClassifications.value.forEach((value, key) => {
          individualClassificationsPayload.push({
            occurrenceId: value.occurrenceId || key,
            codigoDebito: parseInt(value.codigoDebito, 10) || 0,
            codigoCredito: parseInt(value.codigoCredito, 10) || 0,
            codigoBanco: parseInt(String(value.codigoBanco ?? ''), 10) || 0,
          })
        })

        const payload = {
          contractVersion: 2,
          sourceJobId: options.ofxResponse.value?.jobId,
          groupClassifications,
          individualClassifications: individualClassificationsPayload,
          cnpj: options.cnpjFormatted.value,
          dateFilter: options.dateFilter.value.isActive
            ? {
                startDate: options.dateFilter.value.startDate,
                endDate: options.dateFilter.value.endDate,
                isActive: options.dateFilter.value.isActive,
              }
            : undefined,
        }

        const result = await UploadService.saveClassification(payload)
        if (result.success) {
          options.onSaved(result)
        } else {
          throw new Error(result.message || 'Erro ao salvar classificação')
        }
        return
      }

      const classifiedData: Array<{
        descricao: string
        data: string
        valor: number
        codigoDebito: number
        codigoCredito: number
        codigoBanco: number
        isClassificacaoIndividual: boolean
      }> = []

      visibleGroups.forEach((group) => {
        ;(group.transacoesDetalhadas || []).forEach((transacao: any) => {
          const transKey = transacao.transactionKey
          const individualClass = individualClassifications.value.get(transKey)
          const isIndividual = individualClassifications.value.has(transKey)

          classifiedData.push({
            descricao: group.descricao,
            data: transacao.data,
            valor: transacao.valor,
            codigoDebito: parseInt(individualClass?.codigoDebito || group.codigoDebito, 10) || 0,
            codigoCredito: parseInt(individualClass?.codigoCredito || group.codigoCredito, 10) || 0,
            codigoBanco: parseInt(String(group.codigosBanco?.[0] ?? ''), 10) || 0,
            isClassificacaoIndividual: isIndividual,
          })
        })
      })

      const filterTransactionsByDateRange = (transactions: any[]) => {
        if (!options.dateFilter.value.isActive || !options.dateFilter.value.startDate || !options.dateFilter.value.endDate) {
          return transactions
        }

        const dateOnly = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

        const parseToDateOnly = (input: string | Date): Date | null => {
          if (!input) return null
          if (input instanceof Date && !isNaN(input.getTime())) return dateOnly(input)
          if (typeof input === 'string') {
            const s = input.trim()
            if (s.includes('/')) {
              const parts = s.split('/').map((p) => parseInt(p, 10))
              if (parts.length === 3 && parts.every((n) => !isNaN(n))) {
                const [day, month, year] = parts
                return new Date(year, month - 1, day)
              }
            }
            const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
            if (isoMatch) {
              return new Date(parseInt(isoMatch[1], 10), parseInt(isoMatch[2], 10) - 1, parseInt(isoMatch[3], 10))
            }
            const parsed = new Date(s)
            if (!isNaN(parsed.getTime())) return dateOnly(parsed)
          }
          return null
        }

        const start = parseToDateOnly(options.dateFilter.value.startDate)
        const end = parseToDateOnly(options.dateFilter.value.endDate)
        if (!start || !end) return transactions

        const startTs = dateOnly(start).getTime()
        const endTs = dateOnly(end).getTime()

        return transactions
          .map((transaction) => {
            const filteredDatas: string[] = []
            const filteredValores: number[] = []
            const filteredCodigosDebito: any[] = []
            const filteredCodigosCredito: any[] = []

            transaction.datas.forEach((data: string, index: number) => {
              if (!data) return
              const transactionDateObj = parseToDateOnly(data)
              if (!transactionDateObj) return
              const txTs = transactionDateObj.getTime()
              if (txTs >= startTs && txTs <= endTs) {
                filteredDatas.push(data)
                filteredValores.push(transaction.valores[index])
                if (transaction.codigosDebito?.[index] !== undefined) {
                  filteredCodigosDebito.push(transaction.codigosDebito[index])
                }
                if (transaction.codigosCredito?.[index] !== undefined) {
                  filteredCodigosCredito.push(transaction.codigosCredito[index])
                }
              }
            })

            if (filteredDatas.length === 0) return null

            return {
              ...transaction,
              datas: filteredDatas,
              valores: filteredValores,
              codigosDebito: filteredCodigosDebito.length > 0 ? filteredCodigosDebito : transaction.codigosDebito || [],
              codigosCredito:
                filteredCodigosCredito.length > 0 ? filteredCodigosCredito : transaction.codigosCredito || [],
            }
          })
          .filter((t) => t !== null)
      }

      const payload = {
        TransacoesClassificadas: filterTransactionsByDateRange(options.ofxResponse.value?.transacoesClassificadas || []),
        Classificacoes: classifiedData,
        TransacoesPendentes: filterTransactionsByDateRange(options.ofxResponse.value?.pendingTransactions || []),
        sourceJobId: options.ofxResponse.value?.jobId,
        cnpj: options.cnpjFormatted.value,
        dateFilter: options.dateFilter.value.isActive
          ? {
              startDate: options.dateFilter.value.startDate,
              endDate: options.dateFilter.value.endDate,
              isActive: options.dateFilter.value.isActive,
            }
          : undefined,
      }

      const result = await UploadService.saveClassification(payload)
      if (result.success) {
        options.onSaved(result)
      } else {
        throw new Error(result.message || 'Erro ao salvar classificação')
      }
    } catch (error) {
      console.error('Erro ao salvar classificação:', error)
      const raw = error instanceof Error ? error.message : ''
      notifyError(
        raw
          ? mapJobFailureMessage(raw)
          : 'Erro ao salvar classificação. Tente novamente.'
      )
    } finally {
      isSavingClassification.value = false
    }
  }

  watch(debouncedSearchDescription, () => {
    if (currentSearchType.value === 'description') performSearch()
  })

  watch(debouncedSearchValue, () => {
    if (currentSearchType.value === 'value') performSearch()
  })

  watch(
    () => groupedTransactions.value,
    (groups) => {
      let changed = false
      for (const group of groups) {
        if (
          Array.isArray(group.transacoesDetalhadas) &&
          group.transacoesDetalhadas.length === 1 &&
          group.transacoesDetalhadas[0].isClassificacaoIndividual === true
        ) {
          if (group.debitoError) {
            group.debitoError = ''
            changed = true
          }
          if (group.creditoError) {
            group.creditoError = ''
            changed = true
          }
        }
      }
      if (changed) triggerGroupsUpdate()
    },
    { flush: 'post' }
  )

  return {
    groupedTransactions,
    individualClassifications,
    isSavingClassification,
    usesSlimContract,
    searchByDescription,
    searchByValue,
    searchResults,
    valueSearchResults,
    batchCodesPositive,
    batchCodesNegative,
    currentFilter,
    currentSearchType,
    showSearchSection,
    availableBanks,
    positiveGroups,
    negativeGroups,
    filteredGroupedTransactions,
    individualTransactions,
    classifiedCount,
    pendingCount,
    totalGroupsCount,
    totalTransactionsCount,
    classificationProgressPercent,
    findFirstPendingGroupKey,
    individualTransactionsCount,
    individualClassificationsCount,
    searchResultsPositive,
    searchResultsNegative,
    isFormValid,
    setGroupsFromTransactions,
    setGroupsFromPendingSlim,
    resetClassificationState,
    setFilter,
    shouldFilterOut,
    getStatusClass,
    getStatusText,
    validateGroupCode,
    formatCurrency,
    applyBatchClassification,
    suggestCodesForGroup,
    saveIndividualClassification,
    removeIndividualClassification,
    buildTransactionPayload,
    toggleDescription,
    isGroupExpanded,
    expandedGroupIds,
    handleGroupDebitoFocus,
    handleGroupCreditoFocus,
    isInSearchResults,
    isDescriptionClassified,
    hasIndividualClassifications,
    getIndividualClassificationCount,
    setSearchType,
    clearCurrentSearch,
    toggleSearchVisibility,
    applyGenericCodes,
    applyCodesToPendingGroups,
    triggerGroupsUpdate,
    saveClassification,
  }
}
