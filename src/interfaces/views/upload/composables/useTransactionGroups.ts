export function createTransactionKey(descricao: string, data: string, valor: number): string {
  return `${descricao}|${data}|${valor}`
}

function mapOccurrenceToDetalhe(
  descricao: string,
  tipo: string,
  bankStr: string,
  isPositive: boolean,
  individualClassifications: Map<string, any>,
  occ: {
    occurrenceId?: string
    id?: string
    i?: string
    data?: string
    a?: string
    valor?: number
    v?: number
  }
) {
  const data = occ.data ?? occ.a ?? ''
  const valor = Number(occ.valor ?? occ.v ?? 0)
  const occurrenceId =
    occ.occurrenceId || occ.id || occ.i || createTransactionKey(descricao, data, valor)
  const hasIndividual = individualClassifications.has(occurrenceId)
  const individualData = individualClassifications.get(occurrenceId)

  return {
    descricao,
    data,
    valor,
    transactionKey: occurrenceId,
    occurrenceId,
    hasIndividualClassification: hasIndividual,
    isClassificacaoIndividual: hasIndividual,
    codigoDebito: individualData?.codigoDebito || (isPositive ? bankStr : ''),
    codigoCredito: individualData?.codigoCredito || (!isPositive ? bankStr : ''),
    codigoBanco: bankStr,
    tipo,
  }
}

export function buildGroupsFromPendingSlim(
  pendingGroups: Array<{
    key?: string
    descricao: string
    tipoValor?: string
    count?: number
    total?: number
    sampleDate?: string
    sampleValue?: number
    sampleOccurrenceId?: string
    codigosBanco?: number[]
    occurrences?: Array<{
      occurrenceId?: string
      id?: string
      i?: string
      data?: string
      a?: string
      valor?: number
      v?: number
    }>
  }>,
  individualClassifications: Map<string, any>
) {
  return (pendingGroups || []).map((g) => {
    const tipo = (g.tipoValor || (Number(g.total) >= 0 ? 'POSITIVO' : 'NEGATIVO')).toUpperCase()
    const count = Number(g.count ?? 1)
    const total = Number(g.total ?? 0)
    const sampleDate = g.sampleDate || ''
    const sampleValue = g.sampleValue ?? (count === 1 ? total : 0)
    const isPositive = tipo.startsWith('POS') || total >= 0
    const bankCode = g.codigosBanco?.[0]
    const bankStr = bankCode != null ? String(bankCode) : ''

    let transacoesDetalhadas: any[] = []

    if (Array.isArray(g.occurrences) && g.occurrences.length > 0) {
      transacoesDetalhadas = g.occurrences.map((occ) =>
        mapOccurrenceToDetalhe(g.descricao, tipo, bankStr, isPositive, individualClassifications, occ)
      )
    } else if (count === 1) {
      transacoesDetalhadas = [
        mapOccurrenceToDetalhe(g.descricao, tipo, bankStr, isPositive, individualClassifications, {
          occurrenceId: g.sampleOccurrenceId,
          data: sampleDate,
          valor: sampleValue,
        }),
      ]
    }

    const loadedCount = transacoesDetalhadas.length

    return {
      key: g.key || `${g.descricao}|${tipo}`,
      descricao: g.descricao,
      tipo,
      count: Math.max(count, loadedCount),
      slim: true,
      occurrencesLoaded: loadedCount > 0 && loadedCount >= count,
      transacoes: transacoesDetalhadas.map((t) => ({ data: t.data, valor: t.valor })),
      transacoesDetalhadas,
      total,
      codigoDebito: isPositive ? bankStr : '',
      codigoCredito: !isPositive ? bankStr : '',
      debitoError: '',
      creditoError: '',
      debitoLocked: false,
      creditoLocked: false,
      classificada: false,
      expanded: false,
      codigosDebito: [],
      codigosCredito: [],
      codigosBanco: g.codigosBanco || [],
      dividido: true,
      sampleDate,
      sampleValue,
      sampleOccurrenceId: g.sampleOccurrenceId,
    }
  })
}

