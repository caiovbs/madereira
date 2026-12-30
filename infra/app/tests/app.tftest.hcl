# Roda sem conta nem credencial: a AWS é simulada.
mock_provider "aws" {}

variables {
  meu_ip             = "203.0.113.10/32"
  auth_user          = "teste"
  auth_password_hash = "scrypt:00000000000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000"
}

run "so_o_usuario_acessa_e_so_a_porta_80" {
  command = plan
  assert {
    condition     = aws_vpc_security_group_ingress_rule.http.cidr_ipv4 == "203.0.113.10/32"
    error_message = "O app deve aceitar só o IP informado."
  }
  assert {
    condition     = aws_vpc_security_group_ingress_rule.http.from_port == 80 && aws_vpc_security_group_ingress_rule.http.to_port == 80
    error_message = "Só a porta 80 pode ficar aberta."
  }
}

run "nao_gasta_alem_do_previsto" {
  command = plan
  assert {
    condition     = aws_instance.app.instance_type == "t3.micro" && aws_instance.app.credit_specification[0].cpu_credits == "standard"
    error_message = "A VM deve ser t3.micro, sem cobrança por picos de CPU."
  }
  assert {
    condition     = aws_instance.app.instance_initiated_shutdown_behavior == "terminate" && aws_instance.app.root_block_device[0].delete_on_termination
    error_message = "Ao se desligar, a VM deve ser apagada com o disco."
  }
  assert {
    condition     = aws_instance.app.root_block_device[0].volume_size == 10 && aws_instance.app.root_block_device[0].volume_type == "gp3"
    error_message = "O disco deve ser gp3 de 10 GB."
  }
  assert {
    condition     = strcontains(nonsensitive(aws_instance.app.user_data), "OnBootSec=4h")
    error_message = "O desligamento automático deve vir ligado."
  }
  assert {
    condition     = length(nonsensitive(aws_instance.app.user_data)) < 16384
    error_message = "O user_data passa do limite de 16 KB da AWS."
  }
}

run "recusa_acesso_aberto" {
  command = plan
  variables {
    meu_ip = "0.0.0.0/0"
  }
  expect_failures = [var.meu_ip]
}

run "recusa_senha_no_lugar_do_hash" {
  command = plan
  variables {
    auth_password_hash = "minha-senha"
  }
  expect_failures = [var.auth_password_hash]
}
