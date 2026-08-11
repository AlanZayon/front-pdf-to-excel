export type OfxPendingGroup = {
  key: string
  descricao: string
  tipoValor: string
  count: number
  total: number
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
}

export type OfxProcessStats = {
  totalTx?: number
  pendingGroups?: number
  classifiedGroups?: number
  pendingTx?: number
  classifiedTx?: number
  sumPositive?: number
  sumNegative?: number
  snapshotBytes?: number
  processMs?: number
}

export type UploadResult =
  | { success: true; type: 'pdf'; result: any; message: string; outputFile?: string; jobId?: string }
  | {
      success: true
      type: 'ofx'
      status: 'pending_classification'
      contractVersion?: number
      hasSnapshot?: boolean
      pendingGroups?: OfxPendingGroup[]
      stats?: OfxProcessStats
      /** @deprecated legacy dual-read */
      transacoesClassificadas: any[]
      /** @deprecated legacy dual-read */
      pendingTransactions: any[]
      filePath: string
      message: string
      jobId?: string
    }
  | {
      success: true
      type: 'ofx'
      status: 'completed'
      outputFile: string
      message: string
      contractVersion?: number
      stats?: OfxProcessStats
      transacoesClassificadas?: any[]
      jobId?: string
    }
  | { success: false; message: string; error?: unknown }
