import { UploadCommand } from '../../application/commands/UploadCommand'

import type { UploadResult, OfxPendingGroup } from '../../domain/models/UploadResult'

import { http, parseApiError } from '../../shared/utils/http'

import { getSessionId } from '../../shared/utils/session'

import { logger } from '../../shared/logging/logger'
import { mapJobFailureMessage } from '../../shared/utils/errorMessages'



export type UploadJobStatus = {

  jobId: string

  state: 'Pending' | 'Processing' | 'Completed' | 'Failed'

  message?: string

  createdAtUtc?: string

  completedAtUtc?: string

  outputFile?: string

  result?: Record<string, unknown>

}

/** Accepts full camelCase groups or compact wire format (d/t/n/s/a/v/i/o). */
function normalizePendingGroup(g: any, defaultBanks: number[] = []): OfxPendingGroup {
  const descricao = g.descricao ?? g.d ?? ''
  const rawTipo = g.tipoValor ?? g.t ?? 'N'
  const tipoValor =
    String(rawTipo).toUpperCase().startsWith('P') ? 'POSITIVO' : 'NEGATIVO'
  const count = Number(g.count ?? g.n ?? 1)
  const total = Number(g.total ?? g.s ?? 0)
  const rawOccurrences = g.occurrences ?? g.o
  const occurrences = Array.isArray(rawOccurrences)
    ? rawOccurrences.map((o: any) => ({
        occurrenceId: o.occurrenceId ?? o.id ?? o.i,
        data: o.data ?? o.a,
        valor: Number(o.valor ?? o.v ?? 0),
      }))
    : undefined

  return {
    key: g.key ?? g.k ?? `${descricao}|${tipoValor}`,
    descricao,
    tipoValor,
    count,
    total,
    sampleDate: g.sampleDate ?? g.a,
    sampleValue: g.sampleValue ?? g.v,
    sampleOccurrenceId: g.sampleOccurrenceId ?? g.i,
    codigosBanco: g.codigosBanco ?? (defaultBanks.length ? defaultBanks : undefined),
    occurrences,
  }
}



export class UploadService {

  static async execute(

    command: UploadCommand

  ): Promise<UploadResult & { jobId?: string; state?: string }> {

    const formData = new FormData()

    formData.append('file', command.file)

    const sessionId = getSessionId()



    const headers: Record<string, string> = {

      'CNPJ': command.cnpj || '',

      'CodigoBanco': command.bankCode || '',

      'X-User-Session': sessionId

    }

    if (command.perfilId) {
      headers['PerfilId'] = String(command.perfilId)
    }



    if (command.proLabore) {

      headers['ProLabore-Ano'] = command.proLabore.ano.toString()

      if (command.proLabore.valor !== null && command.proLabore.valor !== undefined) {

        headers['ProLabore-Valor'] = command.proLabore.valor.toString()

      }

    }



    try {

      const response = await http.post('/api/upload/upload', formData, {

        headers,

        withCredentials: true,

        validateStatus: (status) => status === 200 || status === 202,

      })



      if (response.status === 202) {

        return {

          success: true,

          jobId: response.data.jobId,

          state: response.data.state,

          message: response.data.message || 'Arquivo enfileirado para processamento',

        } as UploadResult & { jobId?: string; state?: string }

      }



      return {

        success: true,

        ...response.data,

        message: 'Upload concluído com sucesso',

      }

    } catch (error: unknown) {

      logger.error('Erro no upload', error)



      return {

        success: false,

        message: parseApiError(error, 'Erro ao enviar o arquivo'),

        error,

      }

    }

  }



  static async getJobStatus(jobId: string): Promise<UploadJobStatus | null> {

    try {

      const response = await http.get<UploadJobStatus>(`/api/upload/status/${jobId}`, {

        withCredentials: true,

      })

      return response.data

    } catch {

      return null

    }

  }



  static getPollConfig() {
    const maxMs = Number(import.meta.env.VITE_JOB_POLL_MAX_MS) || 600_000
    const intervalMs = 1000
    return { maxAttempts: Math.ceil(maxMs / intervalMs), intervalMs }
  }

  static async pollJobUntilComplete(
    jobId: string,
    maxAttempts?: number,
    intervalMs?: number,
    onStatus?: (status: UploadJobStatus) => void
  ): Promise<UploadJobStatus | null> {
    if (import.meta.env.VITE_USE_SSE_JOB_STATUS === 'true') {
      return UploadService.pollJobViaSse(jobId, onStatus)
    }

    const config = UploadService.getPollConfig()
    const attempts = maxAttempts ?? config.maxAttempts
    const interval = intervalMs ?? config.intervalMs

    return UploadService.pollWithInterval(jobId, attempts, interval, onStatus)
  }

  static async pollJobViaSse(
    jobId: string,
    onStatus?: (status: UploadJobStatus) => void
  ): Promise<UploadJobStatus | null> {
    const baseUrl = import.meta.env.VITE_API_BASE_URL || ''
    const url = `${baseUrl}/api/upload/status/${jobId}/stream`

    return new Promise((resolve) => {
      const eventSource = new EventSource(url, { withCredentials: true } as EventSourceInit)

      const timeout = window.setTimeout(() => {
        eventSource.close()
        resolve(null)
      }, UploadService.getPollConfig().maxAttempts * 1000)

      eventSource.addEventListener('status', (event) => {
        try {
          const data = JSON.parse((event as MessageEvent).data) as UploadJobStatus
          onStatus?.(data)
          if (data.state === 'Completed' || data.state === 'Failed') {
            window.clearTimeout(timeout)
            eventSource.close()
            resolve(data)
          }
        } catch {
          // ignore malformed events
        }
      })

      eventSource.addEventListener('error', () => {
        window.clearTimeout(timeout)
        eventSource.close()
        const config = UploadService.getPollConfig()
        UploadService.pollWithInterval(jobId, config.maxAttempts, config.intervalMs, onStatus).then(resolve)
      })
    })
  }

