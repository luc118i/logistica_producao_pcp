/**
 * "Lançar frete" da planilha [SR] Produção P.C.P.
 * Cada pedido lançado vira uma linha na aba ENTREGA & TONELADA 2; o que não cabe nela fica nas abas APP_*.
 */
var CONFIG = {
  VERSAO: '2026-12-17 p129',
  NOME_APP: '[SR] Produção P.C.P',
  /** Ícone da aba do navegador: o mesmo do site. Precisa ser um endereço público terminado em .png. */
  ICONE: 'https://cdn.soreparos.com.br/wp-content/uploads/2026/10/Ico-SR-PNG-150x150.png',

  /**
   * A planilha vem SEMPRE da propriedade de script PLANILHA_ID, sem cair na planilha vinculada:
   * assim a versão de teste só grava onde foi apontada (primeiro numa cópia).
   */
  ABA_ENTREGAS: 'ENTREGA & TONELADA 2',
  /** Colunas que a tela escreve. São achadas pelo texto do cabeçalho, nunca pela posição. */
  COLUNAS_ESCRITAS: {
    responsavel: 'Responsável', data: 'DATA', pedido: 'PEDIDO', peso: 'PESO', custo: 'Custo por', tipo: 'TIPO',
    manifesto: 'MANIFESTO', motorista: 'Motorista', valorPago: 'Valor Pago', motivo: 'Motivo'
  },
  /** Colunas que a tela só lê. MÊS e VALOR saem de uma fórmula única na linha 2; Extra Manual é digitado à mão. */
  COLUNAS_LIDAS: { mes: 'MÊS', valor: 'VALOR', extra: 'Extra Manual' },
  /** Linha 1 = cabeçalho; linha 2 = fórmulas de MÊS e VALOR. Pedidos começam na 3. */
  PRIMEIRA_LINHA: 3,
  /** Como cada tipo é escrito na planilha, quando difere do nome usado nas regras (a lista da planilha tem essa grafia). */
  TIPO_NA_PLANILHA: { 'INTER ESTADUAL': 'INTER ESTADUTAL' },

  ABA_MOTORISTAS: 'APP_MOTORISTAS',
  ABA_LANCAMENTOS: 'APP_LANCAMENTOS',
  ABA_FILA: 'APP_FILA_CHEGADA',
  ABA_LOG: 'LOG_APP',
  /** Base de erros: uma linha por exclusão ou alteração, e os totais por mês. */
  ABA_OCORRENCIAS: 'APP_OCORRENCIAS',
  ABA_RESUMO: 'APP_RESUMO_ERROS',
  /** Uma linha por pedido que saiu de um manifesto ou teve o valor alterado. */
  ABA_PEDIDOS_FORA: 'APP_EXCLUIDOS_ALTERADOS',
  /** Programação: complemento das viagens de terceiros e as viagens da frota própria. */
  ABA_PROGRAMACAO: 'APP_PROGRAMACAO',
  /** Planilha separada que o bot de ligações alimenta (propriedade de script PEDIDOS_PLANILHA_ID). O app só lê a aba PEDIDOS. */
  ABA_PEDIDOS_BOT: 'PEDIDOS',
  /** Na mesma planilha separada: pedidos que o app manda ao sistema de ligação para separar (criada no primeiro envio). */
  ABA_SEPARACAO_BOT: 'SEPARACAO',
  /** O bot devolve aqui a situação de cada pedido enviado para a separação (a aba é criada por ele). */
  ABA_SITUACAO_BOT: 'SEPARACAO_STATUS',
  /** Etapa da separação de cada pedido, lida pelo bot no Santri (o bot regrava a aba inteira; o app só lê). */
  ABA_STATUS_BOT: 'STATUS',
  /** Os valores da coluna "Status" dessa aba, na ordem do trabalho. Valor desconhecido conta como "Outro". */
  STATUS_SEM_CONFIRMACAO: ['Aberto', 'Parcial'],   // ainda não confirmado: conta no Resumo do dia e é mostrado à parte; fica fora dos quadros da separação
  STATUS_SEPARACAO: ['Aberto', 'Parcial', 'Aguardando separação', 'Em separação', 'Aguardando conferência', 'Em conferência', 'Pronto para gerar', 'Já gerado', 'Outro', 'Sem leitura'],
  /**
   * Abas da equipe que recebem uma cópia de cada viagem (Espelho.js). Colunas achadas pelo texto do cabeçalho, a
   * partir da coluna ANCORA. BLOCOS = os dois quadros: o de cima é do dia
   * mais antigo em aberto, o de baixo do mais novo. Sem BLOCOS, a aba é um histórico que cresce para baixo.
   * ATIVA: false = a aba não recebe cópia (09/12/2026: a PROGRAMAÇÃO saiu de uso). true traz de volta.
   */
  ESPELHO: [
    { ABA: 'PROGRAMAÇÃO', ATIVA: false, CABECALHO: 2, ANCORA: 'placa', BLOCOS: [[3, 42], [44, 64]],
      COLUNAS: { placa: 'PLACA', d: 'D', d1: 'D1', d3: 'D3', rota: 'ROTA', manifesto: 'MANIFESTO', peso: 'PESO', roteirizador: 'ROTERIZADOR', observacao: 'OBSERVAÇÃO' } },
    { ABA: 'Roteirização 2', CABECALHO: 6, ANCORA: 'data',
      COLUNAS: { data: 'DATA', placa: 'PLACA', d: 'D', d1: 'D1', d3: 'D3', total: 'TOTAL ENTREGAS', rota: 'ROTA', manifesto: 'MANIFESTO', peso: 'PESO TOTAL', roteirizador: 'ROTEIRIZADOR', observacao: 'OBSERVAÇÃO' } }
  ],
  PROGRAMACAO: { ROTAS: ['SUL', 'NORTE', 'TAGUA', 'FORA DF', 'UNAI', 'FORMOSA', 'POSSE'], PRAZOS: ['D', 'D1', 'D3'], MAX_ENTREGAS: 200 },

  /**
   * Cronograma de viagens da equipe (Viagens.js): a tela só grava data, placa e pedido novo. O cabeçalho é procurado nas primeiras linhas; a placa
   * fica na coluna antes de "Local" (o título dela muda). As colunas depois das observações não são lidas.
   */
  /**
   * NA_TELA: mostra a seção Viagens. EDICAO: false deixa só a consulta (pedido, programação e mensagem); true traz o
   * calendário de 04/12/2026. EDITORES: só estas contas gravam na aba; as outras consultam.
   */
  VIAGENS: { NA_TELA: true, EDICAO: false, EDITORES: ['transportesr@soreparos.com.br'], ABA: 'Cronograma de viagens 2', ABA_LIMITES: 'APP_LIMITES', LIMITE_MAXIMO: 500000, ABA_ANDAMENTO: 'APP_ANDAMENTO', ETAPAS: ['falta', 'separacao', 'conferencia', 'pronto'], LINHAS_DO_CABECALHO: 40, PRIMEIRO_ANO: 2015, PESO_MAXIMO_LINHA: 20000, CAPACIDADE_MAXIMA: 15000 },

  /** Abas lidas (nunca escritas) na planilha do controle de terceirizados: propriedade de script CONTROLE_PLANILHA_ID. */
  CONTROLE: { ABA_PAGAMENTOS: 'APP_PAGAMENTOS', ABA_TERCEIROS: 'APP_TERCEIROS' },

  /**
   * Capacidade do dia (Escala.js): a escala da casa e a planilha dos caminhões são de fora e só lidas. TIPOS é como a tela
   * chama cada veículo. SEM_AJUDANTE sai só com motorista; SEM_PALETES não conta paletes; FORA_DA_SOMA não soma capacidade.
   */
  CAPACIDADE: {
    ABA_VEICULOS: 'Caminhões', TIPOS: ['TOCO', '3/4', 'F4000', 'MONTANA', 'HYUNDAI', 'TRUCK', 'CAÇAMBA', 'Motoboy'],
    SEM_AJUDANTE: ['CAÇAMBA'], SEM_PALETES: ['CAÇAMBA'], FORA_DA_SOMA: ['Motoboy']
  },

  FRETE: {
    TARIFAS: [
      { desde: '2026-09-01', tonelada: 110, entregaBase: 95, entregaMax: 150, motoboyMinimo: 55 }
    ]
  },

  LANCAMENTO: {
    CONTA_AUTORIZADA: 'transportesr@soreparos.com.br',
    /** Só estas contas veem a aba Relatório (o servidor confere; esconder a aba não bastaria). */
    CONTAS_DO_RELATORIO: ['transportesr@soreparos.com.br'],
    PESO_CORTE_TONELADA: 1000,
    TOLERANCIA: 10,
    DIAS_A_FRENTE: 7,
    CAPACIDADE_KG: { TOCO: 10000, TRUCK: 15000 },
    DIGITOS: { manifesto: 6, pedido: 7 },
    MAX_PEDIDOS: 60,
    /**
     * Nome usado enquanto não se sabe qual terceiro fará a viagem (vai para a coluna Motorista). Cada fictício é um
     * código da aba CONFIG, como TOC-01(F), e o começo do código diz o veículo. Não entram na fila de chegada; quando um
     * é trocado por um motorista de verdade, esse motorista sai da fila. Um código vale um manifesto por data.
     */
    MOTORISTA_PROVISORIO: 'Ficticio',
    /** Nome com que um carro da frota entra na fila de chegada (a placa vem da lista da CONFIG). */
    NOME_FROTA: 'Frota da casa',
    FICTICIOS: {
      ABA: 'CONFIG', COLUNA: 8, PRIMEIRA_LINHA: 2, ULTIMA_LINHA: 200,   // CONFIG!H2:H200, a mesma lista das validações da planilha
      PREFIXOS: {
        TOC: { tipo: 'TOCO', capacidade: 10000 },
        TRC: { tipo: 'TRUCK', capacidade: 15000 },
        DEL: { tipo: 'Caminhão pequeno', capacidade: 5000 },
        FQM: { tipo: 'Picape grande', capacidade: 3000 }
      }
    },
    MAX_LISTA: 200,
    /**
     * "O que aconteceu?", escolhido ao excluir ou alterar um manifesto (além de escrever o motivo). Nem toda mudança é
     * erro: os ajustes da operação ficam fora do ranking de erros.
     */
    AJUSTES_DA_OPERACAO: ['Pedido novo que apareceu', 'Cliente cancelou ou remarcou', 'Mudança de rota ou entrega cancelada',
      'Motorista recusou ou ficou indisponível', 'Não coube no veículo', 'Outro ajuste'],
    ERROS_DE_LANCAMENTO: ['Erro de digitação', 'Motorista errado', 'Pedido errado ou esquecido', 'Valor ou cobrança errada', 'Outro erro'],
    /** Nomes que já não são oferecidos, mas estão no histórico e também são ajuste. Os demais antigos contam como erro. */
    AJUSTES_ANTIGOS: ['Mudança de rota ou viagem cancelada', 'Motorista recusou', 'Volume/peso acima da tara do veículo']
  }
};

