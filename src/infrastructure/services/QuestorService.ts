import { http } from '../../shared/utils/http'

export type QuestorConfig = {
  cnpjContabilidade: string
  codigoHistoricoPadrao: string
  usarPrefixoQ: boolean
  envioAutomatico: boolean
  synConfigured: boolean
}

export type QuestorEmpresaConfig = {
  clienteId: number
  cnpjCliente: string
  razaoSocial: string
  habilitado: boolean
  cnpjContabilidade: string
  envioAutomatico: boolean
  codigoHistoricoPadrao: string
  contaDebitoPadraoPagamento?: string | null
  contaCreditoPadraoPagamento?: string | null
  historicoCodigoPagamento?: string | null
  historicoTemplatePagamento?: string | null
  contaDebitoPadraoRecebimento?: string | null
  contaCreditoPadraoRecebimento?: string | null
  historicoCodigoRecebimento?: string | null
  historicoTemplateRecebimento?: string | null
  contasPlanoCount: number
  synConfigured: boolean
  checklistAprovacao: string[]
  solicitacaoEnviada?: boolean | null
  solicitacaoMensagem?: string | null
}

export type QuestorConta = {
  id: number
  codigo: string
  descricao: string
  tipo?: number | null
  classificacao?: string | null
}

export type QuestorDePara = {
  id: number
  descricao: string
  contaDebito: string
  contaCredito: string
  codigoHistorico?: string | null
  textoHistorico?: string | null
}

export type QuestorRegra = {
  id: number
  termos: string[]
  contaDebito: string
  contaCredito: string
  codigoHistorico?: string | null
  textoHistorico?: string | null
  prioridade: number
  ativo: boolean
}

export type QuestorConferenciaItem = {
  data: string
  contaDebito: string
  contaCredito: string
  valor: number
  codigoHistorico: string
  complementoHistorico: string
  numeroDocumento?: string | null
  sentido?: string | null
  descricaoOrigem?: string | null
}

export type QuestorConferencia = {
  clienteId: number
  cnpjCliente: string
  lancamentos: QuestorConferenciaItem[]
}

export type QuestorExportStatus = {
  exportId: string
  uploadJobId: string
  status: string
  synDadoId?: number
  cnpjCliente?: string
  message?: string
  logTruncated?: string
  createdAtUtc: string
  completedAtUtc?: string
}

export type EnviarQuestorResponse = {
  exportId: string
  status: string
  message: string
}

export class QuestorService {
  static async getConfig(): Promise<QuestorConfig> {
    const { data } = await http.get<QuestorConfig>('/api/questor/config', { withCredentials: true })
    return data
  }

  static async updateConfig(payload: {
    cnpjContabilidade: string
    codigoHistoricoPadrao: string
    usarPrefixoQ: boolean
    envioAutomatico: boolean
  }): Promise<QuestorConfig> {
    const { data } = await http.put<QuestorConfig>('/api/questor/config', payload, { withCredentials: true })
    return data
  }

  static async getEmpresa(clienteId: number): Promise<QuestorEmpresaConfig> {
    const { data } = await http.get<QuestorEmpresaConfig>(`/api/questor/empresas/${clienteId}`, {
      withCredentials: true,
    })
    return data
  }

  static async updateEmpresa(
    clienteId: number,
    payload: Partial<QuestorEmpresaConfig> & {
      habilitado: boolean
      cnpjContabilidade: string
      codigoHistoricoPadrao: string
      envioAutomatico: boolean
    },
  ): Promise<QuestorEmpresaConfig> {
    const { data } = await http.put<QuestorEmpresaConfig>(`/api/questor/empresas/${clienteId}`, payload, {
      withCredentials: true,
    })
    return data
  }

  static async importPlano(clienteId: number, file: File): Promise<{ contasImportadas: number; contas: QuestorConta[] }> {
    const form = new FormData()
    form.append('file', file)
    const { data } = await http.post<{ contasImportadas: number; contas: QuestorConta[] }>(
      `/api/questor/empresas/${clienteId}/plano`,
      form,
      { withCredentials: true },
    )
    return data
  }

  static async listPlano(clienteId: number, q?: string): Promise<QuestorConta[]> {
    const { data } = await http.get<QuestorConta[]>(`/api/questor/empresas/${clienteId}/plano`, {
      params: q ? { q } : undefined,
      withCredentials: true,
    })
    return data
  }

  static async clearPlano(clienteId: number): Promise<void> {
    await http.delete(`/api/questor/empresas/${clienteId}/plano`, { withCredentials: true })
  }

  static async listDePara(clienteId: number): Promise<QuestorDePara[]> {
    const { data } = await http.get<QuestorDePara[]>(`/api/questor/empresas/${clienteId}/depara`, {
      withCredentials: true,
    })
    return data
  }

  static async createDePara(clienteId: number, payload: Omit<QuestorDePara, 'id'>): Promise<QuestorDePara> {
    const { data } = await http.post<QuestorDePara>(`/api/questor/empresas/${clienteId}/depara`, payload, {
      withCredentials: true,
    })
    return data
  }

  static async deleteDePara(clienteId: number, id: number): Promise<void> {
    await http.delete(`/api/questor/empresas/${clienteId}/depara/${id}`, { withCredentials: true })
  }

  static async listRegras(clienteId: number): Promise<QuestorRegra[]> {
    const { data } = await http.get<QuestorRegra[]>(`/api/questor/empresas/${clienteId}/regras`, {
      withCredentials: true,
    })
    return data
  }

  static async createRegra(
    clienteId: number,
    payload: Omit<QuestorRegra, 'id'>,
  ): Promise<QuestorRegra> {
    const { data } = await http.post<QuestorRegra>(`/api/questor/empresas/${clienteId}/regras`, payload, {
      withCredentials: true,
    })
    return data
  }

  static async deleteRegra(clienteId: number, id: number): Promise<void> {
    await http.delete(`/api/questor/empresas/${clienteId}/regras/${id}`, { withCredentials: true })
  }

  static async previewConferencia(jobId: string, params?: { clienteId?: number; cnpj?: string }): Promise<QuestorConferencia> {
    const { data } = await http.get<QuestorConferencia>(`/api/questor/conferencia/${jobId}`, {
      params,
      withCredentials: true,
    })
    return data
  }

  static async confirmar(
    jobId: string,
    payload: { clienteId?: number; cnpj?: string; lancamentos: QuestorConferenciaItem[] },
  ): Promise<EnviarQuestorResponse> {
    const { data } = await http.post<EnviarQuestorResponse>(`/api/questor/confirmar/${jobId}`, payload, {
      withCredentials: true,
    })
    return data
  }

  static async enviar(jobId: string, cnpj?: string): Promise<EnviarQuestorResponse> {
    const { data } = await http.post<EnviarQuestorResponse>(
      `/api/questor/enviar/${jobId}`,
      { cnpj },
      { withCredentials: true },
    )
    return data
  }

  static async getStatus(params: { jobId?: string; exportId?: string }): Promise<QuestorExportStatus> {
    const { data } = await http.get<QuestorExportStatus>('/api/questor/status', {
      params,
      withCredentials: true,
    })
    return data
  }
}
