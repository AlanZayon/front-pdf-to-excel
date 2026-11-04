<template>
    <div class="account-codes-page">
        <!-- Botão de Avançar no topo -->
        <button @click="confirmAdvance" class="advance-button">
            AVANÇAR
        </button>

        <!-- Cabeçalho da Página -->
        <div class="page-header">
            <h1>PLANO DE CONTAS</h1>
            <p class="page-subtitle">PERFIS E CÓDIGOS CONTÁBEIS DOS IMPOSTOS</p>
        </div>

        <!-- Loading State melhorado -->
        <div v-if="isLoading" class="loading-overlay">
            <div class="loading-container">
                <div class="loading-spinner">
                    <div class="spinner-circle"></div>
                    <div class="spinner-circle"></div>
                    <div class="spinner-circle"></div>
                    <div class="spinner-circle"></div>
                </div>
                <p class="loading-text">Carregando plano de contas...</p>
                <p class="loading-subtext">Isso pode levar alguns instantes</p>
            </div>
        </div>

        <!-- Seletor de perfis -->
        <div v-if="!isLoading" class="client-selector perfil-toolbar">
          <label for="perfil-select">Plano de contas:</label>
          <select id="perfil-select" v-model="selectedPerfilId" @change="onPerfilChange">
            <option v-for="perfil in perfis" :key="perfil.id" :value="perfil.id">
              {{ perfil.nome }}{{ perfil.isDefault ? ' (padrão)' : '' }}
            </option>
          </select>
          <button type="button" class="perfil-btn perfil-btn-new" @click="criarPerfil">Novo</button>
          <button type="button" class="perfil-btn" :disabled="!selectedPerfilId" @click="renomearPerfil">Renomear</button>
          <button type="button" class="perfil-btn" :disabled="!selectedPerfilId" @click="definirPadrao">Definir padrão</button>
          <button type="button" class="perfil-btn danger" :disabled="!selectedPerfilId || perfis.length <= 1" @click="removerPerfil">Excluir</button>
        </div>

        <TaxCodeEditor
            v-if="!isLoading"
            :tax-codes="taxCodes"
            :tax-types="taxTypes"
            :disabled="isSaving"
            @update:tax-codes="taxCodes = $event"
        />

        <section v-if="!isLoading" class="questor-config">
            <h2>Integração Questor SYN</h2>
            <p class="questor-subtitle">
                A integração Questor (plano, de/para, histórico e aprovação) é configurada por empresa em
                <strong>Clientes → Integração Questor</strong>. O download CSV Domínio continua nesta tela.
            </p>
            <p v-if="!questorConfig.synConfigured" class="questor-warn">
                Servidor sem credenciais SYN configuradas (env). O envio ficará indisponível até o admin configurar.
            </p>
            <p v-else class="questor-subtitle">
                SYN do servidor OK. Abra o cliente desejado e use o menu <em>Integração Questor</em> para habilitar,
                importar o plano e definir de/para.
            </p>
        </section>

        <!-- Ações da Página -->
        <div class="page-actions">
            <button @click="cancel" class="cancel-button" :disabled="isSaving || isLoading">
                CANCELAR
            </button>
            <button @click="saveAccountCodes" class="save-button" :disabled="isSaving || isLoading"
                :class="{ 'loading': isSaving }">
                <span v-if="!isSaving">SALVAR CÓDIGOS</span>
                <span v-else class="button-loading">
                    <svg class="spinner" viewBox="0 0 50 50">
                        <circle class="path" cx="25" cy="25" r="20" fill="none" stroke-width="5"></circle>
                    </svg>
                    SALVANDO...
                </span>
            </button>
        </div>

        <div v-if="showSkipWarning" class="skip-warning-overlay">
            <div class="skip-warning-dialog" role="dialog" aria-modal="true">
                <h3>Configuração incompleta</h3>
                <p>Sem códigos de imposto configurados, a conversão de PDFs pode falhar ou gerar CSV incompleto.</p>
                <div class="skip-warning-actions">
                    <button type="button" class="cancel-button" @click="showSkipWarning = false">Voltar e configurar</button>
                    <button type="button" class="save-button" @click="advanceWithoutSaving">Avançar mesmo assim</button>
                </div>
            </div>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { ref, computed, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { ImpostoService } from '../../infrastructure/services/ImpostoService';
import { PerfilService, type PerfilPlanoContas } from '../../infrastructure/services/PerfilService';
import { QuestorService, type QuestorConfig } from '../../infrastructure/services/QuestorService';
import { LoadImpostosCommand } from '../../application/commands/LoadImpostosCommand';
import { UpdateImpostosCommand } from '../../application/commands/UpdateImpostosCommand';
import type { TaxCodes } from '../../application/interfaces/TaxCodes';
import type { ImpostoDto } from '../../application/dtos/ImpostoDto';
import { useAuthStore } from '../../stores/authStore'
import TaxCodeEditor from '../ui/TaxCodeEditor.vue'
import { LINKED_TAXES } from '../../shared/composables/useTaxCodeLinkage';
import { notifyError, notifySuccess } from '../../shared/composables/useToast';

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore()

onMounted(async () => {
    authStore.markPageReady()
    await Promise.all([loadPerfis(), loadQuestorConfig()])
    const queryPerfilId = Number(route.query.perfilId)
    if (Number.isFinite(queryPerfilId) && perfis.value.some((p) => p.id === queryPerfilId)) {
        selectedPerfilId.value = queryPerfilId
    } else {
        selectedPerfilId.value = perfis.value.find((p) => p.isDefault)?.id ?? perfis.value[0]?.id ?? null
    }
    await loadTaxCodes();
})

// Dados reativos
const taxCodes = ref<TaxCodes>({});
const originalTaxCodes = ref<TaxCodes>({});
const taxTypes = ref<ImpostoDto[]>([]);
const isSaving = ref(false);
const isLoading = ref(true);
const showSkipWarning = ref(false);
const perfis = ref<PerfilPlanoContas[]>([]);
const selectedPerfilId = ref<number | null>(null);
const questorConfig = ref<QuestorConfig>({
    cnpjContabilidade: '',
    codigoHistoricoPadrao: '1',
    usarPrefixoQ: false,
    envioAutomatico: false,
    synConfigured: false,
});

async function loadQuestorConfig() {
    try {
        questorConfig.value = await QuestorService.getConfig()
    } catch {
        // mantém defaults
    }
}

const selectedPerfil = computed(() => perfis.value.find((p) => p.id === selectedPerfilId.value) ?? null);

const onPerfilChange = async () => {
    await loadTaxCodes();
};

const loadPerfis = async () => {
    try {
        perfis.value = await PerfilService.list();
    } catch {
        perfis.value = [];
    }
};

const criarPerfil = async () => {
    const nome = window.prompt('Nome do novo perfil:')
    if (!nome?.trim()) return
    try {
        const criado = await PerfilService.create(nome.trim(), selectedPerfilId.value)
        await loadPerfis()
        selectedPerfilId.value = criado.id
        await loadTaxCodes()
        notifySuccess('Perfil criado.')
    } catch (error) {
        notifyError(error instanceof Error ? error.message : 'Erro ao criar perfil')
    }
}

const renomearPerfil = async () => {
    if (!selectedPerfilId.value || !selectedPerfil.value) return
    const nome = window.prompt('Novo nome do perfil:', selectedPerfil.value.nome)
    if (!nome?.trim()) return
    try {
        await PerfilService.update(selectedPerfilId.value, {
            nome: nome.trim(),
        })
        await loadPerfis()
        notifySuccess('Perfil renomeado.')
    } catch (error) {
        notifyError(error instanceof Error ? error.message : 'Erro ao renomear perfil')
    }
}

const definirPadrao = async () => {
    if (!selectedPerfilId.value || !selectedPerfil.value) return
    try {
        await PerfilService.update(selectedPerfilId.value, {
            nome: selectedPerfil.value.nome,
            isDefault: true,
        })
        await loadPerfis()
        notifySuccess('Perfil definido como padrão.')
    } catch (error) {
        notifyError(error instanceof Error ? error.message : 'Erro ao definir padrão')
    }
}

const removerPerfil = async () => {
    if (!selectedPerfilId.value) return
    if (!window.confirm('Excluir este perfil? Os códigos associados serão removidos.')) return
    try {
        await PerfilService.remove(selectedPerfilId.value)
        await loadPerfis()
        selectedPerfilId.value = perfis.value.find((p) => p.isDefault)?.id ?? perfis.value[0]?.id ?? null
        await loadTaxCodes()
        notifySuccess('Perfil removido.')
    } catch (error: any) {
        notifyError(error?.response?.data ?? error?.message ?? 'Erro ao remover perfil')
    }
}

const confirmAdvance = () => {
    const hasConfiguredCodes = Object.values(taxCodes.value).some(
        (codes) =>
            (codes.debito ?? '').trim() !== '' &&
            codes.debito !== '_' &&
            (codes.credito ?? '').trim() !== '' &&
            codes.credito !== '_'
    );
    if (!hasConfiguredCodes) {
        showSkipWarning.value = true;
        return;
    }
    router.push('/');
};

const advanceWithoutSaving = () => {
    showSkipWarning.value = false;
    router.push('/');
};

const loadTaxCodes = async () => {
    try {
        isLoading.value = true;
        const command = LoadImpostosCommand.create();
        const result = await ImpostoService.loadImpostos(command, selectedPerfilId.value);

        if (!result.success) {
            throw new Error(result.message);
        }

        if (result.data) {
            taxTypes.value = result.data.impostos.filter(imposto => imposto.Code);

            const codes: TaxCodes = {};
            result.data.impostos.forEach(imposto => {
                if (imposto.Code) {
                    codes[imposto.Code] = {
                        debito: imposto.codigoDebito?.codigo || '_',
                        credito: imposto.codigoCredito?.codigo || '_'
                    };
                }
            });

            // Garante que IRRF tenha o mesmo código que INSS
            if (codes[LINKED_TAXES.INSS] && codes[LINKED_TAXES.IRRF]) {
                codes[LINKED_TAXES.IRRF] = {
                    debito: codes[LINKED_TAXES.INSS].debito,
                    credito: codes[LINKED_TAXES.INSS].credito
                };
            }

            taxCodes.value = codes;
            originalTaxCodes.value = JSON.parse(JSON.stringify(codes));
        }

    } catch (error) {
        console.error('Erro ao carregar códigos:', error);
        notifyError(error instanceof Error ? error.message : 'Erro ao carregar os códigos');
    } finally {
        isLoading.value = false;
    }
};

// Prepara os dados para envio ao backend - ENVIA AMBOS COM MESMO CÓDIGO
const prepareChangesForSave = () => {
    const changes: any[] = [];
    
    // Primeiro, processa todos os impostos exceto IRRF
    taxTypes.value.forEach(imposto => {
        if (!imposto.Code) return;
        
        // Pula IRRF por enquanto (vamos adicionar depois com o código do INSS)
        if (imposto.Code === LINKED_TAXES.IRRF) return;
        
        // Para os outros impostos (incluindo INSS), adiciona normalmente
        changes.push({
            ...imposto,
            codigoDebito: { codigo: taxCodes.value[imposto.Code]?.debito || '_' },
            codigoCredito: { codigo: taxCodes.value[imposto.Code]?.credito || '_' }
        });
    });
    
    // Agora adiciona o IRRF com o MESMO código do INSS
    const irrfTax = taxTypes.value.find(t => t.Code === LINKED_TAXES.IRRF);
    const inssCode = taxCodes.value[LINKED_TAXES.INSS];
    
    if (irrfTax && inssCode) {
        changes.push({
            ...irrfTax,
            codigoDebito: { codigo: inssCode.debito },
            codigoCredito: { codigo: inssCode.credito }
        });
    }
    
    return changes;
};

// Salva as alterações no backend
const saveAccountCodes = async () => {
    isSaving.value = true;
    try {
        const allChanges = prepareChangesForSave();
        
        // Filtra apenas os impostos que foram realmente modificados
        const modifiedChanges = allChanges.filter(change => {
            const original = originalTaxCodes.value[change.Code];
            // Se não tinha original, considera como modificado
            if (!original) return true;
            
            return (
                change.codigoDebito.codigo !== original.debito ||
                change.codigoCredito.codigo !== original.credito
            );
        });

        if (modifiedChanges.length === 0) {
            notifyError('Nenhuma alteração para salvar.');
            router.push('/');
            return;
        }

        console.log('Enviando alterações:', modifiedChanges); // Para debug

        const command = UpdateImpostosCommand.create(modifiedChanges);
        const result = await ImpostoService.updateImpostos(command, selectedPerfilId.value);

        if (!result.success) {
            throw new Error(result.message);
        }

        // Atualiza os valores originais
        modifiedChanges.forEach(change => {
            if (change.Code) {
                originalTaxCodes.value[change.Code] = {
                    debito: change.codigoDebito.codigo,
                    credito: change.codigoCredito.codigo
                };
            }
        });

        notifySuccess('Códigos salvos com sucesso!');
        router.push('/');

    } catch (error) {
        console.error('Erro ao salvar códigos:', error);
        notifyError(error instanceof Error ? error.message : 'Erro desconhecido ao salvar');
    } finally {
        isSaving.value = false;
    }
};

const cancel = () => {
    router.push('/');
};
</script>
<style scoped>
/* Estilos base */
.account-codes-page {
    margin: 0;
    padding: 2rem;
    background: #1a1a1a;
    position: relative;
    min-height: 100vh;
    width: 100%;
    box-sizing: border-box;
}

.client-selector {
    margin-bottom: 1.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-width: 420px;
}

.perfil-toolbar {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    max-width: 100%;
    gap: 0.75rem;
}

.perfil-btn {
    padding: 0.45rem 0.75rem;
    border-radius: 4px;
    border: 1px solid #444;
    background: #1a1a1a;
    color: #eee;
    cursor: pointer;
    font-size: 0.8rem;
}

.perfil-btn-new {
    background: #4CAF50;
    border-color: #4CAF50;
    color: #fff;
    font-weight: 600;
}

.perfil-btn-new:hover {
    background: #43a047;
    border-color: #43a047;
}

.perfil-btn.danger {
    border-color: #a33;
    color: #ff8a80;
}

.client-selector label {
    color: #f9cb28;
    font-weight: 600;
    text-transform: uppercase;
    font-size: 0.85rem;
}

.client-selector select {
    padding: 0.75rem;
    border-radius: 4px;
    border: 1px solid #444;
    background: #111;
    color: #fff;
}

/* Botão de Avançar */
.advance-button {
    position: absolute;
    top: 1rem;
    right: 1rem;
    padding: 0.5rem 1rem;
    background: transparent;
    border: 1px solid #4CAF50;
    border-radius: 4px;
    color: #4CAF50;
    font-weight: 600;
    font-size: 0.8rem;
    text-transform: uppercase;
    cursor: pointer;
    transition: all 0.3s ease;
    z-index: 10;
}

.advance-button:hover {
    background: rgba(76, 175, 80, 0.1);
    transform: translateY(-1px);
}

/* Cabeçalho */
.page-header {
    max-width: 1040px;
    margin: 0 auto 2rem;
    text-align: center;
    padding: 1rem 1rem 1.25rem;
    border-bottom: 1px solid #333;
    background: linear-gradient(180deg, rgba(249, 203, 40, 0.08), rgba(249, 203, 40, 0.02));
    border-radius: 16px 16px 0 0;
    box-sizing: border-box;
}

.page-header h1 {
    color: #f9cb28;
    font-family: 'Bebas Neue', sans-serif;
    letter-spacing: 2px;
    font-size: 2.2rem;
    margin: 0;
    text-transform: uppercase;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
}

.page-subtitle {
    color: #aaa;
    font-size: 0.9rem;
    margin-top: 0.5rem;
}

/* Loading State Melhorado */
.loading-overlay {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(26, 26, 26, 0.95);
    display: flex;
    justify-content: center;
    align-items: center;
    z-index: 100;
    backdrop-filter: blur(5px);
}

.loading-container {
    text-align: center;
    max-width: 300px;
}

.loading-spinner {
    display: flex;
    justify-content: center;
    margin-bottom: 1.5rem;
}

.spinner-circle {
    width: 12px;
    height: 12px;
    margin: 0 4px;
    background-color: #f9cb28;
    border-radius: 50%;
    display: inline-block;
    animation: bounce 1.4s infinite ease-in-out both;
}

.spinner-circle:nth-child(1) {
    animation-delay: -0.32s;
}

.spinner-circle:nth-child(2) {
    animation-delay: -0.16s;
}

.spinner-circle:nth-child(3) {
    animation-delay: -0.08s;
}

@keyframes bounce {
    0%, 80%, 100% {
        transform: scale(0.8);
        opacity: 0.5;
    }
    40% {
        transform: scale(1);
        opacity: 1;
    }
}

.loading-text {
    color: #f9cb28;
    font-size: 1.2rem;
    font-weight: 600;
    margin-bottom: 0.5rem;
}

.loading-subtext {
    color: #aaa;
    font-size: 0.9rem;
}

/* Seção de códigos fiscais */
.tax-codes-section {
    max-width: 1040px;
    margin: 2rem auto 0;
    background: rgba(24, 24, 24, 0.96);
    border: 1px solid rgba(249, 203, 40, 0.12);
    border-radius: 0 0 18px 18px;
    padding: 1.25rem 1.25rem 0.75rem;
    box-shadow: 0 18px 40px rgba(0, 0, 0, 0.22);
    box-sizing: border-box;
    overflow: hidden;
}

.section-header {
    margin-bottom: 1rem;
}

.account-types-header {
    display: grid;
    grid-template-columns: minmax(150px, 210px) minmax(0, 220px);
    justify-content: space-between;
    width: 100%;
    margin-bottom: 0.35rem;
    padding: 0 0 0.9rem;
    border-bottom: 1px solid rgba(249, 203, 40, 0.14);
    column-gap: 1.25rem;
    align-items: center;
}

.tax-label-spacer {
    color: #aaa;
    font-weight: 600;
    font-size: 0.8rem;
    letter-spacing: 0.08em;
}

.account-types {
    display: flex;
    gap: 0.75rem;
    justify-content: flex-start;
}

.account-type-label {
    color: #aaa;
    font-size: 0.8rem;
    width: 96px;
    text-align: center;
    display: inline-block;
    font-weight: 600;
    letter-spacing: 0.08em;
}

/* Linhas de códigos fiscais */
.tax-code-row {
    display: grid;
    grid-template-columns: minmax(150px, 210px) minmax(0, 220px);
    justify-content: space-between;
    align-items: center;
    margin-bottom: 0.65rem;
    padding: 0.85rem 0.75rem;
    border: 1px solid rgba(255, 255, 255, 0.04);
    border-radius: 12px;
    background: linear-gradient(90deg, rgba(255, 255, 255, 0.03), rgba(255, 255, 255, 0.01));
    width: 100%;
    column-gap: 1.25rem;
    transition: border-color 0.2s ease, transform 0.2s ease, background 0.2s ease;
    box-sizing: border-box;
}

.tax-code-row:hover {
    border-color: rgba(249, 203, 40, 0.18);
    background: linear-gradient(90deg, rgba(249, 203, 40, 0.06), rgba(255, 255, 255, 0.02));
    transform: translateY(-1px);
}

.tax-code-row:last-child {
    border-bottom: none;
}

.tax-label {
    color: #ddd;
    font-weight: 600;
    font-size: 0.9rem;
    padding-left: 4px;
    display: flex;
    align-items: center;
    gap: 0.45rem;
    line-height: 1.25;
}

.account-inputs {
    display: flex;
    gap: 0.75rem;
    justify-content: flex-start;
    align-items: center;
    min-width: 0;
}

.tax-input {
    width: 96px;
    padding: 0.65rem 0.5rem;
    background: rgba(30, 30, 30, 0.7);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 10px;
    color: #fff;
    font-family: 'Montserrat', sans-serif;
    transition: all 0.15s ease;
    text-align: center;
    font-weight: 600;
    box-sizing: border-box;
    max-width: 100%;
}

.tax-input:focus {
    outline: none;
    border-color: #f9cb28;
    box-shadow: 0 0 0 2px rgba(249, 203, 40, 0.2);
    background: rgba(40, 40, 40, 0.95);
}

.tax-input::-webkit-inner-spin-button,
.tax-input::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
}

