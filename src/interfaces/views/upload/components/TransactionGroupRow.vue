<script lang="ts" setup>
import { computed } from 'vue'
import IndividualClassificationCard from './IndividualClassificationCard.vue'

const props = defineProps<{
  group: any
  side: 'positive' | 'negative'
  /** Explicit expand flag — do not rely on mutating group.expanded with shallowRef. */
  expanded: boolean
  shouldFilterOut: (group: any) => boolean
  isDescriptionClassified: (group: any) => boolean
  isInSearchResults: (group: any) => boolean
  hasIndividualClassifications: (group: any) => boolean
  getIndividualClassificationCount: (group: any) => number
  getStatusClass: (group: any) => string
  getStatusText: (group: any) => string
  formatCurrency: (value: number) => string
  buildTransactionPayload: (transacao: any, group: any) => any
}>()

defineEmits<{
  toggle: [group: any]
  validate: [group: any, type: 'debito' | 'credito']
  debitoFocus: [group: any, event: FocusEvent]
  creditoFocus: [group: any, event: FocusEvent]
  saveIndividual: [payload: any]
  removeIndividual: [transactionKey: string]
}>()

const hasMultipleTransactions = computed(() => {
  const detailCount = props.group.transacoesDetalhadas?.length || 0
  const count = props.group.count || 0
  return detailCount > 1 || count > 1
})

const displayCount = computed(() =>
  Math.max(props.group.count || 0, props.group.transacoesDetalhadas?.length || 0)
)

const groupDateRangeLabel = computed(() => {
  const dates = (props.group.transacoesDetalhadas || [])
    .map((t: any) => t.data)
    .filter((d: string | undefined): d is string => !!d)
  if (dates.length === 0) {
    return props.group.sampleDate || ''
  }
  if (dates.length === 1) return dates[0]
  const sorted = [...dates].sort((a, b) => {
    const parse = (s: string) => {
      const [d, m, y] = s.split('/').map(Number)
      return new Date(y, m - 1, d).getTime()
    }
    return parse(a) - parse(b)
  })
  const min = sorted[0]
  const max = sorted[sorted.length - 1]
  return min === max ? min : `${min} – ${max}`
})

const hasSingleIndividualClassification = computed(
  () =>
    (props.group.transacoesDetalhadas?.length || 0) === 1 &&
    props.group.transacoesDetalhadas[0].hasIndividualClassification
)

const isSingleLayout = computed(() => {
  const detailCount = props.group.transacoesDetalhadas?.length || 0
  const count = props.group.count || 0
  return detailCount === 1 && count <= 1
})

const showExpandedDetails = computed(
  () =>
    props.expanded &&
    (hasMultipleTransactions.value ||
      !!props.group.loadingOccurrences ||
      (props.group.transacoesDetalhadas?.length || 0) > 0 ||
      !!props.group.occurrencesError)
)

const isDebitoReadonly = computed(() => {
  if (props.side === 'positive') return true
  return props.group.debitoLocked || hasSingleIndividualClassification.value
})

const isCreditoReadonly = computed(() => {
  if (props.side === 'negative') return true
  return props.group.creditoLocked || hasSingleIndividualClassification.value
})
</script>

