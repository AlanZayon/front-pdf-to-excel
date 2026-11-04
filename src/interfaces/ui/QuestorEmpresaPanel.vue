<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  QuestorService,
  type QuestorConta,
  type QuestorDePara,
  type QuestorEmpresaConfig,
  type QuestorRegra,
} from '../../infrastructure/services/QuestorService'
import { notifyError, notifySuccess } from '../../shared/composables/useToast'

const props = defineProps<{ clienteId: number }>()

type TabId = 'config' | 'plano' | 'mapa' | 'ajuda'

const tab = ref<TabId>('config')
const loading = ref(true)
const saving = ref(false)
const uploading = ref(false)
const config = ref<QuestorEmpresaConfig | null>(null)
const contas = ref<QuestorConta[]>([])
const deparas = ref<QuestorDePara[]>([])
const regras = ref<QuestorRegra[]>([])
const planoQuery = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const showPadroes = ref(false)

const deparaForm = ref({ descricao: '', contaDebito: '', contaCredito: '', codigoHistorico: '', textoHistorico: '' })
const regraForm = ref({
  termos: '',
  contaDebito: '',
  contaCredito: '',
  codigoHistorico: '',
  textoHistorico: '',
  prioridade: 0,
})

const tabs = computed(() => [
  { id: 'config' as const, label: 'Configuração' },
  { id: 'plano' as const, label: `Plano${config.value ? ` (${config.value.contasPlanoCount})` : ''}` },
  { id: 'mapa' as const, label: 'De/para e regras' },
  { id: 'ajuda' as const, label: 'Aprovação' },
])

const statusChips = computed(() => {
  if (!config.value) return []
  return [
    {
      label: config.value.synConfigured ? 'SYN ok' : 'SYN não configurado',
      ok: config.value.synConfigured,
    },
    {
      label: config.value.habilitado ? 'Integração ligada' : 'Integração desligada',
      ok: config.value.habilitado,
    },
    {
      label: config.value.contasPlanoCount > 0
        ? `${config.value.contasPlanoCount} contas`
        : 'Sem plano',
      ok: config.value.contasPlanoCount > 0,
    },
  ]
})

async function loadAll() {
  loading.value = true
  try {
    config.value = await QuestorService.getEmpresa(props.clienteId)
    await Promise.all([loadPlano(), loadDePara(), loadRegras()])
  } catch (err: any) {
    notifyError(err?.response?.data?.message ?? err?.message ?? 'Erro ao carregar Questor')
  } finally {
    loading.value = false
  }
}

async function loadPlano() {
  contas.value = await QuestorService.listPlano(props.clienteId, planoQuery.value || undefined)
}

async function loadDePara() {
  deparas.value = await QuestorService.listDePara(props.clienteId)
}

async function loadRegras() {
  regras.value = await QuestorService.listRegras(props.clienteId)
}

async function saveConfig() {
  if (!config.value) return
  saving.value = true
  try {
    config.value = await QuestorService.updateEmpresa(props.clienteId, {
      habilitado: config.value.habilitado,
      cnpjContabilidade: config.value.cnpjContabilidade,
      envioAutomatico: config.value.envioAutomatico,
      codigoHistoricoPadrao: config.value.codigoHistoricoPadrao || '1',
      contaDebitoPadraoPagamento: config.value.contaDebitoPadraoPagamento,
      contaCreditoPadraoPagamento: config.value.contaCreditoPadraoPagamento,
      historicoCodigoPagamento: config.value.historicoCodigoPagamento,
      historicoTemplatePagamento: config.value.historicoTemplatePagamento,
      contaDebitoPadraoRecebimento: config.value.contaDebitoPadraoRecebimento,
      contaCreditoPadraoRecebimento: config.value.contaCreditoPadraoRecebimento,
      historicoCodigoRecebimento: config.value.historicoCodigoRecebimento,
      historicoTemplateRecebimento: config.value.historicoTemplateRecebimento,
    })
    if (config.value.solicitacaoEnviada === true) {
      notifySuccess(config.value.solicitacaoMensagem || 'Solicitação enviada ao Questor SYN.')
    } else if (config.value.solicitacaoMensagem) {
      notifyError(config.value.solicitacaoMensagem)
    } else {
      notifySuccess('Configuração Questor salva')
    }
  } catch (err: any) {
    notifyError(err?.response?.data?.message ?? err?.message ?? 'Falha ao salvar Questor')
  } finally {
    saving.value = false
  }
}

