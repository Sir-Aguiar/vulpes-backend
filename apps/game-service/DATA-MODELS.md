# Modelos de dados do game-service

O `game-service` guarda só o estado de jogo. Identidade, turmas, listas e submissões continuam no Postgres do `api-core`. O que liga os dois é o `userId` (UUID do usuário) e os eventos que o `api-core` envia.

Há duas coleções no Firestore. Regras de bônus também existem em memória, num cache que não é coleção. O histórico de XP está definido na mecânica, mas ainda não é uma coleção.

![Modelo de dados do game-service](./DATA-DIAGRAM.png)

| Nome                | Onde vive            | O que representa                                  |
| ------------------- | -------------------- | ------------------------------------------------- |
| `users`             | Firestore, coleção   | Progresso de jogo de um usuário: XP e nível       |
| `bonusRules`        | Firestore, coleção   | Regra declarativa de bônus percentual             |
| `RulesCacheService` | Memória do processo  | Cópia das regras ativas, atualizada pelo listener |
| Histórico de XP     | Ainda não persistido | Registro do que foi concedido em cada evento      |

---

## `users`

Um documento por usuário. O id do documento é o `userId` do `api-core`. O `game-service` não gera esse id: ele só cria o documento quando recebe o usuário.

| Campo       | Tipo          | Quem grava      | Significado                                                                 |
| ----------- | ------------- | --------------- | --------------------------------------------------------------------------- |
| `userId`    | string (UUID) | Id do documento | Mesmo usuário do `api-core`. Não é um campo dentro do documento             |
| `xp`        | number        | Servidor        | XP total. Fonte da verdade do progresso. Começa em `0`                      |
| `level`     | number        | Servidor        | Nível atual. Começa em `1`. Deve ser atualizado na mesma escrita que o `xp` |
| `createdAt` | timestamp     | Servidor        | Momento da criação do documento de jogo                                     |

No código, o tipo de domínio `GameUser` expõe `userId`, `xp` e `level`. O `createdAt` existe no documento e não nesse tipo.

A criação é única: se o documento já existe, a operação falha. Não há, hoje, documento de atualização de XP. Somar XP, recalcular nível e guardar a data da última alteração ainda não estão modelados no repositório.

---

## `bonusRules`

Um documento por regra de bônus. O id do documento é o `ruleId`, em snake_case e começando com letra (`first_try`, `on_time`). Condições e bônus ficam **dentro** do documento. Não há subcoleção.

| Campo        | Tipo               | Quem grava                        | Significado                                                                        |
| ------------ | ------------------ | --------------------------------- | ---------------------------------------------------------------------------------- |
| `ruleId`     | string             | Id do documento                   | Identidade estável da regra. Aparece no histórico quando a regra é aplicada        |
| `active`     | boolean            | Cliente da escrita, padrão `true` | `false` desliga a regra sem apagá-la. O cache só guarda regras ativas              |
| `appliesTo`  | lista de eventos   | Cliente da escrita                | Eventos em que a regra pode valer. Fora dessa lista, ela nem é avaliada            |
| `conditions` | lista de condições | Cliente da escrita                | Todas precisam ser verdadeiras (AND)                                               |
| `bonus`      | objeto             | Cliente da escrita                | Por enquanto só percentual                                                         |
| `createdAt`  | timestamp          | Servidor                          | Criação do documento                                                               |
| `updatedAt`  | timestamp          | Servidor                          | Última alteração. O cache usa o documento já convertido, com essas datas em `Date` |

### Condição

| Campo   | Valores                                        | Significado                                                    |
| ------- | ---------------------------------------------- | -------------------------------------------------------------- |
| `fact`  | `firstTry`, `onTime`, `isFirstPerfectDelivery` | Dado que o evento traz. O banco não inventa fatos              |
| `op`    | `==`, `!=`, `>`, `>=`, `<`, `<=`, `in`         | Comparação. `in` exige lista. Os quatro de ordem exigem número |
| `value` | boolean, number, string ou lista desses        | Valor com o qual o fato é comparado                            |

Um fato só pode ser usado se existir em **todos** os eventos de `appliesTo`.

| Fato                     | Evento que o fornece | O que decide                                                  |
| ------------------------ | -------------------- | ------------------------------------------------------------- |
| `firstTry`               | `SUBMISSION_CORRECT` | A primeira resolução correta da tarefa não teve erro anterior |
| `onTime`                 | `LIST_SUBMITTED`     | A lista toda correta chegou antes do prazo                    |
| `isFirstPerfectDelivery` | `LIST_SUBMITTED`     | Ninguém da turma tinha entregue essa lista toda correta antes |

### Bônus