  private static async pollWithInterval(
    jobId: string,
    maxAttempts: number,
    intervalMs: number,
    onStatus?: (status: UploadJobStatus) => void
  ): Promise<UploadJobStatus | null> {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const status = await UploadService.getJobStatus(jobId)
      if (!status) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs))
        continue
      }
      onStatus?.(status)
      if (status.state === 'Completed' || status.state === 'Failed') return status
      await new Promise((resolve) => setTimeout(resolve, intervalMs))
    }
    return null
  }

  static buildUploadResultFromJobStatus(status: UploadJobStatus): UploadResult {

    if (status.state === 'Failed') {

      return {

        success: false,

        message: status.message || 'Erro ao processar arquivo',

      }

    }



    const result = status.result ?? {}

    const type = result.type as string | undefined

    const jobId = status.jobId



    if (type === 'pdf') {

      return {

        success: true,

        type: 'pdf',

        result: result.result ?? result,

        outputFile: (result.outputFile as string | undefined) ?? status.outputFile ?? 'PGTO.csv',

        message: status.message || 'PDF processado com sucesso',

        jobId,

      }

    }



    if (type === 'ofx' && result.status === 'pending_classification') {
      const rawGroups = (result.pendingGroups as any[]) ?? []
      const defaultBanks = (result.defaultBanks as number[] | undefined) ?? []
      const pendingGroups = rawGroups.map((g: any) => normalizePendingGroup(g, defaultBanks))

      return {
        success: true,
        type: 'ofx',
        status: 'pending_classification',
        contractVersion: (result.contractVersion as number | undefined) ?? 1,
        hasSnapshot: Boolean(result.hasSnapshot),
        pendingGroups,
        stats: (result.stats as any) ?? undefined,
        transacoesClassificadas: (result.transacoesClassificadas as any[]) ?? [],
        pendingTransactions: (result.pendingTransactions as any[]) ?? [],
        filePath: '',
        message: status.message || 'Classificação pendente',
        jobId,
      }
    }



    if (type === 'ofx') {

      return {

        success: true,

        type: 'ofx',

        status: 'completed',

        outputFile: (result.outputFile as string | undefined) ?? status.outputFile ?? 'EXTRATO.csv',

        contractVersion: (result.contractVersion as number | undefined) ?? 1,

        stats: (result.stats as any) ?? undefined,

        transacoesClassificadas: (result.transacoesClassificadas as any[]) ?? [],

        message: status.message || 'OFX processado com sucesso',

        jobId,

      }

    }



    return {

      success: true,

      type: 'pdf',

      result,

      message: status.message || 'Processamento concluído',

      jobId,

    }

  }



  static async fetchGroupOccurrences(
    jobId: string,
    groupKey: string,
    page = 1,
    pageSize = 50
  ): Promise<{ total: number; items: any[] }> {
    const sessionId = getSessionId()
    const response = await http.get(`/api/upload/jobs/${jobId}/group-occurrences`, {
      params: { groupKey, page, pageSize },
      headers: { 'X-User-Session': sessionId },
      withCredentials: true,
    })
    return {
      total: response.data?.total ?? 0,
      items: response.data?.items ?? [],
    }
  }

  static async saveClassification(classificationData: {
    contractVersion?: number
    groupClassifications?: Array<{
      descricao: string
      tipoValor: string
      codigoDebito: number
      codigoCredito: number
      codigoBanco?: number
    }>
    individualClassifications?: Array<{
      occurrenceId: string
      codigoDebito: number
      codigoCredito: number
      codigoBanco?: number
    }>
    TransacoesClassificadas?: any[]
    Classificacoes?: Array<{
      descricao: string
      data: string
      valor: number
      codigoDebito: number
      codigoCredito: number
      codigoBanco?: number
      isClassificacaoIndividual?: boolean
    }>
    TransacoesPendentes?: any[]
    cnpj: string
    sourceJobId?: string
    dateFilter?: {
      startDate: string
      endDate: string
      isActive: boolean
    }
  }): Promise<UploadResult & { jobId?: string }> {

    try {

      const sessionId = getSessionId()

      const response = await http.post('/api/upload/finalizar-processamento', classificationData, {

        headers: {

          'Content-Type': 'application/json',

          'X-User-Session': sessionId

        },

        withCredentials: true,

        validateStatus: (status) => status === 200 || status === 202,

      })



      if (response.status === 202) {

        const jobStatus = await UploadService.pollJobUntilComplete(response.data.jobId)

        if (!jobStatus || jobStatus.state === 'Failed') {

          return {

            success: false,

            message: mapJobFailureMessage(jobStatus?.message) || 'Erro ao finalizar classificação',

          }

        }



        return UploadService.buildUploadResultFromJobStatus(jobStatus)

      }



      logger.info('Classificação salva com sucesso:', response.data)



      return {

        success: true,

        type: 'ofx',

        status: 'completed',

        outputFile: response.data.outputFile ?? 'EXTRATO.csv',

        transacoesClassificadas: [],

        message: 'Classificação salva com sucesso',

      }

    } catch (error: unknown) {

      logger.error('Erro ao salvar classificação', error)



      return {

        success: false,

        message: parseApiError(error, 'Erro ao salvar classificação'),

        error,

      }

    }

  }

}