async function onFileSelected(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  uploading.value = true
  try {
    const result = await QuestorService.importPlano(props.clienteId, file)
    notifySuccess(`${result.contasImportadas} contas importadas`)
    if (config.value) config.value.contasPlanoCount = result.contasImportadas
    await loadPlano()
  } catch (err: any) {
    notifyError(err?.response?.data?.message ?? err?.message ?? 'Falha ao importar plano')
  } finally {
    uploading.value = false
    input.value = ''
  }
}

async function clearPlano() {
  try {
    await QuestorService.clearPlano(props.clienteId)
    if (config.value) config.value.contasPlanoCount = 0
    contas.value = []
    notifySuccess('Plano Questor removido')
  } catch (err: any) {
    notifyError(err?.response?.data?.message ?? err?.message ?? 'Falha ao limpar plano')
  }
}

async function addDePara() {
  try {
    await QuestorService.createDePara(props.clienteId, {
      descricao: deparaForm.value.descricao,
      contaDebito: deparaForm.value.contaDebito,
      contaCredito: deparaForm.value.contaCredito,
      codigoHistorico: deparaForm.value.codigoHistorico || null,
      textoHistorico: deparaForm.value.textoHistorico || null,
    })
    deparaForm.value = { descricao: '', contaDebito: '', contaCredito: '', codigoHistorico: '', textoHistorico: '' }
    await loadDePara()
    notifySuccess('De/para salvo')
  } catch (err: any) {
    notifyError(err?.response?.data?.message ?? err?.message ?? 'Falha ao salvar de/para')
  }
}

async function removeDePara(id: number) {
  await QuestorService.deleteDePara(props.clienteId, id)
  await loadDePara()
}

async function addRegra() {
  try {
    await QuestorService.createRegra(props.clienteId, {
      termos: regraForm.value.termos.split(',').map((t) => t.trim()).filter(Boolean),
      contaDebito: regraForm.value.contaDebito,
      contaCredito: regraForm.value.contaCredito,
      codigoHistorico: regraForm.value.codigoHistorico || null,
      textoHistorico: regraForm.value.textoHistorico || null,
      prioridade: Number(regraForm.value.prioridade) || 0,
      ativo: true,
    })
    regraForm.value = {
      termos: '',
      contaDebito: '',
      contaCredito: '',
      codigoHistorico: '',
      textoHistorico: '',
      prioridade: 0,
    }
    await loadRegras()
    notifySuccess('Regra salva')
  } catch (err: any) {
    notifyError(err?.response?.data?.message ?? err?.message ?? 'Falha ao salvar regra')
  }
}

async function removeRegra(id: number) {
  await QuestorService.deleteRegra(props.clienteId, id)
  await loadRegras()
}

onMounted(loadAll)
watch(() => props.clienteId, loadAll)
</script>