| Campo   | Valor                    | Significado                                                        |
| ------- | ------------------------ | ------------------------------------------------------------------ |
| `type`  | `PERCENT`                | Único tipo implementado no modelo                                  |
| `value` | number, `> 0` e `<= 100` | Percentual **desta** regra. A soma entre regras ainda não tem teto |

Os percentuais elegíveis se somam sobre o XP base: `xpBase * (1 + soma / 100)`. O XP base em si não é uma regra. Ele continua definido pelo código.

### O que entra em cada operação

Criar uma regra envia `ruleId`, `appliesTo`, `conditions` e `bonus`. `active` é opcional e vale `true`. As datas não vão no pedido.

Atualizar envia qualquer subconjunto de `active`, `appliesTo`, `conditions` e `bonus`, com ao menos um campo. O `ruleId` não muda: ele é o id do documento.

A coleção já é lida pelo listener. O endpoint que grava essas regras ainda não existe. Enquanto isso, um documento fora desse formato é ignorado e tratado como removido no cache.

### Seed previsto

Estas três regras são o conteúdo inicial descrito na mecânica. Elas ainda não são inseridas por código.

| `ruleId`                 | `appliesTo`          | Condição                         | `bonus.value` |
| ------------------------ | -------------------- | -------------------------------- | ------------- |
| `first_try`              | `SUBMISSION_CORRECT` | `firstTry == true`               | 10            |
| `on_time`                | `LIST_SUBMITTED`     | `onTime == true`                 | 10            |
| `first_perfect_delivery` | `LIST_SUBMITTED`     | `isFirstPerfectDelivery == true` | 20            |

---

## Cache em memória

`RulesCacheService` não é uma coleção. É um `Map<ruleId, IBonusRule>` dentro do processo.

- O primeiro snapshot do Firestore entrega o conteúdo inicial, inclusive quando não há regras.
- `added` e `modified` substituem a regra. `removed`, documento inválido ou `active: false` tiram a regra do mapa.
- A leitura devolve uma cópia das regras ativas cujo `appliesTo` contém o evento.
- Cada instância do serviço tem o próprio mapa. O listener é o que mantém as instâncias alinhadas.

---

## Eventos que alimentam o cálculo

Esses objetos não são documentos. São a carga que o `api-core` envia. Os fatos da tabela de condições saem daqui.

| Evento               | Campos                                                                                      | Quando existe                                     |
| -------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `SUBMISSION_CORRECT` | `eventId`, `userId`, `taskId`, `classId?`, `classTaskId?`, `classTaskListId?`, `firstTry`, `submittedAt` | Uma submissão foi registrada como correta         |
| `LIST_SUBMITTED`     | `eventId`, `userId`, `listId`, `classId`, `onTime`, `isFirstPerfectDelivery`, `submittedAt` | A lista foi enviada com todas as tarefas corretas |

`eventId` serve para não processar o mesmo evento duas vezes. `isFirstPerfectDelivery` já chega decidido pelo `api-core`. O `game-service` não consulta as submissões dos outros alunos.

---

## Previsto e ainda sem coleção

O `MECHANICS.md` descreve um registro gravado a cada concessão de XP. Ele ainda não tem coleção, tipo nem repositório. A forma combinada é um documento por evento, com o `eventId` como id:

| Campo       | Tipo                                     | Significado                                          |
| ----------- | ---------------------------------------- | ---------------------------------------------------- |
| `eventId`   | string, id do documento                  | Idempotência: o mesmo evento não gera outro registro |
| `userId`    | string                                   | Usuário que recebeu o XP                             |
| `event`     | `SUBMISSION_CORRECT` ou `LIST_SUBMITTED` | Tipo do evento                                       |
| `taskId`    | string, opcional                         | Tarefa da submissão correta. Ausente em `LIST_SUBMITTED` |
| `listId`    | string, opcional                         | Lista entregue. Ausente em `SUBMISSION_CORRECT`      |
| `classId`   | string, opcional                         | Turma da resolução. Ausente na resolução pública     |
| `classTaskId` | string, opcional                       | Tarefa da turma, quando a resolução não está numa lista |
| `classTaskListId` | string, opcional                   | Item da lista, quando a resolução está numa lista    |
| `base`      | number                                   | XP base usado na conta                               |
| `applied`   | lista de `{ ruleId, percent }`           | Regras e percentuais **daquele momento**             |
| `total`     | number                                   | XP concedido depois da soma aditiva                  |
| `createdAt` | timestamp                                | Momento da concessão                                 |

Esse registro é independente da regra atual: se o percentual mudar depois, o histórico continua com o valor que foi aplicado.

Também ainda não há documento para a trava de XP base por `(userId, taskId)`. A mecânica exige essa trava para a mesma tarefa não render base duas vezes, na turma e em público.

Badges, leaderboard e conquistas não têm modelo de dados. Conquistas seguem em aberto na mecânica.