.questor-config {
    max-width: 1040px;
    margin: 2rem auto 0;
    padding: 1.25rem 1.5rem;
    border: 1px solid rgba(249, 203, 40, 0.18);
    border-radius: 12px;
    background: rgba(20, 20, 20, 0.55);
    box-sizing: border-box;
}

.questor-config h2 {
    margin: 0 0 0.35rem;
    font-size: 1.05rem;
    letter-spacing: 0.04em;
    color: #f9cb28;
}

.questor-subtitle {
    margin: 0 0 1rem;
    color: #aaa;
    font-size: 0.85rem;
}

.questor-warn {
    margin: 0 0 1rem;
    color: #ffb347;
    font-size: 0.85rem;
}

.questor-fields {
    display: grid;
    gap: 0.85rem;
    margin-bottom: 1rem;
}

.questor-fields label {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    font-size: 0.8rem;
    color: #ccc;
}

.questor-fields input[type='text'] {
    padding: 0.65rem 0.75rem;
    background: rgba(30, 30, 30, 0.7);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 8px;
    color: #fff;
    font-family: 'Montserrat', sans-serif;
}

.questor-check {
    flex-direction: row !important;
    align-items: center;
    gap: 0.5rem !important;
}

/* Ações da página */
.page-actions {
    display: flex;
    justify-content: center;
    max-width: 1040px;
    margin: 2rem auto 0;
    padding-top: 1.5rem;
    border-top: 1px solid rgba(249, 203, 40, 0.12);
    gap: 1rem;
    box-sizing: border-box;
}

