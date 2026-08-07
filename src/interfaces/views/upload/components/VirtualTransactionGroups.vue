<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { useVirtualizer } from '@tanstack/vue-virtual'

const props = defineProps<{
  groups: any[]
  side: 'positive' | 'negative'
  scrollToDescricao?: string | null
}>()

const parentRef = ref<HTMLElement | null>(null)

const virtualizer = useVirtualizer(
  computed(() => ({
    count: props.groups.length,
    getScrollElement: () => parentRef.value,
    estimateSize: () => 140,
    overscan: 6,
    measureElement:
      typeof window !== 'undefined' && navigator.userAgent.indexOf('Firefox') === -1
        ? (element) => element?.getBoundingClientRect().height
        : undefined,
  }))
)

const virtualItems = computed(() => virtualizer.value.getVirtualItems())

function measureRow(el: unknown) {
  if (!(el instanceof HTMLElement)) return
  // @tanstack/vue-virtual types use a generic element param that conflicts with Vue refs
  ;(virtualizer.value.measureElement as (node: Element) => void)(el)
}

watch(
  () => props.scrollToDescricao,
  (descricao) => {
    if (!descricao) return
    const index = props.groups.findIndex((group) => group.descricao === descricao)
    if (index < 0) return
    virtualizer.value.scrollToIndex(index, { align: 'center' })
  }
)

defineExpose({
  scrollToDescricao(descricao: string) {
    const index = props.groups.findIndex((group) => group.descricao === descricao)
    if (index < 0) return false
    virtualizer.value.scrollToIndex(index, { align: 'center' })
    return true
  },
})
</script>

<template>
  <div ref="parentRef" class="virtual-groups-list">
    <div
      v-if="groups.length === 0"
      class="clf-empty"
    >
      Nenhuma {{ side === 'positive' ? 'entrada' : 'saída' }} com os filtros atuais.
    </div>
    <div
      v-else
      :style="{ height: `${virtualizer.getTotalSize()}px`, position: 'relative', width: '100%' }"
    >
      <div
        v-for="virtualRow in virtualItems"
        :key="`${side}-${virtualRow.key}`"
        :data-index="virtualRow.index"
        :ref="measureRow"
        class="virtual-group-row"
        :style="{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          transform: `translateY(${virtualRow.start}px)`,
        }"
      >
        <slot :group="groups[virtualRow.index]" :index="virtualRow.index" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.virtual-groups-list {
  flex: 1;
  min-height: 280px;
  max-height: min(56vh, 640px);
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: thin;
  scrollbar-color: #f9cb28 #1a1a1a;
}

.virtual-group-row {
  padding-bottom: 0.65rem;
  box-sizing: border-box;
}
</style>
