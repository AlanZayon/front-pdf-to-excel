<script lang="ts" setup>
import { computed, ref } from 'vue'
import AppModal from '../../../ui/AppModal.vue'
import TransactionGroupRow from './TransactionGroupRow.vue'
import ClassificationSearch from './ClassificationSearch.vue'
import IndividualClassificationCard from './IndividualClassificationCard.vue'
import VirtualTransactionGroups from './VirtualTransactionGroups.vue'

const positiveListRef = ref<InstanceType<typeof VirtualTransactionGroups> | null>(null)
const negativeListRef = ref<InstanceType<typeof VirtualTransactionGroups> | null>(null)

/** When true, chrome (generics, tools, verbose header) hides and lists fill the modal. */
const focusDescriptionsOnly = ref(false)

function toggleFocusDescriptions() {
  focusDescriptionsOnly.value = !focusDescriptionsOnly.value
  requestAnimationFrame(() => {
    positiveListRef.value?.remasure?.()
    negativeListRef.value?.remasure?.()
  })
}

const props = defineProps<{
  fileName: string
  dateFilter: { startDate: string; endDate: string; isActive: boolean }
  showDateFilter: boolean
  isDateFilterValid: boolean
  formatDateRange: () => string
  groupedTransactions: any[]
  filteredGroupedTransactions: any[]
  positiveGroups: any[]
  negativeGroups: any[]
  individualTransactions: any[]
  valueSearchResults: any[]
  classifiedCount: number
  pendingCount: number
  totalGroupsCount?: number
  totalTransactionsCount?: number
  classificationProgressPercent?: number
  draftRestored?: boolean
  findFirstPendingGroupKey?: () => string | null
  individualTransactionsCount: number
  individualClassificationsCount: number
  currentFilter: 'all' | 'classified' | 'pending' | 'individual'
  searchByValue: string
  searchByDescription: string
  showSearchSection: boolean
  currentSearchType: 'description' | 'value'
  searchResults: any[]
  searchResultsPositive: any[]
  searchResultsNegative: any[]
  batchCodesPositive: { debito: string; credito: string }
  batchCodesNegative: { debito: string; credito: string }
  codigoGenericoEntrada: string
  codigoGenericoSaida: string
  isSavingClassification: boolean
  isFormValid: boolean
  shouldFilterOut: (group: any) => boolean
  isDescriptionClassified: (group: any) => boolean
  isInSearchResults: (group: any) => boolean
  hasIndividualClassifications: (group: any) => boolean
  getIndividualClassificationCount: (group: any) => number
  getStatusClass: (group: any) => string
  getStatusText: (group: any) => string
  formatCurrency: (value: number) => string
  buildTransactionPayload: (transacao: any, group: any) => any
  isGroupExpanded: (group: any) => boolean
  expandedGroupIds?: Record<string, boolean>
}>()

defineEmits<{
  close: []
  save: []
  savePeriod: []
  applyGenericCodes: []
  applyCodesToPending: [scope: 'all' | 'filtered']
  setFilter: [filter: 'all' | 'classified' | 'pending' | 'individual']
  clearDateFilter: []
  toggleDateFilter: []
  applyDateFilter: []
  'update:codigoGenericoEntrada': [value: string]
  'update:codigoGenericoSaida': [value: string]
  toggleSearchVisibility: []
  setSearchType: [type: 'description' | 'value']
  'update:searchByDescription': [value: string]
  'update:searchByValue': [value: string]
  clearCurrentSearch: []
  applyBatchClassification: [type: 'positive' | 'negative']
  'update:batchCodesPositive': [value: { debito: string; credito: string }]
  'update:batchCodesNegative': [value: { debito: string; credito: string }]
  saveIndividualClassification: [result: any]
  removeIndividualClassification: [transactionKey: string]
  toggleDescription: [group: any]
  validateGroupCode: [group: any, type: 'debito' | 'credito']
  handleGroupDebitoFocus: [group: any, event: FocusEvent]
  handleGroupCreditoFocus: [group: any, event: FocusEvent]
  'update:dateFilterStart': [value: string]
  'update:dateFilterEnd': [value: string]
}>()

const progressTotal = computed(() => props.totalGroupsCount ?? props.groupedTransactions.length)
const progressPercent = computed(() =>
  props.classificationProgressPercent ??
  (progressTotal.value === 0 ? 0 : Math.round((props.classifiedCount / progressTotal.value) * 100))
)

const saveHint = computed(() => {
  if (props.isFormValid) return ''
  return `${props.pendingCount} descrição(ões) pendente(s) — complete os códigos antes de salvar.`
})