.linked-badge {
    font-size: 0.75rem;
    color: #aaa;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
}

.cancel-button {
    padding: 0.85rem 2rem;
    background: transparent;
    border: 1px solid #f9cb28;
    border-radius: 4px;
    color: #f9cb28;
    font-weight: 700;
    font-size: 0.95rem;
    text-transform: uppercase;
    letter-spacing: 1px;
    cursor: pointer;
    transition: all 0.3s ease;
    position: relative;
    overflow: hidden;
    min-width: 200px;
}

.cancel-button:hover:not(:disabled) {
    background: rgba(249, 203, 40, 0.1);
    transform: translateY(-2px);
}

.cancel-button:disabled {
    opacity: 0.7;
    cursor: not-allowed;
}

.save-button {
    padding: 0.85rem 2rem;
    background: linear-gradient(to right, #f9cb28, #ff8a00);
    border: none;
    border-radius: 4px;
    color: #1a1a1a;
    font-weight: 700;
    font-size: 0.95rem;
    text-transform: uppercase;
    letter-spacing: 1px;
    cursor: pointer;
    transition: all 0.3s ease;
    position: relative;
    overflow: hidden;
    min-width: 200px;
}

.save-button:hover:not(:disabled) {
    transform: translateY(-2px);
    box-shadow: 0 5px 15px rgba(249, 203, 40, 0.3);
}

.save-button:disabled {
    opacity: 0.7;
    cursor: not-allowed;
}

.save-button.loading {
    color: transparent;
}

/* Loading */
.button-loading {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
}

.spinner {
    animation: rotate 2s linear infinite;
    width: 20px;
    height: 20px;
}

.spinner .path {
    stroke: #1a1a1a;
    stroke-linecap: round;
    animation: dash 1.5s ease-in-out infinite;
}

/* Animações */
@keyframes rotate {
    100% {
        transform: rotate(360deg);
    }
}

@keyframes dash {
    0% {
        stroke-dasharray: 1, 150;
        stroke-dashoffset: 0;
    }

    50% {
        stroke-dasharray: 90, 150;
        stroke-dashoffset: -35;
    }

    100% {
        stroke-dasharray: 90, 150;
        stroke-dashoffset: -124;
    }
}

/* Responsividade */
@media (max-width: 768px) {
    .account-codes-page {
        padding: 1rem;
    }

    .advance-button {
        top: 0.5rem;
        right: 0.5rem;
        padding: 0.3rem 0.7rem;
        font-size: 0.7rem;
    }

    .tax-code-row {
        grid-template-columns: 1fr;
        align-items: flex-start;
        gap: 0.5rem;
        padding: 0.85rem;
    }

    .tax-label {
        width: 100%;
        margin-bottom: 0.5rem;
    }

    .account-inputs {
        width: 100%;
        justify-content: flex-start;
        gap: 0.75rem;
    }

    .tax-input {
        width: calc(50% - 0.375rem);
    }

    .account-types-header {
        display: none;
    }

    .account-types {
        display: none;
    }

    .page-actions {
        flex-direction: column;
    }
    
    .cancel-button,
    .save-button {
        width: 100%;
    }
    
    .loading-text {
        font-size: 1rem;
    }
    
    .loading-subtext {
        font-size: 0.8rem;
    }
}

.skip-warning-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.8);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    padding: 1rem;
}

.skip-warning-dialog {
    background: #1a1a1a;
    border: 1px solid #333;
    border-radius: 8px;
    padding: 1.5rem;
    max-width: 420px;
    color: #ddd;
}

.skip-warning-dialog h3 {
    margin: 0 0 0.75rem;
    color: #fff;
}

.skip-warning-actions {
    display: flex;
    gap: 0.75rem;
    margin-top: 1rem;
    flex-wrap: wrap;
}
</style>