/** Motoristas que a tela mostra: só os de "Ativo = Sim". `nome` é o que vai para a coluna Motorista. */
var CAMPOS_MOTORISTA = [
  { id: 'nome', titulo: 'Nome na planilha', tipo: 'texto' },
  { id: 'placa', titulo: 'Placa', tipo: 'texto' },
  { id: 'tipoVeiculo', titulo: 'Tipo de veículo', tipo: 'texto' },
  { id: 'capacidade', titulo: 'Capacidade (kg)', tipo: 'numero' },
  { id: 'ativo', titulo: 'Ativo (Sim/Não/Revisar)', tipo: 'texto' },
  { id: 'nomeCadastro', titulo: 'Nome no cadastro do controle', tipo: 'texto' },
  { id: 'origem', titulo: 'Origem', tipo: 'texto' }
];

/**
 * Lançamentos da tela. Só se acrescenta: o estado de um manifesto é a última versão com Gravação = "Gravado".
 * `gravacao` é a única célula alterada depois: Pendente → Gravado ou Falhou, conforme a ENTREGA & TONELADA 2.
 * `linhas` guarda o que foi escrito na planilha, para perceber alteração feita à mão antes de editar ou cancelar.
 */
var CAMPOS_LANCAMENTO = [
  { id: 'idEnvio', titulo: 'Envio', tipo: 'texto' },
  { id: 'manifesto', titulo: 'Manifesto', tipo: 'inteiro' },
  { id: 'versao', titulo: 'Versão', tipo: 'inteiro' },
  { id: 'situacao', titulo: 'Situação', tipo: 'texto' },
  { id: 'gravacao', titulo: 'Gravação', tipo: 'texto' },
  { id: 'data', titulo: 'Data da viagem', tipo: 'data' },
  { id: 'responsavel', titulo: 'Responsável', tipo: 'texto' },
  { id: 'motorista', titulo: 'Motorista', tipo: 'texto' },
  { id: 'placa', titulo: 'Placa', tipo: 'texto' },
  { id: 'tipoVeiculo', titulo: 'Tipo de veículo', tipo: 'texto' },
  { id: 'pedidos', titulo: 'Qtd. de pedidos', tipo: 'inteiro' },
  { id: 'peso', titulo: 'Peso (kg)', tipo: 'numero' },
  { id: 'soma', titulo: 'Soma dos pedidos', tipo: 'numero' },
  { id: 'frete', titulo: 'Frete da viagem', tipo: 'numero' },
  { id: 'motivoFrete', titulo: 'Motivo do frete', tipo: 'texto' },
  { id: 'contaFrete', titulo: 'Conta que liberou o frete', tipo: 'texto' },
  { id: 'registradoEm', titulo: 'Registrado em', tipo: 'datahora' },
  { id: 'usuario', titulo: 'Registrado por', tipo: 'texto' },
  { id: 'motivoAlteracao', titulo: 'Motivo da alteração ou do cancelamento', tipo: 'texto' },
  { id: 'mudancas', titulo: 'O que mudou', tipo: 'longo' },
  { id: 'itens', titulo: 'Pedidos (JSON)', tipo: 'longo' },
  { id: 'linhas', titulo: 'Linhas na ENTREGA & TONELADA 2 (JSON)', tipo: 'longo' },
  { id: 'categoria', titulo: 'Tipo de erro', tipo: 'texto' },
  { id: 'alteradoPor', titulo: 'Quem alterou ou excluiu', tipo: 'texto' }
];

