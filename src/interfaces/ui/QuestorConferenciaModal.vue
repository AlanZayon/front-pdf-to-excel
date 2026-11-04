<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AppModal from './AppModal.vue'
import {
  QuestorService,
  type QuestorConferenciaItem,
} from '../../infrastructure/services/QuestorService'
import { notifyError, notifySuccess } from '../../shared/composables/useToast'

const props = defineProps<{
  visible: boolean
  jobId: string
  cnpj?: string
  clienteId?: number
}>()

const emit = defineEmits<{
  close: []
  sent: [payload: { status: string; message?: string }]
}>()

const loading = ref(true)
const sending = ref(false)
const clienteId = ref<number | null>(null)
const cnpjCliente = ref('')
const lancamentos = ref<QuestorConferenciaItem[]>([])
const error = ref('')

onMounted(loadPreview)

async function loadPreview() {
  loading.value = true
  error.value = ''
  try {
    const preview = await QuestorService.previewConferencia(props.jobId, {
      clienteId: props.clienteId,
      cnpj: props.cnpj,
    })
    clienteId.value = preview.clienteId
    cnpjCliente.value = preview.cnpjCliente
    lancamentos.value = preview.lancamentos.map((l) => ({ ...l }))
  } catch (err: any) {
    error.value = err?.response?.data?.message ?? err?.message ?? 'Falha ao montar conferência Questor'
  } finally {
    loading.value = false
  }
}

async function confirmar() {
  if (!clienteId.value || lancamentos.value.length === 0) return
  sending.value = true
  try {
    const result = await QuestorService.confirmar(props.jobId, {
      clienteId: clienteId.value,
      cnpj: cnpjCliente.value,
      lancamentos: lancamentos.value,
    })
    notifySuccess('Envio ao Questor enfileirado.')
    emit('sent', { status: result.status, message: result.message })
    emit('close')
  } catch (err: any) {
    notifyError(err?.response?.data?.message ?? err?.message ?? 'Falha ao confirmar envio')
  } finally {
    sending.value = false
  }
}

function formatMoney(v: number) {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
</script>

<template>
  <AppModal :visible="visible" title-id="questor-conf-title" elevated @close="emit('close')">
    <div class="conf-panel">
      <header>
        <h2 id="questor-conf-title">Conferência Questor</h2>
        <button type="button" class="close-button" aria-label="Fechar" @click="emit('close')">×</button>
      </header>

      <p v-if="loading">Resolvendo lançamentos Questor…</p>
      <p v-else-if="error" class="err">{{ error }}</p>
      <template v-else>
        <p class="meta">
          Empresa {{ cnpjCliente }} — {{ lancamentos.length }} lançamento(s). Contas vão com prefixo Q ao SYN.
        </p>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Débito</th>
                <th>Crédito</th>
                <th>Valor</th>
                <th>Hist.</th>
                <th>Complemento</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, idx) in lancamentos" :key="idx">
                <td><input v-model="row.data" /></td>
                <td><input v-model="row.contaDebito" /></td>
                <td><input v-model="row.contaCredito" /></td>
                <td class="num">{{ formatMoney(row.valor) }}</td>
                <td><input v-model="row.codigoHistorico" class="hist" /></td>
                <td><input v-model="row.complementoHistorico" class="compl" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="actions">
          <button type="button" class="ghost" @click="emit('close')">Cancelar</button>
          <button type="button" class="primary" :disabled="sending || !lancamentos.length" @click="confirmar">
            {{ sending ? 'Enviando…' : 'Confirmar envio ao Questor' }}
          </button>
        </div>
      </template>
    </div>
  </AppModal>
</template>

<style scoped>
.conf-panel {
  background: #fff;
  color: #24292f;
  border-radius: 12px;
  padding: 1rem 1.25rem 1.25rem;
  width: min(1100px, 96vw);
  max-height: 90vh;
  overflow: auto;
}
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.75rem;
}
h2 {
  margin: 0;
  font-size: 1.15rem;
}
.close-button {
  border: none;
  background: transparent;
  font-size: 1.5rem;
  cursor: pointer;
  line-height: 1;
}
.meta {
  font-size: 0.9rem;
  color: #57606a;
  margin: 0 0 0.75rem;
}
.err {
  color: #cf222e;
}
.table-wrap {
  max-height: 55vh;
  overflow: auto;
  border: 1px solid #d0d7de;
  border-radius: 8px;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
}
th,
td {
  border-bottom: 1px solid #eaeef2;
  padding: 0.35rem;
  text-align: left;
}
th {
  position: sticky;
  top: 0;
  background: #f6f8fa;
}
input {
  width: 100%;
  min-width: 4rem;
  padding: 0.25rem;
  border: 1px solid #d0d7de;
  border-radius: 4px;
}
.hist {
  max-width: 4rem;
}
.compl {
  min-width: 12rem;
}
.num {
  white-space: nowrap;
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.75rem;
}
.primary {
  background: #1f6feb;
  color: #fff;
  border: none;
  border-radius: 6px;
  padding: 0.5rem 0.9rem;
  cursor: pointer;
}
.ghost {
  background: #eaeef2;
  border: none;
  border-radius: 6px;
  padding: 0.5rem 0.9rem;
  cursor: pointer;
}
.primary:disabled {
  opacity: 0.6;
}
</style>
