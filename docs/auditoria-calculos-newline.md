# Auditoria de cálculos Newline × Imersão Comercial

## A. Indicadores e regras

| Indicador | Fórmula e universo | Dados ausentes e precisão |
| --- | --- | --- |
| Realizado Newline | Soma assinada dos itens oficiais do representante nas competências selecionadas, com cliente resolvido e família classificada na visão por família. Devoluções preservam o sinal. | Centavos inteiros validados, sem reconstrução por farol. A visão por família pode excluir parcelas do total da origem. |
| Atingimento geral, por cliente ou família | Soma do realizado com meta elegível ÷ soma das metas correspondentes × 100. | Meta ausente ou não positiva deixa a célula fora da razão. Venda oficial da célula permanece disponível no relatório financeiro autorizado. O percentual é arredondado na apresentação. |
| Média de atingimento dos clientes | Soma dos atingimentos válidos ÷ quantidade de clientes avaliados. | Exclusão dos clientes sem índice. É uma média estatística, disponível separadamente do atingimento financeiro. |
| Índice ponderado do farol | Soma do peso da meta × coeficiente da faixa ÷ soma dos pesos elegíveis. | Células sem faixa ficam fora. Em visões sigilosas, os pesos são relativos. |
| Equilíbrio do portfólio | Média dos coeficientes válidos com pesos iguais na métrica de equilíbrio de Performance. | Ausência de coeficiente deixa o cliente ou família fora do universo da respectiva visualização. |
| Participação por família, categoria e farol | No BI de carteira, contribuição ao índice ponderado ÷ índice total. Na distribuição por contagem, quantidade da faixa ÷ quantidade avaliada. | Denominador zero deixa a participação indefinida. As participações de categorias de um mesmo universo somam 100% antes do arredondamento quando há denominador válido. |
| Faixas de farol | Realizado conhecido igual a zero com meta válida: sem compra. Faixas positivas até 50%, 70% e 90% com limite superior exclusivo. Ótimo até 100%, excelente acima de 100%. | A faixa usa o índice antes da formatação. Meta ausente, vínculo pendente e recorte bloqueado não entram como desempenho zero. As faixas em código foram preservadas. |
| Ranking, melhores e piores famílias | Ordem dos índices válidos do recorte, com os mesmos numeradores e denominadores do indicador exibido. | Ausentes ficam fora do ranking de atingimento. O ranking por oportunidades pode usar cobertura da carteira. |
| Média mensal e evolução | Soma oficial ÷ número de competências consideradas no recorte. Variação comparável usa (atual − anterior) ÷ anterior, com períodos equivalentes. | A média Newline deriva do total exato. Competência futura não entra como zero. Carências de evidência de fechamento e elegibilidade limitam a classificação semestral. |
| Diferença e excedente | Máximo entre zero e meta elegível − realizado, e máximo entre zero e realizado − meta elegível, respectivamente. | Ambos ficam indisponíveis sem meta válida. Usa o mesmo recorte do atingimento e arredonda na apresentação. |
| Concentração de carteira e Black/Gold/Silver | A participação auditada no BI é a fração do índice atribuída ao grupo. A concentração financeira requer venda conciliada do grupo ÷ venda conciliada total no mesmo universo. | Participação analítica e concentração financeira são grandezas distintas. A implantação dessa distinção nas telas legadas permanece pendente. |
| Sem compra, sem meta e vínculos | Compra ausente com dado válido, meta ausente e resolução de identidade pendente são tratados separadamente. | Uma pendência de vínculo exclui o resultado atribuído daquela identidade. A venda permanece rastreável nos diagnósticos financeiros. |
| Projeções e simulações | Cenário baseado nas premissas da ferramenta, em área separada da leitura de faturamento. | As simulações de metas Newline usam somente o realizado disponível como base. Os cálculos legados de projeção financeira foram retirados da classificação Newline. |

## B. Inconsistências confirmadas

- BI Metas podia recompor valor de um período Newline pela média arredondada ou pela meta e percentual de snapshot. Isso perdia centavos e podia misturar fontes.
- Exportação filtrava vendas sem meta e tratava percentuais canônicos extremos como valores suspeitos de planilha.
- Retorno incompleto do RPC e falhas registradas de conciliação podiam deixar de chegar aos consumidores do período. O período sem versão operacional podia ter a fonte confundida com Excel.
- As simulações herdavam extrapolações legadas da média de compras. A classificação por média anual projetada não comprova a categoria financeira semestral Newline.
- Referências históricas e fluxos legados de BI Clientes, Brain, Portal e alertas ainda requerem revisão nos respectivos pontos de consumo. Em BI Clientes há uso de pontos médios de farol. O fluxo corrigido não usa esse dado como realizado.

## C. Correções entregues