/** Programação (APP_PROGRAMACAO). Em "Lançamento", data, placa, peso e responsável ficam vazios: valem os do lançamento. */
var CAMPOS_PROGRAMACAO = [
  { id: 'id', titulo: 'Código', tipo: 'texto' },
  { id: 'origem', titulo: 'Origem', tipo: 'texto' },
  { id: 'data', titulo: 'Data da viagem', tipo: 'data' },
  { id: 'manifesto', titulo: 'Manifesto', tipo: 'inteiro' },
  { id: 'placa', titulo: 'Placa', tipo: 'texto' },
  { id: 'rota', titulo: 'Rota', tipo: 'texto' },
  { id: 'd', titulo: 'D', tipo: 'inteiro' },
  { id: 'd1', titulo: 'D1', tipo: 'inteiro' },
  { id: 'd3', titulo: 'D3', tipo: 'inteiro' },
  { id: 'entregas', titulo: 'Total de entregas', tipo: 'inteiro' },
  { id: 'peso', titulo: 'Peso (kg)', tipo: 'numero' },
  { id: 'responsavel', titulo: 'Responsável', tipo: 'texto' },
  { id: 'observacao', titulo: 'Observação', tipo: 'texto' },
  { id: 'situacao', titulo: 'Situação', tipo: 'texto' },
  { id: 'atualizadoEm', titulo: 'Atualizado em', tipo: 'datahora' },
  { id: 'atualizadoPor', titulo: 'Atualizado por', tipo: 'texto' },
  { id: 'espelho', titulo: 'Cópia nas abas', tipo: 'longo' },
  { id: 'pedidos', titulo: 'Pedidos da entrega', tipo: 'longo' }
];

