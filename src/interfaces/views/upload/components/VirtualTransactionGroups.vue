<script lang="ts" setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useVirtualizer } from '@tanstack/vue-virtual'

const props = defineProps<{
  groups: any[]
  side: 'positive' | 'negative'
  expandedGroupIds?: Record<string, boolean>
  scrollToDescricao?: string | null
  /** When true, list grows to fill the modal instead of capping at ~56vh. */
  fillViewport?: boolean
}>()

const parentRef = ref<HTMLElement | null>(null)

/** Initial guess only — real collapsed height comes from ResizeObserver. */
const COLLAPSED_FALLBACK = 168
const COLLAPSED_MIN = 120
/**
 * Expanded height is independent of collapsed measurement.
 * (Shrinking this with the collapsed fallback made the bottom tuck under the next card.)
 */
const EXPANDED_SIZE = 654

function groupId(group: any) {
  return String(group?.key || `${group?.descricao || ''}|${group?.tipo || ''}`)
}

function isExpanded(group: any) {
  if (!group) return false
  const id = groupId(group)
  if (props.expandedGroupIds && Object.prototype.hasOwnProperty.call(props.expandedGroupIds, id)) {
    return !!props.expandedGroupIds[id]
  }
  return !!group.expanded
}

function estimateGroupSize(index: number) {
  return isExpanded(props.groups[index]) ? EXPANDED_SIZE : COLLAPSED_FALLBACK
}

/** Always include index — duplicate description keys must not collide. */
function itemKey(index: number) {
  const group = props.groups[index]
  return `${group?.key || group?.descricao || 'g'}|${group?.tipo || ''}|${index}`
}

const expandedSignature = computed(() =>
  Object.entries(props.expandedGroupIds || {})
    .filter(([, v]) => v)
    .map(([k]) => k)
    .sort()
    .join('|')
)

const virtualizer = useVirtualizer(
  computed(() => ({
    count: props.groups.length,
    getScrollElement: () => parentRef.value,
    estimateSize: estimateGroupSize,
    getItemKey: itemKey,
    overscan: 5,
    useAnimationFrameWithResizeObserver: true,
    // Collapsed: use real DOM height (do not floor to fallback — that created huge gaps).
    // Expanded: lock to EXPANDED_SIZE (inner list scrolls).
    measureElement: (
      element: Element,
      entry: ResizeObserverEntry | undefined,
      instance: { indexFromElement: (el: Element) => number }
    ) => {
      const index = instance.indexFromElement(element)
      if (isExpanded(props.groups[index])) return EXPANDED_SIZE

      if (entry?.borderBoxSize?.[0]) {
        return Math.max(COLLAPSED_MIN, Math.round(entry.borderBoxSize[0].blockSize))
      }
      const h = (element as HTMLElement).offsetHeight
      return Math.max(COLLAPSED_MIN, h || COLLAPSED_FALLBACK)
    },
  }))
)

const virtualItems = computed(() => virtualizer.value.getVirtualItems())

function bindMeasureEl(el: unknown) {
  ;(virtualizer.value.measureElement as (node: Element | null) => void)(
    el instanceof HTMLElement ? el : null
  )
}

function measureCollapsedRow(index: number) {
  const root = parentRef.value
  if (!root) return COLLAPSED_FALLBACK
  const el = root.querySelector(`[data-index="${index}"]`) as HTMLElement | null
  if (!el) return COLLAPSED_FALLBACK
  return Math.max(COLLAPSED_MIN, el.offsetHeight || COLLAPSED_FALLBACK)
}

async function syncAfterExpandChange() {
  await nextTick()
  const v = virtualizer.value
  for (const row of v.getVirtualItems()) {
    if (isExpanded(props.groups[row.index])) {
      v.resizeItem(row.index, EXPANDED_SIZE)
    } else {
      v.resizeItem(row.index, measureCollapsedRow(row.index))
    }
  }
  await nextTick()
  requestAnimationFrame(() => {
    for (const row of v.getVirtualItems()) {
      if (isExpanded(props.groups[row.index])) {
        v.resizeItem(row.index, EXPANDED_SIZE)
      } else {
        v.resizeItem(row.index, measureCollapsedRow(row.index))
      }
    }
  })
}

watch(expandedSignature, () => {
  void syncAfterExpandChange()
})

watch(
  () => props.groups.length,
  async () => {
    await nextTick()
    // Full reset when the list identity/length changes (filter, new OFX, etc.).
    virtualizer.value.measure()
  }
)

watch(
  () => props.fillViewport,
  async () => {
    await nextTick()
    virtualizer.value.measure()
    void syncAfterExpandChange()
  }
)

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
  remasure: syncAfterExpandChange,
  scrollToDescricao(descricao: string) {
    const index = props.groups.findIndex((group) => group.descricao === descricao)
    if (index < 0) return false
    virtualizer.value.scrollToIndex(index, { align: 'center' })
    void syncAfterExpandChange()
    return true
  },
})
</script>

<template>
  <div
    ref="parentRef"
    class="virtual-groups-list"
    :class="{ 'fill-viewport': fillViewport }"
  >
    <div
      v-if="groups.length === 0"
      class="clf-empty"
    >
      Nenhuma {{ side === 'positive' ? 'entrada' : 'saída' }} com os filtros atuais.
    </div>
    <div
      v-else
      class="virtual-groups-canvas"
      :style="{ height: `${virtualizer.getTotalSize()}px` }"
    >
      <div
        v-for="virtualRow in virtualItems"
        :key="`${side}-${virtualRow.key}`"
        :data-index="virtualRow.index"
        :data-expanded="isExpanded(groups[virtualRow.index]) ? '1' : '0'"
        :ref="bindMeasureEl"
        class="virtual-group-row"
        :class="{ expanded: isExpanded(groups[virtualRow.index]) }"
        :style="{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          transform: `translateY(${virtualRow.start}px)`,
          ...(isExpanded(groups[virtualRow.index]) ? { height: `${EXPANDED_SIZE}px`, overflow: 'hidden' } : {}),
        }"
      >
        <slot :group="groups[virtualRow.index]" :index="virtualRow.index" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.virtual-groups-list {
  flex: 1 1 auto;
  min-height: 0;
  /* Cap by parent flex area, not viewport — avoids growing under the modal footer */
  max-height: none;
  height: auto;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: thin;
  scrollbar-color: #f9cb28 #1a1a1a;
}

.virtual-groups-list.fill-viewport {
  min-height: 0;
  max-height: none;
  flex: 1 1 auto;
}

.virtual-groups-canvas {
  position: relative;
  width: 100%;
}

.virtual-group-row {
  padding-bottom: 0.55rem;
  box-sizing: border-box;
  overflow: visible;
}

.virtual-group-row.expanded :deep(.transactions-details) {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.virtual-group-row.expanded :deep(.transactions-list.scrollable) {
  flex: 1;
  min-height: 0;
  max-height: 360px;
}
</style>