export function groupTransactionsByDescription(
  transactions: any[],
  individualClassifications: Map<string, any>
) {
  const groupsMap = new Map<string, any>()

  transactions.forEach((transaction) => {
    const isAlreadyGrouped = transaction.datas?.length > 0 && transaction.valores?.length > 0
    const descricao = transaction.descricao
    const tipo = transaction.tipoValor
    const groupKey = tipo ? `${descricao}_${tipo}` : descricao

    if (!groupsMap.has(groupKey)) {
      groupsMap.set(groupKey, {
        descricao,
        tipo: tipo || 'MISTO',
        transacoes: [],
        transacoesDetalhadas: [],
        total: 0,
        codigoDebito: transaction.codigoDebito || '',
        codigoCredito: transaction.codigoCredito || '',
        debitoError: transaction.debitoError || '',
        creditoError: transaction.creditoError || '',
        debitoLocked: transaction.debitoLocked || false,
        creditoLocked: transaction.creditoLocked || false,
        classificada: transaction.classificada || false,
        expanded: false,
        codigosDebito: transaction.codigosDebito || [],
        codigosCredito: transaction.codigosCredito || [],
        codigosBanco: transaction.codigosBanco || [],
        dividido: !!tipo,
        slim: false,
      })
    }

    const group = groupsMap.get(groupKey)

    if (isAlreadyGrouped) {
      transaction.datas.forEach((data: string, index: number) => {
        const valor = transaction.valores[index]
        group.transacoes.push({ data, valor })

        const transKey = createTransactionKey(descricao, data, valor)
        const hasIndividual = individualClassifications.has(transKey)
        const individualData = individualClassifications.get(transKey)

        group.transacoesDetalhadas.push({
          descricao,
          data,
          valor,
          transactionKey: transKey,
          hasIndividualClassification: hasIndividual,
          isClassificacaoIndividual: hasIndividual,
          codigoDebito: individualData?.codigoDebito || transaction.codigosDebito?.[index] || '',
          codigoCredito: individualData?.codigoCredito || transaction.codigosCredito?.[index] || '',
          codigoBanco: transaction.codigosBanco?.[0] || '',
          tipo
        })

        group.total += valor
      })
    } else {
      group.transacoes.push({
        data: transaction.data,
        valor: transaction.valor
      })

      const transKey = createTransactionKey(descricao, transaction.data, transaction.valor)
      const hasIndividual = individualClassifications.has(transKey)
      const individualData = individualClassifications.get(transKey)

      group.transacoesDetalhadas.push({
        descricao,
        data: transaction.data,
        valor: transaction.valor,
        transactionKey: transKey,
        hasIndividualClassification: hasIndividual,
        isClassificacaoIndividual: hasIndividual,
        codigoDebito: individualData?.codigoDebito || transaction.codigoDebito || '',
        codigoCredito: individualData?.codigoCredito || transaction.codigoCredito || '',
        codigoBanco: transaction.codigoBanco || '',
        tipo
      })

      group.total += transaction.valor
    }
  })

  return Array.from(groupsMap.values())
}

export function isValidFileType(file: File): boolean {
  const validTypes = [
    'application/pdf',
    'application/x-ofx',
    'text/xml',
    'application/xml'
  ]
  const validExtensions = ['.pdf', '.ofx']
  const extension = '.' + file.name.split('.').pop()?.toLowerCase()
  return validTypes.includes(file.type) || validExtensions.includes(extension)
}

export function getFileTypeLabel(file: File): string {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    return 'PDF'
  }
  if (
    file.type === 'application/x-ofx' ||
    file.name.toLowerCase().endsWith('.ofx') ||
    file.type.includes('xml') ||
    file.name.toLowerCase().endsWith('.xml')
  ) {
    return 'OFX'
  }
  return ''
}