/** Limite de peso por destino e por dia (Viagens): passar dele avisa, não impede. A aba é criada no primeiro limite salvo. */
var CAMPOS_LIMITE = [
  { id: 'local', titulo: 'Local', tipo: 'texto' },
  { id: 'limite', titulo: 'Limite por dia (kg)', tipo: 'numero' }
];
/** Etapas do quadro de andamento movidas à mão (Quadro.js). A aba é criada no primeiro cartão movido. */
var CAMPOS_ANDAMENTO = [
  { id: 'data', titulo: 'Data da entrega', tipo: 'texto' },
  { id: 'chave', titulo: 'Chave', tipo: 'texto' },
  { id: 'etapa', titulo: 'Etapa', tipo: 'texto' },
  { id: 'atualizadoEm', titulo: 'Atualizado em', tipo: 'texto' },
  { id: 'por', titulo: 'Por', tipo: 'texto' }
];
/** O que o bot de ligações envia: sem nome, telefone, endereço ou observação. */
var CAMPOS_PEDIDO_BOT = [
  { id: 'pedido', titulo: 'Pedido', tipo: 'inteiro' },
  { id: 'dataEntrega', titulo: 'Data da entrega', tipo: 'texto' },
  { id: 'prazo', titulo: 'Prazo', tipo: 'texto' },
  { id: 'grupo', titulo: 'Grupo da entrega', tipo: 'texto' },
  { id: 'atualizadoEm', titulo: 'Atualizado em', tipo: 'texto' },
  { id: 'peso', titulo: 'Peso (kg)', tipo: 'numero' },
  { id: 'rota', titulo: 'Rota', tipo: 'texto' }
];
/** O que o app manda ao sistema de ligação para separar: só números, a data e quem mandou. Uma linha por pedido. */
var CAMPOS_SEPARACAO_BOT = [
  { id: 'envio', titulo: 'Envio', tipo: 'texto' },
  { id: 'pedido', titulo: 'Pedido', tipo: 'texto' },
  { id: 'dataEntrega', titulo: 'Data da entrega', tipo: 'texto' },
  { id: 'enviadoEm', titulo: 'Enviado em', tipo: 'texto' },
  { id: 'enviadoPor', titulo: 'Enviado por', tipo: 'texto' }
];
var CAMPOS_SITUACAO_BOT = [
  { id: 'pedido', titulo: 'Pedido', tipo: 'texto' },
  { id: 'dataEntrega', titulo: 'Data da entrega', tipo: 'texto' },
  { id: 'situacao', titulo: 'Situação', tipo: 'texto' },
  { id: 'atualizadoEm', titulo: 'Atualizado em', tipo: 'texto' }
];
/** Aba STATUS do bot: uma linha por pedido. De "Não separados" a "Outras cores" são linhas de produto, não pedidos. */
var CAMPOS_STATUS_BOT = [
  { id: 'pedido', titulo: 'Pedido', tipo: 'texto' },
  { id: 'dataEntrega', titulo: 'Data da entrega', tipo: 'texto' },
  { id: 'status', titulo: 'Status', tipo: 'texto' },
  { id: 'naoSeparados', titulo: 'Não separados', tipo: 'texto' },
  { id: 'aguardandoSeparacao', titulo: 'Aguardando separação', tipo: 'texto' },
  { id: 'emSeparacao', titulo: 'Em separação', tipo: 'texto' },
  { id: 'aguardandoConferencia', titulo: 'Aguardando conferência', tipo: 'texto' },
  { id: 'emConferencia', titulo: 'Em conferência', tipo: 'texto' },
  { id: 'prontoParaGerar', titulo: 'Pronto para gerar', tipo: 'texto' },
  { id: 'outrasCores', titulo: 'Outras cores', tipo: 'texto' },
  { id: 'gradeIncompleta', titulo: 'Grade incompleta', tipo: 'texto' },
  { id: 'lidoEm', titulo: 'Lido em', tipo: 'texto' }
];
/** A STATUS de antes da coluna "Pronto para gerar": continua sendo lida. */
var CAMPOS_STATUS_BOT_SEM_PRONTO = CAMPOS_STATUS_BOT.filter(function (c) { return c.id !== 'prontoParaGerar'; });
/** Versões antigas da planilha do bot (sem a rota; sem o peso e a rota): continuam sendo lidas. */
var CAMPOS_PEDIDO_BOT_SEM_ROTA = CAMPOS_PEDIDO_BOT.slice(0, 6);
var CAMPOS_PEDIDO_BOT_SEM_PESO = CAMPOS_PEDIDO_BOT.slice(0, 5);

