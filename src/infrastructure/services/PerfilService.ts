import { http } from '../../shared/utils/http'

export interface PerfilPlanoContas {
  id: number
  nome: string
  isDefault: boolean
  codigoGenericoEntrada?: string | null
  codigoGenericoSaida?: string | null
}

export class PerfilService {
  static async list(): Promise<PerfilPlanoContas[]> {
    const response = await http.get('/api/configuracao/perfis', { withCredentials: true })
    return response.data as PerfilPlanoContas[]
  }

  static async create(nome: string, copiarDePerfilId?: number | null): Promise<PerfilPlanoContas> {
    const response = await http.post(
      '/api/configuracao/perfis',
      { nome, copiarDePerfilId: copiarDePerfilId ?? null },
      { withCredentials: true }
    )
    return response.data as PerfilPlanoContas
  }

  static async update(
    id: number,
    payload: {
      nome: string
      codigoGenericoEntrada?: string | null
      codigoGenericoSaida?: string | null
      isDefault?: boolean
    }
  ): Promise<PerfilPlanoContas> {
    const response = await http.put(`/api/configuracao/perfis/${id}`, payload, { withCredentials: true })
    return response.data as PerfilPlanoContas
  }

  static async remove(id: number): Promise<void> {
    await http.delete(`/api/configuracao/perfis/${id}`, { withCredentials: true })
  }
}
