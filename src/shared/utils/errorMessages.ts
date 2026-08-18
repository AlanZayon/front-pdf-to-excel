import axios from 'axios'

const PDF_EMPTY_PATTERNS = [
  'nenhum dado para gerar',
  'nenhum pagamento',
  'nenhum dado',
]

export function mapJobFailureMessage(message?: string): string {
  if (!message?.trim()) return 'Erro ao processar arquivo'
  const lower = message.toLowerCase()
  if (PDF_EMPTY_PATTERNS.some((p) => lower.includes(p))) {
    return 'Nenhum pagamento encontrado neste PDF. Verifique se é um DARF/DAS válido.'
  }
  if (lower.includes('transactions.ndjson') || lower.includes('file not found')) {
    return 'Não foi possível localizar o extrato para finalizar. Envie o OFX novamente.'
  }
  return message
}

export function mapApiErrorToUserMessage(error: unknown, fallback = 'Ocorreu um erro inesperado'): string {
  if (!axios.isAxiosError(error)) {
    return error instanceof Error ? error.message : fallback
  }

  const status = error.response?.status
  const data = error.response?.data as Record<string, unknown> | string | undefined

  if (status === 429) {
    return 'Muitas tentativas. Aguarde 1 minuto e tente novamente.'
  }

  if (status === 401) {
    return 'Sessão expirada. Faça login novamente.'
  }

  let rawMessage = ''
  if (typeof data === 'string' && data.trim()) {
    rawMessage = data
  } else if (data && typeof data === 'object') {
    if (typeof data.message === 'string') rawMessage = data.message
    else if (typeof data.title === 'string') rawMessage = data.title
  }

  const lower = rawMessage.toLowerCase()
  if (PDF_EMPTY_PATTERNS.some((p) => lower.includes(p))) {
    return 'Nenhum pagamento encontrado neste PDF. Verifique se é um DARF/DAS válido.'
  }

  if (lower.includes('100 mb') || lower.includes('tamanho máximo')) {
    return rawMessage || 'Arquivo excede o tamanho máximo permitido (100 MB).'
  }

  if (rawMessage.trim()) return rawMessage
  return fallback
}

const IDENTITY_ERROR_MESSAGES: Record<string, string> = {
  DuplicateUserName: 'Este e-mail já está em uso.',
  DuplicateEmail: 'Este e-mail já está em uso.',
  InvalidEmail: 'E-mail inválido.',
  InvalidUserName: 'E-mail inválido.',
  PasswordTooShort: 'A senha deve ter pelo menos 8 caracteres.',
  PasswordRequiresDigit: 'A senha deve conter pelo menos 1 número.',
  PasswordRequiresLower: 'A senha deve conter pelo menos 1 letra minúscula.',
  PasswordRequiresUpper: 'A senha deve conter pelo menos 1 letra maiúscula.',
  PasswordRequiresNonAlphanumeric: 'A senha deve conter pelo menos 1 caractere especial.',
  PasswordRequiresUniqueChars: 'A senha deve ter caracteres distintos suficientes.',
  PasswordMismatch: 'As senhas não coincidem.',
  InvalidCredentials: 'E-mail ou senha incorretos.',
  EmailNotFound: 'E-mail não encontrado.',
  InvalidPassword: 'Senha incorreta.',
}

function isPortuguese(text: string): boolean {
  return /[áàâãéêíóôõúç]|já |não |senha|e-mail|caractere/i.test(text)
}

export function mapIdentityErrorMessage(code: string, description?: string): string {
  const mapped = IDENTITY_ERROR_MESSAGES[code]
  if (mapped) return mapped
  if (description?.trim() && isPortuguese(description)) return description.trim()
  if (description?.trim()) return description.trim()
  return 'Não foi possível concluir a operação.'
}

export function firstApiErrorDescription(errors?: Record<string, string[]>): string | undefined {
  if (!errors) return undefined
  for (const [code, messages] of Object.entries(errors)) {
    if (messages?.[0]) return mapIdentityErrorMessage(code, messages[0])
  }
  return undefined
}

export function mapRegisterApiErrors(errors?: Record<string, string[]>): {
  name?: string
  email?: string
  password?: string
  confirmPassword?: string
  general?: string
} {
  const mapped: {
    name?: string
    email?: string
    password?: string
    confirmPassword?: string
    general?: string
  } = {}

  if (!errors) return mapped

  const unmapped: string[] = []

  for (const [code, messages] of Object.entries(errors)) {
    const text = mapIdentityErrorMessage(code, messages?.[0])
    const lower = code.toLowerCase()

    if (
      lower.includes('email') ||
      lower.includes('username') ||
      code === 'DuplicateUserName' ||
      code === 'DuplicateEmail'
    ) {
      mapped.email = mapped.email ? `${mapped.email} ${text}` : text
    } else if (lower.includes('fullname') || (lower.includes('name') && !lower.includes('username'))) {
      mapped.name = mapped.name ? `${mapped.name} ${text}` : text
    } else if (lower.includes('mismatch') || lower.includes('confirmpassword')) {
      mapped.confirmPassword = mapped.confirmPassword ? `${mapped.confirmPassword} ${text}` : text
    } else if (lower.includes('password')) {
      mapped.password = mapped.password ? `${mapped.password} ${text}` : text
    } else {
      unmapped.push(text)
    }
  }

  if (unmapped.length) {
    mapped.general = unmapped.join(' ')
  }

  return mapped
}