/** Pedidos que saíram de um manifesto ou foram alterados (APP_EXCLUIDOS_ALTERADOS): os dados de antes e, se alterado, os novos. */
var CAMPOS_PEDIDO_FORA = [
  { id: 'mes', titulo: 'Mês', tipo: 'texto' },
  { id: 'quando', titulo: 'Quando', tipo: 'datahora' },
  { id: 'situacao', titulo: 'Situação', tipo: 'texto' },
  { id: 'pedido', titulo: 'Pedido', tipo: 'inteiro' },
  { id: 'manifesto', titulo: 'Manifesto', tipo: 'inteiro' },
  { id: 'dataViagem', titulo: 'Data da viagem', tipo: 'data' },
  { id: 'motorista', titulo: 'Motorista', tipo: 'texto' },
  { id: 'responsavel', titulo: 'Responsável pelo lançamento', tipo: 'texto' },
  { id: 'peso', titulo: 'Peso (kg)', tipo: 'numero' },
  { id: 'tipo', titulo: 'Tipo', tipo: 'texto' },
  { id: 'custo', titulo: 'Custo por', tipo: 'numero' },
  { id: 'valor', titulo: 'Valor', tipo: 'numero' },
  { id: 'justificativa', titulo: 'Justificativa do pedido', tipo: 'texto' },
  { id: 'pesoNovo', titulo: 'Novo peso (kg)', tipo: 'numero' },
  { id: 'tipoNovo', titulo: 'Novo tipo', tipo: 'texto' },
  { id: 'custoNovo', titulo: 'Novo custo por', tipo: 'numero' },
  { id: 'valorNovo', titulo: 'Novo valor', tipo: 'numero' },
  { id: 'diferenca', titulo: 'Diferença no valor', tipo: 'numero' },
  { id: 'categoria', titulo: 'Tipo de erro', tipo: 'texto' },
  { id: 'motivo', titulo: 'Motivo', tipo: 'texto' },
  { id: 'feitoPor', titulo: 'Excluído ou alterado por', tipo: 'texto' },
  { id: 'lancadoEm', titulo: 'Lançado em', tipo: 'datahora' },
  { id: 'chave', titulo: 'Chave', tipo: 'texto' },
  { id: 'alteradoPor', titulo: 'Quem alterou ou excluiu', tipo: 'texto' }
];

