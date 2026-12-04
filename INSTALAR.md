# Instalação guiada (instruções para o agente de IA)

> Você é o agente (Claude Code, Codex ou outro) instalando o Webster Bot Pessoal para a pessoa que colou este
> repositório. Siga na ordem. Pergunte **só o que é dela** (acesso à VPS, números, domínio, preferências) e resolva
> sozinho o resto. Uma pergunta por vez, em linguagem simples, com a recomendação junto.

## Regras desta instalação

1. **Nunca mostre segredo na tela** (chave da Evolution, segredos do bot, senha, token). Gere e grave direto no
   arquivo, sem `echo` do valor, sem `cat` do `.env`. Para conferir, mostre só se a variável está preenchida.
2. **Nunca use o número pessoal para enviar nada.** Ele entra só como leitura.
3. **Não apague nada que já existe na VPS** (outros contêineres, outra Evolution, outros sites). Na dúvida, pergunte.
4. Ao terminar cada passo, diga em uma frase o que ficou pronto.
5. Se a pessoa pedir para mudar o atalho, mude `ATALHO` nos dois `.env`. Se não pedir, fica `/webster`.

## 0. Entender o ponto de partida (pergunte de uma vez)

- Tem uma VPS? Como você entra nela (usuário e endereço para `ssh`, ou um painel como EasyPanel/Coolify/Portainer)?
- A Evolution API já está instalada nessa VPS? Se sim, onde (endereço/nome do contêiner)?
- Qual domínio ou subdomínio podemos usar para o bot (ex.: `bot.seudominio.com`)? Você consegue criar um registro
  DNS apontando para a VPS?
- Qual é o seu número pessoal de WhatsApp (com país e DDD)? E qual número será o do bot (um segundo chip ou
  WhatsApp Business)?
- Este PC tem o Orca? (Recomendado: cada pedido abre numa aba.)

Se faltar a VPS ou o segundo número, explique o que é e por que precisa (seção "Requisitos mínimos" do README) e
ofereça o caminho alternativo de `ADAPTAR.md` (rodar tudo no PC) só se a pessoa preferir.

## 1. Conferir a VPS

Pelo `ssh` (ou terminal do painel): `docker --version` e `docker compose version`. Sem Docker, instale pelo script
oficial (`curl -fsSL https://get.docker.com | sh`) depois de avisar a pessoa.

## 2. Evolution API

- **Já existe:** descubra a rede Docker dela (`docker network ls`, `docker inspect <contêiner> --format '{{json .NetworkSettings.Networks}}'`)
  e o endereço interno (ex.: `http://evolution-api:8080`). A chave global (`AUTHENTICATION_API_KEY`) está no `.env`
  ou nas variáveis do contêiner dela: copie para o `servidor/.env` do bot **sem imprimir** (ex.: com `sed`/`grep`
  redirecionado para o arquivo).
- **Não existe:** instale a Evolution API v2 pela documentação oficial (doc.evolution-api.com, instalação com Docker),
  com Postgres e Redis, gerando a `AUTHENTICATION_API_KEY` com `openssl rand -hex 32` direto no arquivo. Não exponha
  a Evolution na internet sem necessidade: o bot fala com ela pela rede interna do Docker.

## 3. Subir o servidor do bot

```sh
git clone <link deste repositório> webster-bot-pessoal
cd webster-bot-pessoal/servidor
cp .env.example .env
chmod 600 .env
```

Preencha o `.env`:

| Variável | Como |
|---|---|
| `SEGREDO_WEBHOOK`, `SEGREDO_PC`, `CHAVE_QR` | gere três valores diferentes, direto no arquivo: `sed -i "s|^SEGREDO_WEBHOOK=.*|SEGREDO_WEBHOOK=$(openssl rand -hex 32)|" .env` (idem para os outros dois) |
| `EVOLUTION_URL`, `EVOLUTION_API_KEY` | do passo 2 (chave sem imprimir) |
| `INSTANCIA_PESSOAL`, `INSTANCIA_RESPOSTA` | deixe o padrão, a menos que já existam instâncias com esses nomes |
| `NUMERO_DONO` | o número pessoal, só dígitos: país + DDD + número (no Brasil, 55 + DDD + os 9 dígitos) |
| `ENDERECO_PUBLICO`, `DOMINIO` | `https://bot.seudominio.com` e `bot.seudominio.com` |
| `REDE_EVOLUTION` | a rede Docker da Evolution (passo 2) |

DNS: peça à pessoa um registro **A** do subdomínio para o IP da VPS (passo a passo do painel dela, se precisar).

Suba:

- **Sem proxy na VPS** (portas 80/443 livres): `docker compose --profile https up -d --build` (o Caddy gera o HTTPS).
- **Já existe proxy** (Traefik, Nginx, EasyPanel, Coolify): `docker compose up -d --build` e aponte o domínio para o
  contêiner `bot`, porta `8787`, pelo proxy que já existe.

Confira: `curl -s https://bot.seudominio.com/saude` deve responder `{"ok":true,...}`.

## 4. Criar as instâncias e conectar os números

```sh
docker compose exec bot node scripts/configurar-whatsapp.mjs
```

Isso cria a instância **pessoal** (só leitura, webhook ligado ao bot) e a **de resposta** (o número do bot).

1. **Número do bot (resposta):** conecte pelo Manager da Evolution (`<endereço da Evolution>/manager`, entrar com a
   chave global) ou pela rota `GET /instance/connect/<INSTANCIA_RESPOSTA>`; a pessoa lê o QR com o celular do número
   do bot. Pare e espere ela confirmar.
2. **Número pessoal:** monte o link `https://bot.seudominio.com/qr#chave=<CHAVE_QR>` lendo a chave do `.env` sem
   mostrar na conversa (abra o link direto no navegador da pessoa, por exemplo). Ela lê o QR em WhatsApp >
   Aparelhos conectados > Conectar aparelho. A página mostra "Conectado" no fim. Pare e espere ela confirmar.

## 5. Instalar o leitor no PC

Neste computador (onde o Claude Code roda), na pasta do repositório clonado:

```sh
cp pc/.env.example pc/.env
```

- `BOT_URL`: o `ENDERECO_PUBLICO`.
- `SEGREDO_PC` e `CHAVE_QR`: os **mesmos** do `servidor/.env`. Traga da VPS sem imprimir, por exemplo:
  `ssh <vps> "grep -E '^(SEGREDO_PC|CHAVE_QR)=' ~/webster-bot-pessoal/servidor/.env" >> pc/.env` (e apague as linhas
  vazias de mesmo nome que vieram do modelo).
- `PASTA_TRABALHO`: pergunte onde ficam os projetos dela (a pasta com o `CLAUDE.md` principal). Os pedidos abrem ali,
  com as regras e skills dela. Vazio: cada pedido abre na própria pasta.
- `AGENTE`: `orca` se ela usa o Orca; senão deixe vazio (abre num terminal).
- `AGENTE_PERMISSOES`: explique as opções (vazio = o Claude pergunta antes de agir; `acceptEdits`; `bypassPermissions` =
  autonomia total, por conta dela) e grave a escolha.
- Transcrição: ofereça uma chave gratuita da Groq (console.groq.com) em `GROQ_API_KEY` (segundos por áudio; o áudio
  vai para a Groq) e, se tiver Python, `pip install openai-whisper` (precisa do ffmpeg) de reserva. Quem não quer o
  áudio fora do PC usa `TRANSCRICAO=whisper`; sem transcrição, `TRANSCRICAO=nenhuma`.

Teste: `node pc/leitor.mjs --check` deve mostrar `WhatsApp: open`.

Instale a rodada de 1 minuto:

- Windows: `powershell -ExecutionPolicy Bypass -File pc\instalar-windows.ps1`
- macOS/Linux: `sh pc/instalar-mac-linux.sh`

## 6. Teste de ponta a ponta (com a pessoa)

1. Peça para ela escrever `/webster teste: me diga que horas são` na conversa com o número do bot.
2. Em até 1 minuto ela recebe "🌐 Recebi #XXXX". Em seguida a sessão abre no PC e responde o que entendeu e a
   entrega.
3. Peça um `/webster status`.

Se o "Recebi" não chegar: confira o webhook (`docker compose logs bot --tail 50`), o estado da instância pessoal e se
o `NUMERO_DONO` bate com o aparelho conectado. Se o "Recebi" chega mas a sessão não abre: rode `node pc/leitor.mjs`
à mão e leia o erro.

## 7. Fechar

Diga à pessoa, numa mensagem que se entende sozinha:

- como usar: `/webster` em qualquer conversa ou grupo, sozinho ou com instrução; áudio + `/webster`; responder a uma
  mensagem com `/webster` foca nela; `/webster status`, `/webster #CÓDIGO resposta`, `aprovar`, `negar`, `cancelar`;
- a regra: sem "Recebi" em 1 minuto, algo caiu;
- o link da página do QR (para reconectar), guardado onde ela preferir;
- que as regras que a sessão segue estão em `pc/triagem.md` e podem ser editadas.