<template>
  <div v-if="loading" class="q-shell q-loading">Carregando integração Questor…</div>

  <div v-else-if="config" class="q-shell">
    <div class="q-status">
      <span
        v-for="chip in statusChips"
        :key="chip.label"
        class="chip"
        :class="chip.ok ? 'chip-ok' : 'chip-warn'"
      >
        {{ chip.label }}
      </span>
    </div>

    <nav class="q-tabs" aria-label="Seções Questor">
      <button
        v-for="item in tabs"
        :key="item.id"
        type="button"
        class="q-tab"
        :class="{ active: tab === item.id }"
        @click="tab = item.id"
      >
        {{ item.label }}
      </button>
    </nav>

    <!-- Config -->
    <section v-show="tab === 'config'" class="q-section">
      <div class="toggle-card">
        <div>
          <strong>Ativar integração</strong>
          <p>Permite envio SYN para este cliente após aprovação no Questor.</p>
        </div>
        <label class="switch">
          <input v-model="config.habilitado" type="checkbox" />
          <span class="slider" />
        </label>
      </div>

      <div class="fields-2">
        <label class="field">
          <span>CNPJ contabilidade</span>
          <input v-model="config.cnpjContabilidade" type="text" placeholder="00.000.000/0000-00" />
        </label>
        <label class="field">
          <span>Histórico padrão</span>
          <input v-model="config.codigoHistoricoPadrao" type="text" placeholder="1" />
        </label>
      </div>

      <label class="check-row">
        <input v-model="config.envioAutomatico" type="checkbox" />
        <span>Envio automático ao concluir a conversão</span>
      </label>

      <button type="button" class="btn-link" @click="showPadroes = !showPadroes">
        {{ showPadroes ? 'Ocultar contas padrão' : 'Contas e histórico padrão (opcional)' }}
      </button>

      <div v-if="showPadroes" class="padroes">
        <div class="padroes-col">
          <h4>Pagamentos</h4>
          <div class="fields-2">
            <label class="field"><span>Débito</span><input v-model="config.contaDebitoPadraoPagamento" /></label>
            <label class="field"><span>Crédito</span><input v-model="config.contaCreditoPadraoPagamento" /></label>
            <label class="field"><span>Cód. histórico</span><input v-model="config.historicoCodigoPagamento" /></label>
            <label class="field"><span>Template</span><input v-model="config.historicoTemplatePagamento" placeholder="{descricao}" /></label>
          </div>
        </div>
        <div class="padroes-col">
          <h4>Recebimentos</h4>
          <div class="fields-2">
            <label class="field"><span>Débito</span><input v-model="config.contaDebitoPadraoRecebimento" /></label>
            <label class="field"><span>Crédito</span><input v-model="config.contaCreditoPadraoRecebimento" /></label>
            <label class="field"><span>Cód. histórico</span><input v-model="config.historicoCodigoRecebimento" /></label>
            <label class="field"><span>Template</span><input v-model="config.historicoTemplateRecebimento" placeholder="{descricao}" /></label>
          </div>
        </div>
      </div>

      <div class="section-actions">
        <button type="button" class="btn-primary" :disabled="saving" @click="saveConfig">
          {{ saving ? 'Salvando…' : 'Salvar configuração' }}
        </button>
      </div>
    </section>

    <!-- Plano -->
    <section v-show="tab === 'plano'" class="q-section">
      <p class="hint">
        Exporte o plano no Questor (CSV/XLSX) e importe aqui. Sem plano, o envio fica bloqueado.
      </p>

      <div class="toolbar">
        <input ref="fileInput" type="file" accept=".csv,.xlsx,.xls" hidden @change="onFileSelected" />
        <button type="button" class="btn-primary" :disabled="uploading" @click="fileInput?.click()">
          {{ uploading ? 'Importando…' : 'Importar arquivo' }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          :disabled="!config.contasPlanoCount"
          @click="clearPlano"
        >
          Limpar plano
        </button>
      </div>

      <div class="search-row">
        <input
          v-model="planoQuery"
          type="search"
          placeholder="Buscar por código ou descrição…"
          @keyup.enter="loadPlano"
        />
        <button type="button" class="btn-secondary" @click="loadPlano">Buscar</button>
      </div>

      <div v-if="contas.length === 0" class="empty">
        Nenhuma conta importada ainda.
      </div>
      <ul v-else class="data-list">
        <li v-for="c in contas" :key="c.id">
          <strong>{{ c.codigo }}</strong>
          <span>{{ c.descricao }}</span>
        </li>
      </ul>
    </section>

    <!-- Mapa -->
    <section v-show="tab === 'mapa'" class="q-section">
      <div class="mapa-block">
        <div class="mapa-head">
          <h4>De/para</h4>
          <p>Match exato da descrição do lançamento → contas Questor.</p>
        </div>
        <div class="fields-3">
          <label class="field field-wide"><span>Descrição</span><input v-model="deparaForm.descricao" /></label>
          <label class="field"><span>Débito</span><input v-model="deparaForm.contaDebito" /></label>
          <label class="field"><span>Crédito</span><input v-model="deparaForm.contaCredito" /></label>
          <label class="field"><span>Histórico</span><input v-model="deparaForm.codigoHistorico" /></label>
          <label class="field field-wide"><span>Texto histórico</span><input v-model="deparaForm.textoHistorico" /></label>
        </div>
        <button type="button" class="btn-primary" @click="addDePara">Adicionar de/para</button>
        <ul v-if="deparas.length" class="data-list">
          <li v-for="d in deparas" :key="d.id">
            <div class="item-main">
              <strong>{{ d.descricao }}</strong>
              <span>{{ d.contaDebito }} / {{ d.contaCredito }}</span>
            </div>
            <button type="button" class="btn-danger-text" @click="removeDePara(d.id)">Remover</button>
          </li>
        </ul>
      </div>

      <div class="mapa-block">
        <div class="mapa-head">
          <h4>Regras por termos</h4>
          <p>Se a descrição contiver todos os termos, aplica as contas (vence o de/para).</p>
        </div>
        <div class="fields-3">
          <label class="field field-wide">
            <span>Termos (separados por vírgula)</span>
            <input v-model="regraForm.termos" placeholder="PIX, FORNECEDOR" />
          </label>
          <label class="field"><span>Débito</span><input v-model="regraForm.contaDebito" /></label>
          <label class="field"><span>Crédito</span><input v-model="regraForm.contaCredito" /></label>
          <label class="field"><span>Histórico</span><input v-model="regraForm.codigoHistorico" /></label>
          <label class="field"><span>Prioridade</span><input v-model.number="regraForm.prioridade" type="number" /></label>
        </div>
        <button type="button" class="btn-primary" @click="addRegra">Adicionar regra</button>
        <ul v-if="regras.length" class="data-list">
          <li v-for="r in regras" :key="r.id">
            <div class="item-main">
              <strong>[{{ r.prioridade }}] {{ r.termos.join(', ') }}</strong>
              <span>{{ r.contaDebito }} / {{ r.contaCredito }}</span>
            </div>
            <button type="button" class="btn-danger-text" @click="removeRegra(r.id)">Remover</button>
          </li>
        </ul>
      </div>
    </section>

    <!-- Ajuda -->
    <section v-show="tab === 'ajuda'" class="q-section">
      <p class="hint">A aprovação acontece no Questor desktop do escritório, não nesta tela.</p>
      <ol class="steps">
        <li v-for="(step, i) in config.checklistAprovacao" :key="i">{{ step }}</li>
      </ol>
    </section>
  </div>
</template>

<style scoped>
.q-shell {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  color: #e8e8e8;
  font-family: 'Montserrat', sans-serif;
}

.q-loading {
  padding: 2rem 0;
  text-align: center;
  color: #aaa;
}

.q-status {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.chip {
  display: inline-flex;
  align-items: center;
  padding: 0.28rem 0.65rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.chip-ok {
  background: rgba(63, 185, 80, 0.15);
  color: #7ee787;
  border: 1px solid rgba(63, 185, 80, 0.35);
}

.chip-warn {
  background: rgba(249, 203, 40, 0.12);
  color: #f9cb28;
  border: 1px solid rgba(249, 203, 40, 0.3);
}

.q-tabs {
  display: flex;
  gap: 0.35rem;
  padding: 0.25rem;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid #2a2a2a;
  overflow-x: auto;
}

.q-tab {
  flex: 1;
  min-width: max-content;
  border: none;
  background: transparent;
  color: #999;
  padding: 0.55rem 0.75rem;
  border-radius: 8px;
  font: inherit;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.q-tab:hover {
  color: #ddd;
  background: rgba(255, 255, 255, 0.04);
}

.q-tab.active {
  background: rgba(249, 203, 40, 0.15);
  color: #f9cb28;
}

.q-section {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.hint {
  margin: 0;
  color: #999;
  font-size: 0.88rem;
  line-height: 1.45;
}

.toggle-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.95rem 1rem;
  border-radius: 10px;
  border: 1px solid #333;
  background: #121212;
}

.toggle-card strong {
  display: block;
  color: #fff;
  margin-bottom: 0.2rem;
}

.toggle-card p {
  margin: 0;
  color: #888;
  font-size: 0.82rem;
}

.switch {
  position: relative;
  width: 46px;
  height: 26px;
  flex-shrink: 0;
}

.switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.slider {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: #333;
  cursor: pointer;
  transition: background 0.2s ease;
}

.slider::before {
  content: '';
  position: absolute;
  width: 20px;
  height: 20px;
  left: 3px;
  top: 3px;
  border-radius: 50%;
  background: #fff;
  transition: transform 0.2s ease;
}

.switch input:checked + .slider {
  background: #f9cb28;
}

.switch input:checked + .slider::before {
  transform: translateX(20px);
  background: #111;
}

.fields-2,
.fields-3 {
  display: grid;
  gap: 0.75rem;
}

.fields-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.fields-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.field-wide {
  grid-column: 1 / -1;
}

.field span {
  color: #f9cb28;
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.field input,
.search-row input {
  width: 100%;
  box-sizing: border-box;
  padding: 0.7rem 0.8rem;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(10, 10, 10, 0.95);
  color: #fff;
  font: inherit;
}

.field input:focus,
.search-row input:focus {
  outline: none;
  border-color: #f9cb28;
  box-shadow: 0 0 0 2px rgba(249, 203, 40, 0.15);
}

.check-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  color: #ddd;
  font-size: 0.9rem;
}

.btn-link {
  align-self: flex-start;
  border: none;
  background: none;
  color: #f9cb28;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  padding: 0;
}

.padroes {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.85rem;
}

.padroes-col {
  padding: 0.85rem;
  border-radius: 10px;
  border: 1px solid #2a2a2a;
  background: #121212;
}

.padroes-col h4 {
  margin: 0 0 0.75rem;
  color: #fff;
  font-size: 0.9rem;
}

.section-actions,
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
}

.search-row {
  display: flex;
  gap: 0.55rem;
}

.search-row input {
  flex: 1;
}

.btn-primary,
.btn-secondary {
  border: none;
  border-radius: 8px;
  padding: 0.65rem 1rem;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.btn-primary {
  background: #f9cb28;
  color: #111;
}

.btn-secondary {
  background: rgba(255, 255, 255, 0.08);
  color: #ddd;
  border: 1px solid #333;
}

.btn-primary:disabled,
.btn-secondary:disabled {
  opacity: 0.5;
  cursor: default;
}

.empty {
  padding: 1.5rem;
  text-align: center;
  color: #777;
  border: 1px dashed #333;
  border-radius: 10px;
}

.data-list {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid #2a2a2a;
  border-radius: 10px;
  overflow: hidden;
  max-height: 280px;
  overflow-y: auto;
}

.data-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.7rem 0.85rem;
  border-bottom: 1px solid #222;
  background: #121212;
}

.data-list li:last-child {
  border-bottom: none;
}

.data-list strong {
  color: #fff;
  margin-right: 0.5rem;
}

.data-list span {
  color: #aaa;
  font-size: 0.85rem;
}

.item-main {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.btn-danger-text {
  border: none;
  background: none;
  color: #ff8a8a;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
}

.mapa-block {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid #2a2a2a;
}

.mapa-block:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.mapa-head h4 {
  margin: 0 0 0.2rem;
  color: #f9cb28;
  font-size: 0.95rem;
}

.mapa-head p {
  margin: 0;
  color: #888;
  font-size: 0.82rem;
}

.steps {
  margin: 0;
  padding-left: 1.2rem;
  color: #bbb;
  line-height: 1.55;
  font-size: 0.9rem;
}

.steps li + li {
  margin-top: 0.55rem;
}

@media (max-width: 720px) {
  .fields-2,
  .fields-3,
  .padroes {
    grid-template-columns: 1fr;
  }

  .search-row {
    flex-direction: column;
  }

  .toggle-card {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