/** Base de erros (APP_OCORRENCIAS). */
var CAMPOS_OCORRENCIA = [
  { id: 'mes', titulo: 'Mês', tipo: 'texto' },
  { id: 'quando', titulo: 'Quando', tipo: 'datahora' },
  { id: 'tipo', titulo: 'Ocorrência', tipo: 'texto' },
  { id: 'categoria', titulo: 'Tipo de erro', tipo: 'texto' },
  { id: 'motivo', titulo: 'Motivo', tipo: 'texto' },
  { id: 'manifesto', titulo: 'Manifesto', tipo: 'inteiro' },
  { id: 'dataViagem', titulo: 'Data da viagem', tipo: 'data' },
  { id: 'motoristaAntes', titulo: 'Motorista antes', tipo: 'texto' },
  { id: 'motoristaDepois', titulo: 'Motorista depois', tipo: 'texto' },
  { id: 'responsavel', titulo: 'Responsável pelo lançamento', tipo: 'texto' },
  { id: 'lancadoPor', titulo: 'Lançado pela conta', tipo: 'texto' },
  { id: 'lancadoEm', titulo: 'Lançado em', tipo: 'datahora' },
  { id: 'feitoPor', titulo: 'Excluído ou alterado por', tipo: 'texto' },
  { id: 'freteAntes', titulo: 'Frete antes', tipo: 'numero' },
  { id: 'freteDepois', titulo: 'Frete depois', tipo: 'numero' },
  { id: 'diferenca', titulo: 'Diferença no frete', tipo: 'numero' },
  { id: 'pedidos', titulo: 'Pedidos (antes)', tipo: 'texto' },
  { id: 'mudancas', titulo: 'O que mudou', tipo: 'longo' },
  { id: 'idEnvio', titulo: 'Envio', tipo: 'texto' },
  { id: 'alteradoPor', titulo: 'Quem alterou ou excluiu', tipo: 'texto' }
];