<template>
  <div
    class="description-group"
    :class="{
      classified: isDescriptionClassified(group),
      'search-highlight': isInSearchResults(group),
      'filtered-out': shouldFilterOut(group),
      'has-individual-classifications': hasIndividualClassifications(group),
      'single-transaction': isSingleLayout,
      'is-expanded': expanded,
    }"
    v-show="!shouldFilterOut(group)"
  >
    <div v-if="isSingleLayout" class="single-transaction-layout">
      <div class="single-transaction-header">
        <span class="single-transaction-date">{{ group.transacoesDetalhadas[0].data }}</span>
        <span
          class="single-transaction-value"
          :class="{
            negative: group.transacoesDetalhadas[0].valor < 0,
            positive: group.transacoesDetalhadas[0].valor >= 0,
          }"
        >
          {{ formatCurrency(group.transacoesDetalhadas[0].valor) }}
        </span>
      </div>
      <div class="single-transaction-description">{{ group.descricao }}</div>
      <div class="transaction-count-badge">{{ displayCount }} transação(ões)</div>
      <div v-if="hasIndividualClassifications(group)" class="individual-count-badge-single">
        {{ getIndividualClassificationCount(group) }} personalizada(s)
      </div>
    </div>

    <div
      v-else
      class="description-header"
      role="button"
      tabindex="0"
      :aria-expanded="expanded"
      @click.stop="$emit('toggle', group)"
      @keydown.enter.prevent.stop="$emit('toggle', group)"
      @keydown.space.prevent.stop="$emit('toggle', group)"
    >
      <div class="description-main">
        <span class="description-text">{{ group.descricao }}</span>
        <div class="description-meta">
          <span v-if="groupDateRangeLabel" class="group-date-range">{{ groupDateRangeLabel }}</span>
          <span class="transaction-count-badge-header">
            {{ displayCount }} transação(ões)
          </span>
          <span v-if="hasIndividualClassifications(group)" class="individual-count-badge">
            {{ getIndividualClassificationCount(group) }} personalizada(s)
          </span>
        </div>
      </div>
      <div class="description-controls">
        <div class="description-status" :class="getStatusClass(group)">{{ getStatusText(group) }}</div>
        <span v-if="!expanded && hasMultipleTransactions" class="expand-hint">Expandir</span>
        <span v-else-if="expanded" class="expand-hint">Recolher</span>
        <svg class="description-arrow" :class="{ rotated: expanded }" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7,10L12,15L17,10H7Z" />
        </svg>
      </div>
    </div>

    <div class="classification-fields">
      <div class="code-input-group">
        <label>Código Débito:</label>
        <input
          type="text"
          v-model="group.codigoDebito"
          placeholder="Ex: 1234"
          :class="{ error: group.debitoError }"
          :readonly="isDebitoReadonly"
          @input="$emit('validate', group, 'debito')"
          @focus="$emit('debitoFocus', group, $event)"
        >
        <span class="error-message" v-if="group.debitoError">{{ group.debitoError }}</span>
      </div>

      <div class="code-input-group">
        <label>Código Crédito:</label>
        <input
          type="text"
          v-model="group.codigoCredito"
          placeholder="Ex: 5678"
          :class="{ error: group.creditoError }"
          :readonly="isCreditoReadonly"
          @input="$emit('validate', group, 'credito')"
          @focus="$emit('creditoFocus', group, $event)"
        >
        <span class="error-message" v-if="group.creditoError">{{ group.creditoError }}</span>
      </div>
    </div>

    <div v-if="showExpandedDetails" class="transactions-details">
      <div class="individual-section-header">
        <strong>Transações desta descrição ({{ displayCount }})</strong>
        <p v-if="group.loadingOccurrences">Carregando ocorrências…</p>
        <p v-else-if="group.occurrencesError" class="transactions-error">{{ group.occurrencesError }}</p>
        <p v-else>Alguma transação precisa de código diferente? Use <em>Personalizar</em> na linha desejada.</p>
      </div>
      <div v-if="!group.loadingOccurrences" class="transactions-list scrollable">
        <IndividualClassificationCard
          v-for="(transacao, i) in group.transacoesDetalhadas"
          :key="transacao.transactionKey || i"
          :transaction="buildTransactionPayload(transacao, group)"
          :group="group"
          :format-currency="formatCurrency"
          @save="$emit('saveIndividual', $event)"
          @remove="$emit('removeIndividual', $event)"
        />
        <p
          v-if="!group.transacoesDetalhadas?.length"
          class="transactions-empty"
        >
          {{ group.occurrencesError || 'Nenhuma transação carregada para este grupo.' }}
        </p>
      </div>
    </div>
  </div>
</template>
