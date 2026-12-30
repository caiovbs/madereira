output "url" {
  description = "Endereço do app (leva alguns minutos para responder depois do apply)"
  value       = "http://${aws_instance.app.public_ip}"
}

output "terminal" {
  description = "Abre um terminal na VM (exige o Session Manager plugin)"
  value       = "aws ssm start-session --target ${aws_instance.app.id} --profile ${var.profile} --region us-east-2"
}