/** Fila de chegada: uma linha por chegada. A linha muda de ordem e de situação, e não é apagada. */
var CAMPOS_FILA = [
  { id: 'id', titulo: 'Código', tipo: 'texto' },
  { id: 'data', titulo: 'Data da roteirização', tipo: 'data' },
  { id: 'ordem', titulo: 'Ordem', tipo: 'inteiro' },
  { id: 'motorista', titulo: 'Motorista', tipo: 'texto' },
  { id: 'placa', titulo: 'Placa', tipo: 'texto' },
  { id: 'tipoVeiculo', titulo: 'Tipo de veículo', tipo: 'texto' },
  { id: 'situacao', titulo: 'Situação', tipo: 'texto' },
  { id: 'manifesto', titulo: 'Manifesto', tipo: 'inteiro' },
  { id: 'chegada', titulo: 'Chegada marcada em', tipo: 'datahora' },
  { id: 'marcadoPor', titulo: 'Chegada marcada por', tipo: 'texto' },
  { id: 'atualizadoEm', titulo: 'Atualizado em', tipo: 'datahora' },
  { id: 'atualizadoPor', titulo: 'Atualizado por', tipo: 'texto' }
];

/** Só os campos de APP_PAGAMENTOS (do controle) que a trava usa. */
var CAMPOS_PAGAMENTO = [
  { id: 'manifesto', titulo: 'Manifesto', tipo: 'inteiro' },
  { id: 'pago', titulo: 'Pago', tipo: 'texto' },
  { id: 'nota', titulo: 'Chave da NF', tipo: 'texto' },
  { id: 'numeroNf', titulo: 'Número da NF', tipo: 'texto' }
];

/** Só os campos de APP_TERCEIROS (do controle) usados para montar o cadastro de motoristas. */
var CAMPOS_TERCEIRO = [
  { id: 'apelido', titulo: 'Terceiro', tipo: 'texto' },
  { id: 'placas', titulo: 'Placa(s)', tipo: 'texto' },
  { id: 'tipo', titulo: 'Tipo de veículo', tipo: 'texto' },
  { id: 'ativo', titulo: 'Ativo', tipo: 'texto' }
];
