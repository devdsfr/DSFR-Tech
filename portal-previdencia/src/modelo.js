import { insere } from './db.js'

/** Páginas e colegiados com que todo fundo novo começa. Os textos precisam ser revisados pelo fundo. */
export function conteudoInicial(fundoId, publicado) {
  const pg = (slug, titulo, resumo, corpo, atalho, ordem) => insere('paginas', { fundo_id: fundoId, slug, titulo, resumo, corpo, atalho, ordem, publicado })
  pg('aposentadoria', 'Pedir aposentadoria', 'Documentos e etapas do pedido', `Antes de abrir o pedido, peça ao fundo a simulação do seu tempo de contribuição.

## Documentos

- Documento de identidade e CPF
- Comprovante de endereço recente
- Certidão de nascimento ou de casamento
- Último contracheque
- Certidão de tempo de contribuição de outros regimes, se houver

## Etapas

1. Entregue os documentos no atendimento do fundo.
2. O fundo confere o tempo de contribuição e calcula o benefício.
3. O ato de concessão é publicado e o pagamento começa no mês seguinte.
4. O processo segue para registro no Tribunal de Contas.`, 1, 1)
  pg('pensao', 'Pedir pensão por morte', 'Quem tem direito e o que apresentar', `A pensão é paga aos dependentes do servidor que faleceu, ativo ou aposentado.

## Documentos

- Certidão de óbito
- Documento de identidade e CPF do dependente
- Certidão de casamento, prova de união estável ou certidão de nascimento dos filhos
- Comprovante de conta bancária

Se faltar algum documento, procure o atendimento mesmo assim. A equipe orienta como conseguir.`, 1, 2)
  pg('prova-de-vida', 'Fazer a prova de vida', 'Quando e como confirmar seu cadastro', `Aposentados e pensionistas confirmam o cadastro uma vez por ano, no mês do aniversário.

## Como fazer

- Compareça ao fundo com documento com foto e CPF.
- Quem não pode sair de casa pode pedir visita pelo telefone de atendimento.
- Quem mora em outra cidade pode enviar a declaração com firma reconhecida.`, 1, 3)
  pg('sobre', 'Sobre o fundo', 'O que o fundo faz e como é administrado', `O fundo administra a previdência dos servidores efetivos do município. Ele recebe as contribuições, investe os recursos e paga aposentadorias e pensões.

As decisões passam pelos [conselhos e pelo comitê de investimentos](/colegiados). As contas estão em [Transparência](/transparencia).`, 0, 4)
  pg('privacidade', 'Privacidade', 'Como o fundo trata seus dados', `## Dados que recebemos pelo site

A ouvidoria guarda o que você escreve no formulário: tipo, assunto, mensagem e, se você informar, nome e e-mail. Usamos esses dados só para responder.

## Cookies

O site não usa cookies de publicidade nem de medição. O painel interno usa um cookie de sessão. Tamanho do texto e contraste ficam guardados no seu navegador.

## Seus direitos

Para consultar, corrigir ou excluir seus dados, escreva pela [ouvidoria](/ouvidoria).`, 0, 5)
  return [['Conselho Deliberativo', 'Aprova o orçamento, a política de investimentos e as regras do fundo.'], ['Conselho Fiscal', 'Examina as contas e acompanha a execução do orçamento.'], ['Comitê de Investimentos', 'Analisa o mercado e orienta onde aplicar os recursos.']]
    .map(([nome, descricao], i) => insere('colegiados', { fundo_id: fundoId, nome, descricao, ordem: i + 1 }))
}
