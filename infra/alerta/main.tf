# Alerta de gasto, separado da VM: os custos aparecem com horas de atraso, então ele precisa continuar
# existindo depois que ela é destruída. Aplique uma vez só. É gratuito.

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
}

provider "aws" {
  profile = var.profile
  region  = "us-east-2"
}

variable "profile" {
  description = "Profile do AWS CLI"
  type        = string
  default     = "madereira"
}

variable "email" {
  description = "Quem recebe o alerta"
  type        = string
}

resource "aws_budgets_budget" "mensal" {
  name         = "madereira-mensal"
  budget_type  = "COST"
  limit_amount = "5"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  # Por padrão o orçamento desconta os créditos: o gasto apareceria zerado e o alerta nunca dispararia.
  cost_types {
    include_credit = false
    include_refund = false
  }

  # US$ 1 e US$ 5 de créditos no mês.
  dynamic "notification" {
    for_each = [1, 5]
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value
      threshold_type             = "ABSOLUTE_VALUE"
      notification_type          = "ACTUAL"
      subscriber_email_addresses = [var.email]
    }
  }
}