- `newline-valores`, `newline-performance` e `performance-newline-periodo` validam e somam valores oficiais em centavos, preservam devoluções e separam valor atribuído, numerador elegível, falta e excedente.
- `performance-newline-dados`, `newline-integridade-periodo` e `performance-newline.functions` validam respostas da origem, a fonte e o recorte. Falha financeira registrada para a competência e o representante bloqueia a nova leitura operacional; os snapshots válidos continuam armazenados. Quando não há uma versão válida consultável, o motor informa indisponibilidade.
- `performance-newline-metas`, `performance-metas-bi`, `MetasPainel` e `use-metas-newline` usam o valor Newline por período e separam indisponibilidade de zero.
- O painel, o adaptador e a exportação usam famílias e competências do motor. A aba **Faturamento Newline** inclui as vendas atribuídas a famílias sem meta quando há permissão financeira. Exportações e relatórios de indicadores usam o universo elegível. No contrato sem permissão monetária, montantes ficam indisponíveis e os índices usam pesos relativos.

## D. Classificação

Os pisos em código coincidem com a referência fornecida: Black R$ 20.000/mês, Gold R$ 6.000/mês, Silver R$ 3.000/mês; equivalentes a R$ 120.000, R$ 36.000 e R$ 18.000 em seis meses. Os testes cobrem os limites. A categoria oficial permanece exibida e intacta. A categoria financeira semestral segue pendente de comprovação dos fechamentos por competência, do início de elegibilidade por cliente e da comparação com parâmetros efetivamente cadastrados. Preencher meses vazios com zero ou usar a primeira venda como entrada na carteira produziria um denominador sem evidência.

## E. Metas e Basso

A precedência existente entre planilha-base e meta de gestão permanece intacta. A leitura prévia preservou 322 valores importados, e o acesso às tabelas oficiais foi negado. Falta executar de forma autorizada, no SQL Editor, `/home/poolflux/.local/state/poolflux/basso-metas-2026-12-12/recuperar-metas-gestor-basso.sql`. Atribuir origem ao gestor exige o registro com `origem` ou `origem_anterior` igual a `gestor`, associado ao ciclo, à família e ao identificador do cliente.

## F. Consistência entre módulos

Performance por período, Metas e BI Metas, Visão Imersão 2 integrada ao período e exportações do painel compartilham o realizado oficial onde chamam o motor Newline. O BI Metas pode escolher um denominador de gestão próprio do painel. Comparações entre telas exigem a mesma referência de meta, período e população. Relatórios executivos históricos, Portal, BI Clientes legado, Brain e alertas não foram convertidos integralmente. Snapshots históricos existentes permanecem armazenados. Os testes do contrato de sigilo do motor cobrem os novos caminhos, sem certificação de permissões de todos os módulos legados.

## G. Validação

Conferência em leitura da agregação oficial existente de janeiro a outubro de 2026, com soma independente em centavos. ROVA (rep. 4623, códigos 4832, 5026, 6001 e 6003): R$ 197.123,22 por família classificada. Com a referência histórica de R$ 41.000/mês por dez meses, a razão é 48,08% na apresentação. A meta atual de R$ 31.000/mês não entra nesse cálculo. Norberto: R$ 5.067.023,00 no agregado, R$ 4.950.364,28 em famílias classificadas. Basso: R$ 4.910.800,21 no agregado, R$ 4.783.829,01 em famílias classificadas. Esses valores são anteriores ao filtro de metas elegíveis e não validam, por si, os percentuais de 46,40% e 53,11%.

A regressão geral passou com 869 testes e 10 ignorados, incluindo os 147 testes direcionados. A cobertura incluiu decimais, devoluções, períodos, resolução de clientes, faixas, situação sem meta, consistência dos relatórios e sigilo. O build passou. O typecheck via compilador nativo registrou TS2322 já presente em `admin.backup.tsx:494`. A conferência real foi somente leitura; o teste integrado de código usou fixtures, sem validação homologada em navegador.

## H. Pendências efetivas

- Os 287 itens em 21 recortes, R$ 509.388,33, continuam intactos. O bloqueio reconhece divergências persistidas em execuções com escopo identificável. O histórico externo de divergências precisa estar relacionado ao controle persistente para cobrir competências sem marcador; ausência de erro registrado não comprova fechamento. O código usa até 100 execuções de acompanhamento e não confere a integridade linha a linha na origem fiscal.
- Faltam as decisões ou evidências oficiais de vigência de metas do gestor, os marcos de elegibilidade da carteira e o fechamento dos meses para liberar classificação financeira semestral e validar os percentuais por carteira.
- Os consumidores legados citados em F ainda exigem adoção do mesmo contrato. Permanecem pendentes a comparação de segurança e os testes de navegação e exportação em homologação autorizada.

## I. Publicação

Branch isolado `auditoria-calculos-newline`, com base em `b47c1fa4`. O pacote de correções não adiciona migration e usa o RPC e as tabelas existentes. O SQL de atualização protegida já separado em `supabase/sql-pendente/20261212_newline_atualizacao_protegida.sql` é uma dependência anterior do ambiente, com aplicação fora desta auditoria. A publicação manual deve aguardar a conferência desse contrato no ambiente de destino e a validação do fluxo em homologação. A sincronização automática permanece fora da implantação deste pacote.
