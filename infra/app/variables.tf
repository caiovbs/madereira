variable "profile" {
  description = "Profile do AWS CLI"
  type        = string
  default     = "madereira"
}

variable "meu_ip" {
  description = "Seu IP público, no formato 203.0.113.10/32. Só ele acessa o app."
  type        = string
  validation {
    condition     = can(cidrnetmask(var.meu_ip)) && endswith(var.meu_ip, "/32")
    error_message = "Use um único IPv4 seguido de /32, por exemplo 203.0.113.10/32."
  }
}

variable "auth_user" {
  description = "Usuário do login (gere com backend/scripts/gerar-login.mjs)"
  type        = string
  validation {
    condition     = can(regex("^[A-Za-z0-9._-]+$", var.auth_user))
    error_message = "Use só letras, números, ponto, hífen e sublinhado."
  }
}

variable "auth_password_hash" {
  description = "Hash da senha do login (gere com backend/scripts/gerar-login.mjs)"
  type        = string
  sensitive   = true
  validation {
    condition     = can(regex("^scrypt:[0-9a-f]{32}:[0-9a-f]{64}$", var.auth_password_hash))
    error_message = "Hash inválido. Gere com: node backend/scripts/gerar-login.mjs."
  }
}

variable "imagem_tag" {
  description = "Tag das imagens no GHCR: latest ou sha-<commit>"
  type        = string
  default     = "latest"
  validation {
    condition     = can(regex("^(latest|sha-[0-9a-f]{40})$", var.imagem_tag))
    error_message = "Use latest ou sha- seguido do commit completo."
  }
}

variable "horas_ligada" {
  description = "Depois deste tempo ligada, a VM se desliga e é apagada"
  type        = number
  default     = 4
  validation {
    condition     = var.horas_ligada >= 1 && var.horas_ligada <= 12 && floor(var.horas_ligada) == var.horas_ligada
    error_message = "Use um número inteiro de 1 a 12."
  }
}
