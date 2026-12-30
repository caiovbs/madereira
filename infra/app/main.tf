# Uma VM pequena que se monta sozinha e sobe o app. Feita para ser criada e destruída a cada uso.
# O alerta de gasto fica em ../alerta, para não ser apagado junto.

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
  region  = "us-east-2" # única região liberada para o projeto
  default_tags {
    tags = { Projeto = "madereira" }
  }
}

# ---------- Rede ----------

resource "aws_vpc" "app" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true
  tags                 = { Name = "madereira" }
}

resource "aws_internet_gateway" "app" {
  vpc_id = aws_vpc.app.id
  tags   = { Name = "madereira" }
}

resource "aws_subnet" "publica" {
  vpc_id     = aws_vpc.app.id
  cidr_block = "10.0.1.0/24"
  tags       = { Name = "madereira-publica" }
}

resource "aws_route_table" "publica" {
  vpc_id = aws_vpc.app.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.app.id
  }
  tags = { Name = "madereira-publica" }
}

resource "aws_route_table_association" "publica" {
  subnet_id      = aws_subnet.publica.id
  route_table_id = aws_route_table.publica.id
}

# ---------- Firewall ----------

resource "aws_security_group" "app" {
  name        = "madereira"
  description = "HTTP so para um IP; sem SSH"
  vpc_id      = aws_vpc.app.id
}

# O acesso é por HTTP, sem criptografia: por isso só o IP do usuário entra.
resource "aws_vpc_security_group_ingress_rule" "http" {
  security_group_id = aws_security_group.app.id
  description       = "App, so para o usuario"
  cidr_ipv4         = var.meu_ip
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
}

# Saída: pacotes do Ubuntu, imagens, mapas e o SSM.
resource "aws_vpc_security_group_egress_rule" "web" {
  for_each          = toset(["80", "443"])
  security_group_id = aws_security_group.app.id
  description       = "HTTP e HTTPS para a internet"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = each.value
  to_port           = each.value
}

# ---------- Terminal pela AWS (SSM), no lugar da porta 22 e da chave SSH ----------

resource "aws_iam_role" "vm" {
  name = "madereira-vm"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "ec2.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.vm.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_instance_profile" "vm" {
  name = "madereira-vm"
  role = aws_iam_role.vm.name
}

# ---------- VM ----------

data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"] # Canonical
  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }
}

locals {
  iniciar = templatefile("${path.module}/iniciar.sh.tftpl", {
    # No Windows o Git pode gravar o arquivo com CRLF.
    compose            = base64encode(replace(file("${path.module}/../../deploy/docker-compose.prod.yml"), "\r\n", "\n"))
    auth_user          = var.auth_user
    auth_password_hash = var.auth_password_hash
    imagem_tag         = var.imagem_tag
    horas_ligada       = var.horas_ligada
  })
}

resource "aws_instance" "app" {
  ami                         = data.aws_ami.ubuntu.id
  instance_type               = "t3.micro"
  subnet_id                   = aws_subnet.publica.id
  associate_public_ip_address = true
  vpc_security_group_ids      = [aws_security_group.app.id]
  iam_instance_profile        = aws_iam_instance_profile.vm.name

  user_data                   = local.iniciar
  user_data_replace_on_change = true

  # Quando a VM se desliga sozinha (ver iniciar.sh.tftpl), ela é apagada com o disco e para de gastar.
  instance_initiated_shutdown_behavior = "terminate"

  # Sem isto a t3 pode gastar a mais em picos de CPU.
  credit_specification {
    cpu_credits = "standard"
  }

  # Limite 1: os containers não alcançam as credenciais da VM.
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = 10
    encrypted             = true
    delete_on_termination = true
  }

  tags = { Name = "madereira" }

  # A VM precisa de internet já na primeira partida.
  depends_on = [aws_route_table_association.publica]

  # Uma versão nova do Ubuntu não deve recriar uma VM em uso.
  lifecycle {
    ignore_changes = [ami]
  }
}