const showIndividualOrValueView = computed(
  () => (props.searchByValue && props.valueSearchResults.length > 0) || props.currentFilter === 'individual'
)

const filterLabels: Record<typeof props.currentFilter, string> = {
  all: 'Todas',
  pending: 'Pendentes',
  classified: 'Classificadas',
  individual: 'Personalizadas',
}

function scrollToNextPending() {
  const key = props.findFirstPendingGroupKey?.()
  if (!key) return

  const inPositive = props.positiveGroups.some((group) => group.descricao === key)
  if (inPositive) {
    positiveListRef.value?.scrollToDescricao(key)
  } else {
    negativeListRef.value?.scrollToDescricao(key)
  }

  requestAnimationFrame(() => {
    const el = document.querySelector(`[data-group-key="${CSS.escape(key)}"]`)
    if (el instanceof HTMLElement) {
      const input = el.querySelector('input:not([readonly])')
      if (input instanceof HTMLElement) input.focus()
    }
  })
}
</script>

<template>
  <AppModal
    :visible="true"
    :panel-scroll="false"
    title-id="classification-modal-title"
    @close="$emit('close')"
  >
    <div
      class="clf-modal"
      :class="{ 'clf-modal--focus-descriptions': focusDescriptionsOnly }"
      role="document"
    >
      <header class="clf-header">
        <div class="clf-header-main">
          <h2 id="classification-modal-title" class="clf-title">
            {{ focusDescriptionsOnly ? 'Descrições OFX' : 'Classificação de transações OFX' }}
          </h2>
          <p v-if="!focusDescriptionsOnly" class="clf-subtitle">
            Atribua códigos de débito e crédito por descrição. Use busca em lote ou personalize transações individuais quando necessário.
          </p>
        </div>
        <div class="clf-header-actions">
          <button
            type="button"
            class="clf-tool-btn clf-focus-toggle"
            :class="{ active: focusDescriptionsOnly }"
            :title="focusDescriptionsOnly ? 'Mostrar painel completo do modal' : 'Usar o modal só para as descrições'"
            :aria-pressed="focusDescriptionsOnly"
            @click="toggleFocusDescriptions"
          >
            <svg v-if="!focusDescriptionsOnly" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9.15,5.55L5.55,9.15L3,6.6V15H11.4L8.85,12.45L12.45,8.85L9.15,5.55M14.85,18.45L18.45,14.85L21,17.4V9H12.6L15.15,11.55L11.55,15.15L14.85,18.45M3,3H9L10.41,4.41L4.41,10.41L3,9V3M21,21H15L13.59,19.59L19.59,13.59L21,15V21Z" />
            </svg>
            <svg v-else viewBox="0 0 24 24" aria-hidden="true">
              <path d="M14,14H19V16H16V19H14V14M5,14H10V19H8V16H5V14M14,5H16V8H19V10H14V5M5,10H8V5H10V10H5V10Z" />
            </svg>
            {{ focusDescriptionsOnly ? 'Ver tudo' : 'Só descrições' }}
          </button>
          <div class="clf-progress-ring" aria-label="Progresso da classificação">
            <span class="clf-progress-value">{{ progressPercent }}%</span>
            <span class="clf-progress-label">concluído</span>
          </div>
          <button type="button" class="clf-icon-close" aria-label="Fechar modal" @click="$emit('close')">
            ×
          </button>
        </div>
      </header>

      <div
        v-if="!focusDescriptionsOnly"
        class="clf-progress-track"
        role="progressbar"
        :aria-valuenow="progressPercent"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div class="clf-progress-fill" :style="{ width: `${progressPercent}%` }" />
      </div>

      <div v-if="!focusDescriptionsOnly" class="clf-meta-bar">
        <div class="clf-file-chip">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14,2H6A2,2 0 0,0 4,4V20A2,2 0 0,0 6,22H18A2,2 0 0,0 20,20V8L14,2M18,20H6V4H13V9H18V20Z" />
          </svg>
          <span class="clf-file-name" :title="fileName">{{ fileName }}</span>
          <span class="clf-file-count">· {{ filteredGroupedTransactions.length }} descrições</span>
        </div>

        <span v-if="draftRestored" class="clf-draft-badge">Rascunho restaurado</span>

        <span v-if="dateFilter.isActive" class="clf-date-badge">
          {{ formatDateRange() }}
          <button type="button" aria-label="Remover filtro de período" @click="$emit('clearDateFilter')">
            <svg viewBox="0 0 24 24" width="12" height="12">
              <path d="M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z" />
            </svg>
          </button>
        </span>

        <div class="clf-generic-codes">
          <label for="clf-generic-entrada">Genérico entrada</label>
          <input
            id="clf-generic-entrada"
            type="text"
            inputmode="numeric"
            :value="codigoGenericoEntrada"
            placeholder="Ex.: 1001"
            title="Código genérico para entradas (lado conta)"
            @input="$emit('update:codigoGenericoEntrada', ($event.target as HTMLInputElement).value)"
          >
          <label for="clf-generic-saida">Genérico saída</label>
          <input
            id="clf-generic-saida"
            type="text"
            inputmode="numeric"
            :value="codigoGenericoSaida"
            placeholder="Ex.: 2001"
            title="Código genérico para saídas (lado conta)"
            @input="$emit('update:codigoGenericoSaida', ($event.target as HTMLInputElement).value)"
          >
          <button
            type="button"
            class="clf-btn-sm clf-btn-primary"
            title="Preenche códigos vagos com os genéricos informados"
            @click="$emit('applyGenericCodes')"
          >
            Aplicar genéricos
          </button>
          <button
            v-if="pendingCount > 0"
            type="button"
            class="clf-btn-sm"
            title="Aplica genéricos a todos os grupos ainda pendentes"
            @click="$emit('applyCodesToPending', 'all')"
          >
            Todos pendentes ({{ pendingCount }})
          </button>
          <button
            v-if="pendingCount > 0 && (searchByDescription || currentFilter === 'pending')"
            type="button"
            class="clf-btn-sm"
            title="Aplica genéricos apenas aos pendentes visíveis no filtro/busca atual"
            @click="$emit('applyCodesToPending', 'filtered')"
          >
            Pendentes filtrados
          </button>
        </div>
      </div>

      <div class="clf-toolbar">
        <div class="clf-filter-segment" role="group" aria-label="Filtrar descrições">
          <button
            v-for="(label, key) in filterLabels"
            :key="key"
            type="button"
            :class="{ active: currentFilter === key }"
            @click="$emit('setFilter', key)"
          >
            {{ label }}
          </button>
        </div>

        <div class="clf-stats-row" aria-label="Estatísticas">
          <span class="clf-stat-chip" title="Total de lançamentos no extrato">
            <strong>{{ totalTransactionsCount ?? 0 }}</strong> transações
          </span>
          <span class="clf-stat-chip" title="Descrições distintas (grupos)">
            <strong>{{ totalGroupsCount ?? groupedTransactions.length }}</strong> descrições
          </span>
          <span class="clf-stat-chip success" title="Descrições já classificadas">
            <strong>{{ classifiedCount }}</strong> classificadas
          </span>
          <span class="clf-stat-chip warning" title="Descrições ainda pendentes">
            <strong>{{ pendingCount }}</strong> pendentes
          </span>
          <span v-if="individualTransactionsCount > 0" class="clf-stat-chip accent">
            <strong>{{ individualTransactionsCount }}</strong> personalizadas
          </span>
        </div>

        <div class="clf-toolbar-actions">
          <button
            type="button"
            class="clf-tool-btn"
            :class="{ active: showSearchSection }"
            @click="$emit('toggleSearchVisibility')"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9.5,3A6.5,6.5 0 0,1 16,9.5C16,11.11 15.41,12.59 14.44,13.73L14.71,14H15.5L20.5,19L19,20.5L14,15.5V14.71L13.73,14.44C12.59,15.41 11.11,16 9.5,16A6.5,6.5 0 0,1 3,9.5A6.5,6.5 0 0,1 9.5,3M9.5,5C7,5 5,7 5,9.5C5,12 7,14 9.5,14C12,14 14,12 14,9.5C14,7 12,5 9.5,5Z" />
            </svg>
            Buscar
          </button>
          <button
            type="button"
            class="clf-tool-btn"
            :class="{ active: showDateFilter }"
            @click="$emit('toggleDateFilter')"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19,4H18V2H16V4H8V2H6V4H5C3.89,4 3,4.9 3,6V20A2,2 0 0,0 5,22H19A2,2 0 0,0 21,20V6A2,2 0 0,0 19,4M19,20H5V10H19V20M19,8H5V6H19V8Z" />
            </svg>
            Período
          </button>
          <button
            v-if="pendingCount > 0 && findFirstPendingGroupKey"
            type="button"
            class="clf-tool-btn clf-next-btn"
            @click="scrollToNextPending"
          >
            Próxima pendente
          </button>
        </div>
      </div>

      <div v-if="showDateFilter || showSearchSection" v-show="!focusDescriptionsOnly" class="clf-tools-panel">
        <div v-if="showDateFilter" class="clf-date-panel">
          <p class="clf-date-panel-title">Filtrar transações por período</p>
          <div class="clf-date-row">
            <div class="clf-date-field">
              <label for="clf-date-start">Data inicial</label>
              <input
                id="clf-date-start"
                type="date"
                :value="dateFilter.startDate"
                @input="$emit('update:dateFilterStart', ($event.target as HTMLInputElement).value)"
              >
            </div>
            <div class="clf-date-field">
              <label for="clf-date-end">Data final</label>
              <input
                id="clf-date-end"
                type="date"
                :value="dateFilter.endDate"
                @input="$emit('update:dateFilterEnd', ($event.target as HTMLInputElement).value)"
              >
            </div>
            <div class="clf-date-actions">
              <button
                type="button"
                class="clf-btn-primary"
                :disabled="!isDateFilterValid"
                @click="$emit('applyDateFilter')"
              >
                Aplicar
              </button>
              <button type="button" class="clf-btn-ghost" @click="$emit('clearDateFilter')">Limpar</button>
            </div>
          </div>
        </div>

        <ClassificationSearch
          v-if="showSearchSection"
          embedded
          :show-search-section="true"
          :current-search-type="currentSearchType"
          :search-by-description="searchByDescription"
          :search-by-value="searchByValue"
          :search-results="searchResults"
          :search-results-positive="searchResultsPositive"
          :search-results-negative="searchResultsNegative"
          :batch-codes-positive="batchCodesPositive"
          :batch-codes-negative="batchCodesNegative"
          :value-results-count="valueSearchResults.length"
          @toggle-visibility="$emit('toggleSearchVisibility')"
          @set-search-type="$emit('setSearchType', $event)"
          @update:search-by-description="$emit('update:searchByDescription', $event)"
          @update:search-by-value="$emit('update:searchByValue', $event)"
          @clear-search="$emit('clearCurrentSearch')"
          @apply-batch="$emit('applyBatchClassification', $event)"
          @update:batch-codes-positive="$emit('update:batchCodesPositive', $event)"
          @update:batch-codes-negative="$emit('update:batchCodesNegative', $event)"
        />
      </div>

      <main class="clf-main app-scrollbar">
        <template v-if="showIndividualOrValueView">
          <div class="clf-results-header">
            <h3>
              {{
                currentFilter === 'individual'
                  ? 'Transações personalizadas'
                  : 'Resultados por valor'
              }}
            </h3>
            <span>
              {{
                currentFilter === 'individual'
                  ? `${individualTransactions.length} transação(ões)`
                  : `${valueSearchResults.length} transação(ões)`
              }}
            </span>
          </div>

          <IndividualClassificationCard
            v-for="(result, idx) in currentFilter === 'individual' ? individualTransactions : valueSearchResults"
            :key="`value-${result.transactionKey || idx}`"
            :transaction="result"
            :group="result.groupRef"
            :format-currency="formatCurrency"
            show-description
            @save="$emit('saveIndividualClassification', $event)"
            @remove="$emit('removeIndividualClassification', $event)"
          />

          <div v-if="currentFilter === 'individual' && individualTransactions.length === 0" class="clf-empty">
            <p>Nenhuma transação personalizada ainda.</p>
            <p class="empty-hint">
              Expanda uma descrição com várias transações e clique em <strong>Personalizar</strong> na linha desejada.
            </p>
          </div>
        </template>

        <div v-else class="clf-columns">
          <section class="clf-column" aria-label="Entradas">
            <div class="clf-column-header income">
              <h3>Entradas</h3>
              <span class="clf-column-count">{{ positiveGroups.length }} descrições</span>
            </div>
            <VirtualTransactionGroups
              ref="positiveListRef"
              :groups="positiveGroups"
              :expanded-group-ids="expandedGroupIds || {}"
              :fill-viewport="focusDescriptionsOnly"
              side="positive"
            >
              <template #default="{ group, index }">
                <div :data-group-key="group.descricao">
                  <TransactionGroupRow
                    :key="`positive-${group.key || group.descricao}-${index}-${group.codigoDebito}-${group.codigoCredito}`"
                    :group="group"
                    :expanded="isGroupExpanded(group)"
                    side="positive"
                    :should-filter-out="shouldFilterOut"
                    :is-description-classified="isDescriptionClassified"
                    :is-in-search-results="isInSearchResults"
                    :has-individual-classifications="hasIndividualClassifications"
                    :get-individual-classification-count="getIndividualClassificationCount"
                    :get-status-class="getStatusClass"
                    :get-status-text="getStatusText"
                    :format-currency="formatCurrency"
                    :build-transaction-payload="buildTransactionPayload"
                    @toggle="$emit('toggleDescription', $event)"
                    @validate="(g, type) => $emit('validateGroupCode', g, type)"
                    @debito-focus="(g, event) => $emit('handleGroupDebitoFocus', g, event)"
                    @credito-focus="(g, event) => $emit('handleGroupCreditoFocus', g, event)"
                    @save-individual="$emit('saveIndividualClassification', $event)"
                    @remove-individual="$emit('removeIndividualClassification', $event)"
                  />
                </div>
              </template>
            </VirtualTransactionGroups>
          </section>

          <section class="clf-column" aria-label="Saídas">
            <div class="clf-column-header expense">
              <h3>Saídas</h3>
              <span class="clf-column-count">{{ negativeGroups.length }} descrições</span>
            </div>
            <VirtualTransactionGroups
              ref="negativeListRef"
              :groups="negativeGroups"
              :expanded-group-ids="expandedGroupIds || {}"
              :fill-viewport="focusDescriptionsOnly"
              side="negative"
            >
              <template #default="{ group, index }">
                <div :data-group-key="group.descricao">
                  <TransactionGroupRow
                    :key="`negative-${group.key || group.descricao}-${index}-${group.codigoDebito}-${group.codigoCredito}`"
                    :group="group"
                    :expanded="isGroupExpanded(group)"
                    side="negative"
                    :should-filter-out="shouldFilterOut"
                    :is-description-classified="isDescriptionClassified"
                    :is-in-search-results="isInSearchResults"
                    :has-individual-classifications="hasIndividualClassifications"
                    :get-individual-classification-count="getIndividualClassificationCount"
                    :get-status-class="getStatusClass"
                    :get-status-text="getStatusText"
                    :format-currency="formatCurrency"
                    :build-transaction-payload="buildTransactionPayload"
                    @toggle="$emit('toggleDescription', $event)"
                    @validate="(g, type) => $emit('validateGroupCode', g, type)"
                    @debito-focus="(g, event) => $emit('handleGroupDebitoFocus', g, event)"
                    @credito-focus="(g, event) => $emit('handleGroupCreditoFocus', g, event)"
                    @save-individual="$emit('saveIndividualClassification', $event)"
                    @remove-individual="$emit('removeIndividualClassification', $event)"
                  />
                </div>
              </template>
            </VirtualTransactionGroups>
          </section>
        </div>

        <div
          v-if="filteredGroupedTransactions.length === 0 && !showIndividualOrValueView"
          class="clf-empty"
        >
          Nenhuma descrição encontrada com os filtros atuais.
        </div>
      </main>

      <footer class="clf-footer">
        <p v-if="saveHint" class="clf-save-hint" role="alert">{{ saveHint }}</p>
        <p v-else class="clf-footer-hint">
          {{ classifiedCount }} de {{ progressTotal }} descrições classificadas — alterações são salvas como rascunho automaticamente.
        </p>
        <button type="button" class="clf-btn-cancel" :disabled="isSavingClassification" @click="$emit('close')">
          Cancelar
        </button>
        <button
          v-if="dateFilter.isActive"
          type="button"
          class="clf-btn-ghost"
          :disabled="isSavingClassification || !isFormValid"
          title="Gera o CSV apenas com as classificações do período filtrado"
          @click="$emit('savePeriod')"
        >
          {{ isSavingClassification ? 'Salvando…' : 'CSV só do período' }}
        </button>
        <button
          type="button"
          class="clf-btn-save"
          :disabled="isSavingClassification || !isFormValid"
          @click="$emit('save')"
        >
          <svg
            v-if="isSavingClassification"
            class="clf-spinner"
            viewBox="0 0 50 50"
            width="16"
            height="16"
            aria-hidden="true"
          >
            <circle cx="25" cy="25" r="20" fill="none" stroke="currentColor" stroke-width="5" opacity="0.25" />
            <circle cx="25" cy="25" r="20" fill="none" stroke="currentColor" stroke-width="5" stroke-dasharray="80" stroke-linecap="round" />
          </svg>
          {{ isSavingClassification ? 'Salvando…' : 'Salvar classificação' }}
        </button>
      </footer>
    </div>
  </AppModal>
</template>

<style src="./upload-modal.css"></style>
<style src="./classification-modal.css"></style>

<style>
@import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Montserrat:wght@400;600;700&display=swap');
</style>
